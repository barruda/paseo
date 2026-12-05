import { useCallback, useMemo, useRef, useState, type ComponentType } from "react";
import { Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { AlertTriangle, Check, MoreHorizontal, ScanEye } from "lucide-react-native";
import { isCriticEnabledLabels, type CriticReviewStatus } from "@getpaseo/protocol/critic";
import { AgentControlTrigger } from "@/composer/agent-controls/control";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useToast } from "@/contexts/toast-context";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { toErrorMessage } from "@/utils/error-messages";
import { useSessionStore } from "@/stores/session-store";
import type { AgentControlIconProps } from "@/agent-controls/icons";
import type { Theme } from "@/styles/theme";
import { describeCritic, latestCriticStatus } from "./model";
import { loadCriticConfig, saveCriticConfig } from "./rpc";
import { CriticSettingsSheet } from "./sheet";
import { useCriticStore } from "./store";

// CUSTOM(critic): the composer icon after the cache flame. Off it is an outline like the other
// toolbar icons; on it is tinted and carries a badge for the last review (check when approved,
// warning when the loop ended without approval, dots while the critic reads). The icon toggles
// the critic and the caret opens its settings.

// A desaturated blue, so the tinted icon stays quiet next to the gray toolbar icons in both themes.
const ON_ICON_COLOR = "#56677d";

type CriticBadge = "approved" | "warning" | "busy" | null;

function badgeFor(status: CriticReviewStatus | null): CriticBadge {
  if (status === "approved") return "approved";
  if (status === "limit" || status === "unverified" || status === "failed") return "warning";
  if (status === "reviewing" || status === "rejected") return "busy";
  return null;
}

const BadgeGlyphs: Record<Exclude<CriticBadge, null>, ComponentType<AgentControlIconProps>> = {
  approved: Check,
  warning: AlertTriangle,
  busy: MoreHorizontal,
};

const ThemedBadgeGlyph = withUnistyles(
  ({ badge, size, color }: { badge: Exclude<CriticBadge, null>; size: number; color: string }) => {
    const Glyph = BadgeGlyphs[badge];
    return <Glyph size={size} color={color} />;
  },
  (theme: Theme) => ({ color: theme.colors.palette.white }),
);

function iconWithBadge(badge: CriticBadge): ComponentType<AgentControlIconProps> {
  return function CriticIcon({ size, color }: AgentControlIconProps) {
    const badgeSize = Math.round(size * 0.6);
    const frameStyle = useMemo(() => ({ width: size, height: size }), [size]);
    const badgeStyle = useMemo(
      () => [
        styles.badge,
        badge === "approved" && styles.badgeApproved,
        badge === "warning" && styles.badgeWarning,
        badge === "busy" && styles.badgeBusy,
        { width: badgeSize, height: badgeSize, borderRadius: badgeSize / 2 },
      ],
      [badgeSize],
    );
    return (
      <View style={frameStyle}>
        <ScanEye size={size} color={color} />
        {badge ? (
          <View style={badgeStyle}>
            <ThemedBadgeGlyph badge={badge} size={Math.round(badgeSize * 0.75)} />
          </View>
        ) : null}
      </View>
    );
  };
}

const ICONS: Record<string, ComponentType<AgentControlIconProps>> = {
  off: ScanEye,
  none: iconWithBadge(null),
  approved: iconWithBadge("approved"),
  warning: iconWithBadge("warning"),
  busy: iconWithBadge("busy"),
};

function useLatestCriticStatus(
  serverId: string,
  agentId: string | undefined,
): CriticReviewStatus | null {
  return useSessionStore((state) => {
    const session = state.sessions[serverId];
    if (!session || !agentId) return null;
    return (
      latestCriticStatus(session.agentStreamHead.get(agentId) ?? []) ??
      latestCriticStatus(session.agentStreamTail.get(agentId) ?? [])
    );
  });
}

/**
 * CUSTOM(composer-tools-menu): whether the critic is on, for the chip and the phone Tools menu's row.
 * An agent reads its labels; a draft reads what its sheet saved.
 */
export function useCriticEnabled(
  serverId: string | null,
  agentId: string | undefined,
  draftKey: string | undefined,
): boolean {
  const agentEnabled = useSessionStore((state) => {
    if (!serverId || !agentId) return false;
    const labels = state.sessions[serverId]?.agents.get(agentId)?.labels;
    return labels ? isCriticEnabledLabels(labels) : false;
  });
  const draftEnabled = useCriticStore((state) =>
    draftKey ? (state.drafts[draftKey]?.config.enabled ?? false) : false,
  );
  return agentId ? agentEnabled : draftEnabled;
}

/** Renders for a running agent, and for a draft that passes `draftKey` (draft-composer-ready). */
export function CriticToggle({
  serverId,
  agentId,
  draftKey,
}: {
  serverId: string | null;
  agentId: string | undefined;
  draftKey?: string;
}) {
  const targetId = agentId ?? draftKey;
  if (!serverId || !targetId) return null;
  return (
    <ToolbarCriticToggle
      key={JSON.stringify([serverId, agentId, draftKey])}
      serverId={serverId}
      targetId={targetId}
      isDraft={!agentId}
    />
  );
}

function ToolbarCriticToggle({
  serverId,
  targetId,
  isDraft,
}: {
  serverId: string;
  targetId: string;
  isDraft: boolean;
}) {
  const enabled = useCriticEnabled(
    serverId,
    isDraft ? undefined : targetId,
    isDraft ? targetId : undefined,
  );
  const status = useLatestCriticStatus(serverId, isDraft ? undefined : targetId);
  const model = useCriticStore((state) => {
    const draft = isDraft ? state.drafts[targetId] : undefined;
    return draft
      ? `${draft.config.provider}/${draft.config.model}`
      : (state.models[targetId] ?? null);
  });
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const saving = useRef(false);
  const [busy, setBusy] = useState(false);
  const handleOpen = useCallback(() => {
    if (!saving.current) setOpen(true);
  }, []);
  const handleClose = useCallback(() => setOpen(false), []);
  const handlePress = useCallback(async () => {
    if (saving.current || open) return;
    saving.current = true;
    setBusy(true);
    try {
      const store = useCriticStore.getState();
      const draft = isDraft ? store.drafts[targetId] : undefined;
      const client = getHostRuntimeStore().getClient(serverId);
      if (!client) throw new Error("Host is disconnected.");
      const saved = draft?.config ?? (await loadCriticConfig(client, targetId));
      const config = { ...saved, enabled: !enabled };
      if (isDraft) {
        store.setDraft(targetId, { config, saveAsDefault: draft?.saveAsDefault ?? false });
      } else {
        await saveCriticConfig({ client, agentId: targetId, config, saved, saveAsDefault: false });
        store.toggleNotice(targetId, config.enabled);
        store.setModel(targetId, `${config.provider}/${config.model}`);
      }
    } catch (error) {
      toast.error(toErrorMessage(error));
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }, [enabled, isDraft, open, serverId, targetId, toast]);
  const badge = badgeFor(status);
  const icon = enabled ? ICONS[badge ?? "none"] : ICONS.off;
  const lines = describeCritic({ enabled, model, status });
  if (isDraft) lines.push("Applies when the session starts");
  lines.push(enabled ? "Click: turn off · Caret: settings" : "Click: turn on · Caret: settings");
  return (
    <>
      <Tooltip delayDuration={0} enabledOnDesktop enabledOnMobile={false}>
        <TooltipTrigger asChild triggerRefProp="ref">
          <AgentControlTrigger
            icon={icon ?? ScanEye}
            iconColor={enabled ? ON_ICON_COLOR : undefined}
            surface="toolbar"
            label="Critic"
            showToolbarLabel={false}
            onPress={handlePress}
            disabled={busy || open}
            showCaret
            onChevronPress={handleOpen}
            accessibilityLabel={enabled ? "Critic: on" : "Critic: off"}
            testID="critic-toggle"
          />
        </TooltipTrigger>
        <TooltipContent side="top" align="center" offset={8}>
          <Text style={styles.tooltipText}>{lines.join("\n")}</Text>
        </TooltipContent>
      </Tooltip>
      {open ? (
        <CriticSettingsSheet
          serverId={serverId}
          agentId={targetId}
          isDraft={isDraft}
          onClose={handleClose}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create((theme) => ({
  tooltipText: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    lineHeight: theme.fontSize.base * 1.4,
  },
  badge: {
    position: "absolute",
    right: -3,
    bottom: -3,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeApproved: {
    backgroundColor: theme.colors.statusSuccess,
  },
  badgeWarning: {
    backgroundColor: theme.colors.statusWarning,
  },
  badgeBusy: {
    backgroundColor: theme.colors.foregroundMuted,
  },
}));
