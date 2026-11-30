// CUSTOM(scoped-pm): one Project Manager per game project, from the factory's pms/ folder.
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { existsSync, realpathSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  CHAT_INSTRUCTIONS,
  CHAT_LABEL,
  SCOPED_CHAT_INSTRUCTIONS,
  ASSISTANT_ROLE,
  SCOPED_ROLE_BODY,
  attachChatTools,
  boardReportTool,
  chatTools,
} from "../server/assistant/chat";
import { loadFactory } from "../server/factory/loader";
import { scopedSystemPrompt } from "../server/assistant/scoped-profile";
import {
  PM_SCOPE_LABEL,
  ScopeMap,
  scopeOfLabels,
  type ScopeDef,
} from "../server/assistant/scopes";
import { decidePmCardOnBoard } from "../server/assistant/pm-board";
import { Workboard } from "../server/workboard";
import { compileFactory } from "../shared/factory/compile";
import { assistantDataSchema, deliverySchema } from "../shared/assistant";
import { AGENT_REPLACES_LABEL } from "../shared/reply-protocol";
import { orchestratorConfigSchema } from "../shared/model";
import { usageLimitResumeAt } from "../shared/usage-limit";
import { COMPACT_QUESTION } from "../server/assistant/compact";
import { SCOPED_CHAT_RULES } from "../server/assistant/chat";
import { BOARD_AGENT_LABEL } from "../shared/model";
import { pmCardsOfScope } from "../shared/pm-board";
import { MINIMAL_FACTORY, writeFactory } from "./factory-fixtures";
import { fixture } from "./fixtures";

const tmp = () => realpathSync(mkdtempSync(path.join(os.tmpdir(), "pwb-pm-")));

describe("pms/ in the factory", () => {
  async function setup(pms: Record<string, string>) {
    const home = tmp();
    const dream = tmp();
    const other = tmp();
    mkdirSync(path.join(home, "pm"));
    const files: Record<string, string> = {
      ...MINIMAL_FACTORY,
      "projects/dreammmo.yaml": `path: ${dream}\n`,
      "projects/other.yaml": `path: ${other}\n`,
    };
    for (const [name, text] of Object.entries(pms))
      files[`pms/${name}.yaml`] = text.replaceAll("{{HOME}}", home);
    const root = await writeFactory(files);
    return { root, home, dream, other, load: () => loadFactory(root) };
  }
  const pm = (extra = "") => `projects: [dreammmo]\nhome: {{HOME}}\n${extra}`;

  it("accepts a valid pms file and resolves its folders", async () => {
    const s = await setup({
      dreammmo: pm("name: PM DreamMMO\nthinking: high\nmodel: claude/x\n"),
    });
    const loaded = await s.load();
    expect(loaded.errors).toEqual([]);
    expect(loaded.factory?.pms).toHaveLength(1);
    expect(loaded.factory?.pms[0]).toMatchObject({
      id: "dreammmo",
      home: s.home,
      cwd: s.home, // defaults to home
      shared: null,
      problems: [],
    });
  });

  it("rejects an unknown key, a missing home and an empty project list", async () => {
    const s = await setup({
      bad: pm("color: red\n"),
      empty: "projects: []\nhome: {{HOME}}\n",
      nohome: "projects: [dreammmo]\n",
    });
    const loaded = await s.load();
    expect(loaded.factory).toBeNull();
    expect(loaded.errors.map((e) => e.file).sort()).toEqual([
      "pms/bad.yaml",
      "pms/empty.yaml",
      "pms/nohome.yaml",
    ]);
  });

  it("an unknown project, a folder that is gone or a claimed project is a warning and leaves the PM inactive", async () => {
    const s = await setup({
      a: pm(),
      b: pm(), // dreammmo again: a owns it (files load in name order)
      c: "projects: [nope]\nhome: {{HOME}}\n",
      d: "projects: [other]\nhome: /nonexistent/pm-home\n",
    });
    const loaded = await s.load();
    expect(loaded.errors).toEqual([]);
    const byId = Object.fromEntries(
      loaded.factory!.pms.map((entry) => [entry.id, entry.problems]),
    );
    expect(byId.a).toEqual([]);
    expect(byId.b[0]).toContain("already belongs to pms/a.yaml");
    expect(byId.c[0]).toContain("no projects/nope.yaml");
    expect(byId.d[0]).toContain("home:");
    expect(loaded.warnings.map((w) => w.file).sort()).toEqual([
      "pms/b.yaml",
      "pms/c.yaml",
      "pms/d.yaml",
    ]);
  });

  it("a factory with no pms/ has no scoped PMs", async () => {
    const s = await setup({});
    const loaded = await s.load();
    expect(loaded.factory?.pms).toEqual([]);
    const compiled = compileFactory(loaded.factory!, {
      projectIdForPath: () => null,
    });
    expect(compiled.compiled?.pms).toEqual([]);
  });

  it("compiles each PM to the Paseo projects its factory projects resolved to", async () => {
    const s = await setup({
      dreammmo: pm(),
      ghost: "projects: [other]\nhome: {{HOME}}\n",
    });
    const loaded = await s.load();
    const compiled = compileFactory(loaded.factory!, {
      projectIdForPath: (real) => (real === s.dream ? "prj_dream" : null),
    }).compiled!;
    const dream = compiled.pms.find((entry) => entry.id === "dreammmo")!;
    expect(dream).toMatchObject({
      name: "PM dreammmo",
      active: true,
      projects: [{ id: "dreammmo", projectId: "prj_dream", path: s.dream }],
    });
    // `other` has no Paseo project: the PM stays inactive and owns nothing.
    const ghost = compiled.pms.find((entry) => entry.id === "ghost")!;
    expect(ghost.active).toBe(false);
    expect(new ScopeMap(compiled.pms).ownerOf("prj_dream")?.id).toBe(
      "dreammmo",
    );
  });
});

// ---- the board -------------------------------------------------------------------------------

const PROJECTS = [
  { id: "p", name: "Paseo", directory: "/fixture/paseo", isGit: true },
  { id: "d", name: "DreamMMO", directory: "/fixture/dream", isGit: true },
];

function scopeDef(home: string, overrides: Partial<ScopeDef> = {}): ScopeDef {
  return {
    id: "dreammmo",
    name: "PM DreamMMO",
    enabled: true,
    active: true,
    problems: [],
    projects: [{ id: "dreammmo", projectId: "d", path: "/fixture/dream" }],
    home,
    shared: null,
    cwd: home,
    model: null,
    ...overrides,
  };
}

async function board(
  options: {
    scopes?: ScopeDef[];
    wakeDelayMs?: number;
    chatSettings?: Record<string, unknown>;
  } = {},
) {
  const setup = fixture({
    defaultOrchestratorSeeded: true,
    ...(options.chatSettings
      ? {
          assistant: assistantDataSchema.parse({
            settings: { chat: options.chatSettings },
          }),
        }
      : {}),
  });
  setup.inventory.projects.push(...PROJECTS);
  const scopes = options.scopes ?? [];
  let clock = setup.now();
  const advance = (ms: number) => (clock += ms);
  const wb = new Workboard(setup.host, setup.store, () => clock, 60000, {
    chatDirectory: path.join(tmp(), "chat"),
    scopes: () => scopes,
    wakeDelayMs: options.wakeDelayMs ?? 5,
    compactSettleMs: 5,
  });
  await wb.start();
  const history = {
    list: vi.fn(async () => ({ events: [], nextCursor: null })),
  };
  const make = (scope: string | null) => {
    const tools = chatTools(() => wb, history as any, scope);
    return {
      tools,
      names: tools.map((tool) => tool.name),
      run: (name: string, input: Record<string, unknown> = {}) =>
        tools.find((tool) => tool.name === name)!.execute(input),
    };
  };
  const task = async (title: string, projectId: string) => {
    await wb.mutate({ action: "create", title, description: "x", projectId });
    return wb.snapshot().cards.find((card) => card.title === title)!;
  };
  const needsYou = async (taskId: string) => {
    await setup.store.update((data) => {
      data.assistant.deliveries[taskId] = deliverySchema.parse({
        stage: "needs-you",
        action: "review",
        attempt: 1,
        reason: "review",
        startedAt: "2026-09-23T00:00:00Z",
        updatedAt: "2026-09-23T00:00:00Z",
      });
    });
  };
  return {
    ...setup,
    advance,
    wb,
    scopes,
    make,
    task,
    needsYou,
    global: make(null),
    scoped: make("dreammmo"),
  };
}

describe("tools by scope", () => {
  it("a scoped chat lacks the global-only tools; the global chat keeps them", async () => {
    const b = await board({ scopes: [scopeDef(tmp())] });
    try {
      for (const name of [
        "board_set_default_action",
        "board_reload_plugin",
        "board_ack",
      ])
        expect(b.scoped.names).not.toContain(name);
      expect(b.global.names).toContain("board_set_default_action");
      expect(b.global.names).toContain("board_reload_plugin");
      expect(b.scoped.names).toContain("pm_card_create");
    } finally {
      b.wb.dispose();
    }
  });

  it("lists and overviews only the scope's project; the global chat lists the rest", async () => {
    const b = await board({ scopes: [scopeDef(tmp())] });
    try {
      const mine = await b.task("Dream quest", "d");
      const theirs = await b.task("Paseo fix", "p");
      await b.needsYou(mine.id);
      await b.needsYou(theirs.id);

      const scopedList = (await b.scoped.run("board_list_tasks")).text!;
      expect(scopedList).toContain("Dream quest");
      expect(scopedList).not.toContain("Paseo fix");
      const globalList = (await b.global.run("board_list_tasks")).text!;
      expect(globalList).toContain("Paseo fix");
      expect(globalList).not.toContain("Dream quest");

      const scopedOverview = (await b.scoped.run("board_overview")).text!;
      expect(scopedOverview).toContain("DreamMMO");
      expect(scopedOverview).not.toContain("Paseo |");
      expect(scopedOverview).toContain(mine.id);
      expect(scopedOverview).not.toContain(theirs.id);
      const globalOverview = (await b.global.run("board_overview")).text!;
      expect(globalOverview).toContain(theirs.id);
      expect(globalOverview).not.toContain(mine.id);
    } finally {
      b.wb.dispose();
    }
  });

  it("refuses a task of another PM, in both directions", async () => {
    const b = await board({ scopes: [scopeDef(tmp())] });
    try {
      const mine = await b.task("Dream quest", "d");
      const theirs = await b.task("Paseo fix", "p");
      const refused = await b.global.run("board_get_task", {
        taskId: mine.id,
      });
      expect(refused.isError).toBe(true);
      expect(refused.text).toBe(
        `Error: Task #${mine.number} belongs to PM DreamMMO`,
      );
      const back = await b.scoped.run("board_task_action", {
        taskId: `#${theirs.number}`,
        type: "dismiss",
      });
      expect(back.text).toBe(
        `Error: Task #${theirs.number} belongs to the global Project Manager`,
      );
      expect(
        (await b.scoped.run("board_get_task", { taskId: mine.id })).isError,
      ).toBeUndefined();
      // The board tools that take a task all go through the same check.
      const report = boardReportTool(
        () => b.wb,
        { append: vi.fn() } as any,
        { ack: vi.fn(), list: () => [] },
        "dreammmo",
      );
      expect(
        (
          await report.execute({
            taskId: theirs.id,
            kind: "note",
            summary: "x",
          })
        ).isError,
      ).toBe(true);
    } finally {
      b.wb.dispose();
    }
  });

  it("board_create_task defaults to the scope's project and refuses another", async () => {
    const b = await board({ scopes: [scopeDef(tmp())] });
    try {
      const created = await b.scoped.run("board_create_task", { title: "New" });
      expect(created.isError).toBeUndefined();
      expect(created.text).toContain("project: DreamMMO");
      const refused = await b.scoped.run("board_create_task", {
        title: "Bad",
        projectId: "p",
      });
      expect(refused.isError).toBe(true);
      expect(refused.text).toContain("belongs to the global Project Manager");
      // The global PM may not create in a scoped project either.
      const global = await b.global.run("board_create_task", {
        title: "Bad",
        projectId: "d",
      });
      expect(global.text).toContain("belongs to PM DreamMMO");
      const policy = await b.scoped.run("board_set_project_policy", {
        project: "p",
        action: "review",
      });
      expect(policy.isError).toBe(true);
    } finally {
      b.wb.dispose();
    }
  });

  it("no scopes: the global chat sees every task, as before", async () => {
    const b = await board();
    try {
      const mine = await b.task("Dream quest", "d");
      expect((await b.global.run("board_list_tasks")).text).toContain(
        "Dream quest",
      );
      expect(
        (await b.global.run("board_get_task", { taskId: mine.id })).isError,
      ).toBeUndefined();
      expect(b.wb.scopesList()).toEqual({ scopes: [] });
    } finally {
      b.wb.dispose();
    }
  });
});

describe("PM cards by scope", () => {
  it("a scoped chat stamps its scope; the chats read only their own cards", async () => {
    const b = await board({ scopes: [scopeDef(tmp())] });
    try {
      const created = await b.scoped.run("pm_card_create", {
        kind: "notice",
        title: "Dream note",
      });
      expect(created.isError).toBeUndefined();
      await b.global.run("pm_card_create", {
        kind: "notice",
        title: "Global note",
      });
      const cards = b.wb.pmCards();
      expect(cards.find((c) => c.title === "Dream note")?.scope).toBe(
        "dreammmo",
      );
      expect(cards.find((c) => c.title === "Global note")).not.toHaveProperty(
        "scope",
      );

      expect(b.wb.pmCardsOfScope().map((c) => c.title)).toEqual([
        "Global note",
      ]);
      expect(b.wb.pmCardsOfScope("dreammmo").map((c) => c.title)).toEqual([
        "Dream note",
      ]);
      expect(b.wb.pmCardsOfScope("*")).toHaveLength(2);
      expect(pmCardsOfScope(cards, undefined)).toHaveLength(1);

      const dream = cards.find((c) => c.title === "Dream note")!;
      const global = cards.find((c) => c.title === "Global note")!;
      expect(
        (await b.global.run("pm_card_archive", { id: dream.id })).text,
      ).toBe(`Error: PM card ${dream.id} belongs to PM DreamMMO`);
      expect(
        (await b.scoped.run("pm_card_archive", { id: global.id })).text,
      ).toContain("belongs to the global Project Manager");
      expect(
        (await b.scoped.run("pm_card_archive", { id: dream.id })).isError,
      ).toBeUndefined();

      const overview = (await b.scoped.run("board_overview")).text!;
      expect(overview).toContain("archived 1");
      expect((await b.global.run("board_overview")).text).toContain(
        "archived 0",
      );
    } finally {
      b.wb.dispose();
    }
  });

  it("a card the board makes for a scoped project's task belongs to that scope", async () => {
    const b = await board({ scopes: [scopeDef(tmp())] });
    try {
      const mine = await b.task("Dream quest", "d");
      const theirs = await b.task("Paseo fix", "p");
      const card = await b.wb.pmCardCreate({
        kind: "notice",
        title: "Auto",
        links: { taskIds: [mine.id], reportIds: [], packageIds: [] },
      });
      expect(card.scope).toBe("dreammmo");
      const plain = await b.wb.pmCardCreate({
        kind: "notice",
        title: "Plain",
        links: { taskIds: [theirs.id], reportIds: [], packageIds: [] },
      });
      expect(plain.scope).toBeUndefined();
    } finally {
      b.wb.dispose();
    }
  });

  it("a user's answer on a scoped card messages that scope's chat", async () => {
    const b = await board({ scopes: [scopeDef(tmp())] });
    try {
      const card = await b.wb.pmCardCreate(
        {
          kind: "proposal",
          title: "Pick",
          question: "Which?",
          options: [
            { id: "a", label: "A", gains: null, costs: null },
            { id: "b", label: "B", gains: null, costs: null },
          ],
          scope: "dreammmo",
        },
        "board",
      );
      const send = vi.fn(async (_text: string, _scope?: string) => "id");
      await decidePmCardOnBoard(b.wb, send, { cardId: card.id, optionId: "a" });
      expect(send).toHaveBeenCalledWith(
        expect.stringContaining(`no card ${card.id}`),
        "dreammmo",
      );
      expect(await b.wb.sendToScope("dreammmo", "hello")).toBeTruthy();
      const chat = b.store.current.assistant.scopedChats.dreammmo!.chatAgentId!;
      expect(b.host.sendAgent).toHaveBeenCalledWith(chat, "hello");
    } finally {
      b.wb.dispose();
    }
  });
});

describe("chat.open with a scope", () => {
  it("creates the chat from the scope's files, labeled and hidden, and reuses it", async () => {
    const home = tmp();
    const shared = tmp();
    writeFileSync(
      path.join(home, "pm.md"),
      "---\nname: ignored\n---\nDreamMMO house rules.\n",
    );
    writeFileSync(path.join(shared, "pm-role.md"), "Shared role text.\n");
    const cwd = tmp();
    const b = await board({
      scopes: [scopeDef(home, { shared, cwd, thinking: "low" })],
    });
    try {
      const first = await b.wb.openChat(false, false, "dreammmo");
      expect(first.created).toBe(true);
      const [startCwd, start] = (b.host.startAgentIn as any).mock.calls[0];
      expect(startCwd).toBe(cwd);
      expect(start).toMatchObject({
        provider: "claude/claude-opus-5-5",
        thinkingOptionId: "low",
        title: "PM DreamMMO",
        prompt: SCOPED_CHAT_INSTRUCTIONS,
        labels: {
          [CHAT_LABEL]: "true",
          [PM_SCOPE_LABEL]: "dreammmo",
          [BOARD_AGENT_LABEL]: "true",
        },
        unattended: true,
      });
      expect(start.providerOptions.plugins).toEqual([
        { type: "local", path: shared },
        { type: "local", path: home },
      ]);
      expect(start.providerOptions.settings).toEqual({
        autoMemoryDirectory: path.join(home, "memory"),
      });
      expect(start.providerOptions).not.toHaveProperty("skills");
      expect(existsSync(path.join(home, "memory"))).toBe(true);
      expect(
        JSON.parse(
          readFileSync(
            path.join(home, ".claude-plugin", "plugin.json"),
            "utf8",
          ),
        ),
      ).toEqual({ name: "pm-dreammmo" });
      expect(
        JSON.parse(
          readFileSync(
            path.join(shared, ".claude-plugin", "plugin.json"),
            "utf8",
          ),
        ),
      ).toEqual({ name: "pm-shared" });
      expect(start.systemPrompt).toContain(
        "You are PM DreamMMO, the Project Manager of DreamMMO only.",
      );
      expect(start.systemPrompt).toContain("Shared role text.");
      expect(start.systemPrompt).toContain("DreamMMO house rules.");
      expect(start.systemPrompt).not.toContain("name: ignored");
      expect(start.systemPrompt).not.toContain("board_reload_plugin");
      expect(b.store.current.assistant.scopedChats.dreammmo).toMatchObject({
        chatAgentId: first.agentId,
        wakeTurn: null,
        compactRetryAt: null,
      });
      // The global chat is untouched.
      expect(b.store.current.assistant.chatAgentId).toBeNull();

      expect(await b.wb.openChat(false, false, "dreammmo")).toEqual({
        agentId: first.agentId,
        created: false,
      });
      expect(b.host.startAgentIn).toHaveBeenCalledTimes(1);
      const fresh = await b.wb.openChat(true, true, "dreammmo");
      expect(fresh.created).toBe(true);
      expect(b.host.archiveAgent).toHaveBeenCalledWith(first.agentId);
    } finally {
      b.wb.dispose();
    }
  });

  it("refuses an unknown, disabled or unresolved scope", async () => {
    const b = await board({
      scopes: [
        scopeDef(tmp(), {
          id: "off",
          enabled: false,
          active: false,
          problems: [],
        }),
      ],
    });
    try {
      await expect(b.wb.openChat(false, false, "nope")).rejects.toThrow(
        /No scoped Project Manager/,
      );
      await expect(b.wb.openChat(false, false, "off")).rejects.toThrow(
        /not active/,
      );
      expect(b.host.startAgentIn).not.toHaveBeenCalled();
    } finally {
      b.wb.dispose();
    }
  });

  it("scopes.list reports each scope, its chat and what waits", async () => {
    const b = await board({ scopes: [scopeDef(tmp())] });
    try {
      const mine = await b.task("Dream quest", "d");
      await b.needsYou(mine.id);
      await b.scoped.run("pm_card_create", {
        kind: "proposal",
        title: "Choose",
        question: "Which?",
        options: [{ id: "a", label: "A" }],
      });
      const { agentId } = await b.wb.openChat(false, false, "dreammmo");
      expect(b.wb.scopesList()).toEqual({
        scopes: [
          {
            id: "dreammmo",
            name: "PM DreamMMO",
            enabled: true,
            active: true,
            projects: [
              {
                id: "dreammmo",
                name: "DreamMMO",
                projectId: "d",
                path: "/fixture/dream",
              },
            ],
            chatAgentId: agentId,
            waitingForYou: 1,
            needsYou: 1,
          },
        ],
      });
    } finally {
      b.wb.dispose();
    }
  });
});

describe("wake on Needs you", () => {
  it("tells the scoped chat once with its tasks; the global wake leaves them out", async () => {
    const b = await board({ scopes: [scopeDef(tmp())] });
    try {
      const { agentId: scopedChat } = await b.wb.openChat(
        false,
        false,
        "dreammmo",
      );
      const { agentId: globalChat } = await b.wb.openChat(false);
      for (const id of [scopedChat, globalChat])
        b.inventory.agents.find((a) => a.id === id)!.activity = "idle";
      const mine = await b.task("Dream quest", "d");
      const theirs = await b.task("Paseo fix", "p");
      await b.needsYou(mine.id);
      await b.needsYou(theirs.id);
      await b.wb.refresh();

      const sentTo = (id: string) =>
        (b.host.sendAgent as any).mock.calls.filter(
          ([agent]: [string]) => agent === id,
        ) as [string, string][];
      await vi.waitFor(() => expect(sentTo(scopedChat)).toHaveLength(1));
      await vi.waitFor(() => expect(sentTo(globalChat)).toHaveLength(1));
      const scopedText = sentTo(scopedChat)[0]![1];
      expect(scopedText).toContain("[Board]");
      expect(scopedText).toContain(mine.id);
      expect(scopedText).not.toContain(theirs.id);
      const globalText = sentTo(globalChat)[0]![1];
      expect(globalText).toContain(theirs.id);
      expect(globalText).not.toContain(mine.id);

      await vi.waitFor(() =>
        expect(
          b.store.current.assistant.deliveries[mine.id]?.toldAt,
        ).toBeTruthy(),
      );
      // Told once: another pass sends nothing more.
      b.inventory.agents.find((a) => a.id === scopedChat)!.activity = "idle";
      await b.wb.refresh();
      await new Promise((resolve) => setTimeout(resolve, 40));
      expect(sentTo(scopedChat)).toHaveLength(1);
    } finally {
      b.wb.dispose();
    }
  });

  it("a busy scoped chat is not interrupted: the batch waits for it", async () => {
    const b = await board({ scopes: [scopeDef(tmp())] });
    try {
      const { agentId } = await b.wb.openChat(false, false, "dreammmo");
      // The fixture starts agents running.
      const mine = await b.task("Dream quest", "d");
      await b.needsYou(mine.id);
      await b.wb.refresh();
      await new Promise((resolve) => setTimeout(resolve, 40));
      const sent = () =>
        (b.host.sendAgent as any).mock.calls.filter(
          ([id]: [string]) => id === agentId,
        );
      expect(sent()).toHaveLength(0);
      b.inventory.agents.find((a) => a.id === agentId)!.activity = "idle";
      await vi.waitFor(() => expect(sent()).toHaveLength(1));
    } finally {
      b.wb.dispose();
    }
  });
});

describe("attaching the tools", () => {
  it("builds the tool set of the scope in the session's labels", () => {
    const sets = vi.fn((scope: string | null) => [
      { name: scope ?? "global" } as any,
    ]);
    const request = (labels: Record<string, string>) => ({
      purpose: "chat",
      labels,
    });
    const scoped = attachChatTools(
      request({ [CHAT_LABEL]: "true", [PM_SCOPE_LABEL]: "dreammmo" }),
      sets,
    );
    expect((scoped as any).tools.map((t: any) => t.name)).toEqual(["dreammmo"]);
    const global = attachChatTools(request({ [CHAT_LABEL]: "true" }), sets);
    expect((global as any).tools.map((t: any) => t.name)).toEqual(["global"]);
    expect(attachChatTools(request({}), sets)).toBeUndefined();
    expect(scopeOfLabels({ [PM_SCOPE_LABEL]: "x" })).toBe("x");
    expect(scopeOfLabels(undefined)).toBeNull();
  });
});

describe("prompts", () => {
  it("the global role is unchanged and the scoped one drops the Paseo-only parts", async () => {
    expect(ASSISTANT_ROLE).toContain("board_reload_plugin");
    expect(ASSISTANT_ROLE).toContain("board_set_default_action");
    expect(ASSISTANT_ROLE).toContain(
      "Ship what you merge in the paseo project",
    );
    expect(CHAT_INSTRUCTIONS).toContain("board_reload_plugin");
    for (const text of [SCOPED_ROLE_BODY, SCOPED_CHAT_INSTRUCTIONS]) {
      expect(text).not.toContain("board_reload_plugin");
      expect(text).not.toContain("board_set_default_action");
      expect(text).not.toContain("Ship what you merge");
      expect(text).not.toContain("kill-paseos-and-daemons");
      expect(text).not.toContain("restart the Paseo daemons");
      expect(text).not.toContain("board_ack");
    }
    expect(SCOPED_CHAT_INSTRUCTIONS).toContain("board_pipeline_ask.");
    const prompt = await scopedSystemPrompt(scopeDef(tmp()), ["DreamMMO"]);
    expect(prompt).toContain("```pwb");
    expect(prompt).toContain("pm_card_decide");
  });
});

// ---- one engine for every PM chat -------------------------------------------------------------

const LIMIT =
  "You've hit your 5-hour limit · resets 11:30pm (America/Sao_Paulo)";

/** A scoped chat with a task that needs the user, told by the wake. */
async function toldScopedChat(b: Awaited<ReturnType<typeof board>>) {
  const { agentId } = await b.wb.openChat(false, false, "dreammmo");
  b.inventory.agents.find((a) => a.id === agentId)!.activity = "idle";
  const mine = await b.task("Dream quest", "d");
  await b.needsYou(mine.id);
  await b.wb.refresh();
  await vi.waitFor(() =>
    expect(
      b.store.current.assistant.scopedChats.dreammmo?.wakeTurn,
    ).toBeTruthy(),
  );
  return { agentId, mine };
}

describe("usage limit on a scoped chat", () => {
  it("a wake answered with the limit is told again after the reset, and the global chat is untouched", async () => {
    const b = await board({ scopes: [scopeDef(tmp())] });
    try {
      const { agentId, mine } = await toldScopedChat(b);
      expect(
        b.store.current.assistant.scopedChats.dreammmo!.wakeTurn,
      ).toMatchObject({ agentId, taskIds: [mine.id] });
      b.inventory.agents.find((a) => a.id === agentId)!.activity = "idle";
      (b.host.lastReply as any).mockResolvedValue(LIMIT);
      b.advance(30_000);
      await b.wb.refresh();
      await vi.waitFor(() =>
        expect(
          b.store.current.assistant.deliveries[mine.id]?.toldAt,
        ).toBeNull(),
      );
      const slot = b.store.current.assistant.scopedChats.dreammmo!;
      expect(slot.wakeTurn).toBeNull();
      expect(slot.wakeAgentId).toBe(agentId);
      expect(Date.parse(slot.wakeAt!)).toBeGreaterThan(b.now());
      expect(b.store.current.assistant.wakeAt).toBeNull();
      // Held until the reset: nothing more reaches the chat.
      const sent = () =>
        (b.host.sendAgent as any).mock.calls.filter(
          ([id]: [string]) => id === agentId,
        ).length;
      const before = sent();
      await new Promise((resolve) => setTimeout(resolve, 40));
      expect(sent()).toBe(before);
    } finally {
      b.wb.dispose();
    }
  });

  it("reads Codex's notice: its reset time is the one it names", () => {
    const now = Date.parse("2026-09-23T00:00:00Z");
    const notice =
      "You\u2019ve hit your usage limit. Upgrade to Pro (https://chatgpt.com/explore/pro), visit https://chatgpt.com/codex/settings/usage to purchase more credits or try again at Sep 23rd, 2026 2:10 PM.";
    const local = new Date(2026, 8, 23, 14, 10).getTime() + 2 * 60_000;
    expect(usageLimitResumeAt(notice, now)).toBe(new Date(local).toISOString());
    const morning = notice.replace("2:10 PM", "11:03");
    expect(usageLimitResumeAt(morning, now)).toBe(
      new Date(
        new Date(2026, 8, 23, 11, 3).getTime() + 2 * 60_000,
      ).toISOString(),
    );
    expect(
      usageLimitResumeAt(
        "You've hit your usage limit. Try again in 2 hours 5 minutes.".replace(
          "Try",
          "try",
        ),
        now,
      ),
    ).toBe(new Date(now + (125 + 2) * 60_000).toISOString());
    // A reply that only quotes a notice is not one.
    expect(usageLimitResumeAt(`Task failed: ${notice}`, now)).toBeNull();
  });
});

describe("compaction of a scoped chat", () => {
  it("restarts it from the scope's files with its own rules, labels and stored id", async () => {
    const home = tmp();
    const cwd = tmp();
    const b = await board({ scopes: [scopeDef(home, { cwd })] });
    try {
      const { agentId: oldChat } = await b.wb.openChat(
        false,
        false,
        "dreammmo",
      );
      const chat = b.inventory.agents.find((a) => a.id === oldChat) as any;
      chat.activity = "idle";
      (b.host.askAgent as any).mockResolvedValue("- Open: ship Y");
      chat.contextUsedTokens = 190_000;
      b.wb.agentUpdated(oldChat);
      await vi.waitFor(() =>
        expect(
          b.store.current.assistant.scopedChats.dreammmo!.chatAgentId,
        ).not.toBe(oldChat),
      );
      const slot = b.store.current.assistant.scopedChats.dreammmo!;
      const [startCwd, start] = (b.host.startAgentIn as any).mock.calls.at(-1);
      expect(b.host.askAgent).toHaveBeenCalledWith(oldChat, COMPACT_QUESTION);
      expect(startCwd).toBe(cwd);
      expect(start.prompt.startsWith(SCOPED_CHAT_RULES)).toBe(true);
      expect(start.prompt).toContain("<inherited-context>\n- Open: ship Y");
      expect(start.prompt).not.toContain("board_reload_plugin");
      expect(start.labels).toEqual({
        [CHAT_LABEL]: "true",
        [PM_SCOPE_LABEL]: "dreammmo",
        [BOARD_AGENT_LABEL]: "true",
        [AGENT_REPLACES_LABEL]: oldChat,
      });
      expect(start.systemPrompt).toContain("You are PM DreamMMO");
      expect(slot.compact).toMatchObject({
        fromAgentId: oldChat,
        fromTokens: 190_000,
        bornTokens: null,
      });
      expect(slot.compact!.agentId).toBe(slot.chatAgentId);
      expect(b.host.archiveAgent).toHaveBeenCalledWith(oldChat);
      // The global chat is not touched.
      expect(b.store.current.assistant.chatAgentId).toBeNull();
      expect(b.store.current.assistant.compact).toBeNull();
    } finally {
      b.wb.dispose();
    }
  });

  it("a failed round holds that scope's next try, not the global one's", async () => {
    const b = await board({ scopes: [scopeDef(tmp())] });
    try {
      const { agentId } = await b.wb.openChat(false, false, "dreammmo");
      const chat = b.inventory.agents.find((a) => a.id === agentId) as any;
      chat.activity = "idle";
      chat.contextUsedTokens = 190_000;
      (b.host.askAgent as any).mockResolvedValue("- Open");
      vi.mocked(b.host.startAgentIn).mockRejectedValueOnce(
        new Error("spawn failed"),
      );
      b.wb.agentUpdated(agentId);
      await vi.waitFor(() =>
        expect(
          b.store.current.assistant.scopedChats.dreammmo!.compactRetryAt,
        ).toBeTruthy(),
      );
      expect(b.store.current.assistant.compactRetryAt).toBeNull();
      expect(b.store.current.assistant.scopedChats.dreammmo!.chatAgentId).toBe(
        agentId,
      );
    } finally {
      b.wb.dispose();
    }
  });
});

describe("a user turn in a scoped chat", () => {
  it("steers that scope's Needs you list into the turn", async () => {
    const b = await board({ scopes: [scopeDef(tmp())], wakeDelayMs: 60_000 });
    try {
      const { agentId } = await b.wb.openChat(false, false, "dreammmo");
      const mine = await b.task("Dream quest", "d");
      const theirs = await b.task("Paseo fix", "p");
      await b.needsYou(mine.id);
      await b.needsYou(theirs.id);
      b.wb.chatTurnStarted(agentId);
      await vi.waitFor(() =>
        expect(b.host.steerAgent).toHaveBeenCalledTimes(1),
      );
      const [id, text] = (b.host.steerAgent as any).mock.calls[0];
      expect(id).toBe(agentId);
      expect(text).toContain("[Needs you]");
      expect(text).toContain(mine.id);
      expect(text).not.toContain(theirs.id);
      await vi.waitFor(() =>
        expect(
          b.store.current.assistant.deliveries[mine.id]?.toldAt,
        ).toBeTruthy(),
      );
      expect(
        b.store.current.assistant.deliveries[theirs.id]?.toldAt,
      ).toBeFalsy();
    } finally {
      b.wb.dispose();
    }
  });
});

describe("all-projects orchestrators", () => {
  async function ready() {
    const b = await board({ scopes: [scopeDef(tmp())] });
    await b.wb.mutate({
      action: "orchestrator-save",
      orchestrator: orchestratorConfigSchema.omit({ id: true }).parse({
        name: "Anyone",
        schedule: { kind: "manual" },
        batchSize: 5,
        maxConcurrent: 5,
      }),
    });
    const mine = await b.task("Dream quest", "d");
    const theirs = await b.task("Paseo fix", "p");
    for (const card of [mine, theirs])
      await b.wb.mutate({
        action: "stage",
        taskId: card.id,
        stage: "ready",
        expectedLabels: [],
      });
    const orchestrator = b.wb
      .snapshot()
      .orchestrators.find((o) => o.name === "Anyone")!;
    const started = () =>
      b.wb
        .snapshot()
        .cards.filter((c) => c.workspaceId)
        .map((c) => c.id)
        .sort();
    return { b, mine, theirs, orchestrator, started };
  }

  it("a scoped chat's run starts only its project's tasks", async () => {
    const { b, mine, theirs, orchestrator, started } = await ready();
    try {
      expect(started()).toEqual([]);
      const result = await b.scoped.run("board_run_orchestrator", {
        orchestratorId: orchestrator.id,
      });
      expect(result.isError).toBeUndefined();
      await vi.waitFor(() => expect(started()).toEqual([mine.id]));
      expect(started()).not.toContain(theirs.id);
    } finally {
      b.wb.dispose();
    }
  });

  it("the global chat's run leaves a scoped project's task alone", async () => {
    const { b, mine, theirs, orchestrator, started } = await ready();
    try {
      await b.global.run("board_run_orchestrator", {
        orchestratorId: orchestrator.id,
      });
      await vi.waitFor(() => expect(started()).toEqual([theirs.id]));
      expect(started()).not.toContain(mine.id);
    } finally {
      b.wb.dispose();
    }
  });

  it("the Run now button is unrestricted", async () => {
    const { b, mine, theirs, orchestrator, started } = await ready();
    try {
      await b.wb.mutate({ action: "orchestrator-run", id: orchestrator.id });
      await vi.waitFor(() =>
        expect(started()).toEqual([mine.id, theirs.id].sort()),
      );
    } finally {
      b.wb.dispose();
    }
  });
});

describe("scoped chats on other providers", () => {
  const writeSkill = (root: string, name: string, description: string) => {
    mkdirSync(path.join(root, "skills", name), { recursive: true });
    writeFileSync(
      path.join(root, "skills", name, "SKILL.md"),
      `---\nname: ${name}\ndescription: ${description}\n---\nBody.\n`,
    );
  };

  it("Codex gets Skills and Memory sections, no plugins, and its own provider and thinking", async () => {
    const home = tmp();
    const shared = tmp();
    writeSkill(shared, "qa-rules", "How QA signs a build off.");
    writeSkill(home, "dream-art", "Dream art direction.");
    const b = await board({
      scopes: [
        scopeDef(home, { shared, model: "codex/gpt-5.5", thinking: "xhigh" }),
      ],
    });
    try {
      await b.wb.openChat(false, false, "dreammmo");
      const [, start] = (b.host.startAgentIn as any).mock.calls[0];
      expect(start.provider).toBe("codex/gpt-5.5");
      expect(start.thinkingOptionId).toBe("xhigh");
      expect(start).not.toHaveProperty("providerOptions");
      const prompt = start.systemPrompt as string;
      expect(prompt).toContain("## Skills");
      expect(prompt).toContain(
        `- qa-rules: How QA signs a build off. (${path.join(shared, "skills", "qa-rules", "SKILL.md")})`,
      );
      expect(prompt).toContain(
        `- dream-art: Dream art direction. (${path.join(home, "skills", "dream-art", "SKILL.md")})`,
      );
      expect(prompt).toContain("## Memory");
      expect(prompt).toContain(path.join(home, "memory", "MEMORY.md"));
      expect(prompt).toContain("one file per fact");
      expect(existsSync(path.join(home, "memory"))).toBe(true);
    } finally {
      b.wb.dispose();
    }
  });

  it("Claude keeps plugins and memory as options, with no duplicate sections", async () => {
    const home = tmp();
    writeSkill(home, "dream-art", "Dream art direction.");
    const b = await board({ scopes: [scopeDef(home)] });
    try {
      await b.wb.openChat(false, false, "dreammmo");
      const [, start] = (b.host.startAgentIn as any).mock.calls[0];
      expect(start.providerOptions.plugins).toHaveLength(1);
      expect(start.systemPrompt).not.toContain("## Skills");
      expect(start.systemPrompt).not.toContain("## Memory");
    } finally {
      b.wb.dispose();
    }
  });

  it("without a model of its own a scope uses the global chat's provider and thinking", async () => {
    const b = await board({
      scopes: [scopeDef(tmp())],
      chatSettings: { provider: "codex/gpt-5.5", thinkingOptionId: "medium" },
    });
    try {
      await b.wb.openChat(false, false, "dreammmo");
      const [, start] = (b.host.startAgentIn as any).mock.calls[0];
      expect(start.provider).toBe("codex/gpt-5.5");
      expect(start.thinkingOptionId).toBe("medium");
      expect(start.systemPrompt).toContain("## Memory");
    } finally {
      b.wb.dispose();
    }
  });
});
