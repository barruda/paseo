// Messages from outside the chat. A plugin RPC lasts at most 30 s and a turn can take longer, so
// `ask` starts the turn and `get` waits for its answer. Kept in memory: a reload starts it empty.
import { randomUUID } from "node:crypto";
import type { AskAnswer, AskStatus } from "../shared/contract";

const KEEP = 30;
const MESSAGE_MAX = 300;

export interface TurnResult {
  status: "idle" | "error" | "permission" | "timeout";
  error: string | null;
  lastMessage: string | null;
}

export interface InboxDeps {
  openChat(): Promise<string>;
  /** Sends the text and resolves when that turn ends. */
  run(agentId: string, text: string): Promise<TurnResult>;
  link(agentId: string): string | null;
}

interface Entry {
  answer: AskAnswer;
  settled: Promise<void>;
}

export class Inbox {
  private entries: Entry[] = [];

  ask(deps: InboxDeps, text: string, waitMs: number): Promise<AskAnswer> {
    const answer: AskAnswer = {
      id: `am-${randomUUID().slice(0, 8)}`,
      status: "pending",
      message: "Trabalhando…",
      agentId: null,
      sentAt: new Date().toISOString(),
      link: null,
    };
    const previous = this.entries[0]?.answer;
    if (previous?.status === "pending")
      settle(previous, "error", "Substituída por outra mensagem.");
    const entry: Entry = { answer, settled: this.work(deps, answer, text) };
    this.entries = [entry, ...this.entries].slice(0, KEEP);
    return this.get(answer.id, waitMs);
  }

  async get(id: string, waitMs: number): Promise<AskAnswer> {
    const entry = this.entries.find((candidate) => candidate.answer.id === id);
    if (!entry) throw new Error(`No message ${id}`);
    if (entry.answer.status === "pending" && waitMs > 0) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const timeout = new Promise<void>((resolve) => {
        timer = setTimeout(resolve, waitMs);
      });
      await Promise.race([entry.settled, timeout]);
      clearTimeout(timer);
    }
    return { ...entry.answer };
  }

  /** The user pressed stop: whatever is pending ends here. */
  stop(): void {
    for (const { answer } of this.entries)
      if (answer.status === "pending") settle(answer, "ok", "Parado.");
  }

  private async work(deps: InboxDeps, answer: AskAnswer, text: string): Promise<void> {
    try {
      const agentId = await deps.openChat();
      answer.agentId = agentId;
      answer.link = deps.link(agentId);
      const result = await deps.run(agentId, text);
      const [status, message] = readTurn(result);
      settle(answer, status, message);
    } catch (error) {
      settle(answer, "error", error instanceof Error ? error.message : String(error));
    }
  }
}

/** The first outcome wins: a stopped or replaced message keeps its answer when its turn ends. */
function settle(answer: AskAnswer, status: AskStatus, message: string): void {
  if (answer.status !== "pending") return;
  answer.status = status;
  answer.message = oneLine(message);
}

export function readTurn(result: TurnResult): [AskStatus, string] {
  if (result.status === "permission")
    return ["needs-input", "Preciso de uma permissão; abra a conversa."];
  if (result.status === "timeout") return ["ok", "Ainda estou trabalhando; veja a conversa."];
  if (result.status === "error") return ["error", result.error ?? "O assistente parou com erro."];
  const reply = result.lastMessage?.trim();
  if (!reply) return ["error", "O assistente terminou sem responder."];
  return [reply.endsWith("?") ? "needs-input" : "ok", reply];
}

function oneLine(value: string): string {
  const line = value.replace(/\s+/g, " ").trim();
  return line.length > MESSAGE_MAX ? `${line.slice(0, MESSAGE_MAX - 1)}…` : line;
}
