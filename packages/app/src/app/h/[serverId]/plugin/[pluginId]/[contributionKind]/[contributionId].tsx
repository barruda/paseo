import { PluginSurfaceScreen } from "@/plugins";
import { getEmbedTarget } from "@/embed/embed-mode";
import { EmbeddedPluginScreen } from "@/embed/embedded-plugin-screen";

export default function PluginSurfaceRoute() {
  // CUSTOM(plugin-embed): an embedded plugin screen has no header; the embed flag is fixed.
  const embedTarget = getEmbedTarget();
  if (embedTarget?.kind === "plugin-screen") {
    return (
      <EmbeddedPluginScreen
        serverId={embedTarget.serverId}
        pluginId={embedTarget.pluginId}
        screenId={embedTarget.screenId}
        initialParams={embedTarget.params}
      />
    );
  }
  return <PluginSurfaceScreen />;
}
