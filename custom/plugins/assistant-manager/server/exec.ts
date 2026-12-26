import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execute = promisify(execFile);

export interface ExecOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
}
/**
 * Runs a program with an argument list (never a shell) and resolves with its stdout. When the
 * program fails, the error carries what it printed in `stdout`.
 */
export type Exec = (file: string, args: string[], options?: ExecOptions) => Promise<string>;

export const exec: Exec = async (file, args, options = {}) => {
  const { stdout } = await execute(file, args, {
    signal: options.signal,
    timeout: options.timeoutMs ?? 10_000,
    maxBuffer: 8 * 1024 * 1024,
    encoding: "utf8",
  });
  return stdout;
};

export function stdoutOf(error: unknown): string {
  const stdout = (error as { stdout?: unknown } | null)?.stdout;
  return typeof stdout === "string" ? stdout : "";
}
