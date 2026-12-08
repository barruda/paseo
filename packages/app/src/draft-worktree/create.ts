import type {
  CreateWorkspaceRequestOptions,
  DaemonClient,
} from "@getpaseo/client/internal/daemon-client";
import type { AgentSnapshotPayload } from "@getpaseo/protocol/messages";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { normalizeWorkspaceDescriptor } from "@/stores/session-store";
import { type DraftWorktreeRequest, resolveDraftWorktreeNames } from "./model";

// CUSTOM(draft-worktree): creates the worktree, its workspace and the session's agent in one
// request, the way New workspace does, so the first message also names the branch when the user
// typed no name.
export function prepareDraftAgentInWorktree(input: {
  serverId: string;
  creationKey: string;
  sourceDirectory: string;
  worktree: DraftWorktreeRequest;
  agent: NonNullable<CreateWorkspaceRequestOptions["agent"]>;
}) {
  const prompt = input.agent.initialPrompt?.trim();
  const request = {
    idempotencyKey: input.creationKey,
    agent: input.agent,
    source: {
      kind: "worktree" as const,
      cwd: input.sourceDirectory,
      projectId: input.worktree.projectId,
      ...resolveDraftWorktreeNames(input.worktree.name),
      ...(input.worktree.baseBranch ? { refName: input.worktree.baseBranch } : {}),
    },
    ...(prompt ? { firstAgentContext: { prompt } } : {}),
  };
  return async (client: DaemonClient): Promise<AgentSnapshotPayload> => {
    const payload = await client.createWorkspace(request);
    if (payload.error || !payload.workspace || !payload.agent) {
      throw new Error(payload.error ?? "Could not create the worktree");
    }
    getHostRuntimeStore().acceptWorkspaceSnapshots(input.serverId, [
      { ...normalizeWorkspaceDescriptor(payload.workspace), status: "running" },
    ]);
    return payload.agent;
  };
}
