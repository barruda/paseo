// Messages from outside the chat. A plugin RPC lasts at most 30 s and a turn can take longer, so
// `ask` starts the turn and `get` waits for its answer. Kept in memory: a reload starts it empty.
import { randomUUID } from "node:crypto";
import type { AskAnswer, AskStatus } from "../shared/contract";
import type { Model } from "./models";

const KEEP = 30;
const MESSAGE_MAX = 300;
/** The phone shows the answer in a panel that scrolls, not in a small popup. */
export const PHONE_MESSAGE_MAX = 50_000;
const PATIENCE_MS = 30_000;

export interface TurnResult {
  status: "idle" | "error" | "permission" | "timeout";
  error: string | null;
  lastMessage: string | null;
}

export interface InboxDeps {
  /** The models to try, best first; `first` was announced to the user or is already at work. */
  candidates(first?: string): Promise<Model[]>;
  /** Opens the model's chat, makes it the one allowed to act, and returns the text to send. */
  prepare(model: Model, text: string): Promise<{ agentId: string; text: string }>;
  /** Sends the text and resolves when that turn ends. */
  run(agentId: string, text: string): Promise<TurnResult>;
  /** How many tools the chat at work has used on this message. */
  toolsUsed(): number;
  answered(model: Model, text: string, reply: string): Promise<void>;
  /** The model failed: rest it and close its chat. */
  failed(model: Model, reason: string): Promise<void>;
  link(agentId: string): string | null;
  /** A model silent for this long is given up on, unless it is the last one. */
  patienceMs?: number;
}

interface Entry {
  answer: AskAnswer;
  /** The key of the model at work. */
  model?: string;
  messageMax: number;
  settled: Promise<void>;
}

export class Inbox {
  private entries: Entry[] = [];

  ask(
    deps: InboxDeps,
    text: string,
    waitMs: number,
    announced?: string,
    messageMax = MESSAGE_MAX,
  ): Promise<AskAnswer> {
    const answer: AskAnswer = {
      id: `am-${randomUUID().slice(0, 8)}`,
      status: "pending",
      message: "Trabalhando…",
      agentId: null,
      sentAt: new Date().toISOString(),
      link: null,
      model: null,
    };
    const previous = this.entries[0];
    // A correction goes to the model already at work, which the new message interrupts.
    const working = previous?.answer.status === "pending" ? previous.model : undefined;
    if (previous) settle(previous.answer, "error", "Substituída por outra mensagem.");
    const entry: Entry = { answer, messageMax, settled: Promise.resolve() };
    entry.settled = this.work(deps, entry, text, working ?? announced, announced);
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

  private async work(
    deps: InboxDeps,
    entry: Entry,
    text: string,
    first: string | undefined,
    announced: string | undefined,
  ): Promise<void> {
    const { answer } = entry;
    try {
      const models = await deps.candidates(first);
      for (const [index, model] of models.entries()) {
        const last = index === models.length - 1;
        entry.model = model.key;
        const result = await this.attempt(deps, answer, model, text, last);
        if (answer.status !== "pending") return; // Stopped or replaced meanwhile.
        const [status, message] = readTurn(result);
        if (status !== "error") {
          await deps.answered(model, text, message);
          const surprise = announced !== undefined && announced !== model.key;
          const said = surprise ? `${model.label}: ${message}` : message;
          return settle(answer, status, said, entry.messageMax);
        }
        await deps.failed(model, message);
        // Another model would repeat what this one already did.
        if (last || deps.toolsUsed() > 0) return settle(answer, "error", message);
      }
    } catch (error) {
      settle(answer, "error", reasonOf(error));
    }
  }

  private async attempt(
    deps: InboxDeps,
    answer: AskAnswer,
    model: Model,
    text: string,
    last: boolean,
  ): Promise<TurnResult> {
    let timer: ReturnType<typeof setInterval> | undefined;
    try {
      const chat = await deps.prepare(model, text);
      if (answer.status !== "pending") return failure("Parado.");
      answer.agentId = chat.agentId;
      answer.link = deps.link(chat.agentId);
      answer.model = model.label;
      const turn = deps.run(chat.agentId, chat.text);
      if (last) return await turn;
      const silent = new Promise<TurnResult>((resolve) => {
        timer = setInterval(() => {
          if (deps.toolsUsed() === 0) resolve(failure(`${model.label} não respondeu.`));
        }, deps.patienceMs ?? PATIENCE_MS);
      });
      return await Promise.race([turn, silent]);
    } catch (error) {
      return failure(reasonOf(error));
    } finally {
      clearInterval(timer);
    }
  }
}

function failure(error: string): TurnResult {
  return { status: "error", error, lastMessage: null };
}

function reasonOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** The first outcome wins: a stopped or replaced message keeps its answer when its turn ends. */
function settle(answer: AskAnswer, status: AskStatus, message: string, max = MESSAGE_MAX): void {
  if (answer.status !== "pending") return;
  answer.status = status;
  answer.message = max > MESSAGE_MAX ? paragraphs(message, max) : oneLine(message);
}

/** The local model sometimes writes a tool call in its answer instead of making it. */
export const wroteToolCall = (reply: string | null) =>
  /<\/?tool_call>|<function=\w+/.test(reply ?? "");
const REDO =
  "Nothing was done: you wrote the tool call as text. Make that call now with the tool itself, by its exact name, then answer Bruno.";
const REDOS_MAX = 2;

/** Runs a turn, and has a tool call written as text made for real. */
export async function runTurn(
  turn: (text: string) => Promise<TurnResult>,
  text: string,
): Promise<TurnResult> {
  let result = await turn(text);
  for (let redos = 0; wroteToolCall(result.lastMessage); redos++) {
    if (redos === REDOS_MAX) return failure("O modelo não conseguiu usar a ferramenta.");
    result = await turn(REDO);
  }
  return result;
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

/** The panel shows plain text, so the bold marks go. */
function paragraphs(value: string, max: number): string {
  const text = value.replaceAll("**", "").trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function oneLine(value: string): string {
  const line = value.replace(/\s+/g, " ").trim();
  return line.length > MESSAGE_MAX ? `${line.slice(0, MESSAGE_MAX - 1)}…` : line;
}
