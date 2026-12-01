// CUSTOM(assistant-desk)
import { describe, expect, it } from "vitest";
import { AGENT_REPLACES_LABEL } from "@/task-navigation/agent-successor";
import {
  ASSISTANT_CHAT_LABEL,
  hasAssistantChat,
  isAssistantChatAgent,
  isLiveAssistantChatAgent,
  needsNewAssistantChat,
  PM_SCOPE_LABEL,
  newerAssistantChat,
  planAssistantDeskRefresh,
  planAssistantSidebarOpen,
  planAssistantTabCleanup,
  resolveAssistantChat,
  shouldFollowAssistantTab,
  type AssistantAgentFacts,
} from "./model";

const CHAT = { [ASSISTANT_CHAT_LABEL]: "true" };
const ARCHIVED = new Date("2026-11-19T12:00:00Z");

function servers(
  entries: Record<string, Record<string, AssistantAgentFacts>>,
): Map<string, Map<string, AssistantAgentFacts>> {
  return new Map(
    Object.entries(entries).map(([serverId, agents]) => [
      serverId,
      new Map(Object.entries(agents)),
    ]),
  );
}

describe("isAssistantChatAgent", () => {
  it("needs the chat label set to true", () => {
    expect(isAssistantChatAgent({ labels: CHAT })).toBe(true);
    expect(isAssistantChatAgent({ labels: { [ASSISTANT_CHAT_LABEL]: "false" } })).toBe(false);
    expect(isAssistantChatAgent({ labels: {} })).toBe(false);
    expect(isAssistantChatAgent(undefined)).toBe(false);
  });

  it("leaves out a scoped Project Manager's chat", () => {
    expect(isAssistantChatAgent({ labels: { ...CHAT, [PM_SCOPE_LABEL]: "tdwey" } })).toBe(false);
  });
});

describe("isLiveAssistantChatAgent", () => {
  it("is the labeled chat only until it is archived", () => {
    expect(isLiveAssistantChatAgent({ labels: CHAT })).toBe(true);
    expect(isLiveAssistantChatAgent({ labels: CHAT, archivedAt: ARCHIVED })).toBe(false);
    expect(isLiveAssistantChatAgent({ labels: {} })).toBe(false);
    expect(isLiveAssistantChatAgent(null)).toBe(false);
  });
});

describe("resolveAssistantChat", () => {
  it("keeps the remembered chat while it is live", () => {
    const chat = resolveAssistantChat({
      remembered: { serverId: "s1", agentId: "a" },
      agentsByServer: servers({ s1: { a: { labels: CHAT }, b: { labels: CHAT } } }),
      preferredServerId: "s1",
    });
    expect(chat).toEqual({ serverId: "s1", agentId: "a" });
  });

  it("keeps a remembered chat while the session has not loaded its agents", () => {
    const chat = resolveAssistantChat({
      remembered: { serverId: "s1", agentId: "new" },
      agentsByServer: servers({ s1: { old: { labels: CHAT } } }),
      preferredServerId: "s1",
      hydratedServerIds: new Set(),
    });
    expect(chat).toEqual({ serverId: "s1", agentId: "new" });
  });

  it("after a restart, leaves a chat the loaded session no longer lists for the live one", () => {
    const chat = resolveAssistantChat({
      remembered: { serverId: "s1", agentId: "gone" },
      agentsByServer: servers({ s1: { fresh: { labels: CHAT } } }),
      preferredServerId: "s1",
      hydratedServerIds: new Set(["s1"]),
    });
    expect(chat).toEqual({ serverId: "s1", agentId: "fresh" });
  });

  it("picks the newest live chat by creation, not by the order of the map", () => {
    const older = new Date("2026-11-19T10:00:00Z");
    const newer = new Date("2026-11-19T11:00:00Z");
    const forgot = {
      remembered: { serverId: "s1", agentId: "gone" },
      preferredServerId: "s1",
      hydratedServerIds: new Set(["s1"]),
    };
    expect(
      resolveAssistantChat({
        ...forgot,
        agentsByServer: servers({
          s1: { new: { labels: CHAT, createdAt: newer }, old: { labels: CHAT, createdAt: older } },
        }),
      }),
    ).toEqual({ serverId: "s1", agentId: "new" });
    expect(
      resolveAssistantChat({
        ...forgot,
        agentsByServer: servers({
          s1: { old: { labels: CHAT, createdAt: older }, new: { labels: CHAT, createdAt: newer } },
        }),
      }),
    ).toEqual({ serverId: "s1", agentId: "new" });
  });

  it("follows a compaction to the chat that replaces the archived one", () => {
    const chat = resolveAssistantChat({
      remembered: { serverId: "s1", agentId: "old" },
      agentsByServer: servers({
        s1: {
          old: { labels: CHAT, archivedAt: ARCHIVED },
          other: { labels: CHAT },
          next: { labels: { ...CHAT, [AGENT_REPLACES_LABEL]: "old" } },
        },
      }),
      preferredServerId: "s1",
    });
    expect(chat).toEqual({ serverId: "s1", agentId: "next" });
  });

  it("falls back to a live chat on the remembered server after a restart", () => {
    const chat = resolveAssistantChat({
      remembered: { serverId: "s2", agentId: "old" },
      agentsByServer: servers({
        s1: { x: { labels: CHAT } },
        s2: { old: { labels: CHAT, archivedAt: ARCHIVED }, fresh: { labels: CHAT } },
      }),
      preferredServerId: "s1",
    });
    expect(chat).toEqual({ serverId: "s2", agentId: "fresh" });
  });

  it("never falls back to a scoped Project Manager's chat", () => {
    const agentsByServer = servers({
      s1: {
        global: { labels: CHAT, archivedAt: ARCHIVED },
        tdwey: { labels: { ...CHAT, [PM_SCOPE_LABEL]: "tdwey" } },
      },
    });
    const remembered = { serverId: "s1", agentId: "global" };
    expect(
      resolveAssistantChat({
        remembered,
        agentsByServer,
        preferredServerId: "s1",
        hydratedServerIds: new Set(["s1"]),
      }),
    ).toEqual(remembered);
  });

  it("leaves a remembered scoped Project Manager's chat for the global one", () => {
    const agentsByServer = servers({
      s1: {
        global: { labels: CHAT },
        tdwey: { labels: { ...CHAT, [PM_SCOPE_LABEL]: "tdwey" } },
      },
    });
    expect(
      resolveAssistantChat({
        remembered: { serverId: "s1", agentId: "tdwey" },
        agentsByServer,
        preferredServerId: "s1",
        hydratedServerIds: new Set(["s1"]),
      }),
    ).toEqual({ serverId: "s1", agentId: "global" });
  });

  it("without a remembered chat, prefers the workspace's server", () => {
    const agentsByServer = servers({
      s1: { a: { labels: CHAT } },
      s2: { b: { labels: CHAT }, plain: { labels: {} } },
    });
    expect(
      resolveAssistantChat({ remembered: null, agentsByServer, preferredServerId: "s2" }),
    ).toEqual({ serverId: "s2", agentId: "b" });
    expect(
      resolveAssistantChat({ remembered: null, agentsByServer, preferredServerId: "s1" }),
    ).toEqual({ serverId: "s1", agentId: "a" });
  });

  it("shows the archived chat when no live chat exists, and nothing without any", () => {
    const remembered = { serverId: "s1", agentId: "old" };
    const agentsByServer = servers({ s1: { old: { labels: CHAT, archivedAt: ARCHIVED } } });
    expect(resolveAssistantChat({ remembered, agentsByServer, preferredServerId: "s1" })).toEqual(
      remembered,
    );
    expect(
      resolveAssistantChat({ remembered: null, agentsByServer, preferredServerId: "s1" }),
    ).toBeNull();
  });
});

describe("newerAssistantChat", () => {
  const hydrated = new Set(["s1"]);
  const REPLACES = (id: string) => ({ ...CHAT, [AGENT_REPLACES_LABEL]: id });
  const ask = (agents: Record<string, AssistantAgentFacts>, agentId = "old") =>
    newerAssistantChat({
      serverId: "s1",
      agentId,
      agent: agents[agentId],
      agentsByServer: servers({ s1: agents }),
      hydratedServerIds: hydrated,
    });

  it("is null for a live agent", () => {
    expect(ask({ old: { labels: CHAT }, b: { labels: CHAT } })).toBeNull();
  });

  it("is null for an archived agent that is not a chat", () => {
    expect(ask({ old: { archivedAt: ARCHIVED }, b: { labels: CHAT } })).toBeNull();
  });

  it("points an archived chat at its live successor, compacted", () => {
    expect(
      ask({ old: { labels: CHAT, archivedAt: ARCHIVED }, b: { labels: REPLACES("old") } }),
    ).toEqual({ chat: { serverId: "s1", agentId: "b" }, compacted: true });
  });

  it("points an archived chat without a successor at another live chat, not compacted", () => {
    expect(ask({ old: { labels: CHAT, archivedAt: ARCHIVED }, b: { labels: CHAT } })).toEqual({
      chat: { serverId: "s1", agentId: "b" },
      compacted: false,
    });
  });

  it("skips an archived successor for the newest live chat, still compacted", () => {
    expect(
      ask({
        old: { labels: CHAT, archivedAt: ARCHIVED },
        mid: { labels: REPLACES("old"), archivedAt: ARCHIVED },
        c: { labels: REPLACES("mid") },
      }),
    ).toEqual({ chat: { serverId: "s1", agentId: "c" }, compacted: true });
  });

  it("is null when no live chat exists", () => {
    expect(ask({ old: { labels: CHAT, archivedAt: ARCHIVED } })).toBeNull();
  });

  // The session's agents map lists only live agents; the archived one comes from agent details.
  it("finds the successor when the archived chat is missing from the agents map", () => {
    expect(
      newerAssistantChat({
        serverId: "s1",
        agentId: "old",
        agent: { labels: CHAT, archivedAt: ARCHIVED },
        agentsByServer: servers({ s1: { b: { labels: REPLACES("old") } } }),
        hydratedServerIds: hydrated,
      }),
    ).toEqual({ chat: { serverId: "s1", agentId: "b" }, compacted: true });
  });
});

describe("planAssistantDeskRefresh", () => {
  const tab = (agentId: string) => ({
    serverId: "s1",
    target: { kind: "agent", agentId },
  });
  const current = { serverId: "s1", agentId: "new" };
  const isChatTab = (t: { target: { kind: string; agentId?: string } }) =>
    t.target.kind === "agent";
  const plan = (over: Partial<Parameters<typeof planAssistantDeskRefresh>[0]> = {}) =>
    planAssistantDeskRefresh({
      tabs: [tab("old")],
      current,
      isChatTab,
      inView: false,
      force: false,
      ...over,
    });

  it("leaves the Desk when the current chat is already shown", () => {
    expect(plan({ tabs: [tab("old"), tab("new")] })).toBeNull();
  });

  it("retargets a stale chat tab when not in view", () => {
    expect(plan()).toEqual(current);
  });

  it("waits while in view, unless forced", () => {
    expect(plan({ inView: true })).toBeNull();
    expect(plan({ inView: true, force: true })).toEqual(current);
  });

  it("does nothing without a chat tab or without a current chat", () => {
    expect(plan({ tabs: [{ serverId: "s1", target: { kind: "file" } }] })).toBeNull();
    expect(plan({ current: null })).toBeNull();
  });
});

// CUSTOM(pm-sidebar)
describe("planAssistantSidebarOpen", () => {
  it("focuses the pane's Project Manager tab when it has one", () => {
    expect(
      planAssistantSidebarOpen([
        { tabId: "files", target: { kind: "files" } },
        { tabId: "pm", target: { kind: "projects_assistant" } },
      ]),
    ).toEqual({ kind: "focus", tabId: "pm" });
  });

  it("opens a new one otherwise", () => {
    expect(planAssistantSidebarOpen([{ tabId: "files", target: { kind: "files" } }])).toEqual({
      kind: "open",
    });
    expect(planAssistantSidebarOpen([])).toEqual({ kind: "open" });
  });
});

describe("hasAssistantChat", () => {
  it("is true with a remembered chat or any labeled agent, false otherwise", () => {
    const empty = new Map<string, ReadonlyMap<string, AssistantAgentFacts>>();
    expect(hasAssistantChat({ remembered: null, agentsByServer: empty })).toBe(false);
    expect(
      hasAssistantChat({ remembered: { serverId: "s1", agentId: "a" }, agentsByServer: empty }),
    ).toBe(true);
    const labeled = new Map([
      ["s1", new Map([["a", { labels: { [ASSISTANT_CHAT_LABEL]: "true" } }]])],
    ]);
    expect(hasAssistantChat({ remembered: null, agentsByServer: labeled })).toBe(true);
  });
});

// CUSTOM(pm-sidebar)
describe("planAssistantTabCleanup", () => {
  const pm = { kind: "projects_assistant" };
  it("closes the Project Manager tabs of other workspaces and duplicates, keeping the shown one", () => {
    expect(
      planAssistantTabCleanup({
        tabs: [
          { workspaceKey: "s1:a", tabId: "pm-a", target: pm },
          { workspaceKey: "s1:a", tabId: "files-a", target: { kind: "files" } },
          { workspaceKey: "s1:b", tabId: "pm-b", target: pm },
          { workspaceKey: "s1:b", tabId: "pm-b2", target: pm },
        ],
        keep: { workspaceKey: "s1:b", tabId: "pm-b" },
      }),
    ).toEqual([
      { workspaceKey: "s1:a", tabId: "pm-a" },
      { workspaceKey: "s1:b", tabId: "pm-b2" },
    ]);
  });
});

describe("shouldFollowAssistantTab", () => {
  const base = {
    previousWorkspaceKey: "s1:a",
    workspaceKey: "s1:b",
    lockedOpen: true,
    previousShowsAssistant: true,
  };
  it("follows the locked, open sidebar to another workspace when it showed the Project Manager", () => {
    expect(shouldFollowAssistantTab(base)).toBe(true);
  });
  it("stays when the sidebar showed another tab, is closed or unlocked, or the workspace is the same", () => {
    expect(shouldFollowAssistantTab({ ...base, previousShowsAssistant: false })).toBe(false);
    expect(shouldFollowAssistantTab({ ...base, lockedOpen: false })).toBe(false);
    expect(shouldFollowAssistantTab({ ...base, workspaceKey: "s1:a" })).toBe(false);
    expect(shouldFollowAssistantTab({ ...base, previousWorkspaceKey: null })).toBe(false);
  });
});

describe("needsNewAssistantChat", () => {
  const chat = { serverId: "s1", agentId: "a1" };
  it("needs one when there is no chat or the chat is archived", () => {
    expect(needsNewAssistantChat(null, undefined)).toBe(true);
    expect(needsNewAssistantChat(chat, { labels: CHAT, archivedAt: ARCHIVED })).toBe(true);
  });
  it("keeps a live chat, and one the session does not list yet", () => {
    expect(needsNewAssistantChat(chat, { labels: CHAT })).toBe(false);
    expect(needsNewAssistantChat(chat, undefined)).toBe(false);
  });
});
