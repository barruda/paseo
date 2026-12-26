import type { AgentToolDefinition } from "@getpaseo/plugin/server";
import type { McpClient } from "../mcp-client";
import type { PhoneLink } from "../phone-link";
import type { PhoneScreen } from "../phone-screen";
import type { ToolDeps } from "../tooling";
import type { GuiGate } from "../gui-policy";
import { brainTools } from "./brain";
import { browserTools } from "./browser";
import { clockTools } from "./clock";
import { guiTools } from "./gui";
import { phoneTools } from "./phone";
import { phoneControlTools } from "./phone-control";
import { projectManagerTools } from "./project-manager";
import { systemTools } from "./system";
import { windowTools } from "./windows";

export function assistantTools(
  deps: ToolDeps,
  browser: McpClient,
  gate: GuiGate,
  phone: PhoneScreen,
  link: PhoneLink,
  notion: Pick<McpClient, "call">,
): AgentToolDefinition[] {
  return [
    ...systemTools(deps),
    ...projectManagerTools(deps, phone),
    ...clockTools(deps, link),
    ...brainTools(deps, notion, link),
    ...browserTools(deps, browser),
    ...guiTools(deps, gate),
    ...windowTools(deps, gate),
    ...phoneTools(deps, phone),
    ...phoneControlTools(deps, gate, link),
  ];
}
