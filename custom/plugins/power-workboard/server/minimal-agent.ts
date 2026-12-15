// CUSTOM(recurring-tasks): what an agent started with "Include system and agent prompt" off gets.
import { isClaudeProvider } from "./profiles";

/** The built-in tools a minimal Claude agent keeps; the full set is ~35k tokens of schemas. */
export const MINIMAL_CLAUDE_TOOLS = "Bash,Read,Edit,Write,Glob,Grep";

/**
 * Trim the optional tools and context supplied by each provider. Keep shell access for jobs
 * whose descriptions ask the agent to run a command.
 */
export function minimalProviderOptions(
  provider: string,
): Record<string, unknown> | undefined {
  if (provider === "codex" || provider.startsWith("codex/")) {
    return {
      web_search: "disabled",
      features: {
        image_generation: false,
        view_image: false,
        browser_use: false,
        computer_use: false,
        apps: false,
        plugins: false,
        goals: false,
        sleep_tool: false,
        tool_suggest: false,
        hooks: false,
      },
      skills: { include_instructions: false },
      include_environment_context: false,
      include_apps_instructions: false,
    };
  }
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
