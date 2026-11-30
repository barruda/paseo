// CUSTOM(scoped-pm): the client side of scoped Project Managers.
import { describe, expect, it } from "vitest";
import {
  SCOPED_TABS,
  isEmbedded,
  pmCardsInput,
  resolvePmFilter,
  scopeBoard,
  scopeParam,
  scopedTab,
  tabAllowed,
} from "../client/scope";
import { scopeStrings } from "../client/scope-strings";
import { pmCardsQueryKey } from "../client/assistant/pm-board/pm-cards-query";
import { requestedTab } from "../client/assistant/workboard-pages";
import { boardSchema, type Board } from "../shared/model";

describe("screen params", () => {
  it("reads scope and embed from the params the host passes", () => {
    const params = { embed: "1", scope: "dreammmo", tab: "pm-board" };
    expect(scopeParam(params)).toBe("dreammmo");
    expect(isEmbedded(params)).toBe(true);
    expect(requestedTab(params)).toBe("pm-board");
    expect(scopeParam({})).toBeNull();
    expect(scopeParam(undefined)).toBeNull();
    expect(scopeParam({ scope: "" })).toBeNull();
    expect(isEmbedded({ embed: "0" })).toBe(false);
  });
});

describe("tabs of a scoped view", () => {
  it("keeps only Board and Decisões", () => {
    expect(SCOPED_TABS).toEqual(["board", "pm-board"]);
    for (const tab of ["board", "pm-board"])
      expect(tabAllowed(tab, true)).toBe(true);
    for (const tab of [
      "orchestrators",
      "pipelines",
      "dashboard",
      "reports",
      "conversations",
      "assistant-chat",
      "some-orchestrator-id",
    ]) {
      expect(tabAllowed(tab, true)).toBe(false);
      expect(scopedTab(tab, true)).toBe("board");
      // The global view shows every tab.
      expect(tabAllowed(tab, false)).toBe(true);
      expect(scopedTab(tab, false)).toBe(tab);
    }
  });
});

describe("the scoped board", () => {
  const board = boardSchema.parse({
    revision: 1,
    serverId: "s",
    version: "1",
    connected: true,
    error: null,
    refreshedAt: null,
    settings: {},
    cards: [],
    cardOrderByStage: {},
    projects: [
      { id: "p", name: "Paseo", directory: "/p", isGit: true },
      { id: "d", name: "DreamMMO", directory: "/d", isGit: true },
    ],
  });
  const card = (id: string, projectId: string | null) =>
    ({ id, projectId }) as unknown as Board["cards"][number];

  it("lists only the scope's projects, cards and packages", () => {
    const withCards = {
      ...board,
      cards: [card("mine", "d"), card("theirs", "p"), card("loose", null)],
      packages: [
        { id: "k1", projectId: "d" },
        { id: "k2", projectId: "p" },
      ] as never,
    };
    const scoped = scopeBoard(withCards, ["d"]);
    expect(scoped.projects.map((p) => p.id)).toEqual(["d"]);
    expect(scoped.cards.map((c) => c.id)).toEqual(["mine"]);
    expect(scoped.packages.map((p) => p.id)).toEqual(["k1"]);
    expect(scopeBoard(withCards, []).cards).toEqual([]);
  });
});

describe("the Decisões PM filter", () => {
  it("maps to the pm.cards input", () => {
    expect(pmCardsInput("global")).toEqual({});
    expect(pmCardsInput("all")).toEqual({ scope: "*" });
    expect(pmCardsInput("dreammmo")).toEqual({ scope: "dreammmo" });
  });

  it("falls back to the global PM when the saved scope is gone", () => {
    expect(resolvePmFilter(null, ["dreammmo"])).toBe("global");
    expect(resolvePmFilter("dreammmo", ["dreammmo"])).toBe("dreammmo");
    expect(resolvePmFilter("dreammmo", [])).toBe("global");
    expect(resolvePmFilter("all", ["dreammmo"])).toBe("all");
  });

  it("gives each scope its own query entry under the host's prefix", () => {
    expect(pmCardsQueryKey("h")).toEqual(["power-workboard", "pm-board", "h"]);
    expect(pmCardsQueryKey("h", "*")).toEqual([
      "power-workboard",
      "pm-board",
      "h",
      "scope",
      "*",
    ]);
  });
});

describe("strings", () => {
  it("speak English, Portuguese and Chinese", () => {
    expect(scopeStrings("en").header("PM DreamMMO")).toBe(
      "PM DreamMMO · Workboard",
    );
    expect(scopeStrings("pt").pmFilterAll).toBe("Todos");
    expect(scopeStrings("zh").pmFilterAll).toBe("全部");
    expect(scopeStrings("en").unknown("x")).toContain("pms/x.yaml");
  });
});
