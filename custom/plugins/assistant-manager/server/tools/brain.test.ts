import { expect, it } from "vitest";
import type { PaseoApi } from "@getpaseo/client";
import { StopSwitch, type ToolDeps } from "../tooling";
import { brainTools } from "./brain";

const now = () => new Date(2026, 11, 26, 13, 5);
const TASKS = [
  { url: "u/1", Tarefa: "Ligar pro José", Feito: "__NO__", "date:Data:start": "2026-12-25" },
  { url: "u/2", Tarefa: "Comprar pão", Feito: "__NO__", "date:Data:start": "2026-12-28" },
  { url: "u/3", Tarefa: "Ideia do boss", Feito: "__NO__" },
];

function setup() {
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const log: Record<string, unknown>[] = [];
  const deps: ToolDeps = {
    exec: async () => "",
    confirm: async () => false,
    stop: new StopSwitch(),
    log: (entry) => void log.push(entry),
  };
  const notion = {
    async call(name: string, args: Record<string, unknown>) {
      calls.push({ name, args });
      return JSON.stringify({
        results: TASKS,
        has_more: false,
        pages: [{ url: "https://n/p/new?pvs=1" }],
      });
    },
  };
  const tools = brainTools(deps, notion, now);
  const run = async (name: string, input: unknown) => {
    const tool = tools.find((entry) => entry.name === name);
    if (!tool) throw new Error(name);
    return tool.execute(tool.input.parse(input), {
      agent: {
        id: "a",
        workspaceId: null,
        parentAgentId: null,
        provider: "test",
        cwd: "/tmp",
        title: null,
        background: false,
        metadata: {},
      },
      paseo: {} as unknown as PaseoApi,
      signal: new AbortController().signal,
    });
  };
  return { run, calls, log };
}

it("lists what is due today or late", async () => {
  const { text } = await setup().run("am_tasks", { show: "today" });
  expect(text).toContain("- Ligar pro José (ontem, atrasada)");
  expect(text).not.toContain("Comprar pão");
});

it("adds tasks with the day worked out, and logs no text", async () => {
  const brain = setup();
  const input = { tasks: [{ title: "Pagar luz", when: "amanhã 18:00" }] };
  expect((await brain.run("am_task_add", input)).text).toContain("Pagar luz (amanhã 18:00)");
  expect(brain.calls[0].args.pages).toEqual([
    {
      properties: {
        Tarefa: "Pagar luz",
        "date:Data:start": "2026-12-27T18:00:00",
        "date:Data:is_datetime": 1,
        Feito: "__NO__",
      },
    },
  ]);
  expect(JSON.stringify(brain.log)).not.toContain("Pagar luz");
});

it("changes only a task it found in the list", async () => {
  const brain = setup();
  const done = await brain.run("am_task_change", { task: "jose", done: true });
  expect(done.text).toBe("Feita: Ligar pro José");
  expect(brain.calls[1].args).toEqual({
    page_id: "u/1",
    command: "update_properties",
    properties: { Feito: "__YES__" },
  });
  const missing = await brain.run("am_task_change", { task: "dentista", done: true });
  expect(missing.isError).toBe(true);
  expect(brain.calls).toHaveLength(3);
});

it("writes a note as it was said, not as formatting", async () => {
  const brain = setup();
  await brain.run("am_note_save", { title: "Boss", text: "custa <page> *3*" });
  expect(brain.calls[0].args.pages).toEqual([
    { properties: { Nota: "Boss" }, content: "custa \\<page\\> \\*3\\*" },
  ]);
});
