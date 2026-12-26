import type { AgentToolDefinition } from "@getpaseo/plugin/server";
import type { McpClient } from "../mcp-client";
import type { ToolDeps } from "../tooling";
import type { GuiGate } from "../gui-policy";
import { browserTools } from "./browser";
import { guiTools } from "./gui";
import { systemTools } from "./system";

export function assistantTools(
  deps: ToolDeps,
  browser: McpClient,
  gate: GuiGate,
): AgentToolDefinition[] {
  return [...systemTools(deps), ...browserTools(deps, browser), ...guiTools(deps, gate)];
}
