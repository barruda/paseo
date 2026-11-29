import { useMemo } from "react";
import { useActiveWorkspaceSelection } from "@/stores/navigation-active-workspace-store";
import {
  collectAllTabs,
  findPaneById,
  useWorkspaceLayoutStore,
} from "@/stores/workspace-layout-store";

/** The agent focused in the open workspace, or null. */
export function useWorkspaceFocusedAgent(
  enabled: boolean,
): { serverId: string; workspaceId: string; agentId: string } | null {
  const selection = useActiveWorkspaceSelection();
  const serverId = selection?.serverId ?? null;
  const workspaceId = selection?.workspaceId ?? null;
  const agentId = useWorkspaceLayoutStore((state) => {
    if (!enabled || !serverId || !workspaceId) return null;
    const layout = state.layoutByWorkspace[`${serverId}:${workspaceId}`];
    if (!layout) return null;
    const pane = findPaneById(layout.root, layout.focusedPaneId);
    const tab = collectAllTabs(layout.root).find((entry) => entry.tabId === pane?.focusedTabId);
    return tab?.target.kind === "agent" ? tab.target.agentId : null;
  });
  return useMemo(
    () => (serverId && workspaceId && agentId ? { serverId, workspaceId, agentId } : null),
    [serverId, workspaceId, agentId],
  );
}
