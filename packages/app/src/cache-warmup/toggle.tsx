import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Text } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Flame } from "lucide-react-native";
import { AgentControlTrigger } from "@/composer/agent-controls/control";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useSessionStore } from "@/stores/session-store";
import type { AgentControlIconProps } from "@/agent-controls/icons";
import {
  CACHE_WARMUP_PROVIDER,
  cacheLastUsedAt,
  cacheWarmupAgentKey,
  describeCacheWarmup,
} from "./model";
import { useCacheWarmupStore } from "./store";

// CUSTOM(cache-warmup): the composer toggle beside the Ctrl+M chip. On (the default) the flame is
// filled in a muted red; off it is an outline like the other toolbar icons. The tooltip says how
// long until the session's prompt cache goes cold.

const TOOLTIP_TICK_MS = 15_000;
// A desaturated red, so the filled flame stays quiet next to the gray toolbar icons in both themes.
const WARM_ICON_COLOR = "#7d5652";

function FilledFlame({ size, color }: AgentControlIconProps) {
  return <Flame size={size} color={color} fill={color} />;
}

function useCacheWarmupAgent(serverId: string, agentId: string) {
  const status = useSessionStore(
    (state) => state.sessions[serverId]?.agents.get(agentId)?.status ?? "idle",
  );
  const contextTokens = useSessionStore(
    (state) =>
      state.sessions[serverId]?.agents.get(agentId)?.lastUsage?.contextWindowUsedTokens ?? null,
  );
  // Same cache use time the pinger counts from.
  const lastUserMessageAt = useSessionStore(
    (state) => state.sessions[serverId]?.agents.get(agentId)?.lastUserMessageAt?.getTime() ?? null,
  );
  const lastTurnSeenAt = useCacheWarmupStore(
    (state) => state.lastTurnSeenAt[cacheWarmupAgentKey(serverId, agentId)] ?? null,
  );
  const lastCacheUseAt = cacheLastUsedAt({ lastUserMessageAt, lastTurnSeenAt });
  return { status, contextTokens, lastCacheUseAt };
}

function CacheWarmupTooltipText({
  serverId,
  agentId,
  enabled,
}: {
  serverId: string;
  agentId: string;
  enabled: boolean;
}) {
  const agent = useCacheWarmupAgent(serverId, agentId);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), TOOLTIP_TICK_MS);
    return () => clearInterval(interval);
  }, []);
  const lines = describeCacheWarmup({ enabled, ...agent, now });
  return <Text style={styles.tooltipText}>{lines.join("\n")}</Text>;
}

/**
 * CUSTOM(composer-tools-menu): the switch the chip and the phone Tools menu's row share. `key` is the
 * agent's (or the draft's) warm-up key.
 */
export function useCacheWarmupSwitch(
  key: string,
  provider: string,
): { enabled: boolean; toggle: () => void } {
  const enabled = useCacheWarmupStore((state) =>
    provider === CACHE_WARMUP_PROVIDER
      ? !state.disabledAgentKeys.includes(key)
      : state.enabledAgentKeys.includes(key),
  );
  const toggle = useCallback(() => {
    useCacheWarmupStore.getState().setEnabled(key, !enabled);
  }, [key, enabled]);
  return { enabled, toggle };
}

/** The switch for whatever the composer is on, or null where the chip would not render. */
export function useCacheWarmupTool(input: {
  provider: string;
  serverId: string | null;
  agentId: string | undefined;
  draftKey?: string;
}): { enabled: boolean; toggle: () => void } | null {
  const target = input.agentId ?? input.draftKey;
  const available = Boolean(input.serverId) && target;
  const state = useCacheWarmupSwitch(
    cacheWarmupAgentKey(input.serverId ?? "", target ?? ""),
    input.provider,
  );
  return available ? state : null;
}

/**
 * Renders for an agent, and for a draft that passes `draftKey` (CUSTOM
 * draft-composer-ready: its choice moves to the session when it is created, see `./draft.ts`).
 */
export function CacheWarmupToggle({
  provider,
  serverId,
  agentId,
  draftKey,
}: {
  provider: string;
  serverId: string | null;
  agentId: string | undefined;
  draftKey?: string;
}) {
  if (!serverId) return null;
  if (agentId)
    return <AgentCacheWarmupToggle provider={provider} serverId={serverId} agentId={agentId} />;
  if (draftKey)
    return <DraftCacheWarmupToggle provider={provider} serverId={serverId} draftKey={draftKey} />;
  return null;
}

function DraftCacheWarmupToggle({
  provider,
  serverId,
  draftKey,
}: {
  provider: string;
  serverId: string;
  draftKey: string;
}) {
  const { enabled, toggle: handlePress } = useCacheWarmupSwitch(
    cacheWarmupAgentKey(serverId, draftKey),
    provider,
  );
  return (
    <CacheWarmupTrigger enabled={enabled} onPress={handlePress}>
      <Text style={styles.tooltipText}>
        {[
          enabled ? "Keep cache warm: on" : "Keep cache warm: off",
          "Applies when the session starts",
        ].join("\n")}
      </Text>
    </CacheWarmupTrigger>
  );
}

function CacheWarmupTrigger({
  enabled,
  onPress,
  children,
}: {
  enabled: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <Tooltip delayDuration={0} enabledOnDesktop enabledOnMobile={false}>
      <TooltipTrigger asChild triggerRefProp="ref">
        <AgentControlTrigger
          icon={enabled ? FilledFlame : Flame}
          iconColor={enabled ? WARM_ICON_COLOR : undefined}
          surface="toolbar"
          label="Keep cache warm"
          showToolbarLabel={false}
          onPress={onPress}
          accessibilityLabel={enabled ? "Keep cache warm: on" : "Keep cache warm: off"}
          testID="cache-warmup-toggle"
        />
      </TooltipTrigger>
      <TooltipContent side="top" align="center" offset={8}>
        {children}
      </TooltipContent>
    </Tooltip>
  );
}

function AgentCacheWarmupToggle({
  provider,
  serverId,
  agentId,
}: {
  provider: string;
  serverId: string;
  agentId: string;
}) {
  const { enabled, toggle: handlePress } = useCacheWarmupSwitch(
    cacheWarmupAgentKey(serverId, agentId),
    provider,
  );
  return (
    <CacheWarmupTrigger enabled={enabled} onPress={handlePress}>
      {provider === CACHE_WARMUP_PROVIDER ? (
        <CacheWarmupTooltipText serverId={serverId} agentId={agentId} enabled={enabled} />
      ) : (
        <Text style={styles.tooltipText}>
          {enabled ? "Keep cache warm: on" : "Keep cache warm: off"}
          {"\n"}Pings idle sessions above 100k tokens
        </Text>
      )}
    </CacheWarmupTrigger>
  );
}

const styles = StyleSheet.create((theme) => ({
  tooltipText: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    lineHeight: theme.fontSize.base * 1.4,
  },
}));
