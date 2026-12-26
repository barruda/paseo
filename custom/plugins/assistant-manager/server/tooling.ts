// What every tool goes through: the stop switch, the action log and one error format.
import { appendFile, mkdir } from "node:fs/promises";
import path from "node:path";
import type { z } from "zod";
import {
  defineAgentTool,
  type AgentToolContext,
  type AgentToolDefinition,
  type AgentToolResult,
} from "@getpaseo/plugin/server";
import type { Exec } from "./exec";
import type { Confirm } from "./guard";

/** The stop key. A stop aborts what is running and refuses tools until the user speaks again. */
export class StopSwitch {
  private controller = new AbortController();
  get signal(): AbortSignal {
    return this.controller.signal;
  }
  stop(): void {
    this.controller.abort(new Error("Parado pelo usuário"));
  }
  /** Only a new user message calls this. */
  arm(): void {
    if (this.controller.signal.aborted) this.controller = new AbortController();
  }
}

export interface ToolDeps {
  exec: Exec;
  confirm: Confirm;
  stop: StopSwitch;
  /**
   * Called before each tool; throws when this chat is not the one at work. A chat given up on may
   * still be running, and must not act after another model took the message over.
   */
  admit?(agentId: string): void;
  /** Whether this is the first tool of the message, so nothing but the user's words led to it. */
  firstTool?(): boolean;
  /** One JSON line per action, for the user to review. */
  log(entry: Record<string, unknown>): void;
}

export function actionLog(file: string): ToolDeps["log"] {
  let tail: Promise<unknown> = Promise.resolve();
  return (entry) => {
    const line = `${JSON.stringify({ at: new Date().toISOString(), ...entry })}\n`;
    tail = tail
      .then(() => mkdir(path.dirname(file), { recursive: true }))
      .then(() => appendFile(file, line, { mode: 0o600 }))
      .catch((error: unknown) => console.error("[assistant-manager] action log failed", error));
  };
}

export interface ToolCall {
  signal: AbortSignal;
  /** Throws when the user does not allow it. */
  consent(action: string): Promise<void>;
  paseo: AgentToolContext["paseo"];
}

/** A failed program's message is its whole command line, which helps neither the model nor the user. */
function reasonOf(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  if (!("cmd" in error)) return error.message;
  console.error("[assistant-manager] program failed:", error.message.slice(0, 1_000));
  return "Um programa do sistema falhou ao fazer isso.";
}

const TEXT_MAX = 6_000;

/**
 * Defines a tool. `run` returns the text the model reads, or throws an Error whose message it
 * reads. `logged` says what goes to the action log; never return typed text or page content.
 */
export function tool<Input extends z.ZodType>(
  deps: ToolDeps,
  definition: {
    name: `am_${string}`;
    description: string;
    input: Input;
    logged?(input: z.output<Input>): Record<string, unknown>;
    run(input: z.output<Input>, call: ToolCall): Promise<string>;
  },
): AgentToolDefinition {
  return defineAgentTool({
    name: definition.name,
    description: definition.description,
    input: definition.input,
    async execute(input, context): Promise<AgentToolResult> {
      const started = Date.now();
      const stop = deps.stop.signal;
      const signal = AbortSignal.any([stop, context.signal]);
      let consent: "allowed" | "denied" | undefined;
      const finish = (ok: boolean, error?: string) =>
        deps.log({
          tool: definition.name,
          input: definition.logged?.(input) ?? {},
          ok,
          ...(consent ? { consent } : {}),
          ...(error ? { error: error.slice(0, 300) } : {}),
          ms: Date.now() - started,
        });
      try {
        signal.throwIfAborted();
        deps.admit?.(context.agent.id);
        const text = await definition.run(input, {
          signal,
          paseo: context.paseo,
          async consent(action) {
            const allowed = await deps.confirm(action, signal);
            signal.throwIfAborted();
            consent = allowed ? "allowed" : "denied";
            if (!allowed)
              throw new Error(
                "O usuário não permitiu esta ação. Não tente de novo nem por outro caminho.",
              );
          },
        });
        signal.throwIfAborted();
        finish(true);
        return { text: text.length > TEXT_MAX ? `${text.slice(0, TEXT_MAX)}\n[cortado]` : text };
      } catch (error) {
        const reason = reasonOf(error);
        const message = stop.aborted ? "Parado pelo usuário. Encerre o turno agora." : reason;
        finish(false, message);
        return { text: message, isError: true };
      }
    },
  });
}
