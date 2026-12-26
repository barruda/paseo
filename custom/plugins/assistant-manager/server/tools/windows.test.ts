import { describe, expect, it } from "vitest";
import type { AgentToolDefinition } from "@getpaseo/plugin/server";
import { GuiGate } from "../gui-policy";
import { StopSwitch, type ToolDeps } from "../tooling";
import { windowTools } from "./windows";

interface ExecCall {
  file: string;
  args: string[];
}

interface HarnessOptions {
  actionFailure?: { method: string; reason: string };
}

interface Harness {
  deps: ToolDeps;
  calls: ExecCall[];
  logEntries: Record<string, unknown>[];
  confirmations: string[];
}

function gdbusName(args: string[]): string {
  const at = args.indexOf("--method");
  const method = at === -1 ? "" : (args[at + 1] ?? "");
  return method.slice(method.lastIndexOf(".") + 1);
}

const gdbusArgs = (call: ExecCall): string[] => call.args.slice(call.args.indexOf("--method") + 2);

/** What gdbus prints for an action answer (b ok, s reason). */
function gvariantPrint(ok: boolean, reason: string): string {
  const quote = reason.includes("'") ? '"' : "'";
  const escaped = reason.replaceAll("\\", "\\\\").replaceAll(quote, `\\${quote}`);
  return `(${ok ? "true" : "false"}, ${quote}${escaped}${quote})`;
}

/** Undoes what quoteGvariant escapes inside its single quotes. */
function readQuoted(text: string): string {
  return text.replace(/\\(u[0-9a-fA-F]{4}|.)/g, (_all, escape: string) => {
    if (escape[0] === "u" || escape[0] === "U")
      return String.fromCodePoint(Number.parseInt(escape.slice(1), 16));
    const simple: Record<string, string> = {
      "\\": "\\",
      "'": "'",
      '"': '"',
      n: "\n",
      t: "\t",
      r: "\r",
    };
    return simple[escape] ?? escape;
  });
}

function harness(options: HarnessOptions = {}): Harness {
  const calls: ExecCall[] = [];
  const logEntries: Record<string, unknown>[] = [];
  const confirmations: string[] = [];
  const deps: ToolDeps = {
    exec: async (file, args) => {
      calls.push({ file, args });
      if (file !== "gdbus") throw new Error(`programa inesperado: ${file}`);
      const name = gdbusName(args);
      if (options.actionFailure !== undefined && name === options.actionFailure.method)
        return gvariantPrint(false, options.actionFailure.reason);
      return "(true, '')";
    },
    confirm: async (action) => {
      confirmations.push(action);
      return true;
    },
    stop: new StopSwitch(),
    log: (entry) => {
      logEntries.push(entry);
    },
  };
  return { deps, calls, logEntries, confirmations };
}

const windows = (h: Harness): AgentToolDefinition[] => windowTools(h.deps, new GuiGate());

const toolOf = (tools: AgentToolDefinition[], name: string): AgentToolDefinition => {
  const found = tools.find((candidate) => candidate.name === name);
  if (!found) throw new Error(`tool ${name} missing`);
  return found;
};

const run = async (definition: AgentToolDefinition, input: Record<string, unknown>) =>
  definition.execute(input, {
    signal: new AbortController().signal,
    agent: {},
    paseo: {},
  } as Parameters<typeof definition.execute>[1]);

const gdbusCalls = (h: Harness): ExecCall[] => h.calls.filter((call) => call.file === "gdbus");

/** The steps JSON the tool sent, parsed back from the gdbus argument. */
const sentSteps = (h: Harness): unknown[] => {
  const arrange = gdbusCalls(h).find((call) => gdbusName(call.args) === "Arrange");
  expect(arrange).toBeDefined();
  const args = gdbusArgs(arrange!);
  expect(args).toHaveLength(1);
  const quoted = args[0] ?? "";
  expect(quoted.startsWith("'")).toBe(true);
  expect(quoted.endsWith("'")).toBe(true);
  return JSON.parse(readQuoted(quoted.slice(1, -1))) as unknown[];
};

describe("am_window_arrange", () => {
  it("sends the exact JSON for one window", async () => {
    const h = harness();
    const result = await run(toolOf(windows(h), "am_window_arrange"), {
      windows: [{ window: 1, place: "left", focus: true }],
    });
    expect(result.isError).not.toBe(true);
    expect(result.text).toBe("Janelas arrumadas.");
    expect(sentSteps(h)).toEqual([{ id: 1, place: "left", focus: true }]);
    expect(gdbusCalls(h)).toHaveLength(1);
  });

  it("sends the exact JSON for two windows", async () => {
    const h = harness();
    const result = await run(toolOf(windows(h), "am_window_arrange"), {
      windows: [
        { window: 1, place: "top-right", monitor: "other", workspace: "next", focus: true },
        { window: 2, place: "maximize", workspace: 3 },
      ],
    });
    expect(result.isError).not.toBe(true);
    expect(result.text).toBe("Janelas arrumadas.");
    expect(sentSteps(h)).toEqual([
      { id: 1, place: "top-right", monitor: "other", workspace: "next", focus: true },
      { id: 2, place: "maximize", workspace: 3 },
    ]);
    expect(gdbusCalls(h)).toHaveLength(1);
  });

  it("leaves out the keys it was not given", async () => {
    const h = harness();
    const result = await run(toolOf(windows(h), "am_window_arrange"), {
      windows: [
        { window: 1, place: "bottom" },
        { window: 2, monitor: "other", workspace: "previous" },
      ],
    });
    expect(result.isError).not.toBe(true);
    expect(sentSteps(h)).toEqual([
      { id: 1, place: "bottom" },
      { id: 2, monitor: "other", workspace: "previous" },
    ]);
  });

  it("sends focus only when it is true", async () => {
    const h = harness();
    const result = await run(toolOf(windows(h), "am_window_arrange"), {
      windows: [{ window: 4, place: "left", focus: false }],
    });
    expect(result.isError).not.toBe(true);
    expect(sentSteps(h)).toEqual([{ id: 4, place: "left" }]);
  });

  it("moves a terminal window without asking consent", async () => {
    // Id 3 stands for org.gnome.Ptyxis, an app gui-policy blocks for mouse and keyboard.
    const h = harness();
    const result = await run(toolOf(windows(h), "am_window_arrange"), {
      windows: [{ window: 3, place: "right", workspace: 2 }],
    });
    expect(result.isError).not.toBe(true);
    expect(result.text).toBe("Janelas arrumadas.");
    expect(h.confirmations).toEqual([]);
    expect(sentSteps(h)).toEqual([{ id: 3, place: "right", workspace: 2 }]);
  });

  it("refuses a window with no instruction and sends nothing", async () => {
    const h = harness();
    const result = await run(toolOf(windows(h), "am_window_arrange"), {
      windows: [{ window: 1 }],
    });
    expect(result.isError).toBe(true);
    expect(result.text).toBe("Diga o que fazer com a janela 1.");
    // focus: false asks for nothing either.
    const focusOff = await run(toolOf(windows(h), "am_window_arrange"), {
      windows: [{ window: 2, focus: false }],
    });
    expect(focusOff.isError).toBe(true);
    expect(focusOff.text).toBe("Diga o que fazer com a janela 2.");
    expect(gdbusCalls(h)).toHaveLength(0);
  });

  it("refuses the same window twice and sends nothing", async () => {
    const h = harness();
    const result = await run(toolOf(windows(h), "am_window_arrange"), {
      windows: [
        { window: 1, place: "left" },
        { window: 1, place: "right" },
      ],
    });
    expect(result.isError).toBe(true);
    expect(result.text).toBe("A janela 1 aparece duas vezes.");
    expect(gdbusCalls(h)).toHaveLength(0);
  });

  it("throws the extension's reason when Arrange says no", async () => {
    const h = harness({ actionFailure: { method: "Arrange", reason: "a janela 7 não existe" } });
    const result = await run(toolOf(windows(h), "am_window_arrange"), {
      windows: [
        { window: 1, place: "left" },
        { window: 7, place: "right" },
      ],
    });
    expect(result.isError).toBe(true);
    expect(result.text).toBe("a janela 7 não existe");
  });

  it("rejects an invalid place in the schema", () => {
    const input = toolOf(windows(harness()), "am_window_arrange").input;
    expect(input.safeParse({ windows: [{ window: 1, place: "up" }] }).success).toBe(false);
    expect(input.safeParse({ windows: [{ window: 1, place: 3 }] }).success).toBe(false);
    expect(input.safeParse({ windows: [] }).success).toBe(false);
    expect(
      input.safeParse({ windows: [{ window: 1, place: "top-left", workspace: "next" }] }).success,
    ).toBe(true);
  });
});

describe("am_window_undo", () => {
  it("asks the extension to undo and says so", async () => {
    const h = harness();
    const result = await run(toolOf(windows(h), "am_window_undo"), {});
    expect(result.isError).not.toBe(true);
    expect(result.text).toBe("Voltei como estava.");
    const undo = gdbusCalls(h).find((call) => gdbusName(call.args) === "Undo");
    expect(undo).toBeDefined();
    expect(gdbusArgs(undo!)).toEqual([]);
    expect(gdbusCalls(h)).toHaveLength(1);
  });

  it("throws the extension's reason when Undo says no", async () => {
    const h = harness({ actionFailure: { method: "Undo", reason: "não há o que desfazer" } });
    const result = await run(toolOf(windows(h), "am_window_undo"), {});
    expect(result.isError).toBe(true);
    expect(result.text).toBe("não há o que desfazer");
  });
});

describe("the action log", () => {
  it("records ids and instructions, never titles", async () => {
    const h = harness();
    const tools = windows(h);
    await run(toolOf(tools, "am_window_arrange"), {
      windows: [
        { window: 1, place: "left", monitor: "other", focus: true },
        { window: 2, place: "minimize", workspace: 3 },
      ],
    });
    await run(toolOf(tools, "am_window_undo"), {});
    expect(h.logEntries).toHaveLength(2);
    expect(h.logEntries[0].input).toEqual({
      windows: [
        { window: 1, place: "left", monitor: "other" },
        { window: 2, place: "minimize", workspace: 3 },
      ],
    });
    expect(h.logEntries[1].input).toEqual({});
    const logged = JSON.stringify(h.logEntries);
    expect(logged).not.toContain("Documentos");
    expect(logged).not.toContain("bruno@pc");
  });
});
