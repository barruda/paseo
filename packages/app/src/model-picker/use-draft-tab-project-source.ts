import { watchDraftDiscard } from "./draft-discard";
import { draftCreationKey } from "@/composer/draft/creation-key";
import type { WorkspaceDraftTabSetup } from "@/workspace-tabs/model";
import { useTaskNavigationStore } from "@/task-navigation/store";
import { activeDeskTab, useDesksStore } from "@/task-navigation/desks-store";
import { useSessionStore } from "@/stores/session-store";
import { router } from "expo-router";
import { useCallback, useMemo, useState, useRef, useLayoutEffect } from "react";
import {
  getHostProjectId,
  getHostProjectSourceDirectory,
  useHostProjects,
} from "@/projects/host-projects";
import { useHostFeature } from "@/runtime/host-features";
// CUSTOM(composer-project-order)
import { draftTabProjectChoices } from "@/composer/project-picker-order";
import { useToast } from "@/contexts/toast-context";
import { createProjectWorkspace } from "@/new-agent-projects/create-project-workspace";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import type { WorkspaceDescriptor } from "@/stores/session-store";
import { useWorkspaceFields } from "@/stores/session-store-hooks";
import { buildNewWorkspaceRoute } from "@/utils/host-routes";
import { navigateToWorkspace } from "@/stores/navigation-active-workspace-store";
import { useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import {
  confirmActiveDraft,
  createSingleFlight,
  waitForDraftCreation,
} from "./draft-project-handoff";
import { planDraftProjectStep, type ModelPickerProjectSource } from "./project";

/**
 * The Project row for an empty agent tab. Picking another project moves the draft to that
 * project's workspace, keeping its prompt and model configuration: Desks retarget the Desk tab,
 * workspace mode opens the same draft in that workspace and closes it here
 * (CUSTOM(draft-project-move)). A project with no workspace yet gets one in its root first
 * (CUSTOM(composer-project-order)).
 * CUSTOM(draft-project-browse): ↑/↓ (`browse`) only preview a project without a workspace as
 * `pendingId`; `select`, `confirmPending` (Enter or sending the draft) create it and move.
 */
export function useDraftTabProjectSource(
  serverId: string,
  workspaceId: string | null,
  tabId?: string,
  setup?: Omit<WorkspaceDraftTabSetup, "cwd">,
  draftId?: string,
  isPaneFocused = true,
): (ModelPickerProjectSource & { confirmPending(): Promise<WorkspaceDescriptor | null> }) | null {
  const flight = useRef(createSingleFlight<WorkspaceDescriptor | null>());
  const activeSource = useRef<object | null>(null);
  useLayoutEffect(() => {
    activeSource.current = isPaneFocused ? {} : null;
    return () => {
      activeSource.current = null;
    };
  }, [isPaneFocused, serverId, workspaceId, tabId, draftId]);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const tasksMode = useTaskNavigationStore((s) => s.enabled);
  const workspaces = useSessionStore((s) => s.sessions[serverId]?.workspaces);
  const serverIds = useMemo(() => [serverId], [serverId]);
  const projects = useHostProjects(serverIds);
  const allowAllProjects = useHostFeature(serverId, "workspaceMultiplicity");
  const workspaceProjectId = useWorkspaceFields(serverId, workspaceId, (w) => w.projectId);
  const current = useMemo(
    () =>
      projects.find((project) => getHostProjectId(project, serverId) === workspaceProjectId) ??
      null,
    [projects, serverId, workspaceProjectId],
  );
  // CUSTOM(composer-project-order): every project, sorted by name. Tasks mode used to list only
  // projects with a workspace, so a project added without one never showed up here.
  const choices = useMemo(
    () => draftTabProjectChoices({ projects, serverId, allowAllProjects, current }),
    [allowAllProjects, current, projects, serverId],
  );
  const client = useHostRuntimeClient(serverId);
  const toast = useToast();
  // CUSTOM(draft-project-browse): a browse step moves only when a workspace already exists.
  const step = useCallback(
    async (viewKey: string, intent: "browse" | "confirm") => {
      if (flight.current.active) {
        if (intent === "browse") return null;
        return flight.current.run(viewKey, async () => null);
      }
      const project = choices.find((entry) => entry.viewKey === viewKey);
      if (!project) throw new Error("Project is unavailable");
      if (!tabId) {
        router.push(
          buildNewWorkspaceRoute({
            serverId,
            sourceDirectory: getHostProjectSourceDirectory(project, serverId) ?? undefined,
            projectId: getHostProjectId(project, serverId) ?? undefined,
            displayName: project.projectName,
          }),
        );
        return null;
      }
      const projectId = getHostProjectId(project, serverId);
      const candidates = [...(workspaces?.values() ?? [])].filter((w) => w.projectId === projectId);
      const target =
        candidates.find((w) => w.workspaceDirectory === w.projectRootPath) ?? candidates[0];
      const action = planDraftProjectStep({ hasWorkspace: Boolean(target), intent });
      if (action === "pending") {
        setPendingId(viewKey);
        return null;
      }
      // CUSTOM(draft-project-browse): one workspace creation and move per draft.
      const source = activeSource.current;
      const getWorkspace = async () => {
        if (target) return target;
        const rootPath = getHostProjectSourceDirectory(project, serverId);
        if (!projectId || !rootPath) throw new Error("Project directory is unavailable");
        if (!client) throw new Error("Host is disconnected");
        return waitForDraftCreation(
          client,
          () =>
            createProjectWorkspace(
              client,
              serverId,
              { projectId, rootPath },
              draftCreationKey(`draft-project:${draftId ?? tabId}`, { projectId, rootPath }),
            ),
          draftId ? (onDiscard) => watchDraftDiscard(draftId, onDiscard) : undefined,
        );
      };
      return flight.current.run(viewKey, () =>
        confirmActiveDraft(
          () => {
            if (
              !source ||
              activeSource.current !== source ||
              useTaskNavigationStore.getState().enabled !== tasksMode
            )
              return false;
            if (!tasksMode) return true;
            const tab = activeDeskTab(useDesksStore.getState());
            return tab?.id === tabId && tab.target.kind === "draft";
          },
          getWorkspace,
          (workspace) => {
            setPendingId(null);
            if (!tasksMode) {
              moveWorkspaceDraft({
                serverId,
                fromWorkspaceId: workspaceId,
                tabId,
                draftId: draftId ?? tabId,
                setup,
                workspace,
              });
              return;
            }
            const store = useDesksStore.getState();
            const tab = activeDeskTab(store);
            if (tab?.id !== tabId || tab.target.kind !== "draft") return;
            const selectedSetup = setup ?? tab.target.setup;
            store.updateTab(tabId, {
              workspaceId: workspace.id,
              target: {
                ...tab.target,
                setup: selectedSetup
                  ? { ...selectedSetup, cwd: workspace.workspaceDirectory }
                  : undefined,
              },
            });
          },
        ),
      );
    },
    [choices, client, serverId, tasksMode, tabId, workspaces, setup, workspaceId, draftId],
  );
  const select = useCallback(
    (id: string) => {
      void step(id, "confirm").catch((error: unknown) =>
        toast.error(error instanceof Error ? error.message : "Could not open the project"),
      );
    },
    [step, toast],
  );
  const browse = useCallback(
    (id: string) => {
      void step(id, "browse").catch((error: unknown) =>
        toast.error(error instanceof Error ? error.message : "Could not open the project"),
      );
    },
    [step, toast],
  );
  const confirmPending = useCallback(
    () => (pendingId ? step(pendingId, "confirm") : Promise.resolve(null)),
    [pendingId, step],
  );
  return useMemo(
    () =>
      choices.length > 0
        ? {
            selectedId: pendingId ?? current?.viewKey ?? null,
            pendingId,
            options: choices.map((project) => ({
              id: project.viewKey,
              label: project.projectName,
            })),
            select,
            browse,
            confirmPending,
            leavesComposer: !tasksMode,
          }
        : null,
    [choices, current, pendingId, select, browse, confirmPending, tasksMode],
  );
}

// CUSTOM(draft-project-move): the draft store is keyed by draft id, not workspace, so reopening the
// same draft id in the target workspace carries the typed prompt over.
function moveWorkspaceDraft(input: {
  serverId: string;
  fromWorkspaceId: string | null;
  tabId: string;
  draftId: string;
  setup: Omit<WorkspaceDraftTabSetup, "cwd"> | undefined;
  workspace: WorkspaceDescriptor;
}) {
  const { serverId, fromWorkspaceId, tabId, draftId, setup, workspace } = input;
  if (fromWorkspaceId === workspace.id) return;
  navigateToWorkspace({
    serverId,
    workspaceId: workspace.id,
    target: {
      kind: "draft",
      draftId,
      setup: setup ? { ...setup, cwd: workspace.workspaceDirectory } : undefined,
    },
  });
  if (fromWorkspaceId) {
    useWorkspaceLayoutStore.getState().closeTab(`${serverId}:${fromWorkspaceId}`, tabId);
  }
}
