// CUSTOM(pm-chat-task-sync): the state of the tasks the chat's `seu` lines cite. Every reply on
// screen registers its ids; one query per host asks for all of them, so a long chat polls once
// every 5 s however many replies cite tasks.
import { useEffect, useSyncExternalStore } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useRpc } from "@getpaseo/plugin/client";
import { assistantTaskStatesRpc } from "../../shared/assistant-rpc";
import { TASK_STATES_MAX } from "../../shared/reply-task-sync";

export const TASK_STATES_POLL_MS = 5_000;

/**
 * How many mounted replies cite each id, by host. CUSTOM(pm-reply-created): `yours` counts the
 * `seu` lines, `created` the `criei` lines; a `seu` id keeps its place within the cap.
 */
type CiteKind = "yours" | "created";
const cited = new Map<string, Map<string, Record<CiteKind, number>>>();
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

/** Adds the ids of one reply to the host's set; returns its removal. */
export function citeTaskIds(
  hostId: string,
  ids: readonly string[],
  kind: CiteKind = "yours",
) {
  const counts =
    cited.get(hostId) ?? new Map<string, Record<CiteKind, number>>();
  cited.set(hostId, counts);
  for (const id of ids) {
    const count = counts.get(id) ?? { yours: 0, created: 0 };
    count[kind] += 1;
    counts.set(id, count);
  }
  notify();
  return () => {
    for (const id of ids) {
      const count = counts.get(id);
      if (!count) continue;
      count[kind] = Math.max(0, count[kind] - 1);
      if (count.yours + count.created === 0) counts.delete(id);
    }
    notify();
  };
}

/**
 * The host's cited ids as a stable key: sorted, comma-joined, capped at what one call takes. The
 * cap keeps the `seu` ids first, so `criei` lines never push one out (CUSTOM(pm-reply-created)).
 */
export function citedTaskKey(hostId: string): string {
  const counts = cited.get(hostId);
  if (!counts) return "";
  const entries = [...counts.entries()];
  const yours = entries.filter(([, count]) => count.yours > 0);
  const created = entries.filter(([, count]) => count.yours === 0);
  return [...yours, ...created]
    .map(([id]) => id)
    .slice(0, TASK_STATES_MAX)
    .sort()
    .join(",");
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export function taskStatesQueryKey(hostId: string, key: string) {
  return ["power-workboard", "task-states", hostId, key] as const;
}

/**
 * The states of `ids` (lowercased task refs) on the host, polled while any reply cites a task.
 * `data` is undefined until the first answer; `isError` is true when the host cannot answer.
 */
export function useCitedTaskStates(
  hostId: string,
  ids: readonly string[],
  /** CUSTOM(pm-reply-created): ids of `criei` lines; they yield to `ids` under the cap. */
  createdIds: readonly string[] = [],
) {
  const idsKey = ids.join(",");
  const createdKey = createdIds.join(",");
  useEffect(() => {
    if (!idsKey) return;
    return citeTaskIds(hostId, idsKey.split(","));
  }, [hostId, idsKey]);
  useEffect(() => {
    if (!createdKey) return;
    return citeTaskIds(hostId, createdKey.split(","), "created");
  }, [hostId, createdKey]);
  const key = useSyncExternalStore(
    subscribe,
    () => citedTaskKey(hostId),
    () => citedTaskKey(hostId),
  );
  const callStates = useRpc(assistantTaskStatesRpc);
  return useQuery({
    queryKey: taskStatesQueryKey(hostId, key),
    queryFn: () => callStates({ ids: key.split(",") }),
    refetchInterval: TASK_STATES_POLL_MS,
    // A reply scrolling in or out changes the key; keep the last answer while the new one loads.
    placeholderData: keepPreviousData,
    enabled: (idsKey !== "" || createdKey !== "") && key !== "",
  });
}
