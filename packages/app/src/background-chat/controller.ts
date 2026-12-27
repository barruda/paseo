// CUSTOM(background-chat): decides when the Android keep-alive service should hold the open chat
// subscribed while the app is hidden. Pure logic, driven by injected ports.
import type { KeepAliveNotification } from "./keep-alive";

export const IDLE_LINGER_MS = 10 * 60 * 1000;
export const MAX_HOLD_MS = 2 * 60 * 60 * 1000;

const NOTIFICATION_TITLE = "Paseo";
const FALLBACK_NOTIFICATION_TEXT = "Keeping the open chat up to date";

export interface OpenChat {
  key: string;
  title: string;
  running: boolean;
}

export interface BackgroundChatKeepAlive {
  start(notification: KeepAliveNotification): boolean;
  stop(): void;
}

export interface BackgroundChatControllerDeps {
  keepAlive: BackgroundChatKeepAlive;
  now: () => number;
  setTimeout: (callback: () => void, delay: number) => ReturnType<typeof setTimeout>;
  clearTimeout: (handle: ReturnType<typeof setTimeout>) => void;
  readOpenChat: () => OpenChat | null;
  isEnabled: () => boolean;
  onHeldChange: (held: boolean) => void;
}

export interface BackgroundChatController {
  setAppVisible(visible: boolean): void;
  openChatChanged(): void;
  dispose(): void;
}

export function formatKeepAliveText(title: string): string {
  const trimmed = title.trim();
  return trimmed ? `Keeping "${trimmed}" up to date` : FALLBACK_NOTIFICATION_TEXT;
}

export function createBackgroundChatController(
  deps: BackgroundChatControllerDeps,
): BackgroundChatController {
  let appVisible = true;
  let held = false;
  let disposed = false;
  let idleTimer: ReturnType<typeof setTimeout> | null = null;
  let maxTimer: ReturnType<typeof setTimeout> | null = null;

  function clearIdleTimer(): void {
    if (idleTimer === null) return;
    deps.clearTimeout(idleTimer);
    idleTimer = null;
  }

  function clearMaxTimer(): void {
    if (maxTimer === null) return;
    deps.clearTimeout(maxTimer);
    maxTimer = null;
  }

  function scheduleIdleTimer(): void {
    if (idleTimer !== null) return;
    idleTimer = deps.setTimeout(() => {
      idleTimer = null;
      endHold();
    }, IDLE_LINGER_MS);
  }

  function endHold(): void {
    if (!held) return;
    held = false;
    clearIdleTimer();
    clearMaxTimer();
    deps.keepAlive.stop();
    deps.onHeldChange(false);
  }

  function startHold(chat: OpenChat): void {
    const started = deps.keepAlive.start({
      title: NOTIFICATION_TITLE,
      text: formatKeepAliveText(chat.title),
    });
    if (!started) return;
    held = true;
    maxTimer = deps.setTimeout(() => {
      maxTimer = null;
      endHold();
    }, MAX_HOLD_MS);
    if (!chat.running) scheduleIdleTimer();
    deps.onHeldChange(true);
  }

  return {
    setAppVisible(visible: boolean): void {
      if (disposed || appVisible === visible) return;
      appVisible = visible;
      if (visible) {
        endHold();
        return;
      }
      if (!deps.isEnabled()) return;
      const chat = deps.readOpenChat();
      if (!chat) return;
      startHold(chat);
    },

    openChatChanged(): void {
      if (disposed) return;
      if (!deps.isEnabled()) {
        endHold();
        return;
      }
      if (!held) return;
      const chat = deps.readOpenChat();
      if (!chat) {
        endHold();
        return;
      }
      if (chat.running) {
        clearIdleTimer();
      } else {
        scheduleIdleTimer();
      }
    },

    dispose(): void {
      if (disposed) return;
      disposed = true;
      endHold();
      clearIdleTimer();
      clearMaxTimer();
    },
  };
}
