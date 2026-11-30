// CUSTOM(scoped-pm): what a scoped Project Manager's chat starts with, built from files on every
// creation (no seed-once system-prompt.md): the generic role, a scope paragraph, the shared
// pm-role.md and the PM's own pm.md. The folders are Claude Code plugins outside Paseo.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { splitFrontmatter } from "../../shared/factory/frontmatter";
import {
  buildAgentProfile,
  isClaudeProvider,
  type AgentProfile,
} from "../profiles";
import { scanSkills } from "../profile-skills";
import {
  SCOPED_MEMORY_NOTE,
  SCOPED_REPLY_PROTOCOL_RULE,
  SCOPED_ROLE_BODY,
} from "./chat";
import type { ScopeDef } from "./scopes";

async function readOptional(file: string): Promise<string> {
  try {
    return await readFile(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return "";
    throw error;
  }
}

/** A Markdown file's text without its YAML frontmatter, trimmed. */
export function markdownBody(text: string): string {
  return (splitFrontmatter(text)?.body ?? text).trim();
}

/** The sentence that confines the chat to its projects. */
export function scopeParagraph(name: string, projectNames: string[]): string {
  const list = projectNames.join(", ");
  return `You are ${name}, the Project Manager of ${list} only. You never see or act on other projects' tasks; the global Project Manager owns them.`;
}

/**
 * CUSTOM(scoped-pm): what Claude gets as plugins and `autoMemoryDirectory`, spelled out in the
 * prompt for a provider that has neither (Codex, OpenCode...): the skills with their paths, and
 * the memory folder.
 */
export async function nonClaudeSections(scope: ScopeDef): Promise<string> {
  const lines: string[] = [];
  for (const root of [scope.shared, scope.home]) {
    if (!root) continue;
    for (const skill of await scanSkills(path.join(root, "skills")))
      lines.push(
        `- ${skill.declared || skill.folder}: ${skill.description || "(no description)"} (${path.resolve(skill.file)})`,
      );
  }
  const sections: string[] = [];
  if (lines.length)
    sections.push(
      [
        "## Skills",
        "These skills are yours. When the task matches one, read its SKILL.md first and follow it:",
        ...lines,
      ].join("\n"),
    );
  if (scope.home) {
    const memory = path.join(path.resolve(scope.home), "memory");
    sections.push(
      [
        "## Memory",
        `Your memory folder is ${memory}. At the start of every conversation read ${path.join(memory, "MEMORY.md")} (it may not exist yet) and the files it points to.`,
        "Save what is worth keeping across conversations (decisions, the user's preferences, facts about the project) as one file per fact in that folder, and add one index line per file to MEMORY.md: `- [title](file.md): one line on what it holds`. Update or delete a file when its fact changes.",
      ].join("\n"),
    );
  }
  return sections.join("\n\n");
}

export async function scopedSystemPrompt(
  scope: ScopeDef,
  projectNames: string[],
  provider = "claude",
): Promise<string> {
  const shared = scope.shared
    ? markdownBody(await readOptional(path.join(scope.shared, "pm-role.md")))
    : "";
  const own = scope.home
    ? markdownBody(await readOptional(path.join(scope.home, "pm.md")))
    : "";
  return [
    SCOPED_ROLE_BODY,
    scopeParagraph(scope.name, projectNames),
    shared,
    own,
    isClaudeProvider(provider) ? "" : await nonClaudeSections(scope),
    SCOPED_MEMORY_NOTE,
    SCOPED_REPLY_PROTOCOL_RULE,
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** Writes `.claude-plugin/plugin.json` when the folder has none; never replaces a manifest. */
async function ensureManifest(directory: string, name: string): Promise<void> {
  await mkdir(path.join(directory, ".claude-plugin"), { recursive: true });
  try {
    await writeFile(
      path.join(directory, ".claude-plugin", "plugin.json"),
      `${JSON.stringify({ name }, null, 2)}\n`,
      { encoding: "utf8", flag: "wx" },
    );
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
  }
}

/**
 * The system prompt and provider options of a scoped PM's new chat. Claude gets two local plugins
 * (`shared` and `home`, with every skill allowed) and `home/memory` as its auto-memory folder;
 * another provider gets the prompt alone.
 */
export async function scopedAgentProfile(input: {
  scope: ScopeDef;
  projectNames: string[];
  provider: string;
}): Promise<AgentProfile> {
  const { scope } = input;
  if (!scope.home) throw new Error(`${scope.name} has no home folder`);
  const plugins: string[] = [];
  if (scope.shared) {
    await ensureManifest(scope.shared, "pm-shared");
    plugins.push(scope.shared);
  }
  await ensureManifest(scope.home, `pm-${scope.id}`);
  await mkdir(path.join(scope.home, "memory"), { recursive: true });
  plugins.push(scope.home);
  return buildAgentProfile({
    provider: input.provider,
    profile: {
      directory: scope.home,
      pluginName: `pm-${scope.id}`,
      systemPrompt: await scopedSystemPrompt(
        scope,
        input.projectNames,
        input.provider,
      ),
      ownSkills: [],
    },
    skills: { mode: "all", names: [] },
    memory: true,
    plugins,
  });
}
