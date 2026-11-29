import { router, usePathname } from "expo-router";
import { CalendarClock, ChevronDown, ChevronUp, History, Plus, Search } from "lucide-react-native";
import {
  memo,
  useCallback,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from "react";
import { useTranslation } from "react-i18next";
import { View, type StyleProp, type ViewStyle } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { WakeDictationSidebarToggle } from "@/always-listening/sidebar-toggle";
import { SidebarVoiceRow, useSidebarVoiceActive } from "@/voice/sidebar/row";
import { SidebarHeaderRow } from "@/components/sidebar/sidebar-header-row";
// CUSTOM(sidebar-new-workspace-in-list)
import { Shortcut } from "@/components/ui/shortcut";
import { useShortcutKeys } from "@/hooks/use-shortcut-keys";
import { PluginSidebarItem } from "@/plugins/sidebar-items";
import { canCreateWorktreeForProjectKind } from "@/projects/host-projects";
import { useHostFeature } from "@/runtime/host-features";
import {
  builtinSidebarNavLabelKey,
  builtinSidebarNavShortcutAction,
  type BuiltinSidebarNavId,
  type SidebarNavItem,
} from "@/sidebar-nav/model";
import { useSidebarNavItems } from "@/sidebar-nav/use-sidebar-nav-items";
import { useKeyboardShortcutsStore } from "@/stores/keyboard-shortcuts-store";
import { useActiveWorkspaceSelection } from "@/stores/navigation-active-workspace-store";
import { useWorkspace } from "@/stores/session-store-hooks";
import {
  buildNewWorkspaceRoute,
  buildSchedulesRoute,
  buildSessionsRoute,
} from "@/utils/host-routes";

interface SidebarNavRowProps {
  onBeforeNavigate?: () => void;
}

interface SidebarNavRowsProps extends SidebarNavRowProps {
  /** Style for the group wrapper, which the sidebar owns. */
  style?: StyleProp<ViewStyle>;
  /** Sits to the right of the first row, which shrinks to make room. */
  firstRowTrailing?: ReactNode;
  /** Phone sidebar: every row sits behind the Show more disclosure, which collapses after a pick. */
  collapseAll?: boolean;
}

/** The top-level items the user keeps visible, in display order. */
export function useVisibleSidebarNavItems() {
  const { items } = useSidebarNavItems("header");
  return useMemo(() => items.filter((item) => item.visible), [items]);
}

// CUSTOM(sidebar-show-more): keep daily controls fixed and disclose secondary navigation on demand.
// `firstRowTrailing` (the phone's close button) sits beside the first row.
export function SidebarNavRows({
  style,
  onBeforeNavigate,
  firstRowTrailing,
  collapseAll = false,
}: SidebarNavRowsProps) {
  const { items } = useSidebarNavItems("header");
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const toggleExpanded = useCallback(() => setExpanded((value) => !value), []);
  // CUSTOM(sidebar-show-more): phone mode collapses the menu once the user picks an item.
  const collapseThenNavigate = useCallback(() => {
    setExpanded(false);
    onBeforeNavigate?.();
  }, [onBeforeNavigate]);
  const collapseOnly = useCallback(() => setExpanded(false), []);
  const voiceActive = useSidebarVoiceActive();
  // CUSTOM(sidebar-pinned-plugins): these plugins stay visible above the Show more toggle.
  const pinnedItems = useMemo(
    () => items.filter((item) => item.visible && isPinnedPluginItem(item)),
    [items],
  );
  const secondaryItems = useMemo(
    () =>
      items.filter(
        (item) =>
          item.visible &&
          !isPinnedPluginItem(item) &&
          (item.kind === "plugin" || item.id === "schedules"),
      ),
    [items],
  );
  const groupRef = useRef<View | null>(null);

  const navigate = collapseAll ? collapseThenNavigate : onBeforeNavigate;
  const toggleRow = (
    <SidebarHeaderRow
      icon={expanded ? ChevronUp : ChevronDown}
      label={t(
        expanded ? "sidebar.workspace.actions.showLess" : "sidebar.workspace.actions.showMore",
      )}
      onPress={toggleExpanded}
      variant="compact"
      testID="sidebar-nav-show-more"
    />
  );
  const secondaryRows = secondaryItems.map((item) => {
    if (item.kind === "plugin") {
      return (
        <PluginSidebarItem
          key={item.key}
          group={item.group}
          section="header"
          fallbackAnchorRef={groupRef}
          onBeforeNavigate={navigate}
        />
      );
    }
    const Row = BUILTIN_ROWS[item.id];
    return <Row key={item.key} onBeforeNavigate={navigate} />;
  });

  if (collapseAll) {
    return (
      <View ref={groupRef} collapsable={false} style={style}>
        {firstRowTrailing ? (
          <View style={styles.firstRow}>
            <View style={styles.firstRowItem}>{toggleRow}</View>
            {firstRowTrailing}
          </View>
        ) : (
          toggleRow
        )}
        {/* CUSTOM(sidebar-show-more): an active voice session keeps its controls reachable. */}
        {voiceActive && !expanded ? <SidebarVoiceRow onAction={collapseOnly} /> : null}
        {expanded ? (
          <>
            <SidebarHistoryRow onBeforeNavigate={navigate} />
            <SidebarSearchRow onBeforeNavigate={collapseOnly} />
            <SidebarVoiceRow onAction={collapseOnly} />
            <WakeDictationSidebarToggle />
            {pinnedItems.map((item) =>
              item.kind === "plugin" ? (
                <PluginSidebarItem
                  key={item.key}
                  group={item.group}
                  section="header"
                  fallbackAnchorRef={groupRef}
                  onBeforeNavigate={navigate}
                />
              ) : null,
            )}
            {secondaryRows}
          </>
        ) : null}
      </View>
    );
  }

  const historyRow = <SidebarHistoryRow onBeforeNavigate={onBeforeNavigate} />;

  return (
    <View ref={groupRef} collapsable={false} style={style}>
      {firstRowTrailing ? (
        <View style={styles.firstRow}>
          <View style={styles.firstRowItem}>{historyRow}</View>
          {firstRowTrailing}
        </View>
      ) : (
        historyRow
      )}
      <SidebarSearchRow />
      <SidebarVoiceRow />
      <WakeDictationSidebarToggle />
      {pinnedItems.map((item) =>
        item.kind === "plugin" ? (
          <PluginSidebarItem
            key={item.key}
            group={item.group}
            section="header"
            fallbackAnchorRef={groupRef}
            onBeforeNavigate={onBeforeNavigate}
          />
        ) : null,
      )}
      {secondaryItems.length > 0 ? toggleRow : null}
      {expanded ? secondaryRows : null}
    </View>
  );
}

// CUSTOM(sidebar-pinned-plugins)
const PINNED_SIDEBAR_PLUGIN_IDS = new Set(["power-workboard"]);
function isPinnedPluginItem(item: SidebarNavItem<"header">): boolean {
  return item.kind === "plugin" && PINNED_SIDEBAR_PLUGIN_IDS.has(item.group.pluginId);
}

/**
 * CUSTOM(sidebar-new-workspace-in-list): the New workspace row, placed under the Workspaces title.
 * Hiding it in Settings → Sidebar still hides it here.
 */
export function SidebarWorkspacesNewWorkspaceRow({ onBeforeNavigate }: SidebarNavRowProps) {
  const { items } = useSidebarNavItems("header");
  const visible = items.some(
    (item) => item.kind === "builtin" && item.id === "new-workspace" && item.visible,
  );
  if (!visible) return null;
  return <SidebarNewWorkspaceRow onBeforeNavigate={onBeforeNavigate} variant="inline" />;
}

const SidebarNewWorkspaceRow = memo(function SidebarNewWorkspaceRow({
  onBeforeNavigate,
  variant = "compact",
}: SidebarNavRowProps & { variant?: "compact" | "inline" }) {
  const { t } = useTranslation();
  const shortcutKeys = useShortcutKeys(builtinSidebarNavShortcutAction("new-workspace"));
  const activeWorkspaceSelection = useActiveWorkspaceSelection();
  const activeWorkspaceServerId = activeWorkspaceSelection?.serverId ?? null;
  const activeWorkspaceId = activeWorkspaceSelection?.workspaceId ?? null;
  const activeWorkspace = useWorkspace(activeWorkspaceServerId, activeWorkspaceId);
  const supportsWorkspaceMultiplicity = useHostFeature(
    activeWorkspaceServerId,
    "workspaceMultiplicity",
  );
  const canUseActiveWorkspaceContext = Boolean(
    activeWorkspace &&
    (supportsWorkspaceMultiplicity || canCreateWorktreeForProjectKind(activeWorkspace.projectKind)),
  );

  const handlePress = useCallback(() => {
    onBeforeNavigate?.();
    router.push(
      activeWorkspaceServerId
        ? buildNewWorkspaceRoute(
            activeWorkspace && canUseActiveWorkspaceContext
              ? {
                  serverId: activeWorkspaceServerId,
                  sourceDirectory: activeWorkspace.projectRootPath,
                  projectId: activeWorkspace.projectId,
                }
              : { serverId: activeWorkspaceServerId },
          )
        : buildNewWorkspaceRoute(),
    );
  }, [activeWorkspace, activeWorkspaceServerId, canUseActiveWorkspaceContext, onBeforeNavigate]);

  // CUSTOM(sidebar-new-workspace-in-list): the shortcut shows all the time, not only on hover.
  const shortcutBadge = useMemo(
    () => (shortcutKeys ? <Shortcut chord={shortcutKeys} /> : undefined),
    [shortcutKeys],
  );

  return (
    <SidebarHeaderRow
      icon={Plus}
      label={t(builtinSidebarNavLabelKey("new-workspace"))}
      onPress={handlePress}
      testID="sidebar-global-new-workspace"
      variant={variant}
      trailing={shortcutBadge}
    />
  );
});

function SidebarHistoryRow({ onBeforeNavigate }: SidebarNavRowProps) {
  const { t } = useTranslation();
  const pathname = usePathname();
  const handlePress = useCallback(() => {
    onBeforeNavigate?.();
    router.push(buildSessionsRoute());
  }, [onBeforeNavigate]);

  return (
    <SidebarHeaderRow
      icon={History}
      label={t(builtinSidebarNavLabelKey("history"))}
      onPress={handlePress}
      isActive={pathname.includes("/sessions")}
      testID="sidebar-sessions"
      variant="compact"
    />
  );
}

function SidebarSearchRow({ onBeforeNavigate }: SidebarNavRowProps) {
  const { t } = useTranslation();
  const shortcutKeys = useShortcutKeys(builtinSidebarNavShortcutAction("search"));
  const setCommandCenterOpen = useKeyboardShortcutsStore((state) => state.setCommandCenterOpen);
  const handlePress = useCallback(() => {
    onBeforeNavigate?.();
    setCommandCenterOpen(true);
  }, [onBeforeNavigate, setCommandCenterOpen]);

  return (
    <SidebarHeaderRow
      icon={Search}
      label={t(builtinSidebarNavLabelKey("search"))}
      onPress={handlePress}
      testID="sidebar-search"
      variant="compact"
      shortcutKeys={shortcutKeys}
    />
  );
}

function SidebarSchedulesRow({ onBeforeNavigate }: SidebarNavRowProps) {
  const { t } = useTranslation();
  const pathname = usePathname();
  const handlePress = useCallback(() => {
    onBeforeNavigate?.();
    router.push(buildSchedulesRoute());
  }, [onBeforeNavigate]);

  return (
    <SidebarHeaderRow
      icon={CalendarClock}
      label={t(builtinSidebarNavLabelKey("schedules"))}
      onPress={handlePress}
      isActive={pathname.includes("/schedules")}
      testID="sidebar-schedules"
      variant="compact"
    />
  );
}

const BUILTIN_ROWS: Record<BuiltinSidebarNavId, ComponentType<SidebarNavRowProps>> = {
  "new-workspace": SidebarNewWorkspaceRow,
  history: SidebarHistoryRow,
  search: SidebarSearchRow,
  schedules: SidebarSchedulesRow,
};

const styles = StyleSheet.create({
  firstRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  firstRowItem: {
    flex: 1,
    minWidth: 0,
  },
});
