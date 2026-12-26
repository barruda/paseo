import { afterEach, describe, expect, it } from "vitest";
import { createMcpClient, type McpClient } from "./mcp-client";

// A stand-in MCP server: "slow" never answers, "die" exits, "fail" returns an error result.
const SERVER = `
const say = (m) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...m }) + "\\n");
require("readline").createInterface({ input: process.stdin }).on("line", (line) => {
  const m = JSON.parse(line);
  if (m.method === "initialize") return say({ id: m.id, result: {} });
  if (m.method !== "tools/call") return;
  const { name, arguments: a } = m.params;
  if (name === "slow") return;
  if (name === "die") return process.exit(1);
  say({ id: m.id, result: { isError: name === "fail", content: [{ type: "text", text: name + " " + process.pid + " " + JSON.stringify(a) + (process.env.AM_TEST ?? "") }] } });
});`;
let client: McpClient | undefined;
const start = () => {
  client = createMcpClient(async () => ({
    command: process.execPath,
    args: ["-e", SERVER],
    env: { AM_TEST: "!" },
  }));
  return client;
};
const never = new AbortController().signal;
afterEach(() => client?.close());

describe("createMcpClient", () => {
  it("shares one process between calls and passes the environment", async () => {
    const mcp = start();
    const [a, b] = await Promise.all([mcp.call("x", { n: 1 }, never), mcp.call("x", {}, never)]);
    expect(a).toMatch(/^x \d+ \{"n":1\}!$/);
    expect(a.split(" ")[1]).toBe(b.split(" ")[1]);
  });
  it("rejects with the text of an error result", async () => {
    await expect(start().call("fail", {}, never)).rejects.toThrow(/^fail/);
  });
  it("starts again after the process dies", async () => {
    const mcp = start();
    await expect(mcp.call("die", {}, never)).rejects.toThrow("desconectou");
    expect(await mcp.call("x", {}, never)).toMatch(/^x/);
  });
  it("stops waiting when aborted", async () => {
    const mcp = start();
    await mcp.call("x", {}, never);
    const abort = new AbortController();
    const slow = mcp.call("slow", {}, abort.signal);
    setTimeout(() => abort.abort(), 20);
    await expect(slow).rejects.toThrow("Parado pelo usuário");
  });
});
