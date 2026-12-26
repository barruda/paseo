import type { AgentToolDefinition } from "@getpaseo/plugin/server";
import type { McpClient } from "../mcp-client";
import type { ToolDeps } from "../tooling";
import { browserTools } from "./browser";
import { systemTools } from "./system";

export function assistantTools(deps: ToolDeps, browser: McpClient): AgentToolDefinition[] {
  return [...systemTools(deps), ...browserTools(deps, browser)];
}
