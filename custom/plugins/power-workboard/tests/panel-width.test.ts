// CUSTOM(factory): the pipeline editor's side panel width and its stored value.
import { describe, expect, it } from "vitest";
import {
  clampPanelWidth,
  loadPanelWidthFrom,
  PANEL_DEFAULT_WIDTH,
  savePanelWidthTo,
} from "../client/panel-width";

const memory = (initial: Record<string, string> = {}) => {
  const data = { ...initial };
  return {
    data,
    getItem: (key: string) => data[key] ?? null,
    setItem: (key: string, value: string) => {
      data[key] = value;
    },
  };
};

describe("clampPanelWidth", () => {
  it("keeps 320 to min(1000, 70% of the layout), leaving the graph 320", () => {
    expect(PANEL_DEFAULT_WIDTH).toBe(600);
    expect(clampPanelWidth(100, 1600)).toBe(320);
    expect(clampPanelWidth(5000, 2000)).toBe(1000);
    expect(clampPanelWidth(5000, 1200)).toBe(840); // 70%
    expect(clampPanelWidth(5000, 800)).toBe(480); // the graph's 320
    expect(clampPanelWidth(600, 1600)).toBe(600);
  });

  it("never goes below the minimum, even in a layout too narrow for both", () => {
    expect(clampPanelWidth(600, 500)).toBe(320);
  });

  it("without a measured layout only the absolute bounds apply", () => {
    expect(clampPanelWidth(5000, 0)).toBe(1000);
    expect(clampPanelWidth(Number.NaN, 0)).toBe(600);
  });
});

describe("stored panel width", () => {
  it("defaults to 600 and round-trips a saved width", () => {
    const storage = memory();
    expect(loadPanelWidthFrom(storage)).toBe(600);
    expect(savePanelWidthTo(storage, 750)).toBe(true);
    expect(loadPanelWidthFrom(storage)).toBe(750);
  });

  it("clamps junk and survives a storage that throws", () => {
    expect(
      loadPanelWidthFrom(
        memory({ "power-workboard:pipeline-panel-width": "9999" }),
      ),
    ).toBe(1000);
    expect(
      loadPanelWidthFrom(
        memory({ "power-workboard:pipeline-panel-width": "abc" }),
      ),
    ).toBe(600);
    const broken = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
    };
    expect(loadPanelWidthFrom(broken)).toBe(600);
    expect(savePanelWidthTo(broken, 700)).toBe(false);
  });
});
