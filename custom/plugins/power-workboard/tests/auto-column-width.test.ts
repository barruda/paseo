import { expect, it } from "vitest";
import { autoColumnWidth, manualColumnLayout } from "../client/board-utils";
import {
  loadAutoWidthFrom,
  saveAutoWidthTo,
} from "../client/column-preferences";

it("fits expanded columns while accounting for padding, gaps, collapsed rails and the add button", () => {
  expect(autoColumnWidth(2000, 4, 1)).toBe(426);
  expect(autoColumnWidth(900, 4, 0)).toBe(220);
  expect(autoColumnWidth(0, 4, 0)).toBe(220);
  expect(autoColumnWidth(900, 0, 4)).toBe(220);
  expect(autoColumnWidth(3000, 2, 0)).toBe(1413);
});

it("freezes the current fitted widths on manual resize, retaining collapsed widths", () => {
  const frozen = manualColumnLayout(
    { a: 270, b: 320, c: 400 },
    ["a", "b"],
    700,
  );
  expect(frozen.autoWidth).toBe(false);
  expect(frozen.widths).toEqual({ a: 700, b: 700, c: 400 });
  expect({ ...frozen.widths, a: 720 }).toEqual({ a: 720, b: 700, c: 400 });
});

it("persists the auto flag independently per host and handles storage errors", () => {
  const map = new Map<string, string>();
  const storage = {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
  };
  expect(loadAutoWidthFrom(storage, "a")).toBe(false);
  expect(saveAutoWidthTo(storage, "a", true)).toBe(true);
  expect(loadAutoWidthFrom(storage, "a")).toBe(true);
  expect(loadAutoWidthFrom(storage, "b")).toBe(false);
  expect(saveAutoWidthTo(storage, "a", false)).toBe(true);
  expect(loadAutoWidthFrom(storage, "a")).toBe(false);
  const denied = {
    getItem: () => {
      throw new Error();
    },
    setItem: () => {
      throw new Error();
    },
  };
  expect(loadAutoWidthFrom(denied, "a")).toBe(false);
  expect(saveAutoWidthTo(denied, "a", true)).toBe(false);
});
