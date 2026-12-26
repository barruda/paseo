import { describe, expect, it } from "vitest";
import { z } from "zod";
import { exec } from "./exec";
import { StopSwitch, tool, type ToolCall, type ToolDeps } from "./tooling";

function setup(run: (call: ToolCall) => Promise<string>, confirm: ToolDeps["confirm"]) {
  const entries: Record<string, unknown>[] = [];
  const stop = new StopSwitch();
  const deps: ToolDeps = {
    exec: async () => "",
    confirm,
    stop,
    log: (entry) => entries.push(entry),
  };
  const definition = tool(deps, {
    name: "am_test",
    description: "x",
    input: z.object({ text: z.string() }),
    run: (_input, call) => run(call),
  });
  const execute = () =>
    definition.execute({ text: "segredo" }, {
      signal: new AbortController().signal,
      agent: {},
      paseo: {},
    } as Parameters<typeof definition.execute>[1]);
  return { entries, stop, execute };
}

describe("tool", () => {
  it("does nothing after a denied consent and logs no input", async () => {
    let acted = false;
    const { execute, entries } = setup(
      async (call) => {
        await call.consent("Apagar");
        acted = true;
        return "feito";
      },
      async () => false,
    );
    expect(await execute()).toMatchObject({ isError: true });
    expect(acted).toBe(false);
    expect(entries).toMatchObject([{ tool: "am_test", ok: false, consent: "denied" }]);
    expect(JSON.stringify(entries)).not.toContain("segredo");
  });

  it("refuses after a stop until the user speaks again", async () => {
    let runs = 0;
    const { execute, stop } = setup(
      async () => `run ${++runs}`,
      async () => true,
    );
    stop.stop();
    expect((await execute()).text).toContain("Parado");
    expect(runs).toBe(0);
    stop.arm();
    expect(await execute()).toEqual({ text: "run 1" });
  });

  it("does not show a failed program's command line", async () => {
    const { execute } = setup(
      () => exec(process.execPath, ["-e", "process.exit(3)", "/tmp/am-screen-x"]),
      async () => true,
    );
    expect(await execute()).toEqual({
      text: "Um programa do sistema falhou ao fazer isso.",
      isError: true,
    });
  });

  it("does not act when the stop came while the user was being asked", async () => {
    let acted = false;
    const { execute, stop } = setup(
      async (call) => {
        await call.consent("Enviar");
        acted = true;
        return "feito";
      },
      async () => {
        stop.stop();
        return true;
      },
    );
    expect((await execute()).isError).toBe(true);
    expect(acted).toBe(false);
  });
});
