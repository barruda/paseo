// CUSTOM(btw): which path a side question takes, and what reaches the SDK on each.
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import type { Query, SDKMessage, SDKUserMessage } from "@anthropic-ai/claude-agent-sdk";
import { createTestLogger } from "../../../../test-utils/test-logger.js";
import { sideQuestionForkOptions } from "./side-question-fork.js";
import { ClaudeAgentClient } from "./agent.js";
import { claudeProjectDir } from "./project-dir.js";
import type { ClaudeOptions, ClaudeQueryInput } from "./query.js";

const FORK_SESSION_ID = "btw-fork-test-session";
let configDir: string;
const previousConfigDir = process.env.CLAUDE_CONFIG_DIR;

// The fork deletes its transcript under the Claude config dir; keep that away from ~/.claude.
beforeEach(async () => {
  configDir = await mkdtemp(path.join(tmpdir(), "paseo-btw-claude-"));
  process.env.CLAUDE_CONFIG_DIR = configDir;
});

afterEach(async () => {
  if (previousConfigDir === undefined) delete process.env.CLAUDE_CONFIG_DIR;
  else process.env.CLAUDE_CONFIG_DIR = previousConfigDir;
  await rm(configDir, { recursive: true, force: true });
});

async function writeTranscript(sessionId: string = FORK_SESSION_ID): Promise<string> {
  const dir = await claudeProjectDir(process.cwd(), { configDir });
  await mkdir(dir, { recursive: true });
  const file = path.join(dir, `${sessionId}.jsonl`);
  await writeFile(file, "{}\n");
  return file;
}

// The session's own process: it never runs a turn here and answers side_question requests.
class MainQuery {
  readonly sideQuestions: { question: string; history?: unknown }[] = [];
  private readonly output: AsyncGenerator<SDKMessage>;

  constructor(readonly input: ClaudeQueryInput) {
    this.output = this.events(input);
  }

  private async *events(input: ClaudeQueryInput): AsyncGenerator<SDKMessage> {
    if (typeof input.prompt === "string") throw new Error("Expected streaming input");
    for await (const _prompt of input.prompt) {
      // These tests send no turns; a turn would only see the session start.
      yield { type: "system", subtype: "init", session_id: "main-session" } as SDKMessage;
    }
  }

  async askSideQuestion(question: string, options?: { history?: unknown }) {
    this.sideQuestions.push({ question, history: options?.history });
    return { response: `live answer: ${question}` };
  }

  next() {
    return this.output.next();
  }
  return() {
    return this.output.return(undefined);
  }
  close() {}
  async interrupt() {}
  async setPermissionMode() {}
  async setModel() {}
  async applyFlagSettings() {}
  async supportedCommands() {
    return [];
  }
  [Symbol.asyncIterator]() {
    return this;
  }
}

// The one-off fork: reads its one message and answers, or fails without text.
class ForkQuery {
  message: SDKUserMessage | null = null;
  closed = false;
  private readonly output: AsyncGenerator<SDKMessage>;

  constructor(
    readonly input: ClaudeQueryInput,
    private readonly fails: boolean,
    private readonly onStarted?: () => void,
    private readonly beforeInit = false,
  ) {
    this.output = this.events(input);
  }

  private async *events(input: ClaudeQueryInput): AsyncGenerator<SDKMessage> {
    if (typeof input.prompt === "string") throw new Error("Expected streaming input");
    for await (const message of input.prompt) {
      this.message = message;
      if (!this.beforeInit) {
        yield { type: "system", subtype: "init", session_id: FORK_SESSION_ID } as SDKMessage;
      }
      if (this.onStarted) {
        this.onStarted();
        await new Promise(() => {});
      }
      if (this.fails) {
        yield {
          type: "result",
          subtype: "error_during_execution",
          session_id: FORK_SESSION_ID,
          errors: ["API Error: 400 image too large"],
        } as SDKMessage;
        return;
      }
      yield {
        type: "assistant",
        session_id: FORK_SESSION_ID,
        message: { content: [{ type: "text", text: "fork answer" }] },
      } as SDKMessage;
      yield { type: "result", subtype: "success", session_id: FORK_SESSION_ID } as SDKMessage;
    }
  }

  next() {
    return this.output.next();
  }
  return() {
    return this.output.return(undefined);
  }
  close() {
    this.closed = true;
  }
  [Symbol.asyncIterator]() {
    return this;
  }
}

async function createSession(
  options: {
    forkFails?: boolean;
    onForkStarted?: () => void;
    beforeInit?: boolean;
    thinkingOptionId?: string;
    resumeSessionId?: string;
  } = {},
) {
  const mains: MainQuery[] = [];
  const forks: ForkQuery[] = [];
  const client = new ClaudeAgentClient({
    logger: createTestLogger(),
    resolveBinary: async () => "/test/claude",
    queryFactory: (input) => {
      if (input.options.maxTurns === 1) {
        const fork = new ForkQuery(
          input,
          options.forkFails === true,
          options.onForkStarted,
          options.beforeInit,
        );
        forks.push(fork);
        return fork as unknown as Query;
      }
      const main = new MainQuery(input);
      mains.push(main);
      return main as unknown as Query;
    },
  });
  const config = {
    provider: "claude" as const,
    cwd: process.cwd(),
    model: "claude-haiku-5-5",
    modeId: "auto",
    thinkingOptionId: options.thinkingOptionId ?? "low",
  };
  const session = options.resumeSessionId
    ? await client.resumeSession({ provider: "claude", sessionId: options.resumeSessionId }, config)
    : await client.createSession(config);
  return { session, mains, forks };
}

const png = { data: "aGVsbG8=", mimeType: "image/png" };

test("a text question with the session's effort uses the live side_question", async () => {
  const { session, mains, forks } = await createSession();
  try {
    await expect(session.askSideQuestion!("what changed?")).resolves.toBe(
      "live answer: what changed?",
    );
    await expect(
      session.askSideQuestion!("and now?", {
        thinkingOptionId: "low",
        history: [{ question: "what changed?", answer: "two files" }],
      }),
    ).resolves.toBe("live answer: and now?");
    expect(mains[0]?.sideQuestions).toEqual([
      { question: "what changed?", history: undefined },
      { question: "and now?", history: [{ question: "what changed?", response: "two files" }] },
    ]);
    expect(forks).toEqual([]);
  } finally {
    await session.close();
  }
});

test("a question with an image goes to a fork that sees the image, with no tools", async () => {
  const { session, mains, forks } = await createSession();
  try {
    await expect(
      session.askSideQuestion!("what is in it?", { images: [png], thinkingOptionId: "low" }),
    ).resolves.toBe("fork answer");
    expect(mains).toEqual([]);
    const fork = forks[0]!;
    expect(fork.closed).toBe(true);
    expect(fork.input.options).toMatchObject({
      effort: "low",
      maxTurns: 1,
      permissionMode: "default",
      model: "claude-haiku-5-5",
    });
    expect(fork.input.options.hooks).toBeUndefined();
    await expect(
      fork.input.options.canUseTool!("Bash", { command: "ls" }, {
        signal: new AbortController().signal,
        suggestions: [],
        toolUseID: "tool-1",
      } as never),
    ).resolves.toMatchObject({ behavior: "deny" });
    const content = fork.message?.message.content;
    expect(content).toEqual([
      { type: "text", text: expect.stringContaining("This is a side question from the user") },
      { type: "image", source: { type: "base64", media_type: "image/png", data: "aGVsbG8=" } },
      { type: "text", text: "what is in it?" },
    ]);
  } finally {
    await session.close();
  }
});

test("a question with another effort goes to a fork launched with that effort", async () => {
  const { session, mains, forks } = await createSession();
  try {
    await expect(
      session.askSideQuestion!("think harder", {
        thinkingOptionId: "high",
        history: [{ question: "first", answer: "one" }],
      }),
    ).resolves.toBe("fork answer");
    expect(mains).toEqual([]);
    expect(forks[0]?.input.options.effort).toBe("high");
    const content = forks[0]?.message?.message.content;
    expect(content).toEqual([
      {
        type: "text",
        text: expect.stringContaining("<side_question>first</side_question>\n<answer>one</answer>"),
      },
      { type: "text", text: "think harder" },
    ]);
  } finally {
    await session.close();
  }
});

test("after a live effort change, that effort uses the live side_question again", async () => {
  const { session, mains, forks } = await createSession();
  try {
    await session.askSideQuestion!("warm up");
    await session.setThinkingOption!("high");
    await expect(session.askSideQuestion!("now?", { thinkingOptionId: "high" })).resolves.toBe(
      "live answer: now?",
    );
    expect(mains).toHaveLength(1);
    expect(forks).toEqual([]);
  } finally {
    await session.close();
  }
});

test("a fork deletes its transcript, also when it fails", async () => {
  const answered = await createSession();
  try {
    const transcript = await writeTranscript();
    await answered.session.askSideQuestion!("what is in it?", { images: [png] });
    expect(existsSync(transcript)).toBe(false);
  } finally {
    await answered.session.close();
  }

  const failing = await createSession({ forkFails: true });
  try {
    const transcript = await writeTranscript();
    await expect(
      failing.session.askSideQuestion!("what is in it?", { images: [png] }),
    ).rejects.toThrow("API Error: 400 image too large");
    expect(failing.forks[0]?.closed).toBe(true);
    expect(existsSync(transcript)).toBe(false);
  } finally {
    await failing.session.close();
  }
});

test("fork launch suppresses configured startup hooks and MCP without changing main options", () => {
  const started: string[] = [];
  const startup = async () => {
    started.push("SDK hook");
    return {};
  };
  const simulateStartup = (options: ClaudeOptions) => {
    const settings = typeof options.settings === "object" ? options.settings : undefined;
    if (!settings?.disableAllHooks) {
      if (options.settingSources?.includes("project")) started.push("project hook");
      if (settings?.hooks?.SessionStart?.length) started.push("settings hook");
      if (options.hooks?.SessionStart?.length) started.push("SDK hook");
    }
    if (!options.strictMcpConfig) started.push("project MCP");
    started.push(...Object.keys(options.mcpServers ?? {}));
  };
  const main = {
    settingSources: ["project" as const],
    hooks: { SessionStart: [{ hooks: [startup] }] },
    settings: {
      hooks: {
        SessionStart: [{ hooks: [{ type: "command" as const, command: "synthetic-hook" }] }],
      },
    },
    mcpServers: { synthetic: { command: "synthetic-mcp" } },
    extraArgs: { "mcp-config": "synthetic.json", settings: "synthetic-settings.json" },
  };
  const fork = sideQuestionForkOptions({
    base: main,
    resumeSessionId: "main",
    thinking: undefined,
    effort: undefined,
    abortController: new AbortController(),
    stderr: () => {},
  });
  expect(fork.hooks?.SessionStart).toBeUndefined();
  expect(fork.settings).toEqual({ disableAllHooks: true });
  expect(fork.settingSources).toEqual([]);
  expect(fork.extraArgs).toBeUndefined();
  expect(fork.strictMcpConfig).toBe(true);
  expect(fork.mcpServers).toEqual({});
  expect(fork.tools).toEqual([]);
  simulateStartup(fork);
  expect(started).toEqual([]);
  simulateStartup(main);
  expect(started).toEqual([
    "project hook",
    "settings hook",
    "SDK hook",
    "project MCP",
    "synthetic",
  ]);
  expect(main.hooks.SessionStart[0]?.hooks).toEqual([startup]);
  expect(main.mcpServers.synthetic.command).toBe("synthetic-mcp");
});

test("an already cancelled request launches neither query", async () => {
  const { session, mains, forks } = await createSession();
  try {
    await expect(
      session.askSideQuestion!("image", {
        images: [png],
        signal: AbortSignal.abort(new Error("cancelled")),
      }),
    ).rejects.toThrow("cancelled");
    expect(mains).toEqual([]);
    expect(forks).toEqual([]);
  } finally {
    await session.close();
  }
});

test("cancelling a stalled fork closes it and deletes its transcript", async () => {
  const controller = new AbortController();
  const { session, mains, forks } = await createSession({
    onForkStarted: () => controller.abort(new Error("cancelled")),
  });
  try {
    await session.askSideQuestion!("warm up main");
    const transcript = await writeTranscript();
    await expect(
      session.askSideQuestion!("image", {
        images: [png],
        signal: controller.signal,
      }),
    ).rejects.toThrow("cancelled");
    expect(forks[0]?.closed).toBe(true);
    expect(existsSync(transcript)).toBe(false);
    await expect(session.askSideQuestion!("still open?")).resolves.toBe("live answer: still open?");
    expect(mains).toHaveLength(1);
  } finally {
    await session.close();
  }
});

test("cancelling before init signals and closes the fork while the main transcript stays intact", async () => {
  const controller = new AbortController();
  const transcript = await writeTranscript("main-session");
  const { session, forks } = await createSession({
    resumeSessionId: "main-session",
    beforeInit: true,
    onForkStarted: () => controller.abort(new Error("disconnected before init")),
  });
  try {
    await expect(
      session.askSideQuestion!("image", { images: [png], signal: controller.signal }),
    ).rejects.toThrow("disconnected before init");
    expect(forks).toHaveLength(1);
    expect(forks[0]?.input.options).toMatchObject({
      resume: "main-session",
      forkSession: true,
      persistSession: false,
    });
    expect(forks[0]?.input.options.abortController?.signal.reason).toBe(controller.signal.reason);
    expect(forks[0]?.closed).toBe(true);
    expect(await readFile(transcript, "utf8")).toBe("{}\n");
  } finally {
    await session.close();
  }
});

test("a replacement session starts with its saved effort", async () => {
  const { session, mains } = await createSession({ thinkingOptionId: "high" });
  try {
    await expect(session.askSideQuestion!("reopened?", { thinkingOptionId: "high" })).resolves.toBe(
      "live answer: reopened?",
    );
    expect(mains[0]?.input.options.effort).toBe("high");
  } finally {
    await session.close();
  }
});
