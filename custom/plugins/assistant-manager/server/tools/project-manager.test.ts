import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { PaseoApi } from "@getpaseo/client";
import { StopSwitch, type ToolDeps } from "../tooling";
import { PhoneScreen } from "../phone-screen";
import { projectManagerTools, readableReply } from "./project-manager";

const RECEIPT = '{"status":"ok","message":"Vou ver.","agentId":"pm"}';
interface Turn {
  status: string;
  lastMessage: string | null;
  error: string | null;
}

function setup(options: {
  first?: boolean;
  allow?: boolean;
  receipt?: () => string;
  turn?: Turn;
  directory?: string;
}) {
  const phone = new PhoneScreen();
  const sent: string[] = [];
  const questions: string[] = [];
  const waited: string[] = [];
  const deps: ToolDeps = {
    stop: new StopSwitch(),
    log: () => undefined,
    firstTool: () => options.first ?? true,
    confirm: async (action) => {
      questions.push(action);
      return options.allow ?? true;
    },
    async exec(_file, args) {
      sent.push(args.at(-1) ?? "");
      return options.receipt ? options.receipt() : RECEIPT;
    },
  };
  const paseo = {
    agents: {
      ref: (id: string) => ({
        waitForFinish: async () => {
          waited.push(id);
          return options.turn ?? { status: "idle", lastMessage: "Duas tarefas.", error: null };
        },
      }),
    },
  } as unknown as PaseoApi;
  const tools = projectManagerTools(deps, phone, options.directory);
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
      paseo,
      signal: new AbortController().signal,
    });
  };
  const ask = (kind: string) =>
    run("am_ask_project_manager", { message: "o que está em andamento?", kind });
  return { run, ask, phone, sent, questions, waited };
}

describe("am_ask_project_manager", () => {
  it("asks a question without consent and returns the reply, not the receipt", async () => {
    const pm = setup({});
    const result = await pm.ask("question");
    expect(result.text).toContain("Duas tarefas.");
    expect(pm.sent[0]).toMatch(/^o que está em andamento\?\n\n\(Pergunta do Bruno/);
    expect(pm.questions).toEqual([]);
    expect(pm.waited).toEqual(["pm"]);
  });

  it("needs consent for work, and for a question after another tool ran", async () => {
    for (const [kind, first] of [
      ["work", true],
      ["question", false],
    ] as const) {
      const pm = setup({ first, allow: false });
      expect((await pm.ask(kind)).isError).toBe(true);
      expect(pm.questions).toEqual(["Enviar ao Project Manager: o que está em andamento?"]);
      expect(pm.sent).toEqual([]);
    }
  });

  it("says it still works, and gives the reply later without sending again", async () => {
    const turn: Turn = { status: "timeout", lastMessage: null, error: null };
    const pm = setup({ turn });
    expect((await pm.run("am_project_manager_reply", {})).isError).toBe(true);
    expect((await pm.ask("question")).text).toContain("ainda está trabalhando");
    Object.assign(turn, { status: "idle", lastMessage: "Pronto." });
    expect((await pm.run("am_project_manager_reply", {})).text).toContain("Pronto.");
    expect(pm.sent).toHaveLength(1);
  });

  it("reads the receipt of a script that failed, and reports one that said nothing", async () => {
    const asked = setup({
      receipt: () => {
        throw Object.assign(new Error("exit 2"), {
          stdout: '{"status":"needs-input","message":"Qual projeto?","agentId":"pm"}',
        });
      },
      turn: { status: "idle", lastMessage: "Qual projeto?", error: null },
    });
    expect((await asked.ask("work")).text).toContain("Qual projeto?");
    const silent = setup({
      receipt: () => {
        throw new Error("exit 1");
      },
    });
    expect((await silent.ask("work")).text).toContain("não respondeu");
  });
});

it("saves his pictures where the board shows them, and points the ticket to them", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "am-photos-"));
  try {
    const pm = setup({ directory });
    const send = () =>
      pm.run("am_ask_project_manager", { message: "abre um ticket", kind: "work", photos: true });
    expect((await send()).text).toContain("Não há foto");
    pm.phone.set(null, [{ mimeType: "image/jpeg", data: Buffer.from("jpeg").toString("base64") }]);
    await send();
    const file = /!\[image\]\((.+)\)/.exec(pm.sent[0])?.[1] ?? "";
    expect(path.dirname(file)).toBe(directory);
    expect(await readFile(file, "utf8")).toBe("jpeg");
    expect(pm.questions.at(-1)).toContain("com as fotos");
  } finally {
    await rm(directory, { recursive: true });
  }
});

it("readableReply drops the blocks written for the board", () => {
  expect(readableReply("Tudo certo.\n\n```pwb\n{}\n```\n<report>x</report>")).toBe("Tudo certo.");
});
