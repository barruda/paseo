import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { defineAgentTool } from "@getpaseo/plugin/server";
import { Chat, toolsVersion } from "./chat";

const tool = (description: string, input: z.ZodType = z.object({})) =>
  defineAgentTool({ name: "am_x", description, input, execute: async () => ({ text: "" }) });

it("toolsVersion changes with a description or an input, and only then", () => {
  const version = toolsVersion([tool("Does x.")]);
  expect(toolsVersion([tool("Does x.")])).toBe(version);
  expect(toolsVersion([tool("Does y.")])).not.toBe(version);
  expect(toolsVersion([tool("Does x.", z.object({ a: z.string() }))])).not.toBe(version);
});

/** A Paseo that keeps projects and workspaces the way the daemon does. */
function fakePaseo() {
  const projects: { projectId: string; projectRootPath: string }[] = [];
  const workspaces = new Map<string, { path: string; projectId: string; archived: boolean }>();
  const agents = new Map<string, { workspaceId: string; archivedAt: string | null }>();
  let failNextAgent = false;
  const archiveWorkspace = async (id: string) => {
    workspaces.get(id)!.archived = true;
  };
  const paseo = {
    projects: { list: async () => ({ projects }) },
    workspaces: {
      create: async ({ source }: { source: { path: string; projectId?: string } }) => {
        let projectId = source.projectId;
        if (!projectId) {
          projectId = `prj${projects.length}`;
          projects.push({ projectId, projectRootPath: source.path });
        }
        const id = `wks${workspaces.size}`;
        workspaces.set(id, { path: source.path, projectId, archived: false });
        return {
          projectId,
          archive: () => archiveWorkspace(id),
          agents: {
            create: async () => {
              if (failNextAgent) {
                failNextAgent = false;
                throw new Error("no provider");
              }
              const agentId = `agent${agents.size}`;
              agents.set(agentId, { workspaceId: id, archivedAt: null });
              return { id: agentId };
            },
          },
        };
      },
      archive: archiveWorkspace,
    },
    agents: {
      ref: (id: string) => ({
        refresh: async () => ({ agent: agents.get(id)! }),
        archive: async () => {
          agents.get(id)!.archivedAt = "now";
        },
      }),
    },
  };
  return {
    api: paseo as unknown as Parameters<Chat["open"]>[0],
    projects,
    open: () => [...workspaces.values()].filter((workspace) => !workspace.archived),
    failAgent: () => {
      failNextAgent = true;
    },
  };
}

describe("Chat folders", () => {
  let directory: string;
  beforeEach(async () => {
    directory = await mkdtemp(path.join(tmpdir(), "assistant-manager-chat-"));
  });
  afterEach(() => rm(directory, { recursive: true, force: true }));
  const chatOf = (version: string) => new Chat(directory, [], version, () => undefined);

  it("keeps one project, one workspace and one version's folder", async () => {
    const paseo = fakePaseo();
    await writeFile(path.join(directory, "models.json"), "{}");
    await chatOf("aaaaaaaa").open(paseo.api);
    await chatOf("aaaaaaaa").open(paseo.api, true);
    await chatOf("bbbbbbbb").open(paseo.api);

    expect(paseo.projects.map((project) => project.projectRootPath)).toEqual([
      path.join(directory, "chat"),
    ]);
    expect(paseo.open().map((workspace) => workspace.path)).toEqual([
      path.join(directory, "chat-bbbbbbbb"),
    ]);
    expect((await readdir(directory)).sort()).toEqual([
      "chat",
      "chat-bbbbbbbb",
      "models.json",
      "state.json",
    ]);
  });

  it("leaves no workspace behind when the agent cannot be created", async () => {
    const paseo = fakePaseo();
    paseo.failAgent();
    await expect(chatOf("aaaaaaaa").open(paseo.api)).rejects.toThrow("no provider");
    expect(paseo.open()).toEqual([]);
  });
});
