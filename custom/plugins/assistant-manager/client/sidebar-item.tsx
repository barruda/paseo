import { useCallback, useState } from "react";
import { useRpc, type PluginSidebarItemProps } from "@getpaseo/plugin/client";
import { SidebarRow } from "@getpaseo/plugin/client/ui";
import { chatOpenRpc } from "../shared/contract";

const TITLE = "Assistant Manager";

/** Opens the assistant's conversation, the same one the voice key talks to. */
export function AssistantItem({ navigation }: PluginSidebarItemProps) {
  const openChat = useRpc(chatOpenRpc);
  const [label, setLabel] = useState(TITLE);

  const open = useCallback(async () => {
    setLabel("Opening…");
    try {
      const { agentId } = await openChat({ fresh: false });
      navigation?.openAgent({ agentId });
      setLabel(TITLE);
    } catch (error) {
      console.error("[assistant-manager] could not open the chat", error);
      setLabel("Could not open, try again");
    }
  }, [navigation, openChat]);
  const onPress = useCallback(() => void open(), [open]);

  return <SidebarRow icon="Sparkles" label={label} onPress={onPress} />;
}
