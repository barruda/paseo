// CUSTOM(composer-project-icon): identify the current project beside the context meter.
// When the composer can switch projects, the icon opens the same list as the up-arrow cycle.
import { useCallback, useMemo, type ReactNode } from "react";
import { Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { Star } from "lucide-react-native";
import { ProjectIconView } from "@/components/project-icon-view";
import { ToolbarButton } from "@/components/ui/pane-content-toolbar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { ModelPickerProjectOption, ModelPickerProjectSource } from "@/model-picker/project";
import { useHostProjects } from "@/projects/host-projects";
import { useProjectIcons } from "@/projects/icons";
import { useSessionStore } from "@/stores/session-store";
import { normalizeBranchHint, resolveComposerProjectIdentity } from "./project-icon-model";
import { useProjectFavoritesStore } from "./project-favorites-store";
import { useSettings } from "@/hooks/use-settings";

interface ComposerProjectIconProps {
  serverId: string;
  agentId: string;
  workspaceId: string | null | undefined;
  size: number;
  projectSource?: ModelPickerProjectSource | null;
  onMenuClose?: () => void;
}

export function ComposerProjectIcon({
  serverId,
  agentId,
  workspaceId,
  size,
  projectSource = null,
  onMenuClose,
}: ComposerProjectIconProps) {
  const options = useSettings((settings) => settings.chatOptions); // CUSTOM(chat-options)
  const projectId = useSessionStore((state) => {
    const session = state.sessions[serverId];
    const resolvedWorkspaceId = workspaceId ?? session?.agents.get(agentId)?.workspaceId;
    if (!session || !resolvedWorkspaceId) return null;
    return session.workspaces.get(resolvedWorkspaceId)?.projectId ?? null;
  });
  // CUSTOM(composer-branch-hint): the checkout's branch, shown before the icon.
  const branch = useSessionStore((state) => {
    const session = state.sessions[serverId];
    const resolvedWorkspaceId = workspaceId ?? session?.agents.get(agentId)?.workspaceId;
    if (!session || !resolvedWorkspaceId) return null;
    return normalizeBranchHint(
      session.workspaces.get(resolvedWorkspaceId)?.gitRuntime?.currentBranch,
    );
  });
  const serverIds = useMemo(() => [serverId], [serverId]);
  const projects = useHostProjects(serverIds);
  const identity = useMemo(
    () =>
      resolveComposerProjectIdentity({
        serverId,
        projectId: projectSource?.pendingId
          ? (projects
              .find((project) => project.viewKey === projectSource.pendingId)
              ?.hosts.find((host) => host.serverId === serverId)?.projectId ?? null)
          : projectId,
        projects,
      }),
    [serverId, projectId, projects, projectSource?.pendingId],
  );
  const targets = useMemo(() => (identity ? [identity.target] : []), [identity]);
  const icons = useProjectIcons({ projects: targets });
  if (!identity) return null;

  const icon = (
    <ProjectIconView
      iconDataUri={icons.get(identity.target.projectViewKey) ?? null}
      initial={identity.initial}
      projectViewKey={identity.target.projectViewKey}
      size={size}
      textStyle={styles.initial}
    />
  );

  const branchHint =
    branch && !projectSource?.pendingId && options.branch !== false ? (
      <Text numberOfLines={1} style={styles.branch} testID="composer-branch-hint">
        {branch}
      </Text>
    ) : null;

  if (options.project === false) return branchHint;

  if (!projectSource) {
    return (
      <>
        {branchHint}
        <Tooltip>
          <TooltipTrigger asChild>
            <View
              style={styles.slot}
              accessibilityLabel={identity.name}
              testID="composer-project-icon"
            >
              {icon}
            </View>
          </TooltipTrigger>
          <TooltipContent side="top">
            <Text style={styles.name}>{identity.name}</Text>
          </TooltipContent>
        </Tooltip>
      </>
    );
  }

  return (
    <>
      {branchHint}
      <ComposerProjectMenu name={identity.name} source={projectSource} onClose={onMenuClose}>
        {icon}
      </ComposerProjectMenu>
    </>
  );
}

interface ComposerProjectMenuProps {
  children: ReactNode;
  name: string;
  source: ModelPickerProjectSource;
  onClose?: () => void;
}

function ComposerProjectMenu({ children, name, source, onClose }: ComposerProjectMenuProps) {
  const handleOpenChange = useCallback(
    (open: boolean) => {
      if (!open) onClose?.();
    },
    [onClose],
  );

  return (
    <DropdownMenu onOpenChange={handleOpenChange}>
      <Tooltip>
        <TooltipTrigger asChild>
          <View style={styles.slot} collapsable={false}>
            <DropdownMenuTrigger
              accessibilityLabel={name}
              accessibilityRole="button"
              style={styles.trigger}
              testID="composer-project-icon"
            >
              {children}
            </DropdownMenuTrigger>
          </View>
        </TooltipTrigger>
        <TooltipContent side="top">
          <Text style={styles.name}>{name}</Text>
        </TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="start" minWidth={220} side="top" testID="composer-project-menu">
        {source.options.map((option) => (
          <ProjectMenuItem
            key={option.id}
            option={option}
            selected={option.id === source.selectedId}
            pending={option.id === source.pendingId}
            onPick={source.select}
          />
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

interface ProjectMenuItemProps {
  option: ModelPickerProjectOption;
  selected: boolean;
  pending: boolean;
  onPick: (id: string) => void;
}

// CUSTOM(project-favorites)
const ThemedStar = withUnistyles(Star, (theme) => ({ color: theme.colors.foregroundExtraMuted }));
const ThemedFavoriteStar = withUnistyles(Star, (theme) => ({
  color: theme.colors.palette.yellow[400],
  fill: theme.colors.palette.yellow[400],
}));

function ProjectMenuItem({ option, selected, pending, onPick }: ProjectMenuItemProps) {
  const handleSelect = useCallback(() => {
    // CUSTOM(draft-project-browse): clicking the preview confirms it.
    if (!selected || pending) onPick(option.id);
  }, [option.id, onPick, selected, pending]);
  // CUSTOM(project-favorites): the star picks which projects ↑/↓ cycle through.
  const favoriteKey = option.favoriteKey ?? option.id;
  const favorite = useProjectFavoritesStore((state) => state.keys.includes(favoriteKey));
  const toggleFavorite = useProjectFavoritesStore((state) => state.toggle);
  const handleToggleFavorite = useCallback(
    () => toggleFavorite(favoriteKey),
    [favoriteKey, toggleFavorite],
  );
  const trailing = useMemo(
    () => (
      <ToolbarButton
        compact
        focusable={false}
        onPress={handleToggleFavorite}
        label={favorite ? "Remove from favorites" : "Add to favorites"}
        testID={`composer-project-favorite-${option.id}`}
      >
        {favorite ? <ThemedFavoriteStar size={14} /> : <ThemedStar size={14} />}
      </ToolbarButton>
    ),
    [favorite, handleToggleFavorite, option.id],
  );

  return (
    <DropdownMenuItem
      selected={selected}
      showSelectedCheck
      onSelect={handleSelect}
      trailing={trailing}
      testID={`composer-project-menu-item-${option.id}`}
    >
      {option.label}
    </DropdownMenuItem>
  );
}

const styles = StyleSheet.create((theme) => ({
  slot: { width: 28, height: 28, flexShrink: 0, alignItems: "center", justifyContent: "center" },
  trigger: { width: "100%", height: "100%", alignItems: "center", justifyContent: "center" },
  initial: { fontSize: theme.fontSize.sm, fontWeight: theme.fontWeight.medium },
  name: { fontSize: theme.fontSize.sm, color: theme.colors.foreground },
  // CUSTOM(composer-branch-hint)
  branch: {
    maxWidth: 160,
    flexShrink: 1,
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
  },
}));
