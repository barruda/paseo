import { expect, it } from "vitest";
import { Workboard } from "../server/workboard";
import { orchestratorConfigSchema } from "../shared/model";
import { fixture } from "./fixtures";

// CUSTOM(recurring-tasks): a daily template creates a Ready to start task at each time, on a fake clock.

const project = {
  id: "p",
  name: "Project",
  directory: "/fixture",
  isGit: false,
};
/** 2026-11-17 is a Tuesday (local time). */
const at = (day: number, hours: number, minutes = 0) =>
  new Date(2026, 10, day, hours, minutes).getTime();

function setup(start = at(17, 11, 0)) {
  const base = fixture({ defaultOrchestratorSeeded: true });
  base.inventory.projects.push(project);
  let now = start;
  const board = new Workboard(base.host, base.store, () => now, 60_000);
  return {
    board,
    host: base.host,
    inventory: base.inventory,
    set: (time: number) => (now = time),
  };
}
const save = (board: Workboard, extra: Record<string, unknown> = {}) =>
  board.mutate({
    action: "recurring-save",
    title: "Say hello",
    description: "Reply hello",
    projectId: "p",
    days: [0, 1, 2, 3, 4, 5, 6],
    times: ["11:40"],
    ...extra,
  } as never);
const created = (board: Workboard) =>
  board.snapshot().cards.filter((card) => card.title === "Say hello");

it("fires once at the time, not before, and shows the next run", async () => {
  const { board, set } = setup();
  await board.refresh();
  await save(board);
  const [view] = board.snapshot().recurring;
  expect(new Date(view.nextRunAt!).getHours()).toBe(11);
  expect(new Date(view.nextRunAt!).getMinutes()).toBe(40);
  await board.refresh();
  expect(created(board)).toHaveLength(0);
  set(at(17, 11, 41));
  await board.refresh();
  await board.refresh();
  expect(created(board)).toHaveLength(1);
  expect(board.snapshot().recurring[0].runCount).toBe(1);
  expect(new Date(board.snapshot().recurring[0].nextRunAt!).getDate()).toBe(18);
});

it("does not fire while paused, and run now fires without moving the schedule", async () => {
  const { board, set } = setup();
  await board.refresh();
  await save(board);
  const id = board.snapshot().recurring[0].id;
  await board.mutate({ action: "recurring-enable", id, enabled: false });
  set(at(17, 11, 41));
  await board.refresh();
  expect(created(board)).toHaveLength(0);
  expect(board.snapshot().recurring[0].nextRunAt).toBeNull();
  await board.mutate({ action: "recurring-run", id });
  expect(created(board)).toHaveLength(1);
  await board.mutate({ action: "recurring-delete", id });
  expect(board.snapshot().recurring).toHaveLength(0);
});

it("skips a time missed by more than the grace", async () => {
  const { board, set } = setup();
  await board.refresh();
  await save(board);
  set(at(17, 14, 0));
  await board.refresh();
  expect(created(board)).toHaveLength(0);
});

it("hide-from-board starts a bare agent with the description alone and no task, then archives it", async () => {
  const { board, host, inventory, set } = setup();
  await board.refresh();
  await board.mutate({
    action: "orchestrator-save",
    orchestrator: orchestratorConfigSchema
      .omit({ id: true })
      .parse({ name: "Haiku", provider: "claude/claude-haiku-5-5" }),
  });
  const orchestratorId = board.snapshot().orchestrators[0].id;
  await save(board, {
    title: "Ping",
    description: "ping",
    orchestratorId,
    hideFromBoard: true,
    thinkingOptionId: "low",
  });
  set(at(17, 11, 41));
  await board.refresh();
  expect(board.snapshot().cards.filter((c) => c.title === "Ping")).toHaveLength(
    0,
  );
  const calls = (host.startAgentIn as unknown as { mock: { calls: any[] } })
    .mock.calls;
  expect(calls).toHaveLength(1);
  expect(calls[0][1].prompt).toBe("ping");
  expect(calls[0][1].systemPrompt).toBeUndefined();
  expect(calls[0][1].thinkingOptionId).toBe("low");
  expect(board.snapshot().recurring[0].openAgents).toHaveLength(1);
  expect(calls[0][1].labels).toMatchObject({ "paseo.recurring-run": "true" });
  // The newest run stays open even when it has finished, so its result can be read in Workers.
  inventory.agents[0].activity = "attention";
  set(at(17, 11, 42));
  await board.refresh();
  expect(board.snapshot().recurring[0].openAgents).toHaveLength(1);
  expect(inventory.agents[0].archivedAt).toBeNull();
  // A second run archives the first once it has finished.
  await board.mutate({
    action: "recurring-run",
    id: board.snapshot().recurring[0].id,
  });
  set(at(17, 11, 43));
  await board.refresh();
  expect(inventory.agents[0].archivedAt).not.toBeNull();
  expect(board.snapshot().recurring[0].openAgents).toHaveLength(1);
});

it("hide-from-board without an agent records the error and does not retry the spent time", async () => {
  const { board, host, set } = setup();
  await board.refresh();
  await save(board, { hideFromBoard: true });
  set(at(17, 11, 41));
  await board.refresh();
  await board.refresh();
  expect(board.snapshot().recurring[0].lastError).toMatch(/Choose an agent/);
  expect(host.startAgentIn).not.toHaveBeenCalled();
});

it("trims the Codex context for a hidden run only when the prompt toggle is off", async () => {
  const { board, host } = setup();
  await board.refresh();
  await board.mutate({
    action: "orchestrator-save",
    orchestrator: orchestratorConfigSchema
      .omit({ id: true })
      .parse({ name: "Luna", provider: "codex/gpt-6-luna" }),
  });
  const { id: orchestratorId } = board.snapshot().orchestrators[0];
  await save(board, {
    orchestratorId,
    hideFromBoard: true,
    thinkingOptionId: "low",
  });
  await save(board, {
    title: "Full",
    orchestratorId,
    hideFromBoard: true,
    includeAgentPrompt: true,
  });
  const [minimal, full] = board.snapshot().recurring;
  await board.mutate({ action: "recurring-run", id: minimal.id });
  await board.mutate({ action: "recurring-run", id: full.id });

  expect(host.startAgentIn).toHaveBeenNthCalledWith(
    1,
    project.directory,
    expect.objectContaining({
      provider: "codex/gpt-6-luna",
      prompt: "Reply hello",
      thinkingOptionId: "low",
      providerOptions: {
        web_search: "disabled",
        features: {
          image_generation: false,
          view_image: false,
          browser_use: false,
          computer_use: false,
          apps: false,
          plugins: false,
          goals: false,
          sleep_tool: false,
          tool_suggest: false,
          hooks: false,
        },
        skills: { include_instructions: false },
        include_environment_context: false,
        include_apps_instructions: false,
      },
    }),
  );
  expect(host.startAgentIn).toHaveBeenNthCalledWith(
    2,
    project.directory,
    expect.not.objectContaining({
      providerOptions: expect.objectContaining({ web_search: "disabled" }),
    }),
  );
});

it("a board task from a template is minimal unless the prompt toggle is on", async () => {
  const { board } = setup();
  await board.refresh();
  await save(board, { includeAgentPrompt: false });
  await save(board, { title: "Full", includeAgentPrompt: true });
  const [minimal, full] = board.snapshot().recurring;
  await board.mutate({ action: "recurring-run", id: minimal.id });
  await board.mutate({ action: "recurring-run", id: full.id });
  const cards = board.snapshot().cards;
  expect(cards.find((c) => c.title === "Say hello")!.minimalPrompt).toBe(true);
  expect(cards.find((c) => c.title === "Full")!.minimalPrompt).toBe(false);
});
