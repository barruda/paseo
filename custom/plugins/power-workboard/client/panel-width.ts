// CUSTOM(factory): the width of the pipeline editor's side panel, and where a viewer's choice is
// remembered (same pattern as column-preferences.ts: storage behind try/catch).
export const PANEL_DEFAULT_WIDTH = 600;
export const PANEL_MIN_WIDTH = 320;
export const PANEL_MAX_WIDTH = 1000;
/** The graph keeps at least this much beside the panel. */
export const GRAPH_MIN_WIDTH = 320;
/** The panel is two columns of fields from this width on. */
export const PANEL_TWO_COLUMNS_AT = 480;

type StorageLike = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};

declare const localStorage: StorageLike | undefined;

const STORAGE_KEY = "power-workboard:pipeline-panel-width";

/**
 * `width` kept between 320 and min(1000, 70% of the layout, layout minus the graph's 320). A layout
 * too narrow for both gets the minimum: the panel never goes below it. Without a measured layout
 * (0), only the absolute bounds apply.
 */
export function clampPanelWidth(width: number, layoutWidth: number): number {
  const finite = Number.isFinite(width) ? width : PANEL_DEFAULT_WIDTH;
  const max =
    layoutWidth > 0
      ? Math.max(
          PANEL_MIN_WIDTH,
          Math.min(
            PANEL_MAX_WIDTH,
            layoutWidth * 0.7,
            layoutWidth - GRAPH_MIN_WIDTH,
          ),
        )
      : PANEL_MAX_WIDTH;
  return Math.round(Math.min(max, Math.max(PANEL_MIN_WIDTH, finite)));
}

export function loadPanelWidthFrom(storage: StorageLike): number {
  try {
    const value = Number(storage.getItem(STORAGE_KEY));
    return Number.isFinite(value) && value > 0
      ? clampPanelWidth(value, 0)
      : PANEL_DEFAULT_WIDTH;
  } catch {
    return PANEL_DEFAULT_WIDTH;
  }
}

export function savePanelWidthTo(storage: StorageLike, width: number): boolean {
  try {
    storage.setItem(STORAGE_KEY, String(clampPanelWidth(width, 0)));
    return true;
  } catch {
    return false;
  }
}

export function loadPanelWidth(): number {
  try {
    return typeof localStorage === "undefined"
      ? PANEL_DEFAULT_WIDTH
      : loadPanelWidthFrom(localStorage);
  } catch {
    return PANEL_DEFAULT_WIDTH;
  }
}

export function savePanelWidth(width: number): boolean {
  try {
    return (
      typeof localStorage === "undefined" ||
      savePanelWidthTo(localStorage, width)
    );
  } catch {
    return false;
  }
}
