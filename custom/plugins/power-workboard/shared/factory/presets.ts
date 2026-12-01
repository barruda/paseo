// CUSTOM(factory): presets (docs/factory.md, "presets/<id>.yaml"): the shapes the preset RPCs and
// the Pipelines view share, and who references a preset. Pure.
import { z } from "zod";
import { factoryDelegationSchema } from "./delegation";
import {
  factoryIdSchema,
  factoryModelSchema,
  presetFileSchema,
  type PipelineFile,
} from "./schema";

/** The agent fields one level (`defaults.worker`, a worker) sets in its own file. */
export const agentOwnSchema = z.object({
  preset: factoryIdSchema.optional(),
  model: factoryModelSchema.optional(),
  thinking: z.string().nullable().optional(),
  delegation: factoryDelegationSchema.optional(),
});
export type AgentOwn = z.infer<typeof agentOwnSchema>;

/** Something that can carry `preset` and its own model, thinking and delegation. */
export const presetTargetSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("stage"),
    pipeline: factoryIdSchema,
    stage: factoryIdSchema,
  }),
  z.object({ kind: z.literal("worker"), id: factoryIdSchema }),
  z.object({ kind: z.literal("defaults") }),
]);
export type PresetTarget = z.infer<typeof presetTargetSchema>;

/** `presets/<id>.yaml` as the RPCs carry it. */
export const presetSchema = presetFileSchema;
export type Preset = z.infer<typeof presetSchema>;

/** A preset of the Pipelines view: its values and the targets that reference it. */
export const presetViewSchema = z.object({
  name: z.string(),
  description: z.string(),
  model: z.string().optional(),
  thinking: z.string().nullable().optional(),
  delegation: factoryDelegationSchema,
  usedBy: z.array(presetTargetSchema),
});
export type PresetView = z.infer<typeof presetViewSchema>;

export const presetTargetKey = (target: PresetTarget): string =>
  target.kind === "stage"
    ? `stage ${target.pipeline}/${target.stage}`
    : target.kind === "worker"
      ? `worker ${target.id}`
      : "defaults";

/** Every target whose own `preset` is `id`: stages, workers and `defaults.worker`. */
export function presetReferrers(
  id: string,
  source: {
    pipelines: Record<string, PipelineFile>;
    defaults: AgentOwn;
    workers: Record<string, AgentOwn>;
  },
): PresetTarget[] {
  const targets: PresetTarget[] = [];
  if (source.defaults.preset === id) targets.push({ kind: "defaults" });
  for (const [workerId, own] of Object.entries(source.workers))
    if (own.preset === id) targets.push({ kind: "worker", id: workerId });
  for (const [pipeline, file] of Object.entries(source.pipelines))
    for (const [stage, entry] of Object.entries(file.stages))
      if (entry.preset === id) targets.push({ kind: "stage", pipeline, stage });
  return targets;
}

/** The own agent fields of a worker frontmatter or `defaults.worker`. */
export function agentOwnOf(settings: {
  preset?: string;
  model?: string;
  thinking?: string | null;
  delegation?: AgentOwn["delegation"];
}): AgentOwn {
  const own: AgentOwn = {};
  if (settings.preset !== undefined) own.preset = settings.preset;
  if (settings.model !== undefined) own.model = settings.model;
  if (settings.thinking !== undefined) own.thinking = settings.thinking;
  if (settings.delegation !== undefined) own.delegation = settings.delegation;
  return own;
}
