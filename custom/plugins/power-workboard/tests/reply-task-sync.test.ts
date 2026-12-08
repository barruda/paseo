// CUSTOM(pm-chat-task-sync): a chat reply's `seu` line follows the board tasks it cites: amber
// while one waits in Needs you, neutral or green once none does.
import { describe, expect, it } from "vitest";
import { fixture } from "./fixtures";
import { assistantTaskStatesRpc } from "../shared/assistant-rpc";
import type { Delivery } from "../shared/assistant";
import { splitReply } from "../shared/reply-protocol";
import {
  citeTaskIds,
  citedTaskKey,
} from "../client/assistant/task-states-query";
import {
  buildReplyTaskStates,
  createdColumnLabel,
  createdTaskIds,
  findTaskByRef,
  replyCreatedView,
  replyTaskLabel,
  replyTaskPhase,
  replyTaskView,
  TASK_STATES_MAX,
  type ReplyTaskState,
} from "../shared/reply-task-sync";

const ID_A = "10b1b0d7-1111-4222-8333-444455556666";
const ID_B = "2c3d4e5f-aaaa-4bbb-8ccc-dddddddddddd";
const ID_C = "3f00aa11-0000-4000-8000-000000000000";

const rawTask = (id: string, number: number, over = {}) => ({
  id,
  number,
  workspaceId: null,
  title: `Task ${number}`,
  description: "",
  projectId: "p",
  projectName: "Project",
  createdAt: "2026-11-20T10:00:00.000Z",
  updatedAt: "2026-11-20T10:00:00.000Z",
  draftStage: "review",
  lastStage: "review",
  lastConversationAt: null,
  conversationStatus: "none",
  issue: null,
  archived: null,
  binding: null,
  ...over,
});

const delivery = (stage: Delivery["stage"], updatedAt: string): Delivery => ({
  stage,
  action: "notify",
  observe: false,
  attempt: 1,
  report: null,
  reason: stage === "needs-you" ? "notify" : null,
  detail: null,
  verifyOutput: null,
  fixesUsed: 0,
  conflictFixes: 0,
  dirtyRetries: 0,
  startedAt: "2026-11-20T10:00:00.000Z",
  updatedAt,
});

const state = (over: Partial<ReplyTaskState> = {}): ReplyTaskState => ({
  ref: "10b1b0d7",
  id: ID_A,
  number: 138,
  columnId: "review",
  column: "Ready to review",
  phase: "needs-you",
  needsYou: true,
  changedAt: "2026-11-20T11:00:00.000Z",
  ...over,
});

const yoursIds = (body: string) =>
  splitReply("```pwb\n" + body + "\n```")!.reply.yours!.taskIds;

describe("replyTaskPhase", () => {
  it("waits for the user only while the delivery is in Needs you", () => {
    expect(
      replyTaskPhase({
        archived: false,
        kind: "review",
        delivery: { stage: "needs-you" },
        run: { status: "finished" },
      }),
    ).toBe("needs-you");
    expect(
      replyTaskPhase({
        archived: false,
        kind: "review",
        delivery: { stage: "dismissed" },
        run: { status: "finished" },
      }),
    ).toBe("other");
    expect(
      replyTaskPhase({
        archived: false,
        kind: "review",
        delivery: undefined,
        run: undefined,
      }),
    ).toBe("other");
  });

  it("Done, Canceled and archived win over a stale Needs you", () => {
    const stale = { stage: "needs-you" } as const;
    expect(
      replyTaskPhase({
        archived: false,
        kind: "done",
        delivery: stale,
        run: undefined,
      }),
    ).toBe("done");
    expect(
      replyTaskPhase({
        archived: false,
        kind: "canceled",
        delivery: stale,
        run: undefined,
      }),
    ).toBe("canceled");
    expect(
      replyTaskPhase({
        archived: true,
        kind: "review",
        delivery: stale,
        run: undefined,
      }),
    ).toBe("archived");
  });

  it("a task back with its agent, or in delivery, is running", () => {
    for (const status of ["starting", "running", "queued", "waiting"] as const)
      expect(
        replyTaskPhase({
          archived: false,
          kind: "in-progress",
          delivery: { stage: "needs-you" },
          run: { status },
        }),
      ).toBe("running");
    expect(
      replyTaskPhase({
        archived: false,
        kind: "review",
        delivery: { stage: "merging" },
        run: { status: "finished" },
      }),
    ).toBe("running");
  });
});

describe("findTaskByRef", () => {
  const tasks = [{ id: ID_A }, { id: ID_B }];
  it("finds a task by its whole id or its first 8 characters", () => {
    expect(findTaskByRef(tasks, ID_B.toUpperCase())?.id).toBe(ID_B);
    expect(findTaskByRef(tasks, "10b1b0d7")?.id).toBe(ID_A);
    expect(findTaskByRef(tasks, "ffffffff")).toBeUndefined();
  });
});

describe("replyTaskView", () => {
  it("draws as before with no ids, before the answer, or when no cited task exists", () => {
    expect(replyTaskView([], [state()])).toEqual({ state: "none" });
    expect(replyTaskView(["10b1b0d7"], undefined)).toEqual({ state: "none" });
    expect(replyTaskView(["ffffffff"], [state()])).toEqual({ state: "none" });
  });

  it("stays pending while a cited task is in Needs you", () => {
    const view = replyTaskView(
      ["10b1b0d7", "2c3d4e5f"],
      [
        state(),
        state({ ref: "2c3d4e5f", id: ID_B, phase: "done", needsYou: false }),
      ],
    );
    expect(view.state).toBe("pending");
  });

  it("turns green once every cited task is Done", () => {
    expect(
      replyTaskView(
        ["10b1b0d7"],
        [
          state({
            phase: "done",
            needsYou: false,
            columnId: "done",
            column: "Done",
          }),
        ],
      ),
    ).toEqual({
      state: "settled",
      tone: "success",
      tasks: [expect.objectContaining({ phase: "done" })],
      at: "2026-11-20T11:00:00.000Z",
    });
  });

  it("turns neutral once none waits but not all are Done, with the newest change", () => {
    const view = replyTaskView(
      ["10b1b0d7", "2c3d4e5f", "ffffffff"],
      [
        state({ phase: "done", needsYou: false }),
        state({
          ref: "2c3d4e5f",
          id: ID_B,
          number: 140,
          phase: "running",
          needsYou: false,
          changedAt: "2026-11-20T12:30:00.000Z",
        }),
      ],
    );
    expect(view).toMatchObject({
      state: "settled",
      tone: "muted",
      at: "2026-11-20T12:30:00.000Z",
    });
    expect(view.state === "settled" && view.tasks.length).toBe(2);
  });

  it("reads the ids the protocol parses off the seu line", () => {
    expect(yoursIds("seu: testar #138 [10B1B0D7]")).toEqual(["10b1b0d7"]);
    expect(
      replyTaskView(yoursIds("seu: testar #138 [10B1B0D7]"), [state()]).state,
    ).toBe("pending");
  });
});

describe("replyTaskLabel", () => {
  const labels = { taskRunning: "em andamento", archived: "arquivado" };
  it("names the column, or the running and archived states", () => {
    expect(
      replyTaskLabel(
        state({ phase: "done", needsYou: false, column: "Done" }),
        labels,
      ),
    ).toBe("#138 Done");
    expect(
      replyTaskLabel(state({ phase: "running", needsYou: false }), labels),
    ).toBe("#138 em andamento");
    expect(
      replyTaskLabel(
        state({ phase: "archived", needsYou: false, number: 0 }),
        labels,
      ),
    ).toBe("10b1b0d7 arquivado");
  });
});

describe("workboard.assistant.tasks.state", () => {
  it("validates its input: task refs only, bounded", () => {
    const input = assistantTaskStatesRpc.input;
    expect(input.safeParse({ ids: ["10b1b0d7", ID_A] }).success).toBe(true);
    expect(input.safeParse({ ids: ["pm-abc12345"] }).success).toBe(false);
    expect(
      input.safeParse({ ids: Array.from({ length: 201 }, () => "10b1b0d7") })
        .success,
    ).toBe(false);
  });

  it("answers each cited task's column, Needs you and last change from the board", async () => {
    const setup = fixture({
      tasks: [
        rawTask(ID_A, 138),
        rawTask(ID_B, 140, { draftStage: "done" }),
        rawTask(ID_C, 141, { draftStage: "in-progress" }),
      ],
    } as never);
    await setup.store.load();
    try {
      await setup.store.update((data) => {
        data.assistant.deliveries[ID_A] = delivery(
          "needs-you",
          "2026-11-20T11:00:00.000Z",
        );
        data.assistant.deliveries[ID_B] = delivery(
          "needs-you",
          "2026-11-20T09:00:00.000Z",
        );
        data.orchestrations[ID_C] = {
          status: "running",
          workspaceId: null,
          agentId: "agent-c",
          startedAt: "2026-11-20T12:00:00.000Z",
        } as never;
      });
      const answer = assistantTaskStatesRpc.output.parse({
        tasks: setup.board.replyTaskStates([
          "10b1b0d7",
          ID_B,
          "3f00aa11",
          "ffffffff",
        ]),
      });
      expect(answer.tasks).toEqual([
        {
          ref: "10b1b0d7",
          id: ID_A,
          number: 138,
          columnId: "review",
          column: "Ready to review",
          phase: "needs-you",
          needsYou: true,
          changedAt: "2026-11-20T11:00:00.000Z",
          project: { id: "p", name: "Project", accent: null },
          createdColumn: null,
        },
        {
          ref: ID_B,
          id: ID_B,
          number: 140,
          columnId: "done",
          column: "Done",
          phase: "done",
          needsYou: false,
          changedAt: "2026-11-20T10:00:00.000Z",
          project: { id: "p", name: "Project", accent: null },
          createdColumn: null,
        },
        {
          ref: "3f00aa11",
          id: ID_C,
          number: 141,
          columnId: "in-progress",
          column: "In progress",
          phase: "running",
          needsYou: false,
          changedAt: "2026-11-20T12:00:00.000Z",
          project: { id: "p", name: "Project", accent: null },
          createdColumn: null,
        },
      ]);

      // The user dismisses #138 from Needs you: the seu leaves amber.
      await setup.store.update((data) => {
        data.assistant.deliveries[ID_A].stage = "dismissed";
      });
      const [after] = setup.board.replyTaskStates(["10b1b0d7"]);
      expect(after).toMatchObject({ phase: "other", needsYou: false });
      expect(replyTaskView(["10b1b0d7"], [after])).toMatchObject({
        state: "settled",
        tone: "muted",
      });
    } finally {
      setup.board.dispose();
    }
  });

  it("builds the states without a board, from the stage the caller resolves", () => {
    const states = buildReplyTaskStates(["10B1B0D7", "10b1b0d7"], {
      tasks: [rawTask(ID_A, 138) as never],
      deliveries: {},
      orchestrations: {},
      groups: [
        { id: "review", kind: "review", name: null, label: "pwb:review" },
      ],
      stageOf: () => "review",
    });
    expect(states).toHaveLength(1);
    expect(states[0]).toMatchObject({
      ref: "10b1b0d7",
      column: "pwb:review",
      phase: "other",
    });
  });
});

describe("the chat's shared task query", () => {
  it("asks once per host for the union of the ids the replies on screen cite", () => {
    const first = citeTaskIds("host-1", ["2c3d4e5f", "10b1b0d7"]);
    const second = citeTaskIds("host-1", ["10b1b0d7"]);
    const other = citeTaskIds("host-2", ["3f00aa11"]);
    expect(citedTaskKey("host-1")).toBe("10b1b0d7,2c3d4e5f");
    expect(citedTaskKey("host-2")).toBe("3f00aa11");
    first();
    expect(citedTaskKey("host-1")).toBe("10b1b0d7");
    second();
    other();
    expect(citedTaskKey("host-1")).toBe("");
    expect(citedTaskKey("host-2")).toBe("");
  });

  // CUSTOM(pm-reply-created): `criei` ids never push a `seu` id out of the 200-id cap.
  it("keeps the `seu` ids within the cap when `criei` ids fill it", () => {
    const hex = (n: number) => n.toString(16).padStart(8, "0");
    const created = Array.from({ length: TASK_STATES_MAX }, (_, n) => hex(n));
    const yours = ["ffffff01", "ffffff02"];
    const dropCreated = citeTaskIds("host-cap", created, "created");
    const dropYours = citeTaskIds("host-cap", yours);
    const key = citedTaskKey("host-cap").split(",");
    expect(key).toHaveLength(TASK_STATES_MAX);
    expect(key).toEqual(expect.arrayContaining(yours));
    expect(key).toEqual([...key].sort());
    // An id cited by both kinds counts as a `seu` id, and leaves only when both go.
    const both = citeTaskIds("host-cap", [hex(5)]);
    dropYours();
    expect(citedTaskKey("host-cap").split(",")).toContain(hex(5));
    both();
    expect(citedTaskKey("host-cap").split(",")).not.toContain("ffffff01");
    dropCreated();
    expect(citedTaskKey("host-cap")).toBe("");
  });
});

// CUSTOM(pm-reply-created): a `criei` line shows the task's project icon and creation column.
describe("the `criei` line's project and column", () => {
  const groups = [
    {
      id: "backlog",
      kind: "todo" as const,
      name: "Backlog",
      label: "pwb:backlog",
    },
    {
      id: "ready",
      kind: "ready" as const,
      name: "Ready to start",
      label: "pwb:ready",
    },
    { id: "review", kind: "review" as const, name: null, label: "pwb:review" },
  ];
  const build = (task: object) =>
    buildReplyTaskStates(["10b1b0d7"], {
      tasks: [task as never],
      deliveries: {},
      orchestrations: {},
      groups,
      stageOf: () => "review",
      projects: [
        {
          id: "p",
          name: "paseo",
          accent: { light: "#111111", dark: "#eeeeee" },
          letterFill: "#123456",
        },
      ],
    });

  it("answers the task's project and the column it was created in", () => {
    const [state] = build(rawTask(ID_A, 186, { createdStage: "ready" }));
    expect(state.project).toEqual({
      id: "p",
      name: "paseo",
      accent: { light: "#111111", dark: "#eeeeee" },
      letterFill: "#123456",
    });
    expect(state.createdColumn).toEqual({
      id: "ready",
      kind: "ready",
      name: "Ready to start",
    });
    expect(assistantTaskStatesRpc.output.parse({ tasks: [state] })).toEqual({
      tasks: [state],
    });
  });

  it("has no column for a task created before the board recorded it, or in a removed column", () => {
    expect(build(rawTask(ID_A, 1)).at(0)?.createdColumn).toBeNull();
    expect(
      build(rawTask(ID_A, 1, { createdStage: "gone" })).at(0)?.createdColumn,
    ).toBeNull();
  });

  it("falls back to the workspace's project, as the board does", () => {
    const [state] = buildReplyTaskStates(["10b1b0d7"], {
      tasks: [
        rawTask(ID_A, 1, { projectId: null, workspaceId: "w1" }) as never,
      ],
      deliveries: {},
      orchestrations: {},
      groups,
      stageOf: () => "review",
      projectOf: (task) => (task.workspaceId === "w1" ? "p" : null),
      projects: [{ id: "p", name: "paseo" }],
    });
    expect(state.project).toEqual({ id: "p", name: "paseo", accent: null });
  });

  it("keeps the task's project name when the host no longer lists the project", () => {
    const [state] = build(
      rawTask(ID_A, 1, { projectId: "other", projectName: "Old" }),
    );
    expect(state.project).toEqual({ id: "other", name: "Old", accent: null });
    expect(
      build(rawTask(ID_A, 1, { projectId: null })).at(0)?.project,
    ).toBeNull();
  });

  it("names the draft columns Backlog and Ready, others by their name", () => {
    expect(createdColumnLabel({ kind: "todo", name: "Caixa" })).toBe("Backlog");
    expect(createdColumnLabel({ kind: "ready", name: "Ready to start" })).toBe(
      "Ready",
    );
    expect(createdColumnLabel({ kind: "scheduled", name: "Noite" })).toBe(
      "Noite",
    );
  });

  it("reads only `criei` lines with a task the board knows", () => {
    const done = splitReply(
      "```pwb\nfeito: criei Melhorias [10b1b0d7]\nfeito: movi Outra [2c3d4e5f]\nfeito: criei Sem id\n```",
    )!.reply.done;
    expect(createdTaskIds(done)).toEqual(["10b1b0d7"]);
    const known = state({
      project: { id: "p", name: "paseo", accent: null },
      createdColumn: { id: "backlog", kind: "todo", name: "Backlog" },
    });
    expect(replyCreatedView(done[0], [known])).toEqual({
      project: { id: "p", name: "paseo", accent: null },
      column: "Backlog",
    });
    expect(replyCreatedView(done[1], [known])).toBeNull();
    expect(replyCreatedView(done[2], [known])).toBeNull();
    expect(replyCreatedView(done[0], [])).toBeNull();
    expect(replyCreatedView(done[0], undefined)).toBeNull();
    // An older board answers without the new fields: the line draws as before.
    expect(replyCreatedView(done[0], [state()])).toBeNull();
  });
});
