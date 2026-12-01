// CUSTOM(factory): a worker's preset and Code delegation in the Orchestrators tab, active mode only:
// they are written to workers/<id>/worker.md through `agent-settings.save`.
import { useMemo } from "react";
import type { PluginSurfaceProps } from "@getpaseo/plugin/client";
import { AgentLevelEditor } from "./agent-level-editor";
import { factoryWorkerId } from "./factory-presets";
import { useFactoryPipelines } from "./factory-view";
import { usePipelineStrings } from "./pipeline-strings";

export function WorkerAgentSettings({
  orchestrator,
  onError,
  theme,
}: {
  orchestrator: { id: string; name: string };
  onError(error: unknown): void;
  theme: PluginSurfaceProps["theme"];
}) {
  const s = usePipelineStrings();
  const query = useFactoryPipelines();
  const view = query.data;
  const id = view?.workers ? factoryWorkerId(orchestrator, view.workers) : null;
  const below = useMemo(
    () => [{ kind: "default" as const, own: view?.defaults ?? {} }],
    [view?.defaults],
  );
  if (!view || view.source !== "factory" || !id) return null;
  return (
    <AgentLevelEditor
      target={{ kind: "worker", id }}
      saved={view.workerAgents?.[id]?.own ?? {}}
      below={below}
      view={view}
      onError={onError}
      theme={theme}
      s={s}
    />
  );
}
