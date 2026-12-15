// CUSTOM(recurring-tasks): what an agent started with "Include system and agent prompt" off gets.
import { isClaudeProvider } from "./profiles";

/** The built-in tools a minimal Claude agent keeps; the full set is ~35k tokens of schemas. */
export const MINIMAL_CLAUDE_TOOLS = "Bash,Read,Edit,Write,Glob,Grep";

/**
 * Provider options that keep a Claude agent's context near 9k tokens (measured with the CLI: 55k
 * by default): no skills or slash commands, no MCP servers, no user/project settings (so no
 * CLAUDE.md, hooks or memory, through `settingSources: []`), and six built-in tools. Other providers have nothing to switch
 * off here, so they get the bare prompt alone.
 */
export function minimalProviderOptions(
  provider: string,
): Record<string, unknown> | undefined {
  if (!isClaudeProvider(provider)) return undefined;
  return {
    skills: [],
    // Needs a daemon that knows `settingSources`; an older one rejects the option.
    settingSources: [],
    extraArgs: {
      "strict-mcp-config": null,
      "disable-slash-commands": null,
      tools: MINIMAL_CLAUDE_TOOLS,
    },
  };
}

/** The first message of a minimal agent: the ticket as the user wrote it, nothing added. */
export function minimalPrompt(ticket: { title: string; body: string }): string {
  return ticket.body.trim() || ticket.title.trim();
}
