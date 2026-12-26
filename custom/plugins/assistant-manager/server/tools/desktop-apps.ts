// Parses installed .desktop files and matches a spoken name against them.
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

/** Scan order; the first directory wins when two directories hold the same file name. */
export const APP_DIRS = [
  "~/.local/share/applications",
  "~/.local/share/flatpak/exports/share/applications",
  "/usr/local/share/applications",
  "/usr/share/applications",
  "/var/lib/flatpak/exports/share/applications",
  "/var/lib/snapd/desktop/applications",
] as const;

export interface DesktopApp {
  /** File name inside an applications directory, e.g. "firefox.desktop". */
  fileName: string;
  /** Display name: Name[pt_BR] when present, otherwise Name. */
  name: string;
  /** Every localized Name of the app, for matching. */
  names: string[];
  genericName: string;
  keywords: string[];
}

/** What the user says for apps whose installed name is another; used only when one is installed. */
const ALIASES: Record<string, string> = {
  brave: "brave-profile-personal.desktop",
  navegador: "brave-profile-personal.desktop",
  browser: "brave-profile-personal.desktop",
  paseo: "paseo-personal.desktop",
  musica: "app.ytmdesktop.ytmdesktop.desktop",
  arquivos: "org.gnome.Nautilus.desktop",
  pastas: "org.gnome.Nautilus.desktop",
  calculadora: "org.gnome.Calculator.desktop",
  configuracoes: "org.gnome.Settings.desktop",
  "vs code": "code.desktop",
  vscode: "code.desktop",
};

const ENTRY_GROUP = "[Desktop Entry]";
const MAX_LISTED = 6;

/** Expands a leading ~/ against homeDir; other directories pass through. */
export function expandAppDir(dir: string, homeDir: string): string {
  return dir.startsWith("~/") ? path.join(homeDir, dir.slice(2)) : dir;
}

export function resolveAppDirs(homeDir: string, dirs?: readonly string[]): string[] {
  return (dirs ?? APP_DIRS).map((dir) => expandAppDir(dir, homeDir));
}

/** Lowercase and strip accents, so "Ajuda" matches "ajuda". */
export function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/** Reads only the [Desktop Entry] group; null when the file has no such group. */
export function parseDesktopFile(text: string): Record<string, string> | null {
  const entry: Record<string, string> = {};
  let sawEntry = false;
  let inEntry = false;
  for (const rawLine of text.split("\n")) {
    const line = rawLine.trim();
    if (line.startsWith("[") && line.endsWith("]")) {
      inEntry = line === ENTRY_GROUP;
      sawEntry ||= inEntry;
      continue;
    }
    if (!inEntry) continue;
    const eq = line.indexOf("=");
    if (eq > 0) entry[line.slice(0, eq).trim()] = line.slice(eq + 1).trim();
  }
  return sawEntry ? entry : null;
}

function isVisible(entry: Record<string, string>): boolean {
  if (entry.NoDisplay === "true" || entry.Hidden === "true") return false;
  // A missing Type means Application; anything else (Link, Directory, ...) is skipped.
  return entry.Type === undefined || entry.Type === "Application";
}

function toDesktopApp(fileName: string, entry: Record<string, string> | null): DesktopApp | null {
  if (!entry || !isVisible(entry)) return null;
  const names = [entry.Name, entry["Name[pt_BR]"]]
    .map((name) => name?.trim())
    .filter((name): name is string => Boolean(name));
  if (names.length === 0) return null;
  return {
    fileName,
    name: entry["Name[pt_BR]"]?.trim() || entry.Name.trim(),
    names,
    genericName: (entry.GenericName ?? "").trim(),
    keywords: (entry.Keywords ?? "")
      .split(";")
      .map((keyword) => keyword.trim())
      .filter(Boolean),
  };
}

/** Reads every directory in order; the first directory wins for a repeated file name. */
export async function listDesktopApps(dirs: readonly string[]): Promise<DesktopApp[]> {
  const apps: DesktopApp[] = [];
  const seen = new Set<string>();
  for (const dir of dirs) {
    let fileNames: string[];
    try {
      fileNames = await readdir(dir);
    } catch {
      continue; // Missing or unreadable directory; the next one may still exist.
    }
    for (const fileName of fileNames) {
      if (!fileName.endsWith(".desktop") || seen.has(fileName)) continue;
      try {
        const app = toDesktopApp(
          fileName,
          parseDesktopFile(await readFile(path.join(dir, fileName), "utf8")),
        );
        // A hidden entry still hides the same file of a later directory.
        seen.add(fileName);
        if (app) apps.push(app);
      } catch {
        continue; // Unreadable file; another directory may hold a good one with this name.
      }
    }
  }
  return apps;
}

function shortList(apps: readonly DesktopApp[]): string {
  const names = apps.slice(0, MAX_LISTED).map((app) => app.name);
  return apps.length > MAX_LISTED ? `${names.join(", ")} e outros` : names.join(", ");
}

/** Tiers strongest to weakest; the first tier with a match decides the result. */
const TIERS: Array<(app: DesktopApp, query: string, words: string[]) => boolean> = [
  (app, query) => app.names.map(normalize).some((name) => name === query),
  (app, query) => app.names.map(normalize).some((name) => name.startsWith(query)),
  (app, _query, words) =>
    words.every((word) => app.names.map(normalize).some((name) => name.includes(word))),
  (app, _query, words) => {
    const rest = [
      normalize(app.genericName),
      ...app.keywords.map(normalize),
      normalize(app.fileName),
    ];
    return words.every((word) => rest.some((text) => text.includes(word)));
  },
];

/** True when some name of the app shares a substring with the query. */
function isClose(app: DesktopApp, query: string): boolean {
  const normalizedQuery = normalize(query);
  if (!normalizedQuery) return false;
  const texts = [...app.names.map(normalize), normalize(app.fileName)];
  return texts.some((text) => text.includes(normalizedQuery) || normalizedQuery.includes(text));
}

/**
 * Finds the app the query names. Throws a Portuguese error listing up to six candidates when
 * several apps tie in the best tier, or when nothing matches (with close names when there are any).
 */
export function matchApp(query: string, apps: readonly DesktopApp[]): DesktopApp {
  const words = normalize(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) throw new Error("Diga o nome do app.");
  const normalizedQuery = normalize(query);
  const alias = apps.find((app) => app.fileName === ALIASES[normalizedQuery]);
  if (alias) return alias;
  for (const tier of TIERS) {
    const matches = apps.filter((app) => tier(app, normalizedQuery, words));
    if (matches.length === 1) return matches[0];
    if (matches.length > 1)
      throw new Error(
        `Vários apps combinam com "${query}": ${shortList(matches)}. Pergunte qual abrir.`,
      );
  }
  const close = apps.filter((app) => isClose(app, query));
  if (close.length === 0) throw new Error(`Nenhum app encontrado para "${query}".`);
  throw new Error(`Nenhum app encontrado. Parecidos: ${shortList(close)}.`);
}
