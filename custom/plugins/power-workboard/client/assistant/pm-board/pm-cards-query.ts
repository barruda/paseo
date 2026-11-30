// CUSTOM(pm-chat-sync): the PM board's cards, read by the Decisões page and by every chat reply
// that cites a card as `[pm:<id>]`. One query key per host, so the page and the chat share one
// 5 s poll, and a decide or reopen on either side refreshes both.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRpc } from "@getpaseo/plugin/client";
import { assistantPmCardsRpc } from "../../../shared/assistant-rpc";

export const PM_CARDS_POLL_MS = 5_000;

export function pmCardsQueryKey(hostId: string, scope?: string) {
  // CUSTOM(scoped-pm): a scope (an id or "*") has its own entry under the same prefix, so one
  // invalidation by the host's key refreshes every filter.
  return scope
    ? (["power-workboard", "pm-board", hostId, "scope", scope] as const)
    : (["power-workboard", "pm-board", hostId] as const);
}

/** The board's cards and their extras, polled while `enabled`. */
export function usePmCards(hostId: string, enabled = true, scope?: string) {
  const callCards = useRpc(assistantPmCardsRpc);
  return useQuery({
    queryKey: pmCardsQueryKey(hostId, scope),
    queryFn: () => callCards(scope ? { scope } : {}),
    refetchInterval: PM_CARDS_POLL_MS,
    enabled,
  });
}

/** Refetches the cards now, after a decide or a reopen. */
export function useRefreshPmCards(hostId: string): () => Promise<void> {
  const cache = useQueryClient();
  return () => cache.invalidateQueries({ queryKey: pmCardsQueryKey(hostId) });
}
