import { expect, it } from "vitest";
import {
  DEFAULT_GROUPS,
  isListViewGroup,
  mergeVisibleGroupOrder,
  orderedGroups,
  settingsSchema,
} from "../shared/model";
import { Workboard } from "../server/workboard";
import { fixture } from "./fixtures";

it("hides backlog and every scheduled group and preserves their slots during reorder", () => {
  const groups = DEFAULT_GROUPS;
  expect(groups.filter(isListViewGroup).map((group) => group.id)).toEqual([
    "backlog",
    "scheduled",
  ]);
  const visible = groups
    .filter((group) => !isListViewGroup(group))
    .map((group) => group.id)
    .reverse();
  expect(mergeVisibleGroupOrder(groups, visible)).toEqual([
    "backlog",
    "done",
    "scheduled",
    "review",
    "in-progress",
    "ready",
    "to-do",
  ]);
});

it("migrates once before ready, sets the default and respects later deletion", async () => {
  const groups = DEFAULT_GROUPS.filter((group) => group.id !== "to-do");
  const f = fixture({
    settings: settingsSchema.parse({
      groups,
      groupOrder: groups.map((group) => group.id),
    }),
  });
  await f.board.start();
  expect(
    orderedGroups(f.store.current.settings).map((group) => group.id),
  ).toEqual([
    "backlog",
    "scheduled",
    "to-do",
    "ready",
    "in-progress",
    "review",
    "done",
  ]);
  expect(f.store.current.settings.defaultDraftGroup).toBe("to-do");
  await f.store.update((data) => {
    data.settings.groups = data.settings.groups.filter(
      (group) => group.id !== "to-do",
    );
    data.settings.groupOrder = data.settings.groupOrder.filter(
      (id) => id !== "to-do",
    );
    data.settings.defaultDraftGroup = null;
  });
  f.board.dispose();
  const next = new Workboard(f.host, f.store, f.now);
  await next.start();
  expect(
    f.store.current.settings.groups.some((group) => group.id === "to-do"),
  ).toBe(false);
  expect(f.store.current.settings.defaultDraftGroup).toBeNull();
  next.dispose();
});
