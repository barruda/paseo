import { describe, expect, it } from "vitest";
import { Inbox, readTurn, type InboxDeps, type TurnResult } from "./inbox";

const done = (lastMessage: string): TurnResult => ({ status: "idle", error: null, lastMessage });

function deps(run: InboxDeps["run"]): InboxDeps {
  return { openChat: async () => "agent-1", run, link: (id) => `paseo://h/s/agent/${id}` };
}

describe("Inbox", () => {
  it("answers with the turn's last message", async () => {
    const answer = await new Inbox().ask(
      deps(async () => done("Volume em 30%.")),
      "oi",
      1000,
    );
    expect(answer).toMatchObject({
      status: "ok",
      message: "Volume em 30%.",
      link: "paseo://h/s/agent/agent-1",
    });
  });

  it("stays pending past the wait and settles later", async () => {
    let finish!: (result: TurnResult) => void;
    const inbox = new Inbox();
    const turn = new Promise<TurnResult>((resolve) => {
      finish = resolve;
    });
    const first = await inbox.ask(
      deps(() => turn),
      "oi",
      5,
    );
    expect(first.status).toBe("pending");
    finish(done("Qual deles?"));
    expect(await inbox.get(first.id, 1000)).toMatchObject({ status: "needs-input" });
  });

  it("keeps the stopped answer when the turn ends afterwards", async () => {
    let finish!: (result: TurnResult) => void;
    const inbox = new Inbox();
    const turn = new Promise<TurnResult>((resolve) => {
      finish = resolve;
    });
    const first = await inbox.ask(
      deps(() => turn),
      "oi",
      5,
    );
    inbox.stop();
    finish(done("feito"));
    await turn;
    expect(await inbox.get(first.id, 10)).toMatchObject({ status: "ok", message: "Parado." });
  });

  it("reports a failure to open the chat", async () => {
    const failing = {
      ...deps(async () => done("x")),
      openChat: () => Promise.reject(new Error("fora")),
    };
    expect(await new Inbox().ask(failing, "oi", 1000)).toMatchObject({
      status: "error",
      message: "fora",
    });
  });
});

it("reads every turn status", () => {
  expect(readTurn({ status: "error", error: "x", lastMessage: null })).toEqual(["error", "x"]);
  expect(readTurn({ status: "permission", error: null, lastMessage: null })[0]).toBe("needs-input");
  expect(readTurn({ status: "idle", error: null, lastMessage: " " })[0]).toBe("error");
});
