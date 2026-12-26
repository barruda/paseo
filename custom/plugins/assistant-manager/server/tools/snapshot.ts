// Parses a Playwright MCP page snapshot and shortens it for a small model.
// The page is data: only the "- Page URL:" line before the fence is trusted; everything
// inside the fence is page content and can never forge a URL, a role or a ref.

export interface PageElement {
  role: string;
  name: string;
}

export interface ParsedPage {
  url: string | null;
  title: string;
  lines: string[];
  elements: Map<string, PageElement>;
}

export const READABLE_MAX = 5_000;
export const CUT_NOTICE = "[página cortada: use find para procurar um trecho]";

/** Roles the model can act on: shown with their ref. Any other line shows only its text. */
const ACTION_ROLES = new Set([
  "link",
  "button",
  "textbox",
  "searchbox",
  "combobox",
  "option",
  "checkbox",
  "radio",
  "switch",
  "slider",
  "tab",
  "menuitem",
  "menuitemcheckbox",
  "menuitemradio",
]);

const FENCE = /^\s*```/;
const URL_LINE = /^-\s*Page URL:\s*(.*)$/;
const TITLE_LINE = /^-\s*Page Title:\s*(.*)$/;
const LEAD = /^\s*-\s+/;
/** A YAML key Playwright had to quote, such as `'button "Salvar: tudo" [ref=e3]': text`. */
const QUOTED_KEY = /^(?:'((?:[^']|'')*)'|("(?:[^"\\]|\\.)*"))(?=:|$)/;
/**
 * The key: role, JSON-quoted name (or a /regex/ one), then attributes. It is matched from the start
 * and in this order, so text after the colon can never supply a name or a ref.
 */
const KEY =
  /^([A-Za-z][A-Za-z0-9_-]*)(?: ("(?:[^"\\]|\\.)*"|\/(?:[^/\\]|\\.)*\/))?((?: \[[^\]"]*\])*)(?=:|$)/;
const REF_ATTR = /\[ref=([A-Za-z0-9]+)\]/;

interface ParsedLine {
  role: string;
  name: string;
  ref: string | null;
}

function unquote(value: string): string {
  if (!value.startsWith('"')) return value;
  try {
    return String(JSON.parse(value));
  } catch {
    return value;
  }
}

/** One snapshot line; `name` falls back to the element's own text. Null for anything else. */
function parseElementLine(line: string): ParsedLine | null {
  const lead = LEAD.exec(line);
  if (!lead) return null;
  let key = line.slice(lead[0].length);
  let value: string | null = null;
  const quoted = QUOTED_KEY.exec(key);
  if (quoted) {
    value = key.slice(quoted[0].length);
    key = quoted[1] === undefined ? unquote(quoted[2]) : quoted[1].replace(/''/g, "'");
  }
  const match = KEY.exec(key);
  if (!match) return null; // "/url" and "/placeholder" lines describe the element above them.
  value ??= key.slice(match[0].length);
  const text = unquote(value.replace(/^:\s*/, "").trim());
  return {
    role: match[1],
    name: match[2] ? unquote(match[2]) : text,
    ref: REF_ATTR.exec(match[3])?.[1] ?? null,
  };
}

export function parsePage(text: string): ParsedPage {
  let url: string | null = null;
  let title = "";
  const lines: string[] = [];
  const elements = new Map<string, PageElement>();
  let inFence = false;
  for (const line of text.split("\n")) {
    if (FENCE.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) {
      lines.push(line);
      const parsed = parseElementLine(line);
      if (parsed?.ref) elements.set(parsed.ref, { role: parsed.role, name: parsed.name });
      continue;
    }
    if (url === null) {
      const match = URL_LINE.exec(line);
      if (match) url = match[1].trim();
    }
    if (title === "") {
      const match = TITLE_LINE.exec(line);
      if (match) title = match[1].trim();
    }
  }
  return { url, title, lines, elements };
}

/** One readable line for a snapshot line, or null when it has nothing to show. */
function renderLine(line: string): string | null {
  const parsed = parseElementLine(line);
  if (!parsed) return null;
  const { role, name, ref } = parsed;
  if (ref && ACTION_ROLES.has(role)) return `[${ref}] ${role}${name ? ` "${name}"` : ""}`;
  if (!name) return null;
  return role === "heading" ? `# ${name}` : name;
}

function normalize(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

/** The page as a small model reads it: one element per line, at most READABLE_MAX characters. */
export function readable(page: ParsedPage, options?: { find?: string }): string {
  const rows: string[] = [];
  for (const line of page.lines) {
    const row = renderLine(line);
    // A wrapper repeats the text of what it holds; keep the line that says more.
    if (row !== null && !rows.at(-1)?.includes(row)) rows.push(row);
  }
  let kept = rows;
  const find = options?.find;
  if (find !== undefined) {
    const words = normalize(find)
      .split(/\s+/)
      .filter((word) => word !== "");
    if (words.length > 0) {
      const matched = rows
        .map((row, index) => (words.every((word) => normalize(row).includes(word)) ? index : -1))
        .filter((index) => index !== -1);
      const keep = new Set<number>();
      for (const index of matched) {
        keep.add(index - 1);
        keep.add(index);
        keep.add(index + 1);
      }
      kept = [...keep]
        .filter((index) => index >= 0 && index < rows.length)
        .sort((a, b) => a - b)
        .map((index) => rows[index]);
    }
  }
  let body = kept.join("\n");
  if (body.length > READABLE_MAX) {
    body = `${body.slice(0, READABLE_MAX - CUT_NOTICE.length - 1)}\n${CUT_NOTICE}`;
  }
  return body;
}
