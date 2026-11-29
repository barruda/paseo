// CUSTOM(phone-open-tasks): the phone tab list, when the sidebar lists Tasks, shows the tasks the
// user opened across workspaces instead of the current workspace's tabs.
import { useCallback, useEffect, useMemo } from "react";
import { Pressable, View } from "react-native";
import equal from "fast-deep-equal";
import { useTranslation } from "react-i18next";
import { X } from "lucide-react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { useStoreWithEqualityFn } from "zustand/traditional";
import type { Theme } from "@/styles/theme";
import type { ComboboxOption } from "@/components/ui/combobox";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useSessionStore } from "@/stores/session-store";
import { useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import { navigateToWorkspace } from "@/stores/navigation-active-workspace-store";
import { useTaskNavigationStore } from "@/task-navigation/store";
import { usePhoneOpenTasksStore } from "@/task-navigation/phone-open-tasks-store";
import { useWorkspaceFocusedAgent } from "@/task-navigation/use-workspace-focused-agent";
import type { PhoneOpenTask } from "@/task-navigation/phone-open-tasks";
import {
  WorkspaceTabPresentationResolver,
  WorkspaceTabOptionRow,
  type WorkspaceTabPresentation,
} from "@/screens/workspace/workspace-tab-presentation";
import type { WorkspaceTabDescriptor } from "@/screens/workspace/workspace-tabs-types";

const ThemedCloseIcon = withUnistyles(X);
const closeIconMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
const CLOSE_HIT_SLOP = 8;

function entryKey(entry: { serverId: string; agentId: string }): string {
  return `${entry.serverId}:${entry.agentId}`;
}

function agentTab(agentId: string): WorkspaceTabDescriptor {
  return {
    key: `agent_${agentId}`,
    tabId: `agent_${agentId}`,
    kind: "agent",
    target: { kind: "agent", agentId },
  };
}

function openTask(entry: PhoneOpenTask) {
  navigateToWorkspace({
    serverId: entry.serverId,
    workspaceId: entry.workspaceId,
    target: { kind: "agent", agentId: entry.agentId },
    pin: true,
  });
}

function OpenTaskOption({
  entry,
  selected,
  active,
  onPress,
  onClose,
}: {
  entry: PhoneOpenTask;
  selected: boolean;
  active: boolean;
  onPress: () => void;
  onClose: (entry: PhoneOpenTask) => void;
}) {
  const { t } = useTranslation();
  const tab = useMemo(() => agentTab(entry.agentId), [entry.agentId]);
  const closeLabel = t("workspace.tabs.menu.close");
  const handleClose = useCallback(() => onClose(entry), [onClose, entry]);
  const trailingAccessory = useMemo(
    () => (
      <View style={styles.trailingActions}>
        <Pressable
          testID={`phone-open-task-close-${entry.agentId}`}
          accessibilityRole="button"
          accessibilityLabel={closeLabel}
          hitSlop={CLOSE_HIT_SLOP}
          style={styles.closeButton}
          onPress={handleClose}
        >
          <ThemedCloseIcon size={14} uniProps={closeIconMapping} />
        </Pressable>
      </View>
    ),
    [entry.agentId, closeLabel, handleClose],
  );
  const renderPresentation = useCallback(
    (presentation: WorkspaceTabPresentation) => (
      <View testID={`phone-open-task-${entry.agentId}`}>
        <WorkspaceTabOptionRow
          presentation={presentation}
          selected={selected}
          active={active}
          onPress={onPress}
          trailingAccessory={trailingAccessory}
        />
      </View>
    ),
    [entry.agentId, selected, active, onPress, trailingAccessory],
  );
  return (
    <WorkspaceTabPresentationResolver
      tab={tab}
      serverId={entry.serverId}
      workspaceId={entry.workspaceId}
    >
      {renderPresentation}
    </WorkspaceTabPresentationResolver>
  );
}

export interface PhoneOpenTasksSwitcher {
  count: number;
  options: ComboboxOption[];
  value: string;
  onSelect: (id: string) => void;
  renderOption: (input: {
    option: ComboboxOption;
    selected: boolean;
    active: boolean;
    onPress: () => void;
  }) => React.ReactElement;
}

/**
 * Null outside the phone's Tasks mode. In it, records the focused agent tab as opened and returns
 * what the tab switcher lists instead of the workspace's tabs.
 */
export function usePhoneOpenTasksSwitcher(): PhoneOpenTasksSwitcher | null {
  const compact = useIsCompactFormFactor();
  const desksEnabled = useTaskNavigationStore((state) => state.enabled);
  const compactTasks = useTaskNavigationStore((state) => state.compactTasks);
  const active = compact && !desksEnabled && compactTasks;
  const focused = useWorkspaceFocusedAgent(active);
  const entries = usePhoneOpenTasksStore((state) => state.entries);

  const focusedServerId = focused?.serverId;
  const focusedWorkspaceId = focused?.workspaceId;
  const focusedAgentId = focused?.agentId;
  useEffect(() => {
    if (!focusedServerId || !focusedWorkspaceId || !focusedAgentId) return;
    usePhoneOpenTasksStore.getState().record({
      serverId: focusedServerId,
      workspaceId: focusedWorkspaceId,
      agentId: focusedAgentId,
      openedAt: Date.now(),
    });
  }, [focusedServerId, focusedWorkspaceId, focusedAgentId]);

  // Archived agents, and agents a hydrated session no longer knows, are left out. Agents not
  // loaded yet stay.
  const selectGone = useCallback(
    (state: ReturnType<typeof useSessionStore.getState>) => {
      const gone: string[] = [];
      for (const entry of entries) {
        const session = state.sessions[entry.serverId];
        if (!session) continue;
        const agent = session.agents.get(entry.agentId) ?? session.agentDetails.get(entry.agentId);
        if (agent ? Boolean(agent.archivedAt) : session.hasHydratedAgents) {
          gone.push(entryKey(entry));
        }
      }
      return gone;
    },
    [entries],
  );
  const gone = useStoreWithEqualityFn(useSessionStore, selectGone, equal);
  const visible = useMemo(
    () => (active ? entries.filter((entry) => !gone.includes(entryKey(entry))) : []),
    [active, entries, gone],
  );
  const byKey = useMemo(() => new Map(visible.map((entry) => [entryKey(entry), entry])), [visible]);
  const options = useMemo(
    () => visible.map((entry) => ({ id: entryKey(entry), label: entry.agentId })),
    [visible],
  );
  const value = focused ? entryKey(focused) : "";

  const onSelect = useCallback(
    (id: string) => {
      const entry = byKey.get(id);
      if (entry) openTask(entry);
    },
    [byKey],
  );
  const onClose = useCallback(
    (entry: PhoneOpenTask) => {
      const key = entryKey(entry);
      const index = visible.findIndex((candidate) => entryKey(candidate) === key);
      const next = visible[index + 1] ?? visible[index - 1] ?? null;
      usePhoneOpenTasksStore.getState().remove(entry.serverId, entry.agentId);
      useWorkspaceLayoutStore
        .getState()
        .closeTab(`${entry.serverId}:${entry.workspaceId}`, `agent_${entry.agentId}`);
      if (key === value && next) openTask(next);
    },
    [visible, value],
  );
  const renderOption = useCallback(
    ({
      option,
      selected,
      active: rowActive,
      onPress,
    }: {
      option: ComboboxOption;
      selected: boolean;
      active: boolean;
      onPress: () => void;
    }) => {
      const entry = byKey.get(option.id);
      if (!entry) return <View />;
      return (
        <OpenTaskOption
          entry={entry}
          selected={selected}
          active={rowActive}
          onPress={onPress}
          onClose={onClose}
        />
      );
    },
    [byKey, onClose],
  );

  return useMemo(
    () => (active ? { count: visible.length, options, value, onSelect, renderOption } : null),
    [active, visible.length, options, value, onSelect, renderOption],
  );
}

const styles = StyleSheet.create((theme) => ({
  trailingActions: {
    flexDirection: "row",
    alignItems: "center",
  },
  closeButton: {
    width: 28,
    height: 28,
    borderRadius: theme.borderRadius.md,
    alignItems: "center",
    justifyContent: "center",
  },
}));
