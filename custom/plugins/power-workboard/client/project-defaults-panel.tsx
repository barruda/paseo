// CUSTOM(factory): the Pipelines side panel with no stage selected: the project's defaults, which
// are its worker's preset, Stage model and Code delegation (the same editors the Orchestrators
// worker form uses, saved through `agent-settings.save`).
import { useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import type { PluginSurfaceProps } from "@getpaseo/plugin/client";
import { AgentLevelEditor } from "./agent-level-editor";
import { Section } from "./compact-fields";
import type { PipelineStrings } from "./pipeline-strings";
import type { FactoryPipelinesView } from "../shared/rpc";
import { projectsServedBy, stageWorker } from "./stage-agent";

export function ProjectDefaultsPanel({
  view,
  projectId,
  theme,
  s,
  onError,
}: {
  view: FactoryPipelinesView;
  projectId: string;
  theme: PluginSurfaceProps["theme"];
  s: PipelineStrings;
  onError(error: unknown): void;
}) {
  const muted = { color: theme.colors.foregroundMuted };
  const workerId =
    view.projectWorkers?.[projectId]?.implement ??
    stageWorker(view, { role: "implement" }, projectId)?.id ??
    null;
  const below = useMemo(
    () => [{ kind: "default" as const, own: view.defaults ?? {} }],
    [view.defaults],
  );
  const shared = workerId
    ? projectsServedBy(workerId, view.projectWorkers) > 1
    : false;
  return (
    <Section title={s.projectDefaults} theme={theme}>
      {workerId ? (
        <>
          <Text style={[styles.small, { color: theme.colors.foreground }]}>
            {s.projectDefaultsRuns.replace(
              "{worker}",
              view.workers?.[workerId] ?? workerId,
            )}
          </Text>
          {shared ? (
            <Text style={[styles.small, muted]}>{s.projectDefaultsShared}</Text>
          ) : null}
          <AgentLevelEditor
            key={workerId}
            target={{ kind: "worker", id: workerId }}
            saved={view.workerAgents?.[workerId]?.own ?? {}}
            below={below}
            view={view}
            onError={onError}
            theme={theme}
            s={s}
          />
        </>
      ) : (
        <Text style={[styles.small, muted]}>{s.noProjectWorker}</Text>
      )}
    </Section>
  );
}

const styles = StyleSheet.create({ small: { fontSize: 12, lineHeight: 16 } });
