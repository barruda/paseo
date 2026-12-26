// The external contract: `bin/ask-assistant-manager` (voice key, scripts) talks to these RPCs.
import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

export const askStatusSchema = z.enum(["pending", "ok", "needs-input", "error"]);
export type AskStatus = z.infer<typeof askStatusSchema>;

export const askAnswerSchema = z.object({
  id: z.string(),
  status: askStatusSchema,
  message: z.string(),
  agentId: z.string().nullable(),
  sentAt: z.string(),
  /** `paseo://h/<serverId>/agent/<agentId>`: opens the conversation in the desktop app. */
  link: z.string().nullable(),
  /** The label of the model that answered. */
  model: z.string().nullable(),
});
export type AskAnswer = z.infer<typeof askAnswerSchema>;

/** The daemon gives a plugin RPC 30 s; a wait stays under it. */
export const WAIT_MAX_MS = 25_000;
const waitMs = z.number().int().min(0).max(WAIT_MAX_MS).default(0);

export const askRpc = defineRpc({
  name: "assistant-manager.ask",
  input: z.object({
    text: z.string().trim().min(1).max(20_000),
    source: z.string().max(40).default("cli"),
    /** The key of the model already announced to the user (`models.json`). */
    model: z.string().max(40).optional(),
    waitMs,
  }),
  output: askAnswerSchema,
});
export const askGetRpc = defineRpc({
  name: "assistant-manager.ask.get",
  input: z.object({ id: z.string(), waitMs }),
  output: askAnswerSchema,
});
export const chatOpenRpc = defineRpc({
  name: "assistant-manager.chat.open",
  input: z.object({ fresh: z.boolean().default(false) }),
  output: z.object({ agentId: z.string(), link: z.string().nullable() }),
});
/** Refuses every tool until the next message; the caller also cancels the agent's turn. */
export const stopRpc = defineRpc({
  name: "assistant-manager.stop",
  input: z.object({}),
  output: z.object({ agentId: z.string().nullable() }),
});
