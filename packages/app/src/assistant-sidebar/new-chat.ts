// CUSTOM(pm-archived-new-chat): opening the Project Manager when the remembered chat is archived
// (or there is none) asks the power-workboard plugin for a fresh chat instead of showing "This
// agent is archived". The plugin's `workboard.assistant.chat.open` returns the live chat and
// creates one when there is none.
import { z } from "zod";
import type { InstalledPlugin } from "@/plugins/types";
import { POWER_WORKBOARD_PLUGIN_ID } from "@/task-navigation/desk-workboard-model";
import { needsNewAssistantChat, type AssistantChatRef } from "./model";
import { currentAssistantChat, openAssistantSidebar, sessionAgent } from "./open";

const CHAT_OPEN_METHOD = "workboard.assistant.chat.open";
const chatOpenSchema = z.object({ agentId: z.string() });

/** The power-workboard installation to ask, on the remembered chat's host when there are several. */
export function pickWorkboardPlugin(
  plugins: readonly InstalledPlugin[],
  preferredServerId: string | null,
): InstalledPlugin | null {
  const matching = plugins.filter((plugin) => plugin.id === POWER_WORKBOARD_PLUGIN_ID);
  return matching.find((plugin) => plugin.serverId === preferredServerId) ?? matching[0] ?? null;
}

/**
 * Opens the Project Manager: the remembered chat while it is live, else a chat the plugin starts.
 * On a failure it reports the message through `onError` and opens the remembered chat as it is.
 */
export async function openAssistantSidebarOrNewChat(input: {
  plugins: readonly InstalledPlugin[];
  onError(message: string): void;
}): Promise<void> {
  const chat: AssistantChatRef | null = currentAssistantChat(null);
  const agent = chat ? sessionAgent(chat.serverId, chat.agentId) : undefined;
  if (!needsNewAssistantChat(chat, agent)) {
    openAssistantSidebar({ chat: null });
    return;
  }
  try {
    const plugin = pickWorkboardPlugin(input.plugins, chat?.serverId ?? null);
    if (!plugin) throw new Error("The Workboard plugin is not installed on a connected host.");
    const { agentId } = chatOpenSchema.parse(await plugin.invoke(CHAT_OPEN_METHOD, {}));
    openAssistantSidebar({ chat: { serverId: plugin.serverId, agentId } });
  } catch (error) {
    input.onError(error instanceof Error ? error.message : String(error));
    openAssistantSidebar({ chat: null });
  }
}
