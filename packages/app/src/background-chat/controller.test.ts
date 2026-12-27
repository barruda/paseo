import { describe, expect, it, vi } from "vitest";
import {
  createBackgroundChatController,
  formatKeepAliveText,
  IDLE_LINGER_MS,
  MAX_HOLD_MS,
  type OpenChat,
} from "./controller";

const DEFAULT_CHAT: OpenChat = {
  key: "server-1:agent-1",
  title: "Fix the bug",
  running: true,
};

function createHarness(overrides: Partial<OpenChat> | null = {}) {
  let now = 1_000;
  let nextHandle = 1;
  const timers = new Map<number, { at: number; callback: () => void }>();
  let enabled = true;
  let startResult = true;
  let chat: OpenChat | null = overrides === null ? null : { ...DEFAULT_CHAT, ...overrides };
  const started: Array<{ title: string; text: string }> = [];
  const heldEvents: boolean[] = [];
  let stopCount = 0;

  const deps = {
    keepAlive: {
      start: vi.fn((notification: { title: string; text: string }) => {
        started.push(notification);
        return startResult;
      }),
      stop: vi.fn(() => {
        stopCount += 1;
      }),
    },
    now: () => now,
    setTimeout: (callback: () => void, delay: number) => {
      const handle = nextHandle++;
      timers.set(handle, { at: now + delay, callback });
      return handle as unknown as ReturnType<typeof setTimeout>;
    },
    clearTimeout: (handle: ReturnType<typeof setTimeout>) => {
      timers.delete(handle as unknown as number);
    },
    readOpenChat: () => chat,
    isEnabled: () => enabled,
    onHeldChange: (held: boolean) => heldEvents.push(held),
  };

  const controller = createBackgroundChatController(deps);

  function advance(ms: number): void {
    const target = now + ms;
    while (true) {
      let next: { handle: number; at: number; callback: () => void } | null = null;
      for (const [handle, timer] of timers) {
        if (timer.at > target) continue;
        if (!next || timer.at < next.at) next = { handle, ...timer };
      }
      if (!next) break;
      timers.delete(next.handle);
      now = next.at;
      next.callback();
    }
    now = target;
  }

  return {
    controller,
    advance,
    started,
    heldEvents,
    get stopCount() {
      return stopCount;
    },
    get pendingTimers() {
      return timers.size;
    },
    setChat: (next: OpenChat | null) => {
      chat = next;
    },
    setEnabled: (next: boolean) => {
      enabled = next;
    },
    setStartResult: (next: boolean) => {
      startResult = next;
    },
  };
}

describe("formatKeepAliveText", () => {
  it("quotes the chat title and falls back when it is empty", () => {
    expect(formatKeepAliveText("Fix the bug")).toBe('Keeping "Fix the bug" up to date');
    expect(formatKeepAliveText("  Fix the bug  ")).toBe('Keeping "Fix the bug" up to date');
    expect(formatKeepAliveText("")).toBe("Keeping the open chat up to date");
    expect(formatKeepAliveText("   ")).toBe("Keeping the open chat up to date");
  });
});

describe("background chat controller", () => {
  it("starts the hold when the app is hidden with an enabled setting and an open chat", () => {
    const harness = createHarness();

    harness.controller.setAppVisible(false);

    expect(harness.started).toEqual([{ title: "Paseo", text: 'Keeping "Fix the bug" up to date' }]);
    expect(harness.heldEvents).toEqual([true]);
    expect(harness.stopCount).toBe(0);
  });

  it("uses the fallback notification text when the chat has no title", () => {
    const harness = createHarness({ title: "" });

    harness.controller.setAppVisible(false);

    expect(harness.started).toEqual([{ title: "Paseo", text: "Keeping the open chat up to date" }]);
  });

  it("does not hold when the setting is off or no chat is open", () => {
    const disabled = createHarness();
    disabled.setEnabled(false);
    disabled.controller.setAppVisible(false);
    expect(disabled.started).toEqual([]);
    expect(disabled.heldEvents).toEqual([]);

    const noChat = createHarness(null);
    noChat.controller.setAppVisible(false);
    expect(noChat.started).toEqual([]);
    expect(noChat.heldEvents).toEqual([]);
  });

  it("does not become held when the native start fails", () => {
    const harness = createHarness();
    harness.setStartResult(false);

    harness.controller.setAppVisible(false);

    expect(harness.started).toHaveLength(1);
    expect(harness.heldEvents).toEqual([]);
    expect(harness.pendingTimers).toBe(0);
    expect(harness.stopCount).toBe(0);
  });

  it("stops the hold when the app becomes visible again", () => {
    const harness = createHarness();
    harness.controller.setAppVisible(false);

    harness.controller.setAppVisible(true);

    expect(harness.stopCount).toBe(1);
    expect(harness.heldEvents).toEqual([true, false]);
    expect(harness.pendingTimers).toBe(0);
  });

  it("ignores repeated app visibility changes with the same value", () => {
    const harness = createHarness();
    harness.controller.setAppVisible(false);
    harness.controller.setAppVisible(false);
    expect(harness.started).toHaveLength(1);
    expect(harness.stopCount).toBe(0);

    harness.controller.setAppVisible(true);
    harness.controller.setAppVisible(true);
    expect(harness.stopCount).toBe(1);
    expect(harness.heldEvents).toEqual([true, false]);
  });

  it("ends the hold 10 minutes after the open chat stops running", () => {
    const harness = createHarness();
    harness.controller.setAppVisible(false);

    harness.setChat({ ...DEFAULT_CHAT, running: false });
    harness.controller.openChatChanged();
    harness.advance(IDLE_LINGER_MS - 1);
    expect(harness.stopCount).toBe(0);

    harness.advance(1);
    expect(harness.stopCount).toBe(1);
    expect(harness.heldEvents).toEqual([true, false]);
  });

  it("starts the idle timer right away when hiding with a non-running chat", () => {
    const harness = createHarness({ running: false });

    harness.controller.setAppVisible(false);
    harness.advance(IDLE_LINGER_MS);

    expect(harness.stopCount).toBe(1);
    expect(harness.heldEvents).toEqual([true, false]);
  });

  it("resets the idle timer when the chat runs again", () => {
    const harness = createHarness({ running: false });
    harness.controller.setAppVisible(false);
    harness.advance(5 * 60 * 1000);

    harness.setChat({ ...DEFAULT_CHAT, running: true });
    harness.controller.openChatChanged();
    harness.advance(60 * 1000);
    expect(harness.stopCount).toBe(0);

    harness.setChat({ ...DEFAULT_CHAT, running: false });
    harness.controller.openChatChanged();
    harness.advance(IDLE_LINGER_MS - 1);
    expect(harness.stopCount).toBe(0);
    harness.advance(1);
    expect(harness.stopCount).toBe(1);
  });

  it("keeps the hold until 2 hours after hiding, even while the chat runs", () => {
    const harness = createHarness();
    harness.controller.setAppVisible(false);

    harness.advance(MAX_HOLD_MS - 1);
    expect(harness.stopCount).toBe(0);
    harness.controller.openChatChanged();
    harness.advance(1);

    expect(harness.stopCount).toBe(1);
    expect(harness.heldEvents).toEqual([true, false]);
  });

  it("ends the hold when the open chat disappears", () => {
    const harness = createHarness();
    harness.controller.setAppVisible(false);

    harness.setChat(null);
    harness.controller.openChatChanged();

    expect(harness.stopCount).toBe(1);
    expect(harness.heldEvents).toEqual([true, false]);
  });

  it("ends the hold when the setting is turned off while hidden", () => {
    const harness = createHarness();
    harness.controller.setAppVisible(false);

    harness.setEnabled(false);
    harness.controller.openChatChanged();

    expect(harness.stopCount).toBe(1);
    expect(harness.heldEvents).toEqual([true, false]);
  });

  it("does not restart the hold while hidden after it ended", () => {
    const harness = createHarness();
    harness.controller.setAppVisible(false);

    harness.setChat(null);
    harness.controller.openChatChanged();
    expect(harness.stopCount).toBe(1);

    harness.setChat({ ...DEFAULT_CHAT, key: "server-1:agent-2" });
    harness.controller.openChatChanged();
    expect(harness.started).toHaveLength(1);
    expect(harness.heldEvents).toEqual([true, false]);

    harness.controller.setAppVisible(true);
    harness.controller.setAppVisible(false);
    expect(harness.started).toHaveLength(2);
    expect(harness.heldEvents).toEqual([true, false, true]);
  });

  it("does not start the hold when hidden after a failed start until the next hidden transition", () => {
    const harness = createHarness();
    harness.setStartResult(false);
    harness.controller.setAppVisible(false);

    harness.setStartResult(true);
    harness.controller.openChatChanged();
    expect(harness.started).toHaveLength(1);
    expect(harness.heldEvents).toEqual([]);

    harness.controller.setAppVisible(true);
    harness.controller.setAppVisible(false);
    expect(harness.started).toHaveLength(2);
    expect(harness.heldEvents).toEqual([true]);
  });

  it("ignores open chat changes while not held", () => {
    const harness = createHarness();

    harness.controller.openChatChanged();

    expect(harness.started).toEqual([]);
    expect(harness.heldEvents).toEqual([]);
  });

  it("stops the hold and ignores later changes after dispose", () => {
    const harness = createHarness();
    harness.controller.setAppVisible(false);

    harness.controller.dispose();
    expect(harness.stopCount).toBe(1);
    expect(harness.heldEvents).toEqual([true, false]);
    expect(harness.pendingTimers).toBe(0);

    harness.controller.setAppVisible(true);
    harness.controller.setAppVisible(false);
    harness.controller.openChatChanged();
    harness.controller.dispose();
    expect(harness.started).toHaveLength(1);
    expect(harness.stopCount).toBe(1);
    expect(harness.heldEvents).toEqual([true, false]);
  });
});
