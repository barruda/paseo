import { useOverlayRegistration, type KeyboardInputEvent } from "@/keyboard";
import { Modal } from "@/components/ui/modal";
import equal from "fast-deep-equal";
import { recordRenderProfileReasons } from "@/utils/render-profiler";
import {
  FlatList,
  Pressable,
  Text,
  View,
  type LayoutChangeEvent,
  type ListRenderItemInfo,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type PressableStateCallbackType,
} from "react-native";
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useTranslation } from "react-i18next";
import { Check, ChevronRight, Folder, X } from "lucide-react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { BottomSheetFlatList, type BottomSheetFlatListMethods } from "@gorhom/bottom-sheet";
import { resolveAgentLabel } from "@/agent-presentation";
import { useArchivedWorkspaceSearch, type ArchivedWorkspace } from "@/archived-workspaces";
import { ArchivedBadge } from "@/components/archived-badge";
import { StatusIcon } from "@/components/status-icon";
import { useWorkspaceStatus } from "@/workspace-status";
import type { SurfaceBackdrop } from "@/styles/surface-backdrop";
import type { Theme } from "@/styles/theme";
import { HighlightedText, type HighlightedTextProps } from "@/components/ui/highlighted-text";
import { findHighlightRanges } from "@/components/ui/highlighted-text-segments";
import { MaterialFileIcon } from "@/components/material-file-icon";
import { useProviderIcon } from "@/components/provider-icons";
import { ProjectIconView } from "@/components/project-icon-view";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import {
  EditingTextInput as TextInput,
  type EditingTextInputHandle,
} from "@/components/ui/text-input";
import { SegmentedControl, type SegmentedControlOption } from "@/components/ui/segmented-control";
import { Shortcut } from "@/components/ui/shortcut";
import {
  IsolatedBottomSheetModal,
  useIsolatedBottomSheetVisibility,
} from "@/components/ui/isolated-bottom-sheet-modal";
import { useIsCompactFormFactor } from "@/constants/layout";
import { isNative, isWeb } from "@/constants/platform";
import { useAggregatedAgents, type AggregatedAgent } from "@/hooks/use-aggregated-agents";
import { useProjects } from "@/hooks/use-projects";
import { useTimeAgo } from "@/hooks/use-time-ago";
import { createProjectIconTarget } from "@/projects/icon-target";
import { useProjectIcons } from "@/projects/icons";
import { OverlayLayerProvider, useGlobalOverlayLayer } from "@/lib/overlay-root";
import { useHostRuntimeConnectionStatuses, useHosts } from "@/runtime/host-runtime";
import { useHydratedWorkspaceServerIds } from "@/stores/session-store-hooks";
import {
  useKeyboardShortcutsStore,
  type CommandCenterScope,
} from "@/stores/keyboard-shortcuts-store";
import { useSidebarViewStore } from "@/stores/sidebar-view-store";
import {
  navigateToWorkspace,
  useActiveWorkspaceSelection,
} from "@/stores/navigation-active-workspace-store";
import { useKeyboardActionDispatcher } from "@/keyboard/keyboard-action-dispatcher-context";
import {
  clearCommandCenterFocusRestoreElement,
  takeCommandCenterFocusRestoreElement,
} from "@/utils/command-center-focus-restore";
import { focusWithRetries } from "@/utils/web-focus";
import { useTaskNavigationStore } from "@/task-navigation/store";
import { navigateToAgent } from "@/utils/navigate-to-agent";
import { projectIconPlaceholderLabelFromDisplayName } from "@/utils/project-display-name";
import { getProjectSummaryForHostProject } from "@/utils/projects";
import {
  COMMAND_CENTER_LINE_HEIGHT,
  COMMAND_CENTER_LIST_METRICS,
  COMMAND_CENTER_SECTION_GAP,
  type CommandCenterListMetrics,
} from "./list-metrics";
import { useCommandCenterContributions } from "./provider";
import { createWorkspaceRanker } from "./workspace-search";
import {
  buildContributionSections,
  joinSubtitleParts,
  PINNED_SECTION_BAND,
  projectCommandCenterRows,
  type CommandCenterFileResult,
  type CommandCenterListRow,
  type CommandCenterResult,
  type CommandCenterResultSection,
  type CommandCenterWorkspaceAgent,
  type CommandCenterWorkspaceResult,
} from "./results";
import { buildCommandCenterSections } from "./sections";
import {
  availableCommandCenterTabs,
  resolveCommandCenterTab,
  rotateCommandCenterTab,
  type CommandCenterTab,
} from "./tabs";
import { createCommandCenterInteraction, type CommandCenterInteraction } from "./interaction";
// CUSTOM(workspace-content-search)
import { useWorkspaceContentSearch } from "./workspace-content-search";
import { useFileSearchProject } from "./file-search-project";
import { useWorkspaceFileSearch } from "./workspace-file-search";
import { describeWorkspaceFilePath } from "./workspace-file-search-model";

const ThemedBottomSheetTextInput = withUnistyles(TextInput, (theme) => ({
  placeholderTextColor: theme.colors.foregroundMuted,
}));
const ThemedTextInput = withUnistyles(TextInput, (theme) => ({
  placeholderTextColor: theme.colors.foregroundMuted,
}));
const ThemedFolder = withUnistyles(Folder, (theme) => ({ color: theme.colors.foregroundMuted }));
const ThemedX = withUnistyles(X, (theme) => ({ color: theme.colors.foregroundMuted }));
const ThemedCheck = withUnistyles(Check, (theme) => ({ color: theme.colors.foreground }));
const ThemedChevronRight = withUnistyles(ChevronRight, (theme) => ({
  color: theme.colors.foregroundMuted,
}));
const ThemedLoadingSpinner = withUnistyles(LoadingSpinner, (theme) => ({
  color: theme.colors.foregroundMuted,
}));
const COMMAND_CENTER_SNAP_POINTS = ["60%", "90%"];
const KEYBOARD_SHOULD_PERSIST_TAPS = "always" as const;

function createWorkspaceResultAction(serverId: string, workspaceId: string) {
  return () => {
    clearCommandCenterFocusRestoreElement();
    navigateToWorkspace({ serverId, workspaceId });
  };
}

function createAgentResultAction(serverId: string) {
  return (agentId: string) => {
    clearCommandCenterFocusRestoreElement();
    navigateToAgent({ serverId, agentId });
  };
}

const NO_WORKSPACE_AGENTS: readonly CommandCenterWorkspaceAgent[] = [];

/** Each workspace's titled agents, most recent first, keyed `serverId:workspaceId`. */
function groupWorkspaceAgents(
  agents: readonly AggregatedAgent[],
): Map<string, CommandCenterWorkspaceAgent[]> {
  const byWorkspace = new Map<string, CommandCenterWorkspaceAgent[]>();
  const newestFirst = [...agents].sort(
    (left, right) => right.lastActivityAt.getTime() - left.lastActivityAt.getTime(),
  );
  for (const agent of newestFirst) {
    const title = resolveAgentLabel(agent.title);
    if (!agent.workspaceId || !title) continue;
    const key = `${agent.serverId}:${agent.workspaceId}`;
    const list = byWorkspace.get(key) ?? [];
    list.push({ id: agent.id, title, provider: agent.provider });
    byWorkspace.set(key, list);
  }
  return byWorkspace;
}

function createArchivedAgentAction(serverId: string, workspaceId: string) {
  // Opening on an agent with the tab pinned is what offers Unarchive, as History does.
  return (agentId: string) => {
    clearCommandCenterFocusRestoreElement();
    navigateToAgent({ serverId, agentId, workspaceId, pin: true });
  };
}

function titledAgents(
  agents: readonly { id: string; title: string | null; provider: string }[],
): CommandCenterWorkspaceAgent[] {
  return agents.flatMap((agent) => {
    const title = resolveAgentLabel(agent.title);
    return title ? [{ id: agent.id, title, provider: agent.provider }] : [];
  });
}

// CUSTOM(tasks-command-center): Reuse action rows and ranking for agent search.
function useAgentSearch(enabled: boolean, query: string) {
  const { t } = useTranslation();
  const { agents, isInitialLoad } = useAggregatedAgents({ demand: enabled });
  const contributions = useMemo(
    () =>
      enabled
        ? agents.map((agent) => ({
            id: `agent:${agent.serverId}:${agent.id}`,
            group: "agents",
            groupRank: 0,
            rank: 0,
            visibility: "always" as const,
            keywords: [],
            presentation: {
              kind: "action" as const,
              title: resolveAgentLabel(agent.title) ?? agent.id,
              subtitle: joinSubtitleParts([agent.serverLabel, agent.cwd]),
            },
            run: () => createAgentResultAction(agent.serverId)(agent.id),
          }))
        : [],
    [agents, enabled],
  );
  const sections = useMemo(() => {
    const [section] = buildContributionSections(contributions, query);
    return section
      ? [
          {
            ...section,
            title: t("shell.commandCenter.tabs.agents"),
            results: section.results.slice(0, 20),
          },
        ]
      : [];
  }, [contributions, query, t]);
  return { sections, loading: enabled && isInitialLoad };
}

interface WorkspaceRows {
  active: CommandCenterWorkspaceResult[];
  archived: CommandCenterWorkspaceResult[];
  /** The workspace list has not loaded yet, so rows are still arriving. */
  loading: boolean;
}

/**
 * Build every workspace row. Deliberately not keyed on `query`: none of this work depends on
 * what was typed. Ordering belongs to the workspace ranker, which ranks on every keystroke.
 * Archived rows come from the host's history search, so they change with its results.
 */
function useWorkspaceRows(
  open: boolean,
  archivedWorkspaces: readonly ArchivedWorkspace[],
): WorkspaceRows {
  const previousRows = useRef(new Map<string, CommandCenterWorkspaceResult>());
  const { agents, isInitialLoad: agentsLoading } = useAggregatedAgents({ demand: open });
  const { projects, isLoading: projectsLoading } = useProjects({ enabled: open });
  const hosts = useHosts();
  const workspacesArriving = useWorkspacesArriving(open, hosts);
  const showHost = hosts.length > 1;
  const iconTargets = useMemo(
    () =>
      open
        ? projects.flatMap((project) =>
            project.hosts.flatMap((host) => {
              const target = createProjectIconTarget({
                projectViewKey: project.viewKey,
                placement: { ...host, iconWorkingDir: host.repoRoot },
              });
              return target ? [target] : [];
            }),
          )
        : [],
    [open, projects],
  );
  const iconDataByProjectViewKey = useProjectIcons({ projects: iconTargets });

  const active = useMemo(() => {
    if (!open) {
      previousRows.current.clear();
      return [];
    }
    // Workspace IDs identify immutable navigation targets. Reuse their callbacks and unchanged
    // row data so a directory update does not invalidate every mounted ResultRow.
    const nextRows = new Map<string, CommandCenterWorkspaceResult>();
    const preserve = (row: CommandCenterWorkspaceResult): CommandCenterWorkspaceResult => {
      const previous = previousRows.current.get(row.id);
      if (previous) {
        row.run = previous.run;
        row.openAgent = previous.openAgent;
      }
      const stable = previous && equal(previous, row) ? previous : row;
      nextRows.set(row.id, stable);
      return stable;
    };
    const agentsByWorkspace = groupWorkspaceAgents(agents);
    const rows: CommandCenterWorkspaceResult[] = [];
    for (const project of projects) {
      const workspaceProject = {
        viewKey: project.viewKey,
        name: project.projectName,
        iconDataUri: iconDataByProjectViewKey.get(project.viewKey) ?? null,
      };
      for (const host of project.hosts) {
        for (const workspace of host.workspaces) {
          if (workspace.archivingAt) continue;
          const key = `${host.serverId}:${workspace.id}`;
          rows.push(
            preserve({
              kind: "workspace",
              id: `workspace:${key}`,
              title: workspace.title ?? workspace.name,
              subtitle: joinSubtitleParts([
                showHost ? host.serverName : null,
                project.projectName,
                workspace.currentBranch,
              ]),
              serverId: host.serverId,
              workspaceId: workspace.id,
              project: workspaceProject,
              changeRequestNumber: workspace.changeRequestNumber,
              activityAt: workspace.statusEnteredAt,
              agents: agentsByWorkspace.get(key) ?? NO_WORKSPACE_AGENTS,
              matchedAgent: null,
              archived: false,
              background: workspace.background,
              run: createWorkspaceResultAction(host.serverId, workspace.id),
              openAgent: createAgentResultAction(host.serverId),
            }),
          );
        }
      }
    }
    previousRows.current = nextRows;
    return rows;
  }, [agents, iconDataByProjectViewKey, open, projects, showHost]);

  const archived = useMemo(() => {
    const activeIds = new Set(active.map((row) => row.id));
    const hostLabels = new Map(hosts.map((host) => [host.serverId, host.label]));
    return archivedWorkspaces.flatMap<CommandCenterWorkspaceResult>((workspace) => {
      const id = `workspace:${workspace.key}`;
      // The host's history can trail its workspace list; the active row wins.
      if (activeIds.has(id)) return [];
      const project = workspace.projectKey
        ? getProjectSummaryForHostProject(projects, workspace.serverId, workspace.projectKey)
        : undefined;
      const projectName = project?.projectName ?? workspace.projectName ?? workspace.name;
      const openAgent = createArchivedAgentAction(workspace.serverId, workspace.workspaceId);
      const latestAgentId = workspace.agents[0].id;
      return [
        {
          kind: "workspace",
          id,
          title: workspace.name,
          subtitle: joinSubtitleParts([
            showHost ? (hostLabels.get(workspace.serverId) ?? workspace.serverId) : null,
            projectName,
            workspace.branch,
          ]),
          serverId: workspace.serverId,
          workspaceId: workspace.workspaceId,
          project: {
            viewKey: project?.viewKey ?? `archived:${workspace.key}`,
            name: projectName,
            iconDataUri: project ? (iconDataByProjectViewKey.get(project.viewKey) ?? null) : null,
          },
          changeRequestNumber: null,
          activityAt: workspace.archivedAt,
          agents: titledAgents(workspace.agents),
          matchedAgent: null,
          archived: true,
          background: false,
          run: () => openAgent(latestAgentId),
          openAgent,
        },
      ];
    });
  }, [active, archivedWorkspaces, hosts, iconDataByProjectViewKey, projects, showHost]);

  return {
    active,
    archived,
    // Opening a workspace route loads that workspace before the rest of the directory, so rows
    // are no sign that the list is complete.
    loading: agentsLoading || projectsLoading || workspacesArriving,
  };
}

/**
 * An online host's workspaces have not arrived yet. Its agent directory reports ready before
 * the workspace snapshot lands, so until then the workspace rows are incomplete.
 */
function useWorkspacesArriving(open: boolean, hosts: readonly { serverId: string }[]): boolean {
  const serverIds = useMemo(() => (open ? hosts.map((host) => host.serverId) : []), [hosts, open]);
  const connectionStatuses = useHostRuntimeConnectionStatuses(serverIds);
  const hydratedServerIds = useHydratedWorkspaceServerIds(serverIds);
  return serverIds.some(
    (serverId) =>
      connectionStatuses.get(serverId) === "online" && !hydratedServerIds.includes(serverId),
  );
}

// CUSTOM(workspace-content-search): text matches, as file rows with the matching line under them.
function useContentSearchSection(enabled: boolean, query: string) {
  const { t } = useTranslation();
  const { matches, truncated, loading, error, openMatch } = useWorkspaceContentSearch({
    enabled,
    query,
  });
  const sections = useMemo<CommandCenterResultSection[]>(() => {
    const results = matches.map<CommandCenterFileResult>((match) => {
      const { name, directory } = describeWorkspaceFilePath(match.path);
      return {
        kind: "file",
        id: `match:${match.path}:${match.line}`,
        filePath: match.path,
        title: name,
        subtitle: directory,
        match: { line: match.line, text: match.text },
        run: () => openMatch(match),
      };
    });
    return [
      {
        id: "content",
        band: PINNED_SECTION_BAND,
        rank: 4,
        title: truncated
          ? t("shell.commandCenter.contentSearch.truncated", { count: results.length })
          : t("shell.commandCenter.contentSearch.results"),
        results,
      },
    ];
  }, [matches, openMatch, t, truncated]);
  return { sections, loading, error };
}

interface CommandCenterState {
  open: boolean;
  /** The tabs on offer, in the order Tab walks them. */
  tabs: readonly CommandCenterTab[];
  tab: CommandCenterTab;
  /** CUSTOM(workspace-content-search): "content" while the palette searches inside files. */
  scope: CommandCenterScope;
  clearScope(): void;
  selectTab(tab: CommandCenterTab): void;
  query: string;
  setQuery(query: string): void;
  activeId: string | null;
  rows: readonly CommandCenterListRow[];
  offsets: readonly number[];
  inputRef: React.RefObject<EditingTextInputHandle | null>;
  fileSearchLoading: boolean;
  fileSearchProject: ReturnType<typeof useFileSearchProject>;
  fileSearchError: string | null;
  close(): void;
  select(result: CommandCenterResult): void;
  key(event: { key: string; shiftKey?: boolean }): boolean;
}

function useCommandCenterState(
  listMetrics: CommandCenterListMetrics,
  interaction: CommandCenterInteraction,
): CommandCenterState {
  const keyboardActionDispatcher = useKeyboardActionDispatcher();
  const { t } = useTranslation();
  const open = useKeyboardShortcutsStore((state) => state.commandCenterOpen);
  const requestedTab = useKeyboardShortcutsStore((state) => state.commandCenterTab);
  const setOpen = useKeyboardShortcutsStore((state) => state.setCommandCenterOpen);
  const setTab = useKeyboardShortcutsStore((state) => state.setCommandCenterTab);
  // CUSTOM(workspace-content-search)
  const requestedScope = useKeyboardShortcutsStore((state) => state.commandCenterScope);
  const setScope = useKeyboardShortcutsStore((state) => state.setCommandCenterScope);
  const snapshot = useCommandCenterContributions();
  const inputRef = useRef<EditingTextInputHandle>(null);
  const previousOpenRef = useRef(open);
  const { query, activeId } = useSyncExternalStore(interaction.subscribe, interaction.getSnapshot);
  const activeWorkspace = useActiveWorkspaceSelection();
  const hasWorkspace = activeWorkspace !== null;
  const tasksMode = useTaskNavigationStore((state) => state.enabled);
  const tabs = useMemo(
    () => availableCommandCenterTabs({ hasWorkspace, tasksMode }),
    [hasWorkspace, tasksMode],
  );
  const defaultTab = resolveCommandCenterTab("all", tabs);
  // CUSTOM(workspace-content-search): searching inside files needs an open workspace. The
  // interaction treats it like the Files tab: both are served by the daemon.
  const scope: CommandCenterScope = requestedScope === "content" && hasWorkspace ? "content" : null;
  const tab = scope === "content" ? "files" : resolveCommandCenterTab(requestedTab, tabs);
  const showBackground = useSidebarViewStore((state) => state.showBackground);
  const listsWorkspaces = scope === null && (tab === "all" || tab === "workspaces");
  const archivedSearch = useArchivedWorkspaceSearch(query, {
    enabled: open && listsWorkspaces,
  });
  const workspaceRows = useWorkspaceRows(open && !tasksMode, archivedSearch.workspaces);
  const agentSearch = useAgentSearch(open && tab === "agents", query);
  const [rankWorkspaces] = useState(createWorkspaceRanker);
  const currentWorkspaceId = activeWorkspace
    ? `workspace:${activeWorkspace.serverId}:${activeWorkspace.workspaceId}`
    : null;
  const fileSearchProject = useFileSearchProject(
    open,
    tab === "files" && scope === null,
    tasksMode,
  );
  const {
    entries: fileSearchEntries,
    loading: fileSearchLoading,
    error: fileSearchError,
    openFile,
  } = useWorkspaceFileSearch({
    workspace: fileSearchProject.workspace,
    enabled:
      open &&
      scope === null &&
      tabs.includes("files") &&
      (tab === "files" || (tab === "all" && Boolean(query.trim()))),
    query,
  });
  // CUSTOM(workspace-content-search)
  const contentSearch = useContentSearchSection(open && scope === "content", query);
  const files = useMemo(
    () =>
      fileSearchEntries.map<CommandCenterFileResult>((entry) => ({
        kind: "file",
        id: `file:${entry.path}`,
        filePath: entry.path,
        title: entry.name,
        subtitle: entry.directory,
        run: () => openFile(entry.path),
      })),
    [fileSearchEntries, openFile],
  );
  const sections = useMemo(
    () =>
      open
        ? buildCommandCenterSections({
            tab,
            query,
            rankWorkspaces,
            workspaces: workspaceRows.active,
            archivedWorkspaces: workspaceRows.archived,
            archivedMatchedByHost: archivedSearch.matchedByHost,
            showBackground,
            currentWorkspaceId,
            contributions: snapshot.contributions,
            files,
            titles: {
              recentWorkspaces: t("shell.commandCenter.recentWorkspaces"),
              workspaces: t("shell.commandCenter.workspaces"),
              files: t("shell.commandCenter.files"),
            },
          })
        : [],
    [
      archivedSearch.matchedByHost,
      currentWorkspaceId,
      files,
      open,
      query,
      rankWorkspaces,
      showBackground,
      snapshot.contributions,
      t,
      tab,
      workspaceRows,
    ],
  );
  const projection = useMemo(() => {
    if (scope === "content") return projectCommandCenterRows(contentSearch.sections, listMetrics);
    if (tab === "agents") return projectCommandCenterRows(agentSearch.sections, listMetrics);
    return projectCommandCenterRows(sections, listMetrics);
  }, [agentSearch.sections, contentSearch.sections, listMetrics, scope, sections, tab]);
  const loading = useMemo(() => {
    if (scope === "content") return contentSearch.loading;
    if (tab === "agents") return agentSearch.loading;
    return (
      fileSearchLoading || (listsWorkspaces && (archivedSearch.pending || workspaceRows.loading))
    );
  }, [
    scope,
    tab,
    contentSearch.loading,
    agentSearch.loading,
    fileSearchLoading,
    listsWorkspaces,
    archivedSearch.pending,
    workspaceRows.loading,
  ]);
  useLayoutEffect(() => {
    interaction.update({ open, tab, query, projection, loading });
  }, [interaction, open, tab, query, projection, loading]);

  const close = useCallback(() => setOpen(false), [setOpen]);
  const select = useCallback(
    (result: CommandCenterResult) => {
      setOpen(false);
      void result.run();
    },
    [setOpen],
  );
  const clearScope = useCallback(() => {
    setScope(null);
    setTab("all");
    inputRef.current?.focus();
  }, [setScope, setTab]);
  const selectTab = useCallback(
    (next: CommandCenterTab) => {
      setTab(next);
      // A tab click must not take typing away from the search field.
      inputRef.current?.focus();
    },
    [setTab],
  );
  const key = useCallback(
    (event: { key: string; shiftKey?: boolean }): boolean => {
      if (!open) return false;
      const pressed = event.key;
      const results = projection.selectableResults;
      if (pressed === "Escape") {
        close();
        return true;
      }
      if (pressed === "Tab") {
        if (scope === "content") return false;
        setTab(rotateCommandCenterTab(tab, event.shiftKey ? "previous" : "next", tabs));
        return true;
      }
      if (pressed === "Backspace" && !query.trim() && scope === "content") {
        clearScope();
        return true;
      }
      if (pressed === "Backspace" && !query.trim() && tab !== defaultTab) {
        setTab(defaultTab);
        return true;
      }
      if (pressed === "Enter") {
        const selected = results.find((result) => result.id === activeId);
        if (!selected) return false;
        select(selected);
        return true;
      }
      if (pressed !== "ArrowDown" && pressed !== "ArrowUp") return false;
      return interaction.move(pressed === "ArrowDown" ? "next" : "previous");
    },
    [
      clearScope,
      defaultTab,
      close,
      open,
      projection.selectableResults,
      query,
      activeId,
      scope,
      tab,
      tabs,
      select,
      setTab,
      interaction,
    ],
  );

  useEffect(() => {
    const wasOpen = previousOpenRef.current;
    previousOpenRef.current = open;
    if (open) {
      const timer = setTimeout(() => inputRef.current?.focus(), 0);
      return () => clearTimeout(timer);
    }
    if (!wasOpen) return;
    const element = takeCommandCenterFocusRestoreElement();
    if (!element) return;
    const cancel = focusWithRetries({
      focus: () => element.focus(),
      isFocused: () => typeof document !== "undefined" && document.activeElement === element,
      onTimeout: () =>
        keyboardActionDispatcher.dispatch({ id: "message-input.focus", scope: "message-input" }),
    });
    return cancel;
  }, [keyboardActionDispatcher, open]);

  return {
    open,
    tabs,
    tab,
    scope,
    clearScope,
    selectTab,
    query,
    setQuery: interaction.setQuery,
    activeId,
    rows: projection.rows,
    offsets: projection.offsets,
    inputRef,
    fileSearchProject,
    fileSearchLoading: scope === "content" ? contentSearch.loading : fileSearchLoading,
    fileSearchError: scope === "content" ? contentSearch.error : fileSearchError,
    close,
    select,
    key,
  };
}

interface ResultRowProps {
  result: CommandCenterResult;
  height: number;
  query: string;
  active: boolean;
  onSelect(result: CommandCenterResult): void;
}

const ResultRow = memo(function ResultRow({
  result,
  height,
  query,
  active,
  onSelect,
}: ResultRowProps) {
  recordRenderProfileReasons(`CommandCenterResultRow:${result.id}`, ["render"]);
  const press = useCallback(() => onSelect(result), [onSelect, result]);
  const choice =
    result.kind === "contribution" && result.contribution.presentation.kind === "choice"
      ? result.contribution.presentation
      : null;
  const accessibilityLabel =
    result.kind === "file"
      ? [result.title, result.subtitle, result.match?.text].filter(Boolean).join(" ")
      : choice?.path.join(" › ");
  const accessibilityState = useMemo(
    () => (isNative && choice ? { selected: choice.selected } : undefined),
    [choice],
  );
  const style = useCallback(
    ({ hovered, pressed }: PressableStateCallbackType & { hovered?: boolean }) => [
      styles.row,
      { height },
      (Boolean(hovered) || pressed || active) && styles.activeRow,
    ],
    [active, height],
  );
  return (
    <Pressable
      style={style}
      onPress={press}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={accessibilityState}
      aria-pressed={isWeb ? choice?.selected : undefined}
      testID={
        result.kind === "file"
          ? `command-center-file-row-${result.filePath}${result.match ? `:${result.match.line}` : ""}`
          : choice?.testId
      }
    >
      {(state) => (
        <ResultContent
          result={result}
          query={query}
          backdrop={
            active ||
            state.pressed ||
            Boolean((state as PressableStateCallbackType & { hovered?: boolean }).hovered)
              ? "surface1"
              : "surface0"
          }
        />
      )}
    </Pressable>
  );
});

/**
 * Text with the query's terms marked. Marks use the same matcher options the rows were ranked
 * with, so a mark always points at something that made the row match.
 */
function QueryHighlightedText({
  query,
  text,
  ...props
}: { query: string } & Omit<HighlightedTextProps, "ranges">) {
  const ranges = useMemo(() => findHighlightRanges(query, text), [query, text]);
  return <HighlightedText text={text} ranges={ranges} {...props} />;
}

/**
 * The subtitle line of a workspace or agent row. The timestamp is its own text so a long branch
 * truncates without pushing the time out of view, and so the time is never part of what the
 * query matches against. It keeps itself current while the command center stays open.
 */
function SubtitleWithTimestamp({
  query,
  subtitle,
  activityAt,
  testID,
}: {
  query: string;
  subtitle: string;
  activityAt: Date | null;
  testID: string;
}) {
  const timeAgo = useTimeAgo(activityAt);
  return (
    <View style={styles.subtitleLine}>
      <QueryHighlightedText
        query={query}
        text={subtitle}
        style={[styles.subtitle, styles.subtitleText]}
        numberOfLines={1}
        testID={testID}
      />
      {timeAgo ? (
        <Text style={styles.subtitle} numberOfLines={1} testID="command-center-result-timestamp">
          {/* Non-breaking: web collapses a leading plain space in its own flex item. */}
          {subtitle ? `\u00a0· ${timeAgo}` : timeAgo}
        </Text>
      ) : null}
    </View>
  );
}

/**
 * The third line of a workspace that matched only through one of its agents: which agent, so the
 * user can tell why the row is here. It starts on the title's rail.
 */
function MatchedAgentLine({
  agent,
  serverId,
  query,
}: {
  agent: CommandCenterWorkspaceAgent;
  serverId: string;
  query: string;
}) {
  const ProviderIcon = useProviderIcon(agent.provider, serverId);
  const Icon = useMemo(() => withUnistyles(ProviderIcon, providerIconMapping), [ProviderIcon]);
  return (
    <View style={styles.agentLine} testID="command-center-workspace-agent">
      <View style={styles.agentLineIcon}>
        <Icon size={12} />
      </View>
      <QueryHighlightedText
        query={query}
        text={agent.title}
        style={[styles.subtitle, styles.subtitleText]}
        numberOfLines={1}
      />
    </View>
  );
}

const providerIconMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

function WorkspaceResultIcon({
  result,
  backdrop,
}: {
  result: CommandCenterWorkspaceResult;
  backdrop: SurfaceBackdrop;
}) {
  const statusBucket = useWorkspaceStatus(result.serverId, result.workspaceId);
  return (
    <StatusIcon statusBucket={statusBucket} size={16} backdrop={backdrop}>
      <DecorativeProjectIcon project={result.project} />
    </StatusIcon>
  );
}

/**
 * The same project icon the sidebar's workspace rows lead with: its image, or a lettered square.
 * Hidden from assistive tech so the fallback's initial does not prefix the row's name.
 */
function DecorativeProjectIcon({ project }: { project: CommandCenterWorkspaceResult["project"] }) {
  const initial = projectIconPlaceholderLabelFromDisplayName(project.name).charAt(0).toUpperCase();
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
      <ProjectIconView
        iconDataUri={project.iconDataUri}
        initial={initial}
        projectViewKey={project.viewKey}
        size={16}
        textStyle={styles.projectIconFallbackText}
      />
    </View>
  );
}

// CUSTOM(workspace-content-search): only the matching line highlights the query; the file name
// usually doesn't hold it.
function FileMatchContent({
  result,
  line,
  text,
  query,
}: {
  result: CommandCenterFileResult;
  line: number;
  text: string;
  query: string;
}) {
  return (
    <View style={styles.rowContent}>
      <View style={styles.rowMain}>
        <View style={styles.iconSlot} testID="command-center-file-icon">
          <MaterialFileIcon fileName={result.title} size={16} />
        </View>
        <View style={styles.textContent}>
          <Text style={styles.title} numberOfLines={1}>
            <Text style={styles.fileName}>{`${result.title}:${line}`}</Text>
            {result.subtitle ? <Text style={styles.filePath}> {result.subtitle}</Text> : null}
          </Text>
          <QueryHighlightedText
            query={query}
            text={text}
            style={styles.subtitle}
            numberOfLines={1}
            testID="command-center-match-text"
          />
        </View>
      </View>
    </View>
  );
}

function ResultContent({
  result,
  query,
  backdrop,
}: {
  result: CommandCenterResult;
  query: string;
  backdrop: SurfaceBackdrop;
}) {
  if (result.kind === "file" && result.match) {
    return (
      <FileMatchContent
        result={result}
        line={result.match.line}
        text={result.match.text}
        query={query}
      />
    );
  }
  if (result.kind === "file") {
    return (
      <View style={styles.rowContent}>
        <View style={styles.rowMain}>
          <View style={styles.iconSlot} testID="command-center-file-icon">
            <MaterialFileIcon fileName={result.title} size={16} />
          </View>
          <Text style={styles.fileLine} numberOfLines={1} testID="command-center-file-line">
            <QueryHighlightedText
              query={query}
              text={result.title}
              style={styles.fileName}
              testID="command-center-file-name"
            />
            {result.subtitle ? (
              <Text style={styles.filePath} testID="command-center-file-path">
                {" "}
                <QueryHighlightedText query={query} text={result.subtitle} />
              </Text>
            ) : null}
          </Text>
        </View>
      </View>
    );
  }
  if (result.kind === "workspace") {
    const key = result.id.slice("workspace:".length);
    return (
      <View style={styles.rowContent} testID={`command-center-workspace-${key}`}>
        <View style={styles.rowMain}>
          <View style={styles.iconSlot}>
            {/* An archived workspace runs nothing, so it has no status to show. */}
            {result.archived ? (
              <DecorativeProjectIcon project={result.project} />
            ) : (
              <WorkspaceResultIcon result={result} backdrop={backdrop} />
            )}
          </View>
          <View style={styles.textContent}>
            <QueryHighlightedText
              query={query}
              text={result.title}
              style={styles.title}
              numberOfLines={1}
            />
            <SubtitleWithTimestamp
              query={query}
              subtitle={result.subtitle}
              activityAt={result.activityAt}
              testID="command-center-workspace-subtitle"
            />
            {result.matchedAgent ? (
              <MatchedAgentLine
                agent={result.matchedAgent}
                serverId={result.serverId}
                query={query}
              />
            ) : null}
          </View>
        </View>
        {result.archived ? <ArchivedBadge /> : null}
      </View>
    );
  }
  const presentation = result.contribution.presentation;
  const Icon = presentation.icon;
  if (presentation.kind === "action") {
    return (
      <View style={styles.rowContent}>
        <View style={styles.rowMain}>
          {Icon ? (
            <View style={styles.iconSlot}>
              <Icon size={16} />
            </View>
          ) : null}
          <View style={styles.textContent}>
            <QueryHighlightedText
              query={query}
              text={presentation.title}
              style={styles.title}
              numberOfLines={1}
            />
            {presentation.subtitle ? (
              <QueryHighlightedText
                query={query}
                text={presentation.subtitle}
                style={styles.subtitle}
                numberOfLines={1}
              />
            ) : null}
          </View>
        </View>
        {presentation.shortcutKeys ? (
          <Shortcut chord={presentation.shortcutKeys} style={styles.rowShortcut} />
        ) : null}
      </View>
    );
  }
  return (
    <View style={styles.rowContent}>
      <View style={styles.rowMain}>
        {Icon ? (
          <View style={styles.iconSlot}>
            <Icon size={16} />
          </View>
        ) : null}
        <View style={styles.breadcrumb}>
          {presentation.path.map((part, index) => (
            <View
              key={presentation.path.slice(0, index + 1).join("\u0000")}
              style={styles.breadcrumbPart}
            >
              {index > 0 ? <ThemedChevronRight size={13} strokeWidth={2} /> : null}
              <QueryHighlightedText
                query={query}
                text={part}
                style={
                  index === presentation.path.length - 1 ? styles.title : styles.breadcrumbGroup
                }
                numberOfLines={1}
              />
            </View>
          ))}
        </View>
      </View>
      {presentation.selected ? (
        <View style={styles.iconSlot}>
          <ThemedCheck size={16} strokeWidth={2.2} />
        </View>
      ) : null}
    </View>
  );
}

function SectionRow({ row }: { row: Extract<CommandCenterListRow, { kind: "section" }> }) {
  const style = useMemo(() => [styles.section, { height: row.height }], [row.height]);
  return (
    <View style={style}>
      {row.divider ? <View style={styles.sectionDivider} /> : null}
      {row.title ? <Text style={styles.sectionLabel}>{row.title}</Text> : null}
    </View>
  );
}

// Escape arrives without asking; it is registered for `agent.interrupt` anyway.
// Backspace stays off deliberately — on web it returns a tab to All when the field is empty,
// but a registered command would stop the search field deleting text.

const TAB_PLACEHOLDER_KEYS = {
  all: "shell.commandCenter.placeholder",
  workspaces: "shell.commandCenter.workspacePlaceholder",
  files: "shell.commandCenter.filePlaceholder",
  actions: "shell.commandCenter.actionPlaceholder",
  agents: "shell.commandCenter.agentPlaceholder",
} as const satisfies Record<CommandCenterTab, string>;

/** The search field names what the tab searches; All names only the kinds on offer. */
function placeholderKey(tab: CommandCenterTab, tabs: readonly CommandCenterTab[]) {
  if (tab === "all" && !tabs.includes("files")) {
    return "shell.commandCenter.placeholderWithoutFiles";
  }
  return TAB_PLACEHOLDER_KEYS[tab];
}

export function CommandCenter() {
  const { t } = useTranslation();
  const isCompact = useIsCompactFormFactor();
  const listRef = useRef<FlatList<CommandCenterListRow>>(null);
  const bottomSheetListRef = useRef<BottomSheetFlatListMethods>(null);
  const bottomSheetInputRef = useRef<EditingTextInputHandle>(null);
  const [interaction] = useState(() =>
    createCommandCenterInteraction((offset) => {
      const list = listRef.current ?? bottomSheetListRef.current;
      list?.scrollToOffset({ offset, animated: false });
    }),
  );
  const state = useCommandCenterState(
    isCompact ? COMMAND_CENTER_LIST_METRICS.compact : COMMAND_CENTER_LIST_METRICS.desktop,
    interaction,
  );
  const showBottomSheet = isCompact && isNative;
  const modalLayer = useGlobalOverlayLayer("modal", state.open);
  const { sheetRef, handleSheetChange, handleSheetDismiss } = useIsolatedBottomSheetVisibility({
    visible: state.open,
    isEnabled: showBottomSheet,
    onClose: state.close,
  });

  const handleListLayout = useCallback(
    (event: LayoutChangeEvent) => {
      interaction.layout(event.nativeEvent.layout.height);
    },
    [interaction],
  );
  const handleListScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      interaction.scrolled(event.nativeEvent.contentOffset.y);
    },
    [interaction],
  );
  useEffect(() => {
    if (!showBottomSheet || !state.open) return;
    const timer = setTimeout(() => bottomSheetInputRef.current?.focus(), 300);
    return () => clearTimeout(timer);
  }, [showBottomSheet, state.open]);

  const renderItem = useCallback(
    ({ item }: ListRenderItemInfo<CommandCenterListRow>) =>
      item.kind === "section" ? (
        <SectionRow row={item} />
      ) : (
        <ResultRow
          result={item.result}
          height={item.height}
          query={state.query}
          active={item.result.id === state.activeId}
          onSelect={state.select}
        />
      ),
    [state.activeId, state.query, state.select],
  );
  const getItemLayout = useCallback(
    (_data: ArrayLike<CommandCenterListRow> | null | undefined, index: number) => ({
      index,
      length: state.rows[index].height,
      offset: state.offsets[index],
    }),
    [state.offsets, state.rows],
  );
  const keyExtractor = useCallback((row: CommandCenterListRow) => row.key, []);
  const empty = useMemo(
    () =>
      state.fileSearchError || state.fileSearchLoading ? null : (
        <Text style={styles.emptyText}>
          {state.scope === "content" && !state.query.trim()
            ? t("shell.commandCenter.contentSearch.prompt")
            : t("shell.commandCenter.noMatches")}
        </Text>
      ),
    [state.fileSearchError, state.fileSearchLoading, state.query, state.scope, t],
  );
  const fileSearchError = useMemo(
    () =>
      state.fileSearchError ? (
        <Text
          accessibilityLiveRegion="polite"
          style={styles.errorText}
          testID="command-center-file-search-error"
        >
          {t("common.errors.error")}: {state.fileSearchError}
        </Text>
      ) : null,
    [state.fileSearchError, t],
  );
  const commonListProps = {
    data: state.rows,
    renderItem,
    keyExtractor,
    getItemLayout,
    ListEmptyComponent: empty,
    style: styles.results,
    testID: "command-center-results",
    keyboardShouldPersistTaps: KEYBOARD_SHOULD_PERSIST_TAPS,
    showsVerticalScrollIndicator: false,
    initialNumToRender: 12,
    maxToRenderPerBatch: 10,
    windowSize: 5,
    onLayout: handleListLayout,
    onScroll: handleListScroll,
    onScrollBeginDrag: interaction.beginManualScroll,
    onTouchStart: interaction.beginManualScroll,
    ...(isWeb
      ? {
          onWheel: interaction.beginManualScroll,
          onMouseDown: interaction.beginManualScroll,
        }
      : {}),
    scrollEventThrottle: 16,
  };
  const submit = useCallback(() => state.key({ key: "Enter" }), [state]);
  const handleOverlayKeyDown = useCallback(
    (event: KeyboardInputEvent) => {
      // CUSTOM(desk-file-search): the popup gets Shift+Tab before the Desk shortcut pipeline.
      if (
        state.open &&
        state.tab === "files" &&
        state.scope === null &&
        state.fileSearchProject.canCycle &&
        event.key === "Tab" &&
        event.shiftKey &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey
      ) {
        if (!event.repeat) state.fileSearchProject.cycle();
        event.preventDefault();
        return true;
      }
      if (!state.key(event)) return false;
      event.preventDefault();
      return true;
    },
    [state],
  );
  const setOverlayScope = useOverlayRegistration({
    keys: ["Escape", "Enter", "ArrowUp", "ArrowDown", "Tab"],
    active: state.open,
    layer: modalLayer,
    onKeyDown: handleOverlayKeyDown,
  });

  const tabOptions = useMemo<SegmentedControlOption<CommandCenterTab>[]>(
    () =>
      state.tabs.map((tab) => ({
        value: tab,
        label: t(`shell.commandCenter.tabs.${tab}`),
        testID: `command-center-tab-${tab}`,
      })),
    [state.tabs, t],
  );
  const tabs = (
    <SegmentedControl
      options={tabOptions}
      value={state.tab}
      onValueChange={state.selectTab}
      size="sm"
      testID="command-center-tabs"
    />
  );
  // CUSTOM(workspace-content-search): the "In files" chip replaces the tabs while searching text.
  const contentScope = state.scope === "content";
  const placeholder = contentScope
    ? t("shell.commandCenter.contentSearch.placeholder")
    : t(placeholderKey(state.tab, state.tabs));
  const searchingLabel = contentScope
    ? t("shell.commandCenter.contentSearch.searching")
    : t("shell.commandCenter.searchingFiles");
  const panelInputRef = state.inputRef;
  const focusPanelInput = useCallback(() => panelInputRef.current?.focus(), [panelInputRef]);
  const focusSheetInput = useCallback(() => bottomSheetInputRef.current?.focus(), []);
  const fileProject = state.tab === "files" ? state.fileSearchProject.project : null;
  const cycleFileProject = state.fileSearchProject.cycle;
  const handleFileProjectPress = useCallback(() => {
    cycleFileProject();
    if (showBottomSheet) focusSheetInput();
    else focusPanelInput();
  }, [cycleFileProject, showBottomSheet, focusSheetInput, focusPanelInput]);
  const projectLabel = fileProject ? (
    <>
      <DecorativeProjectIcon project={fileProject} />
      <Text numberOfLines={1} style={[styles.subtitle, styles.subtitleText]}>
        {fileProject.name}
      </Text>
    </>
  ) : null;
  const tabBar = contentScope ? null : (
    <View style={styles.tabBar}>
      {tabs}
      {fileProject && (
        <Pressable
          style={styles.fileProject}
          disabled={!state.fileSearchProject.canCycle}
          accessibilityRole={state.fileSearchProject.canCycle ? "button" : undefined}
          accessibilityLabel={fileProject.name}
          onPress={handleFileProjectPress}
          testID="command-center-file-project"
        >
          {projectLabel}
          {state.fileSearchProject.canCycle && <Shortcut chord={[["Shift", "Tab"]]} />}
        </Pressable>
      )}
    </View>
  );

  if (showBottomSheet) {
    return (
      <IsolatedBottomSheetModal
        ref={sheetRef}
        contextBridge={null}
        snapPoints={COMMAND_CENTER_SNAP_POINTS}
        index={0}
        enableDynamicSizing={false}
        onChange={handleSheetChange}
        onDismiss={handleSheetDismiss}
        backdropOpacity={0.45}
        enablePanDownToClose
        backgroundStyle={styles.sheetBackground}
        handleIndicatorStyle={styles.sheetHandle}
        keyboardBehavior="extend"
        keyboardBlurBehavior="restore"
        accessible={false}
      >
        <OverlayLayerProvider layer={modalLayer}>
          <View style={styles.header} testID="command-center-header">
            <View style={styles.searchRow}>
              {contentScope ? (
                <ScopeChip
                  label={t("shell.commandCenter.contentSearch.scope")}
                  onRemove={state.clearScope}
                  onFocusFromOutside={focusSheetInput}
                />
              ) : null}
              <ThemedBottomSheetTextInput
                testID="command-center-input"
                ref={bottomSheetInputRef}
                initialValue={state.query}
                variant="bottom-sheet"
                onChangeText={state.setQuery}
                onSubmitEditing={submit}
                placeholder={placeholder}
                style={[styles.input, styles.growingInput]}
                autoCapitalize="none"
                autoCorrect={false}
                autoFocus
              />
              <FileSearchLoadingIndicator
                loading={state.fileSearchLoading}
                label={searchingLabel}
              />
            </View>
          </View>
          {tabBar}
          {fileSearchError}
          <BottomSheetFlatList ref={bottomSheetListRef} {...commonListProps} />
        </OverlayLayerProvider>
      </IsolatedBottomSheetModal>
    );
  }
  if (!state.open) return null;
  return (
    <OverlayLayerProvider layer={modalLayer}>
      <Modal visible transparent animationType="fade" onRequestClose={state.close}>
        <View style={styles.overlay}>
          <Pressable style={styles.backdrop} onPress={state.close} />
          <View ref={setOverlayScope} testID="command-center-panel" style={styles.panel}>
            <View style={styles.header} testID="command-center-header">
              <View style={styles.searchRow}>
                {contentScope ? (
                  <ScopeChip
                    label={t("shell.commandCenter.contentSearch.scope")}
                    onRemove={state.clearScope}
                    onFocusFromOutside={focusPanelInput}
                  />
                ) : null}
                <ThemedTextInput
                  testID="command-center-input"
                  ref={state.inputRef}
                  initialValue={state.query}
                  onChangeText={state.setQuery}
                  placeholder={placeholder}
                  style={[styles.input, styles.growingInput]}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoFocus
                />
                <FileSearchLoadingIndicator
                  loading={state.fileSearchLoading}
                  label={searchingLabel}
                />
              </View>
            </View>
            {tabBar}
            {fileSearchError}
            <FlatList ref={listRef} {...commonListProps} />
          </View>
        </View>
      </Modal>
    </OverlayLayerProvider>
  );
}

function FileSearchLoadingIndicator({ loading, label }: { loading: boolean; label: string }) {
  return (
    <View style={styles.fileSearchStatus} testID="command-center-file-search-status">
      {loading ? (
        <View
          accessibilityLabel={label}
          accessibilityRole="progressbar"
          testID="command-center-file-search-loading"
        >
          <ThemedLoadingSpinner size={14} />
        </View>
      ) : null}
    </View>
  );
}

// The chip sits at the input's own height and type size so it reads as the scope of the field
// rather than a badge dropped into the query. Its 28px matches the input's line box, so showing or
// dropping the scope cannot resize the header.
function ScopeChip({
  label,
  onRemove,
  onFocusFromOutside,
}: {
  label: string;
  onRemove(): void;
  onFocusFromOutside(): void;
}) {
  // CUSTOM(workspace-content-search): when something outside takes focus (a composer that mounts
  // late), the Modal's focus trap returns it to its first focusable element, this chip, and what
  // the user types is lost. Tabbing from the input keeps working.
  const handleFocus = useCallback(
    (event: unknown) => {
      if (!isWeb) return;
      const { currentTarget, relatedTarget } = event as FocusEvent & {
        currentTarget: HTMLElement;
      };
      if (!currentTarget.parentElement?.contains(relatedTarget as Node | null)) {
        onFocusFromOutside();
      }
    },
    [onFocusFromOutside],
  );
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onRemove}
      onFocus={handleFocus}
      style={styles.scopeChip}
      testID="command-center-files-scope"
    >
      <ThemedFolder size={14} strokeWidth={2.2} />
      <Text style={styles.scopeChipLabel}>{label}</Text>
      <ThemedX size={12} strokeWidth={2.2} />
    </Pressable>
  );
}

const styles = StyleSheet.create((theme) => ({
  overlay: {
    flex: 1,
    justifyContent: "flex-start",
    alignItems: "center",
    paddingTop: theme.spacing[12],
  },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: "rgba(0, 0, 0, 0.5)" },
  panel: {
    width: 640,
    height: 560,
    maxWidth: "92%",
    maxHeight: "80%",
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
    overflow: "hidden",
    backgroundColor: theme.colors.surface0,
    ...theme.shadow.lg,
  },
  header: {
    paddingHorizontal: theme.spacing[4],
    paddingVertical: theme.spacing[3],
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  // Below the divider, above the list. The first section label brings its own top gap, so the
  // pills sit with equal space above and below. A fixed bar, so switching tabs never moves the
  // field or the list.
  tabBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[4],
    paddingTop: COMMAND_CENTER_SECTION_GAP,
  },
  fileProject: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1.5],
    flexShrink: 1,
    minWidth: 0,
  },
  input: {
    fontSize: theme.fontSize.base,
    paddingVertical: theme.spacing[1],
    color: theme.colors.foreground,
    outlineWidth: 0,
  },
  scopeChip: {
    // Stretching to the row rather than setting a height keeps the chip exactly as tall as the
    // input's line box, so showing or dropping the scope can never resize the header.
    alignSelf: "stretch",
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1.5],
    marginRight: theme.spacing[1],
    paddingHorizontal: theme.spacing[2],
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.borderAccent,
    backgroundColor: theme.colors.surface2,
  },
  scopeChipLabel: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: "500",
  },
  growingInput: { flex: 1, minWidth: 0 },
  searchRow: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  fileSearchStatus: { width: 14, height: 14, alignItems: "center", justifyContent: "center" },
  results: { flex: 1 },
  // Sections and rows take their height from list-metrics; these styles only place content in it.
  section: { justifyContent: "flex-end" },
  sectionLabel: {
    paddingHorizontal: theme.spacing[4],
    paddingBottom: COMMAND_CENTER_SECTION_GAP,
    fontSize: theme.fontSize.sm,
    lineHeight: COMMAND_CENTER_LINE_HEIGHT.sectionLabel,
    color: theme.colors.foregroundMuted,
  },
  sectionDivider: {
    height: 1,
    marginVertical: COMMAND_CENTER_SECTION_GAP,
    backgroundColor: theme.colors.border,
  },
  row: { paddingHorizontal: theme.spacing[4], justifyContent: "center" },
  activeRow: { backgroundColor: theme.colors.surface1 },
  rowContent: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[3],
  },
  rowMain: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: theme.spacing[3],
  },
  textContent: { flex: 1, minWidth: 0 },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    lineHeight: COMMAND_CENTER_LINE_HEIGHT.title,
    flexShrink: 1,
  },
  fileLine: {
    flex: 1,
    minWidth: 0,
    fontSize: theme.fontSize.base,
    lineHeight: COMMAND_CENTER_LINE_HEIGHT.singleLine,
  },
  fileName: { color: theme.colors.foreground },
  filePath: { color: theme.colors.foregroundMuted },
  subtitle: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    lineHeight: COMMAND_CENTER_LINE_HEIGHT.subtitle,
  },
  subtitleLine: { flexDirection: "row", minWidth: 0 },
  subtitleText: { flexShrink: 1, minWidth: 0 },
  agentLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1.5],
    minWidth: 0,
    height: COMMAND_CENTER_LINE_HEIGHT.agent,
  },
  agentLineIcon: { width: 12, alignItems: "center", justifyContent: "center" },
  iconSlot: {
    width: 16,
    height: COMMAND_CENTER_LINE_HEIGHT.singleLine,
    alignItems: "center",
    justifyContent: "center",
  },
  projectIconFallbackText: { fontSize: 9 },
  rowShortcut: { flexShrink: 0 },
  breadcrumb: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
  },
  breadcrumbPart: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
    flexShrink: 1,
  },
  breadcrumbGroup: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
    lineHeight: COMMAND_CENTER_LINE_HEIGHT.singleLine,
    flexShrink: 0,
  },
  emptyText: {
    paddingHorizontal: theme.spacing[4],
    paddingVertical: theme.spacing[6],
    textAlign: "center",
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
  },
  errorText: {
    paddingHorizontal: theme.spacing[4],
    paddingVertical: theme.spacing[3],
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
    color: theme.colors.statusDanger,
    fontSize: theme.fontSize.base,
  },
  sheetBackground: { backgroundColor: theme.colors.surface0 },
  sheetHandle: { backgroundColor: theme.colors.palette.zinc[600] },
}));
