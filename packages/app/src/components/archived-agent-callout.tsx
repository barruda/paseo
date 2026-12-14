import { useCallback, useState } from "react";
import { View, Text } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { CHAT_COLUMN_RAIL_DATASET } from "@/chat-rail";
import { FOOTER_HEIGHT } from "@/constants/layout";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { KeyboardTranslateView } from "@/keyboard/shift";
import { Button } from "@/components/ui/button";
import type { Theme } from "@/styles/theme";
import { toErrorMessage } from "@/utils/error-messages";
import { useNewerAssistantChat } from "@/assistant-sidebar/newer-chat"; // CUSTOM(assistant-desk-newest)
import { assistantDeskStrings } from "@/assistant-sidebar/strings"; // CUSTOM(assistant-desk-newest)
import { navigateToAgent } from "@/utils/navigate-to-agent"; // CUSTOM(assistant-desk-newest)
import { useSessionStore } from "@/stores/session-store"; // CUSTOM(pm-archived-restart)
import { usePluginInstallations } from "@/plugins/registry"; // CUSTOM(pm-archived-restart)
import { POWER_WORKBOARD_PLUGIN_ID } from "@/task-navigation/desk-workboard-model"; // CUSTOM(pm-archived-restart)
import { PM_SCOPE_LABEL, isProjectManagerChatAgent } from "@/assistant-sidebar/model"; // CUSTOM(pm-archived-restart)
import { openAssistantSidebar } from "@/assistant-sidebar/open"; // CUSTOM(pm-archived-restart)
import { pickWorkboardPlugin } from "@/assistant-sidebar/new-chat"; // CUSTOM(pm-archived-restart)

interface ArchivedAgentCalloutProps {
  serverId: string;
  agentId: string;
}

export function ArchivedAgentCallout({ serverId, agentId }: ArchivedAgentCalloutProps) {
  const { t, i18n } = useTranslation();
  const newer = useNewerAssistantChat(serverId, agentId); // CUSTOM(assistant-desk-newest)
  const client = useHostRuntimeClient(serverId);
  const isConnected = useHostRuntimeIsConnected(serverId);
  const [isUnarchiving, setIsUnarchiving] = useState(false);
  const [unarchiveError, setUnarchiveError] = useState<string | null>(null);
  // CUSTOM(pm-archived-restart): an archived Project Manager chat offers a new session beside
  // Unarchive, so the user need not wake (and pay for) the old session.
  const pmAgent = useSessionStore((state) => {
    const session = state.sessions[serverId];
    return session?.agents.get(agentId) ?? session?.agentDetails.get(agentId);
  });
  const isPm = isProjectManagerChatAgent(pmAgent);
  const pmScope = pmAgent?.labels?.[PM_SCOPE_LABEL] || null;
  const plugins = usePluginInstallations(POWER_WORKBOARD_PLUGIN_ID);
  const [isRestarting, setIsRestarting] = useState(false);
  const handleRestart = useCallback(async () => {
    if (isRestarting) return;
    setIsRestarting(true);
    setUnarchiveError(null);
    try {
      const plugin = pickWorkboardPlugin(plugins, serverId);
      if (!plugin) throw new Error("The Workboard plugin is not installed on a connected host.");
      const result = (await plugin.invoke("workboard.assistant.chat.open", {
        fresh: true,
        archivePrevious: true,
        ...(pmScope ? { scope: pmScope } : {}),
      })) as { agentId: string };
      if (pmScope) navigateToAgent({ serverId: plugin.serverId, agentId: result.agentId });
      else openAssistantSidebar({ chat: { serverId: plugin.serverId, agentId: result.agentId } });
    } catch (error) {
      setUnarchiveError(toErrorMessage(error));
    } finally {
      setIsRestarting(false);
    }
  }, [isRestarting, plugins, serverId, pmScope]);

  const handleUnarchive = useCallback(async () => {
    if (!client || !isConnected || isUnarchiving) return;
    setIsUnarchiving(true);
    setUnarchiveError(null);
    try {
      await client.refreshAgent(agentId);
    } catch (error) {
      setUnarchiveError(toErrorMessage(error));
      setIsUnarchiving(false);
    }
  }, [client, isConnected, isUnarchiving, agentId]);

  const handleGoToNew = useCallback(() => {
    if (newer) navigateToAgent({ serverId: newer.chat.serverId, agentId: newer.chat.agentId });
  }, [newer]);

  // CUSTOM(assistant-desk-newest): an archived assistant chat with a live successor offers the
  // new session instead of Unarchive (unarchiving would leave two live chats).
  if (newer) {
    const strings = assistantDeskStrings(i18n.resolvedLanguage);
    return (
      <KeyboardTranslateView style={styles.container}>
        <View style={styles.inputAreaContainer}>
          <View style={styles.inputAreaContent}>
            <View style={styles.calloutStack}>
              <View style={styles.callout}>
                <Text style={styles.calloutText}>
                  {newer.compacted ? strings.compacted : strings.ended}
                </Text>
                <Button size="sm" variant="default" onPress={handleGoToNew}>
                  {strings.goToNew}
                </Button>
              </View>
            </View>
          </View>
        </View>
      </KeyboardTranslateView>
    );
  }

  return (
    <KeyboardTranslateView style={styles.container}>
      <View style={styles.inputAreaContainer} dataSet={CHAT_COLUMN_RAIL_DATASET}>
        <View style={styles.inputAreaContent}>
          <View style={styles.calloutStack}>
            <View style={styles.callout}>
              <Text style={styles.calloutText}>{t("agentPanel.archived.callout")}</Text>
              <Button
                variant="secondary"
                onPress={handleUnarchive}
                disabled={!isConnected || isUnarchiving}
              >
                {t("agentPanel.archived.unarchive")}
              </Button>
              {isPm ? (
                <Button
                  variant="default"
                  onPress={handleRestart}
                  disabled={isRestarting || isUnarchiving}
                >
                  {assistantDeskStrings(i18n.resolvedLanguage).restartChat}
                </Button>
              ) : null}
            </View>
            {unarchiveError ? (
              <Text style={styles.errorText} testID="agent-unarchive-error">
                {unarchiveError}
              </Text>
            ) : null}
          </View>
        </View>
      </View>
    </KeyboardTranslateView>
  );
}

const styles = StyleSheet.create((theme: Theme) => ({
  container: {
    flexDirection: "column",
    position: "relative",
  },
  inputAreaContainer: {
    position: "relative",
    minHeight: FOOTER_HEIGHT,
    marginHorizontal: "auto",
    alignItems: "center",
    width: "100%",
    overflow: "visible",
    padding: theme.spacing[4],
  },
  inputAreaContent: {
    width: "100%",
    maxWidth: theme.contentMaxWidth,
  },
  callout: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: theme.spacing[3],
    backgroundColor: theme.colors.surface1,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.borderAccent,
    borderRadius: theme.borderRadius["2xl"],
    paddingVertical: {
      xs: theme.spacing[3],
      md: theme.spacing[4],
    },
    paddingHorizontal: {
      xs: theme.spacing[4],
      md: theme.spacing[6],
    },
  },
  calloutStack: {
    gap: theme.spacing[2],
  },
  calloutText: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
  },
  errorText: {
    color: theme.colors.statusDanger,
    fontSize: theme.fontSize.base,
    textAlign: "center",
  },
})) as unknown as Record<string, object>;
