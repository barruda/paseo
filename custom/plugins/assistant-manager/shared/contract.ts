// The external contract: `bin/ask-assistant-manager` (voice key, scripts) talks to these RPCs.
import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

export const askStatusSchema = z.enum(["pending", "ok", "needs-input", "error"]);
export type AskStatus = z.infer<typeof askStatusSchema>;

/** Something the phone app has to do before the answer can go on. */
export const phoneDemandSchema = z.object({
  id: z.string(),
  /**
   * Ask the user, take the panel off the screen, copy the text, list the apps, or do what `text`
   * says in the Clock app (a `ClockRequest`).
   */
  kind: z.enum(["confirm", "hide", "copy", "apps", "clock"]),
  text: z.string(),
});
export type PhoneDemand = z.infer<typeof phoneDemandSchema>;

/** What the phone's own Clock app does for us: `alarm` makes one, `timer` counts down, `show` opens its list of alarms. */
export type ClockRequest =
  | { do: "timer"; seconds: number; label: string }
  | { do: "alarm"; hour: number; minute: number; label: string; days: number[] }
  | { do: "show" };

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
  /** Only while pending, and only to an app that sent `control`. */
  demand: phoneDemandSchema.nullable().optional(),
});
export type AskAnswer = z.infer<typeof askAnswerSchema>;

/** The daemon gives a plugin RPC 30 s; a wait stays under it. */
export const WAIT_MAX_MS = 25_000;
const waitMs = z.number().int().min(0).max(WAIT_MAX_MS).default(0);

const jpegSchema = z.object({
  mimeType: z.literal("image/jpeg"),
  data: z.string().min(1).max(8_000_000),
});
export type Jpeg = z.infer<typeof jpegSchema>;

/** The phone's Tailscale address, to reach its adb away from home. */
const addressSchema = z
  .string()
  .regex(/^100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d{1,3}\.\d{1,3}$/)
  .optional();

export const askRpc = defineRpc({
  name: "assistant-manager.ask",
  input: z.object({
    text: z.string().trim().min(1).max(500_000),
    source: z.string().max(40).default("cli"),
    /** The key of the model already announced to the user (`models.json`). */
    model: z.string().max(40).optional(),
    /** A JPEG of the phone's screen, `data` in base64. Only the Android app sends it. */
    screen: jpegSchema.optional(),
    /** Pictures of the phone's screen he took on purpose, to go with this message. */
    photos: z.array(jpegSchema).max(10).default([]),
    /** The app open on the phone, as Android names it. */
    app: z.object({ package: z.string().max(255), label: z.string().max(100) }).optional(),
    address: addressSchema,
    /** The phone app answers demands (`phoneReplyRpc`), so its screen can be used. */
    control: z.boolean().default(false),
    waitMs,
  }),
  output: askAnswerSchema,
});
export const askGetRpc = defineRpc({
  name: "assistant-manager.ask.get",
  input: z.object({ id: z.string(), waitMs }),
  output: askAnswerSchema,
});
export const phoneReplyRpc = defineRpc({
  name: "assistant-manager.phone.reply",
  input: z.object({
    id: z.string(),
    allow: z.boolean().optional(),
    apps: z
      .array(z.object({ label: z.string().max(200), component: z.string().max(500) }))
      .max(1_000)
      .optional(),
  }),
  output: z.object({}),
});
export type PhoneReply = z.output<typeof phoneReplyRpc.input>;
/** Whether the finger is still on the phone's Home button, waiting up to `waitMs` for it to leave. */
export const homeHeldRpc = defineRpc({
  name: "assistant-manager.phone.held",
  input: z.object({ address: addressSchema, waitMs }),
  output: z.object({ held: z.boolean() }),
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
