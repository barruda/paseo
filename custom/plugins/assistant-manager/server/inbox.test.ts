import { describe, expect, it } from "vitest";
import {
  Inbox,
  PHONE_MESSAGE_MAX,
  readTurn,
  runTurn,
  type InboxDeps,
  type TurnResult,
} from "./inbox";
import { MODELS } from "./models";

const done = (lastMessage: string): TurnResult => ({ status: "idle", error: null, lastMessage });
const failed = (error: string): TurnResult => ({ status: "error", error, lastMessage: null });
const never = new Promise<TurnResult>(() => {});

/** `turns` maps a model's key to what its turn does. */
function setup(turns: Record<string, () => Promise<TurnResult>>, toolsUsed = 0) {
  const log: string[] = [];
  const deps: InboxDeps = {
    candidates: async (first) =>
      MODELS.slice(
        Math.max(
          0,
          MODELS.findIndex(({ key }) => key === first),
        ),
      ).filter(({ key }) => key in turns),
    prepare: async (model, text) => ({ agentId: model.key, text }),
    run: (agentId) => turns[agentId](),
    toolsUsed: () => toolsUsed,
    answered: async (model) => void log.push(`answered ${model.key}`),
    failed: async (model, reason) => void log.push(`failed ${model.key}: ${reason}`),
    link: (id) => `paseo://h/s/agent/${id}`,
    patienceMs: 20,
  };
  return { deps, log };
}

describe("runTurn", () => {
  const written = "<tool_call> <function=pase_am_alarm> <parameter=do> alarm </parameter>";

  it("has a tool call written as text made for real", async () => {
    const sent: string[] = [];
    const replies = [written, "Alarme criado."];
    const result = await runTurn(async (text) => {
      sent.push(text);
      return done(replies.shift() ?? "");
    }, "põe um alarme");
    expect(result.lastMessage).toBe("Alarme criado.");
    expect(sent).toHaveLength(2);
    expect(sent[1]).toContain("Nothing was done");
  });

  it("gives up as an error, so the next model gets the message", async () => {
    let turns = 0;
    const result = await runTurn(async () => {
      turns += 1;
      return done(written);
    }, "põe um alarme");
    expect(result.status).toBe("error");
    expect(turns).toBe(3);
  });
});

describe("Inbox", () => {
  it("answers with the first model", async () => {
    const { deps } = setup({ qwen: async () => done("Volume em 30%.") });
    expect(await new Inbox().ask(deps, "oi", 1000, "qwen")).toMatchObject({
      status: "ok",
      message: "Volume em 30%.",
      model: "Qwen4 35B",
      link: "paseo://h/s/agent/qwen",
    });
  });

  it("keeps a long answer with its lines for the phone, and cuts it for the popup", async () => {
    const reply = `**Preparo**\n${"Misture. ".repeat(60)}fim`;
    const { deps } = setup({ qwen: async () => done(reply) });
    const phone = await new Inbox().ask(deps, "oi", 1000, "qwen", PHONE_MESSAGE_MAX);
    expect(phone.message).toBe(reply.replaceAll("**", ""));
    const popup = await new Inbox().ask(deps, "oi", 1000, "qwen");
    expect(popup.message).toHaveLength(300);
  });

  it("goes on to the next model after an error or a silence, and says which one answered", async () => {
    const { deps, log } = setup({
      deepseek: async () => failed("limit"),
      opus: () => never,
      sol: async () => done("Feito."),
    });
    const answer = await new Inbox().ask(deps, "oi", 1000, "deepseek");
    expect(answer).toMatchObject({ status: "ok", message: "Sol 6.2: Feito." });
    expect(log).toEqual([
      "failed deepseek: limit",
      "failed opus: Opus 5.6 não respondeu.",
      "answered sol",
    ]);
  });

  it("does not repeat the request on another model once a tool ran", async () => {
    const { deps, log } = setup({ qwen: async () => failed("x"), opus: async () => done("y") }, 1);
    expect(await new Inbox().ask(deps, "oi", 1000)).toMatchObject({ status: "error" });
    expect(log).toEqual(["failed qwen: x"]);
  });

  it("does not try another model after a stop", async () => {
    let finish!: (result: TurnResult) => void;
    const turn = new Promise<TurnResult>((resolve) => {
      finish = resolve;
    });
    const { deps, log } = setup({ qwen: () => turn, opus: async () => done("y") }, 1);
    const inbox = new Inbox();
    const first = await inbox.ask(deps, "oi", 5);
    expect(first.status).toBe("pending");
    inbox.stop();
    finish(failed("canceled"));
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(await inbox.get(first.id, 10)).toMatchObject({ status: "ok", message: "Parado." });
    expect(log).toEqual([]);
  });

  it("sends a correction to the model already at work", async () => {
    const { deps } = setup({ qwen: async () => done("q"), opus: () => never }, 1);
    const inbox = new Inbox();
    const first = await inbox.ask(deps, "oi", 5, "opus");
    const second = await inbox.ask(deps, "não, outro", 5, "qwen");
    expect(second.model).toBe("Opus 5.6");
    expect(await inbox.get(first.id, 0)).toMatchObject({ status: "error" });
  });
});

it("reads every turn status", () => {
  expect(readTurn(failed("x"))).toEqual(["error", "x"]);
  expect(readTurn(done("Qual?"))).toEqual(["needs-input", "Qual?"]);
  expect(readTurn(done(" "))[0]).toBe("error");
});
