type StorageLike = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};

declare const localStorage: StorageLike | undefined;

const storageKey = (host: string) =>
  `power-workboard:collapsed-columns:${host}`;

function collapsedIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [
    ...new Set(
      value.filter(
        (id): id is string => typeof id === "string" && id.length > 0,
      ),
    ),
  ];
}

export function loadCollapsedColumnsFrom(
  storage: StorageLike,
  host: string,
): string[] {
  try {
    return collapsedIds(JSON.parse(storage.getItem(storageKey(host)) ?? "[]"));
  } catch {
    return [];
  }
}

export function saveCollapsedColumnsTo(
  storage: StorageLike,
  host: string,
  ids: readonly string[],
): boolean {
  try {
    storage.setItem(storageKey(host), JSON.stringify(collapsedIds(ids)));
    return true;
  } catch {
    return false;
  }
}

export function loadCollapsedColumns(host: string): string[] {
  try {
    return typeof localStorage === "undefined"
      ? []
      : loadCollapsedColumnsFrom(localStorage, host);
  } catch {
    return [];
  }
}

export function saveCollapsedColumns(
  host: string,
  ids: readonly string[],
): boolean {
  try {
    return (
      typeof localStorage === "undefined" ||
      saveCollapsedColumnsTo(localStorage, host, ids)
    );
  } catch {
    return false;
  }
}

const autoWidthKey = (host: string) =>
  `power-workboard:auto-column-width:${host}`;
export function loadAutoWidthFrom(storage: StorageLike, host: string): boolean {
  try {
    return storage.getItem(autoWidthKey(host)) === "true";
  } catch {
    return false;
  }
}
export function saveAutoWidthTo(
  storage: StorageLike,
  host: string,
  value: boolean,
): boolean {
  try {
    storage.setItem(autoWidthKey(host), String(value));
    return true;
  } catch {
    return false;
  }
}
export function loadAutoWidth(host: string): boolean {
  try {
    return (
      typeof localStorage !== "undefined" &&
      loadAutoWidthFrom(localStorage, host)
    );
  } catch {
    return false;
  }
}
export function saveAutoWidth(host: string, value: boolean): boolean {
  try {
    return (
      typeof localStorage === "undefined" ||
      saveAutoWidthTo(localStorage, host, value)
    );
  } catch {
    return false;
  }
}
