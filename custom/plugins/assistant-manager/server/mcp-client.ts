// A minimal MCP client over stdio: one child process, JSON-RPC lines, started on the first call and
// kept, so Brave sees a single client. Enough for calling tools; nothing else of MCP is used.
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { createInterface } from "node:readline";

export interface McpCommand {
  command: string;
  args: string[];
  env: Record<string, string>;
}
export interface McpClient {
  /** Calls a tool and resolves with its text. An error result rejects with that text. */
  call(name: string, args: Record<string, unknown>, signal: AbortSignal): Promise<string>;
  close(): void;
}

const CALL_TIMEOUT_MS = 45_000;
const START_TIMEOUT_MS = 40_000;
const PROTOCOL_VERSION = "2025-06-18";

interface Reply {
  id?: number | string;
  method?: string;
  result?: { content?: { type: string; text?: string }[]; isError?: boolean };
  error?: { message: string };
}
interface Waiter {
  resolve(result: NonNullable<Reply["result"]>): void;
  reject(error: Error): void;
}

class Connection {
  private nextId = 1;
  private readonly waiters = new Map<number, Waiter>();
  closed = false;

  constructor(private readonly child: ChildProcessWithoutNullStreams) {
    createInterface({ input: child.stdout }).on("line", (line) => this.receive(line));
    child.stderr.resume(); // Never logged: it could name the user's pages.
    child.stdin.on("error", () => this.fail());
    child.on("error", () => this.fail());
    child.on("exit", () => this.fail());
  }

  request(
    method: string,
    params: Record<string, unknown>,
    signal: AbortSignal,
  ): Promise<NonNullable<Reply["result"]>> {
    if (this.closed) return Promise.reject(new Error("O navegador desconectou."));
    if (signal.aborted) return Promise.reject(reasonOf(signal));
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const abort = () => {
        this.waiters.delete(id);
        this.send({ method: "notifications/cancelled", params: { requestId: id } });
        reject(reasonOf(signal));
      };
      const done = () => {
        this.waiters.delete(id);
        signal.removeEventListener("abort", abort);
      };
      this.waiters.set(id, {
        resolve: (result) => {
          done();
          resolve(result);
        },
        reject: (error) => {
          done();
          reject(error);
        },
      });
      signal.addEventListener("abort", abort, { once: true });
      this.send({ id, method, params });
    });
  }

  notify(method: string): void {
    this.send({ method });
  }

  close(): void {
    this.fail();
    this.child.kill();
  }

  private send(message: Record<string, unknown>): void {
    if (this.closed) return;
    this.child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`);
  }

  private receive(line: string): void {
    let reply: Reply;
    try {
      reply = JSON.parse(line) as Reply;
    } catch {
      return;
    }
    if (reply.method) {
      // A request from the server (roots, sampling): we offer none of them.
      if (reply.id !== undefined)
        this.send({ id: reply.id, error: { code: -32601, message: "Not supported" } });
      return;
    }
    const waiter = typeof reply.id === "number" ? this.waiters.get(reply.id) : undefined;
    if (!waiter) return;
    if (reply.error) waiter.reject(new Error(reply.error.message));
    else waiter.resolve(reply.result ?? {});
  }

  private fail(): void {
    this.closed = true;
    for (const waiter of this.waiters.values())
      waiter.reject(new Error("O navegador desconectou."));
  }
}

function reasonOf(signal: AbortSignal): Error {
  return signal.reason instanceof DOMException && signal.reason.name === "TimeoutError"
    ? new Error("O navegador demorou demais.")
    : new Error("Parado pelo usuário");
}

export function createMcpClient(command: () => Promise<McpCommand>): McpClient {
  let connecting: Promise<Connection> | null = null;
  let live: Connection | null = null;
  let disposed = false;

  const connect = async (): Promise<Connection> => {
    const { command: file, args, env } = await command();
    if (disposed) throw new Error("O navegador desconectou.");
    const connection = new Connection(
      spawn(file, args, { env: { ...process.env, ...env }, stdio: "pipe" }),
    );
    live = connection;
    try {
      await connection.request(
        "initialize",
        {
          protocolVersion: PROTOCOL_VERSION,
          capabilities: {},
          clientInfo: { name: "assistant-manager", version: "1.0.0" },
        },
        AbortSignal.timeout(START_TIMEOUT_MS),
      );
    } catch (error) {
      connection.close();
      throw error;
    }
    connection.notify("notifications/initialized");
    return connection;
  };
  /** One connection at a time; a dead or failed one is replaced on the next call. */
  const connected = async (): Promise<Connection> => {
    if (live?.closed) connecting = null;
    connecting ??= connect().catch((error: unknown) => {
      connecting = null;
      throw error;
    });
    return connecting;
  };

  return {
    async call(name, args, signal) {
      const connection = await connected();
      const result = await connection.request(
        "tools/call",
        { name, arguments: args },
        AbortSignal.any([signal, AbortSignal.timeout(CALL_TIMEOUT_MS)]),
      );
      const text = (result.content ?? []).map((part) => part.text ?? "").join("\n");
      if (result.isError) throw new Error(text.slice(0, 500) || "O navegador recusou a ação.");
      return text;
    },
    close() {
      disposed = true;
      live?.close();
    },
  };
}
