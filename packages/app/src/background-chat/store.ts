// CUSTOM(background-chat): tiny external store for whether the keep-alive hold is active, read by
// the session context to keep the open chat's timeline observed while the app is hidden.
import { useSyncExternalStore } from "react";

let held = false;
const listeners = new Set<() => void>();

export function getBackgroundChatHeld(): boolean {
  return held;
}

export function setBackgroundChatHeld(next: boolean): void {
  if (held === next) return;
  held = next;
  for (const listener of listeners) listener();
}

export function subscribeBackgroundChatHeld(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useBackgroundChatHeld(): boolean {
  return useSyncExternalStore(
    subscribeBackgroundChatHeld,
    getBackgroundChatHeld,
    getBackgroundChatHeld,
  );
}
