import type { PluginClientContext } from "@getpaseo/plugin/client";
import { AssistantItem } from "./client/sidebar-item";

export default function contribute(client: PluginClientContext) {
  client.addSidebarHeaderItem({
    id: "chat",
    title: "Assistant Manager",
    Component: AssistantItem,
  });
  return () => {};
}
