import { expect, it } from "vitest";
import { z } from "zod";
import { defineAgentTool } from "@getpaseo/plugin/server";
import { toolsVersion } from "./chat";

const tool = (description: string, input: z.ZodType = z.object({})) =>
  defineAgentTool({ name: "am_x", description, input, execute: async () => ({ text: "" }) });

it("toolsVersion changes with a description or an input, and only then", () => {
  const version = toolsVersion([tool("Does x.")]);
  expect(toolsVersion([tool("Does x.")])).toBe(version);
  expect(toolsVersion([tool("Does y.")])).not.toBe(version);
  expect(toolsVersion([tool("Does x.", z.object({ a: z.string() }))])).not.toBe(version);
});
