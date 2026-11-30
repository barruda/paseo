// CUSTOM(plugin-embed): one plugin screen with no app chrome, for an iframe.
import { useLocalSearchParams } from "expo-router";
import { useEffect, useMemo } from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import type { PluginScreenParams } from "@getpaseo/plugin/client";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useToast } from "@/contexts/toast-context";
import { subscribeEmbedOpenInApp } from "@/embed/embed-notice";
import { EmbedStatusView } from "@/embed/embed-status-view";
import { resolvePluginPlatform } from "@/plugins/platform";
import { useInstalledPlugin, usePluginCatalogStatus } from "@/plugins/registry";
import { pluginScreenParamsFromRoute } from "@/plugins/routes";
import { SurfaceErrorBoundary } from "@/plugins/surface-error-boundary";
import { ThemedSurfaceRenderer, pluginThemeMapping } from "@/plugins/surface-screen";
import {
  resolvePluginSurfaceContribution,
  resolvePluginSurfacePlaceholder,
} from "@/plugins/surface-contribution";
import {
  useHostRuntimeClient,
  useHostRuntimeConnectionStatus,
  useHosts,
} from "@/runtime/host-runtime";

/**
 * The screen's params: the URL's query on first load; once the screen navigates to itself the
 * router carries them as `param.*` and those win. `embed` is always "1".
 */
export function resolveEmbeddedPluginParams(
  initial: Readonly<Record<string, string>>,
  routeParams: Readonly<Record<string, string | string[] | undefined>>,
): PluginScreenParams {
  const routed = pluginScreenParamsFromRoute(routeParams);
  const base = Object.keys(routed).length > 0 ? routed : initial;
  return { ...base, embed: "1" };
}

export function EmbeddedPluginScreen({
  serverId,
  pluginId,
  screenId,
  initialParams,
}: {
  serverId: string;
  pluginId: string;
  screenId: string;
  initialParams: Readonly<Record<string, string>>;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  useEffect(
    () => subscribeEmbedOpenInApp(() => toast.show(t("embed.openInApp"), { variant: "info" })),
    [t, toast],
  );

  const routeParams = useLocalSearchParams();
  const paramsKey = JSON.stringify(resolveEmbeddedPluginParams(initialParams, routeParams));
  // Keyed by content: the route hands back a new object on every render.
  const params = useMemo<PluginScreenParams>(() => JSON.parse(paramsKey), [paramsKey]);

  const plugin = useInstalledPlugin(serverId, pluginId);
  const client = useHostRuntimeClient(serverId);
  const connectionStatus = useHostRuntimeConnectionStatus(serverId);
  const catalogStatus = usePluginCatalogStatus(serverId);
  const hosts = useHosts();
  const compact = useIsCompactFormFactor();
  const { surface } = useMemo(
    () => resolvePluginSurfaceContribution(plugin, { kind: "surface", id: screenId }),
    [plugin, screenId],
  );
  const layout = useMemo(() => ({ compact, platform: resolvePluginPlatform() }), [compact]);
  const hostLabel = hosts.find((host) => host.serverId === serverId)?.label ?? serverId;
  const host = useMemo(() => ({ id: serverId, label: hostLabel }), [hostLabel, serverId]);

  if (!plugin || !surface || !client) {
    const status = resolvePluginSurfacePlaceholder({ connectionStatus, catalogStatus });
    return status === "loading" ? (
      <EmbedStatusView loading message={t("embed.connecting")} testID="embed-plugin-loading" />
    ) : (
      <EmbedStatusView
        message={t("embed.pluginScreenUnavailable")}
        testID="embed-plugin-unavailable"
      />
    );
  }

  return (
    <View style={styles.container} testID="embedded-plugin-screen">
      <SurfaceErrorBoundary
        key={`${serverId}/${pluginId}/${screenId}`}
        installation={plugin}
        Surface={surface.Component}
      >
        <ThemedSurfaceRenderer
          Surface={surface.Component}
          plugin={plugin}
          host={host}
          layout={layout}
          params={params}
          uniProps={pluginThemeMapping}
        />
      </SurfaceErrorBoundary>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  container: {
    flex: 1,
    minWidth: 0,
    backgroundColor: theme.colors.surface0,
  },
}));
