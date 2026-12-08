// CUSTOM(draft-project-browse): tab ownership survives focus changes and project moves.
import { collectAllTabs } from "@/stores/workspace-layout-actions";
import { useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import { deskTabs, useDesksStore } from "@/task-navigation/desks-store";
import type { WorkspaceTabTarget } from "@/workspace-tabs/model";

export function watchDraftDiscard(draftId: string, onDiscard: () => void): () => void {
  const matches = (target: WorkspaceTabTarget) =>
    target.kind === "draft" && target.draftId === draftId;
  let observing = true;
  const check = () => {
    if (!observing) return;
    const { layoutByWorkspace, sheetsByWorkspace, pendingOpenByWorkspace } =
      useWorkspaceLayoutStore.getState();
    if (
      useDesksStore
        .getState()
        .desks.some((desk) => deskTabs(desk).some((tab) => matches(tab.target))) ||
      Object.values(layoutByWorkspace).some((layout) =>
        collectAllTabs(layout.root).some((tab) => matches(tab.target)),
      ) ||
      Object.values(sheetsByWorkspace).some((sheets) =>
        sheets.some(({ tab }) => matches(tab.target)),
      ) ||
      Object.values(pendingOpenByWorkspace).some(({ target }) => matches(target))
    )
      return;
    cleanup();
    onDiscard();
  };
  // A deferred open removes its pending entry before inserting the destination tab.
  const scheduleCheck = () => queueMicrotask(check);
  const stopDesk = useDesksStore.subscribe(scheduleCheck);
  const stopWorkspace = useWorkspaceLayoutStore.subscribe(scheduleCheck);
  const cleanup = () => {
    observing = false;
    stopDesk();
    stopWorkspace();
  };
  // A confirmation can move the draft before the destination composer has mounted.
  check();
  return cleanup;
}

// CUSTOM(draft-project-browse): resolve the owner at completion, since moving to a Desk creates a new tab ID.
export function reconcileDraftTab(input: {
  draftId: string;
  serverId: string;
  workspaceId: string;
  agentId: string;
}): boolean {
  const target = { kind: "agent", agentId: input.agentId } as const;
  const matches = (tab: WorkspaceTabTarget) =>
    tab.kind === "draft" && tab.draftId === input.draftId;
  const desks = useDesksStore.getState();
  for (const desk of desks.desks) {
    const owner = deskTabs(desk).find(
      (tab) => tab.serverId === input.serverId && matches(tab.target),
    );
    if (owner) {
      desks.updateTab(owner.id, { workspaceId: input.workspaceId, target });
      return true;
    }
  }
  const workspaces = useWorkspaceLayoutStore.getState();
  const workspaceKeys = new Set([
    ...Object.keys(workspaces.layoutByWorkspace),
    ...Object.keys(workspaces.sheetsByWorkspace),
  ]);
  for (const key of workspaceKeys) {
    if (!key.startsWith(`${input.serverId}:`)) continue;
    const layout = workspaces.layoutByWorkspace[key];
    const owner =
      (layout && collectAllTabs(layout.root).find((tab) => matches(tab.target))) ||
      workspaces.sheetsByWorkspace[key]?.find(({ tab }) => matches(tab.target))?.tab;
    if (owner) return workspaces.replaceTab(key, owner.tabId, target) !== null;
  }
  return false;
}
