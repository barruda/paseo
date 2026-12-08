// CUSTOM(btw): a side question that Claude Code's own `side_question` control request cannot
// carry. That request takes text only and answers with the session's own effort, so a question
// with images, or one asked with another thinking option, runs as a one-off query that resumes
// a fork of the session's transcript instead: no tools, one turn, and the fork's transcript is
// deleted afterwards. It retains the system prompt and transcript where available. Isolation
// changes the tool prefix and can reduce prompt-cache reuse.
import type { CanUseTool, Query, SDKMessage, SDKUserMessage } from "@anthropic-ai/claude-agent-sdk";
import { abortable } from "../../../../utils/abortable.js";
import type { ClaudeOptions } from "./query.js";

export type SideQuestionImageMimeType = "image/jpeg" | "image/png" | "image/gif" | "image/webp";

export interface SideQuestionForkImage {
  data: string;
  mimeType: SideQuestionImageMimeType;
}

export interface SideQuestionForkInput {
  question: string;
  history?: { question: string; answer: string }[];
  images: SideQuestionForkImage[];
}

const SIDE_QUESTION_REMINDER = `<system-reminder>This is a side question from the user. You must answer this question directly in a single response.

IMPORTANT CONTEXT:
- You are a separate, lightweight agent spawned to answer this one question
- The main agent is NOT interrupted - it continues working independently in the background
- You share the conversation context but are a completely separate instance

CRITICAL CONSTRAINTS:
- You have NO tools available - you cannot read files, run commands, search, or take any actions
- Do NOT write tool calls or tool output as text - nothing you write here is executed; if answering would need reading files, running commands, or searching, say that can't be checked from a side question and suggest asking in the main conversation
- You can ONLY provide information based on what you already know from the conversation context and what is attached to this message
- NEVER promise to take any action. If you don't know the answer, say so

Simply answer the question with the information you have.</system-reminder>`;

const TOOL_DENIED = "Side questions cannot use tools";

/** The one user message of the fork: instructions, earlier side-thread turns, images, question. */
export function buildSideQuestionForkMessage(
  input: SideQuestionForkInput & { sessionId: string },
): SDKUserMessage {
  const thread = (input.history ?? [])
    .map(
      (turn) => `<side_question>${turn.question}</side_question>\n<answer>${turn.answer}</answer>`,
    )
    .join("\n\n");
  const preamble = thread
    ? `${SIDE_QUESTION_REMINDER}\n\nEarlier in this side thread:\n\n${thread}`
    : SIDE_QUESTION_REMINDER;
  return {
    type: "user",
    message: {
      role: "user",
      content: [
        { type: "text", text: preamble },
        ...input.images.map((image) => ({
          type: "image" as const,
          source: { type: "base64" as const, media_type: image.mimeType, data: image.data },
        })),
        { type: "text", text: input.question },
      ],
    },
    parent_tool_use_id: null,
    session_id: input.sessionId,
  };
}

const denyTool: CanUseTool = async () => ({ behavior: "deny", message: TOOL_DENIED });

/**
 * The session's launch options turned into a fork's: resume the transcript into a new session
 * (when there is one), one turn, tools disabled and no session hooks or MCP servers.
 */
export function sideQuestionForkOptions(input: {
  base: ClaudeOptions;
  resumeSessionId: string | null;
  thinking: ClaudeOptions["thinking"];
  effort: ClaudeOptions["effort"];
  abortController: AbortController;
  stderr: (data: string) => void;
}): ClaudeOptions {
  const { cwd, env, model, pathToClaudeCodeExecutable, systemPrompt } = input.base;
  return {
    cwd,
    env,
    model,
    pathToClaudeCodeExecutable,
    systemPrompt,
    settingSources: [],
    settings: { disableAllHooks: true },
    strictMcpConfig: true,
    mcpServers: {},
    tools: [],
    ...(input.resumeSessionId ? { resume: input.resumeSessionId, forkSession: true } : {}),
    ...(input.thinking ? { thinking: input.thinking } : {}),
    ...(input.effort ? { effort: input.effort } : {}),
    permissionMode: "default",
    canUseTool: denyTool,
    maxTurns: 1,
    includePartialMessages: false,
    enableFileCheckpointing: false,
    persistSession: false,
    abortController: input.abortController,
    stderr: input.stderr,
  };
}

async function* single(message: SDKUserMessage): AsyncGenerator<SDKUserMessage> {
  yield message;
}

function assistantText(message: SDKMessage): string {
  if (message.type !== "assistant") return "";
  const content: unknown = message.message.content;
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .flatMap((block: unknown) =>
      typeof block === "object" &&
      block !== null &&
      "type" in block &&
      block.type === "text" &&
      "text" in block &&
      typeof block.text === "string"
        ? [block.text]
        : [],
    )
    .join("");
}

/**
 * Runs the fork and returns its answer. `onSessionId` gets the fork's session id as soon as it is
 * known, so its transcript can be deleted even when the run fails. A run that ends without text,
 * or with an error result and no text, throws.
 */
export async function runSideQuestionFork(input: {
  launch: (prompt: AsyncIterable<SDKUserMessage>) => Query;
  message: SDKUserMessage;
  onSessionId: (sessionId: string) => void;
  signal: AbortSignal;
}): Promise<string> {
  input.signal.throwIfAborted();
  const query = input.launch(single(input.message));
  const parts: string[] = [];
  let forkSessionId: string | null = null;
  let failure: string | null = null;
  try {
    const messages = query[Symbol.asyncIterator]();
    while (true) {
      const next = await abortable(messages.next(), input.signal);
      if (next.done) break;
      const message = next.value;
      if (!forkSessionId && "session_id" in message && typeof message.session_id === "string") {
        forkSessionId = message.session_id || null;
        if (forkSessionId) input.onSessionId(forkSessionId);
      }
      const text = assistantText(message).trim();
      if (text) parts.push(text);
      if (message.type === "result") {
        if (message.subtype !== "success" && message.subtype !== "error_max_turns") {
          failure =
            "errors" in message && message.errors.length > 0
              ? message.errors.join("\n")
              : `Claude ended the side question with ${message.subtype}.`;
        }
        break;
      }
    }
  } finally {
    query.close();
  }
  const answer = parts.join("\n\n").trim();
  if (answer) return answer;
  throw new Error(failure ?? "Claude did not answer the side question.");
}
