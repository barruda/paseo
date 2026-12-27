// CUSTOM(background-chat): wires the background chat controller to the app state, the open chat's
// session store snapshot and the backgroundChatUpdates setting.
import { AppState } from "react-native";
import { queryClient } from "@/data/query-client";
import {
  APP_SETTINGS_QUERY_KEY,
  DEFAULT_CLIENT_SETTINGS,
  type AppSettings,
} from "@/hooks/use-settings/storage";
import { getLastWorkspaceSelection } from "@/stores/navigation-active-workspace-store";
import { useSessionStore, type SessionState } from "@/stores/session-store";
import { hasWakingBackgroundTools } from "@/background-tools/presentation";
import { createBackgroundChatController, type OpenChat } from "./controller";
import { keepAlive } from "./keep-alive";
import { setBackgroundChatHeld } from "./store";

function readOpenChat(): OpenChat | null {
  const sessions = useSessionStore.getState().sessions;
  const preferredServerId = getLastWorkspaceSelection()?.serverId;
  let serverId: string | null = null;
  if (preferredServerId && sessions[preferredServerId]?.focusedAgentId) {
    serverId = preferredServerId;
  } else {
    for (const candidate of Object.keys(sessions)) {
      if (sessions[candidate]?.focusedAgentId) {
        serverId = candidate;
        break;
      }
    }
  }
  if (!serverId) return null;
  const session: SessionState = sessions[serverId];
  const agentId = session.focusedAgentId;
  if (!agentId) return null;
  const agent = session.agents.get(agentId) ?? session.agentDetails.get(agentId);
  return {
    key: `${serverId}:${agentId}`,
    title: agent?.title ?? "",
    running:
      agent != null &&
      (agent.turn.phase === "open" || hasWakingBackgroundTools(agent.backgroundTasks)),
  };
}

function sameOpenChat(left: OpenChat | null, right: OpenChat | null): boolean {
  if (left === right) return true;
  if (!left || !right) return false;
  return left.key === right.key && left.title === right.title && left.running === right.running;
}

function backgroundChatUpdatesEnabled(): boolean {
  const settings = queryClient.getQueryData<AppSettings>(APP_SETTINGS_QUERY_KEY);
  return settings?.backgroundChatUpdates ?? DEFAULT_CLIENT_SETTINGS.backgroundChatUpdates;
}

export function bindBackgroundChatRuntime(): () => void {
  if (!keepAlive.supported) return () => {};

  const controller = createBackgroundChatController({
    keepAlive,
    now: () => Date.now(),
    setTimeout: (callback, delay) => setTimeout(callback, delay),
    clearTimeout: (handle) => clearTimeout(handle),
    readOpenChat,
    isEnabled: backgroundChatUpdatesEnabled,
    onHeldChange: setBackgroundChatHeld,
  });

  let stopSessionWatch: (() => void) | null = null;
  let lastSnapshot: OpenChat | null = null;

  function startSessionWatch(): void {
    if (stopSessionWatch) return;
    lastSnapshot = readOpenChat();
    stopSessionWatch = useSessionStore.subscribe(() => {
      const next = readOpenChat();
      if (sameOpenChat(lastSnapshot, next)) return;
      lastSnapshot = next;
      controller.openChatChanged();
    });
  }

  function stopSessionWatchNow(): void {
    stopSessionWatch?.();
    stopSessionWatch = null;
    lastSnapshot = null;
  }

  function setVisible(visible: boolean): void {
    controller.setAppVisible(visible);
    if (visible) stopSessionWatchNow();
    else startSessionWatch();
  }

  const appStateSubscription = AppState.addEventListener("change", (state) => {
    if (state === "background") setVisible(false);
    else if (state === "active") setVisible(true);
  });

  const unsubscribeSettings = queryClient.getQueryCache().subscribe((event) => {
    if (event.query.queryKey[0] !== APP_SETTINGS_QUERY_KEY[0]) return;
    controller.openChatChanged();
  });

  setVisible(AppState.currentState !== "background");

  return () => {
    appStateSubscription.remove();
    unsubscribeSettings();
    stopSessionWatchNow();
    controller.dispose();
  };
}
