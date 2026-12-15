import { expect, it } from "vitest";
import {
  descriptionRuns,
  listGridColumns,
  loadListPreferencesFrom,
  saveListPreferencesTo,
} from "../client/list-card";

it("fits chosen columns with 280px minimum and gaps", () => {
  expect(listGridColumns(1188, 4)).toBe(4);
  expect(listGridColumns(1187, 4)).toBe(3);
  expect(listGridColumns(604, 4)).toBe(2);
  expect(listGridColumns(603, 4)).toBe(1);
  expect(listGridColumns(2000, 2)).toBe(2);
});
it("removes common markdown while retaining line breaks", () => {
  expect(
    descriptionRuns(
      "# Heading\n\n**bold** and `code`\n- item\n- [x] done\n[Link](https://example.com)\n```ts\nconst a = 1;\n```",
    )
      .map((r) => r.text)
      .join(""),
  ).toBe("Heading\n\nbold and code\nitem\ndone\nLink\n\nconst a = 1;");
});
it("preserves bold and headings but strips italics without altering snake case", () => {
  expect(
    descriptionRuns(
      "# Heading\nA **bold** and __strong__ with *italic* _more_ emr_chart",
    ),
  ).toEqual([
    { text: "Heading\n", bold: true },
    { text: "A ", bold: false },
    { text: "bold", bold: true },
    { text: " and ", bold: false },
    { text: "strong", bold: true },
    { text: " with italic more emr_chart", bold: false },
  ]);
});
it("persists validated preferences per host and handles corrupt storage", () => {
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
  };
  expect(
    saveListPreferencesTo(storage, "a", {
      columns: 4,
      descriptionLines: 12,
      hideDetails: true,
    }),
  ).toBe(true);
  expect(loadListPreferencesFrom(storage, "a")).toEqual({
    columns: 4,
    descriptionLines: 12,
    hideDetails: true,
  });
  values.set("power-workboard:list-view:b", "invalid");
  expect(loadListPreferencesFrom(storage, "b")).toEqual({
    columns: 3,
    descriptionLines: 7,
    hideDetails: false,
  });
});
