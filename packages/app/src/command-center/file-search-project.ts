// CUSTOM(desk-file-search): The project override lives only for an open search popup.
import { useEffect, useMemo, useState } from "react";
import { useProjects } from "@/hooks/use-projects";
import { createProjectIconTarget } from "@/projects/icon-target";
import { useProjectIcons } from "@/projects/icons";
import type { ProjectHostEntry, ProjectSummary } from "@/utils/projects";
import { useCommandCenterSearchWorkspace } from "./workspace-file-search";

function searchableWorkspace(host: ProjectHostEntry) {
  const available = host.workspaces.filter((workspace) => !workspace.archivingAt);
  return (
    available.find((workspace) => workspace.workspaceKind === "local_checkout") ?? available[0]
  );
}

function searchCandidate(
  project: ProjectSummary,
  serverId: string | null,
  workspaceId: string | null,
) {
  const currentHost = project.hosts.find(
    (host) =>
      host.serverId === serverId &&
      host.workspaces.some((workspace) => workspace.id === workspaceId),
  );
  if (currentHost && workspaceId) return { project, host: currentHost, workspaceId };

  const onlineHosts = project.hosts.filter((host) => host.isOnline && searchableWorkspace(host));
  const host = onlineHosts.find((entry) => entry.serverId === serverId) ?? onlineHosts[0];
  if (!host) return null;
  const workspace = searchableWorkspace(host);
  return workspace ? { project, host, workspaceId: workspace.id } : null;
}

export function useFileSearchProject(open: boolean, filesTab: boolean, tasksMode: boolean) {
  const context = useCommandCenterSearchWorkspace();
  const { projects } = useProjects({ enabled: open && filesTab });
  const [override, setOverride] = useState<string | null>(null);
  useEffect(() => {
    if (!open || !tasksMode) setOverride(null);
  }, [open, tasksMode]);

  const candidates = useMemo(
    () =>
      projects.flatMap(
        (project) => searchCandidate(project, context.serverId, context.workspaceId) ?? [],
      ),
    [projects, context.serverId, context.workspaceId],
  );
  const defaultIndex = candidates.findIndex(
    ({ host, workspaceId }) =>
      host.serverId === context.serverId && workspaceId === context.workspaceId,
  );
  const overrideIndex =
    open && tasksMode ? candidates.findIndex(({ project }) => project.viewKey === override) : -1;
  const activeIndex = overrideIndex >= 0 ? overrideIndex : defaultIndex;
  const active = candidates[activeIndex];
  const iconTargets = useMemo(() => {
    if (!active) return [];
    const target = createProjectIconTarget({
      projectViewKey: active.project.viewKey,
      placement: { ...active.host, iconWorkingDir: active.host.repoRoot },
    });
    return target ? [target] : [];
  }, [active]);
  const icons = useProjectIcons({ projects: iconTargets });
  const canCycle = tasksMode && candidates.length > 1;

  return {
    workspace: active
      ? { serverId: active.host.serverId, workspaceId: active.workspaceId }
      : context,
    project: active
      ? {
          name: active.project.projectName,
          viewKey: active.project.viewKey,
          iconDataUri: icons.get(active.project.viewKey) ?? null,
        }
      : null,
    canCycle,
    cycle() {
      if (!canCycle) return;
      const next = candidates[(activeIndex + 1) % candidates.length];
      setOverride(next.project.viewKey);
    },
  };
}
