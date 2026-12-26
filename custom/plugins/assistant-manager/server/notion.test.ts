import { expect, it } from "vitest";
import { createNotion, readCall } from "./notion";

const ARGS = { id: "x", note: 'aspas " e\nlinha' };
const line = (...content: unknown[]) => JSON.stringify({ type: "x", message: { content } });
const use = (input: unknown, name = "mcp__claude_ai_Notion__notion-fetch") =>
  line({ type: "tool_use", id: "t1", name, input });
const result = (text: string, is_error = false) =>
  line({ type: "tool_result", tool_use_id: "t1", content: [{ type: "text", text }], is_error });
const read = (...lines: string[]) => readCall(lines.join("\n"), "notion-fetch", ARGS);

it("returns the tool's own result, not what the model says", () => {
  const said = line({ type: "text", text: "outra coisa" });
  expect(read("lixo", use(ARGS), result("certo"), said)).toBe("certo");
});

it("fails when the call was changed, repeated, refused or never made", () => {
  expect(() => read(use({ ...ARGS, id: "y" }), result("a"))).toThrow("diferente");
  expect(() => read(use(ARGS, "mcp__claude_ai_Notion__notion-delete-pages"))).toThrow("diferente");
  expect(() => read(use(ARGS), use(ARGS), result("a"))).toThrow("diferente");
  expect(() => read(use(ARGS), result("sem acesso", true))).toThrow("sem acesso");
  expect(() => read(line({ type: "text", text: "ok" }))).toThrow("não respondeu");
});

it("only runs the four tools it needs", async () => {
  let ran = 0;
  const notion = createNotion(async () => {
    ran += 1;
    return "";
  });
  const signal = new AbortController().signal;
  await expect(notion.call("notion-delete-pages", {}, signal)).rejects.toThrow("Não faço isso");
  expect(ran).toBe(0);
});
