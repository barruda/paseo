// CUSTOM(cache-warmup): Anthropic's prompt cache lives an hour after its last use. A big Claude
// session left idle loses it, and the next message pays to write the whole context again. A short
// message just before the hour runs out keeps it.

import { CACHE_WARMUP_MESSAGE, isCacheWarmupMessage } from "@getpaseo/protocol/cache-warmup";
import type { StreamItem } from "@/types/stream";

/** The prompt cache lasts this long after the last request. */
export const CACHE_TTL_MS = 60 * 60_000;
/** Ping this long after the last activity, before the cache runs out. */
export const WARM_AFTER_MS = 57 * 60_000;
/** Smaller sessions are cheap to rebuild and not worth a ping. */
export const MIN_CONTEXT_TOKENS = 100_000;
export const CACHE_WARMUP_PROVIDER = "claude";
// Other harnesses may route to multiple models. Use a short best-effort window
// after opt-in, without giving the session a provider-specific expiry estimate.
const OTHER_WARM_AFTER_MS = 4 * 60_000;
const OTHER_WARM_WINDOW_END_MS = 5 * 60_000;
export { CACHE_WARMUP_MESSAGE };

export interface CacheWarmupCandidate {
  serverId: string;
  agentId: string;
  provider: string;
  status: string;
  contextTokens: number | null;
  /** When the session last sent a request to Claude, from `cacheLastUsedAt`; null if unknown. */
  lastCacheUseAt: number | null;
}

export function cacheWarmupAgentKey(serverId: string, agentId: string): string {
  return `${serverId}\u0000${agentId}`;
}

/**
 * When the session last used its prompt cache: the later of its last user message (the start of
 * its last turn) and the last time this app saw a turn start or end. The agent's `lastActivityAt`
 * can't be used: the daemon moves it for things that send nothing to Claude, such as reloading
 * the agent when Paseo reopens, a title change or a label write. A session reopened the next day
 * would look freshly active and get pinged 57 minutes later, paying to rebuild a cold cache.
 */
export function cacheLastUsedAt(input: {
  lastUserMessageAt: number | null;
  lastTurnSeenAt: number | null;
}): number | null {
  if (input.lastUserMessageAt === null) return input.lastTurnSeenAt;
  if (input.lastTurnSeenAt === null) return input.lastUserMessageAt;
  return Math.max(input.lastUserMessageAt, input.lastTurnSeenAt);
}

/**
 * Ping idle sessions over the token floor in an open tab, shortly before their
 * estimated cache expiry. Providers other than Claude require explicit opt-in.
 */
export function pickAgentsToWarm(input: {
  candidates: readonly CacheWarmupCandidate[];
  openAgentIds: ReadonlySet<string>;
  disabledAgentKeys: ReadonlySet<string>;
  enabledAgentKeys: ReadonlySet<string>;
  now: number;
}): CacheWarmupCandidate[] {
  return input.candidates.filter((candidate) => {
    if (candidate.status !== "idle") return false;
    const key = cacheWarmupAgentKey(candidate.serverId, candidate.agentId);
    const usesClaudeTiming = candidate.provider === CACHE_WARMUP_PROVIDER;
    if (
      input.disabledAgentKeys.has(key) ||
      (!usesClaudeTiming && !input.enabledAgentKeys.has(key))
    ) {
      return false;
    }
    if ((candidate.contextTokens ?? 0) <= MIN_CONTEXT_TOKENS) return false;
    if (!input.openAgentIds.has(candidate.agentId)) return false;
    if (candidate.lastCacheUseAt === null) return false;
    const idleFor = input.now - candidate.lastCacheUseAt;
    return usesClaudeTiming
      ? idleFor >= WARM_AFTER_MS && idleFor < CACHE_TTL_MS
      : idleFor >= OTHER_WARM_AFTER_MS && idleFor < OTHER_WARM_WINDOW_END_MS;
  });
}

/** The composer toggle's tooltip: whether pings are on, and how long until the cache goes cold. */
export function describeCacheWarmup(input: {
  enabled: boolean;
  status: string;
  contextTokens: number | null;
  lastCacheUseAt: number | null;
  now: number;
}): string[] {
  const lines = [input.enabled ? "Keep cache warm: on" : "Keep cache warm: off"];
  if (input.status === "running") {
    lines.push("Cache in use");
  } else {
    const minutesLeft =
      input.lastCacheUseAt === null
        ? 0
        : Math.ceil((input.lastCacheUseAt + CACHE_TTL_MS - input.now) / 60_000);
    lines.push(minutesLeft > 0 ? `Cold in ${minutesLeft} min` : "Cache is cold");
  }
  if (input.enabled && (input.contextTokens ?? 0) <= MIN_CONTEXT_TOKENS) {
    lines.push("Pings start above 100k tokens");
  }
  return lines;
}

function isCacheWarmupPing(item: StreamItem): boolean {
  return item.kind === "user_message" && isCacheWarmupMessage(item.text);
}

function dropPingTurns(
  items: StreamItem[],
  hidingAtStart: boolean,
): { items: StreamItem[]; hidingAtEnd: boolean } {
  let hiding = hidingAtStart;
  let kept: StreamItem[] | null = null;
  for (let index = 0; index < items.length; index += 1) {
    const item = items[index];
    if (item.kind === "user_message") hiding = isCacheWarmupPing(item);
    if (hiding) {
      kept ??= items.slice(0, index);
    } else {
      kept?.push(item);
    }
  }
  return { items: kept ?? items, hidingAtEnd: hiding };
}

/**
 * Hides each ping and its reply (everything up to the next user message) from the chat. The live
 * head continues the tail's last turn, so a reply still streaming after a ping stays hidden too.
 * Returns the same arrays when nothing is hidden.
 */
export function hideCacheWarmupTurns(
  tail: StreamItem[],
  head: StreamItem[],
): { tail: StreamItem[]; head: StreamItem[] } {
  const filteredTail = dropPingTurns(tail, false);
  const filteredHead = dropPingTurns(head, filteredTail.hidingAtEnd);
  return { tail: filteredTail.items, head: filteredHead.items };
}
