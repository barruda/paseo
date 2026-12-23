type StorageLike = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};
declare const localStorage: StorageLike | undefined;
export type ListPreferences = {
  columns: number;
  descriptionLines: number;
  hideDetails: boolean;
};
const defaults: ListPreferences = {
  columns: 3,
  descriptionLines: 7,
  hideDetails: false,
};
const key = (host: string) => `power-workboard:list-view:${host}`;
function validate(value: unknown): ListPreferences {
  const v =
    value && typeof value === "object"
      ? (value as Partial<ListPreferences>)
      : {};
  return {
    columns:
      Number.isInteger(v.columns) && v.columns! >= 1 && v.columns! <= 4
        ? v.columns!
        : 3,
    descriptionLines:
      Number.isInteger(v.descriptionLines) &&
      v.descriptionLines! >= 3 &&
      v.descriptionLines! <= 20
        ? v.descriptionLines!
        : 7,
    hideDetails: typeof v.hideDetails === "boolean" ? v.hideDetails : false,
  };
}
export function loadListPreferencesFrom(
  storage: StorageLike,
  host: string,
): ListPreferences {
  try {
    return validate(JSON.parse(storage.getItem(key(host)) ?? "{}"));
  } catch {
    return { ...defaults };
  }
}
export function saveListPreferencesTo(
  storage: StorageLike,
  host: string,
  value: ListPreferences,
): boolean {
  try {
    storage.setItem(key(host), JSON.stringify(validate(value)));
    return true;
  } catch {
    return false;
  }
}
export function loadListPreferences(host: string): ListPreferences {
  try {
    return typeof localStorage === "undefined"
      ? { ...defaults }
      : loadListPreferencesFrom(localStorage, host);
  } catch {
    return { ...defaults };
  }
}
export function saveListPreferences(
  host: string,
  value: ListPreferences,
): boolean {
  try {
    return (
      typeof localStorage === "undefined" ||
      saveListPreferencesTo(localStorage, host, value)
    );
  } catch {
    return false;
  }
}
const minCardWidth = 280;
const cardGap = 12;

/** Columns that fit in the grid row's own width (it already excludes padding and scrollbar). */
export function listGridColumns(width: number, chosen: number): number {
  return Math.max(
    1,
    Math.min(chosen, Math.floor((width + cardGap) / (minCardWidth + cardGap))),
  );
}

/** Rounded down so subpixel layout never pushes the last card to the next row. */
export function listCardWidth(width: number, chosen: number): number {
  const columns = listGridColumns(width, chosen);
  return Math.max(0, Math.floor((width - (columns - 1) * cardGap) / columns));
}
export function descriptionRuns(
  text: string,
): { text: string; bold: boolean }[] {
  const runs: { text: string; bold: boolean }[] = [];
  const add = (text: string, bold: boolean) => {
    if (!text) return;
    const last = runs[runs.length - 1];
    if (last?.bold === bold) last.text += text;
    else runs.push({ text, bold });
  };
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  lines.forEach((line, index) => {
    const heading = /^[ \t]{0,3}#{1,6}[ \t]+/.test(line);
    line = line
      .replace(
        /^[ \t]{0,3}(?:#{1,6}[ \t]+|>[ \t]?|[-+*][ \t]+|\d+[.)][ \t]+|`{3,}[^\n]*$|~{3,}[^\n]*$)/,
        "",
      )
      .replace(/!?\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/!?\[([^\]]*)\]\[[^\]]*\]/g, "$1")
      .replace(/^[ \t]*\[[ xX]\][ \t]*/, "");
    const regex =
      /\*\*(.+?)\*\*|(?<!\w)__(.+?)__(?!\w)|(?<!\w)_([^_]+)_(?!\w)|\*([^*]+)\*/g;
    let pos = 0;
    for (const match of line.matchAll(regex)) {
      add(
        line
          .slice(pos, match.index)
          .replace(/\*+|~+|`+|(?<!\w)_+|_+(?!\w)/g, ""),
        heading,
      );
      add(
        (match[1] ?? match[2] ?? match[3] ?? match[4]).replace(/[`~]/g, ""),
        heading || !!(match[1] || match[2]),
      );
      pos = match.index! + match[0].length;
    }
    add(line.slice(pos).replace(/\*+|~+|`+|(?<!\w)_+|_+(?!\w)/g, ""), heading);
    if (index < lines.length - 1) add("\n", heading);
  });
  while (runs.length && !runs[0].text.trim()) runs.shift();
  while (runs.length && !runs[runs.length - 1].text.trim()) runs.pop();
  if (runs.length) {
    runs[0].text = runs[0].text.trimStart();
    runs[runs.length - 1].text = runs[runs.length - 1].text.trimEnd();
  }
  return runs;
}
