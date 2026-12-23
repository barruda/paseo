// CUSTOM(factory): the pipelines view query and the write RPCs of the defaults, presets and worker
// screens. Every write answers with the fresh view, which goes straight into the query cache.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRpc } from "@getpaseo/plugin/client";
import type { Preset, PresetTarget } from "../shared/factory/presets";
import {
  factoryAgentSettingsSaveRpc,
  factoryPipelinesRpc,
  factoryPresetApplyRpc,
  factoryPipelineCustomizeRpc,
  factoryPresetDeleteRpc,
  factoryProjectPipelineSetRpc,
  factoryPresetSaveRpc,
  type FactoryPipelinesView,
} from "../shared/rpc";
import type { PipelineFile } from "../shared/factory/schema";
import type { AgentSettingsPatch } from "./factory-presets";

export const FACTORY_VIEW_KEY = ["power-workboard", "factory-pipelines"];

export function useFactoryPipelines(enabled = true) {
  const call = useRpc(factoryPipelinesRpc);
  return useQuery({
    queryKey: FACTORY_VIEW_KEY,
    queryFn: () => call({}),
    enabled,
    staleTime: 30_000,
  });
}

export type AgentTarget = { kind: "defaults" } | { kind: "worker"; id: string };

/** The four writes. Each resolves with the fresh view and rejects with the server's message. */
export function useFactoryWrites() {
  const queryClient = useQueryClient();
  const saveSettings = useRpc(factoryAgentSettingsSaveRpc);
  const savePreset = useRpc(factoryPresetSaveRpc);
  const deletePreset = useRpc(factoryPresetDeleteRpc);
  const applyPreset = useRpc(factoryPresetApplyRpc);
  const keep = async (
    work: Promise<FactoryPipelinesView>,
  ): Promise<FactoryPipelinesView> => {
    const fresh = await work;
    queryClient.setQueryData(FACTORY_VIEW_KEY, fresh);
    return fresh;
  };
  return {
    saveAgentSettings: (target: AgentTarget, patch: AgentSettingsPatch) =>
      keep(saveSettings({ target, ...patch })),
    savePreset: (id: string, base: Preset | null, preset: Preset) =>
      keep(savePreset({ id, base, preset })),
    deletePreset: (id: string) => keep(deletePreset({ id })),
    applyPreset: (
      id: string,
      targets: PresetTarget[],
      clearOverrides: boolean,
    ) => keep(applyPreset({ id, targets, clearOverrides })),
  };
}

/** A project's pipeline: copy the template for it, or point it at another template. */
export function useProjectPipelineWrites() {
  const queryClient = useQueryClient();
  const customize = useRpc(factoryPipelineCustomizeRpc);
  const setPipeline = useRpc(factoryProjectPipelineSetRpc);
  const keep = async (work: Promise<FactoryPipelinesView>) => {
    const fresh = await work;
    queryClient.setQueryData(FACTORY_VIEW_KEY, fresh);
    return fresh;
  };
  return {
    customize: (projectId: string, from: string, pipeline?: PipelineFile) =>
      keep(customize({ projectId, from, ...(pipeline ? { pipeline } : {}) })),
    setPipeline: (projectId: string, pipeline: string | null) =>
      keep(setPipeline({ projectId, pipeline })),
  };
}
