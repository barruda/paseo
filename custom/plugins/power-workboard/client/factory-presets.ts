// CUSTOM(factory): the pure logic behind the presets and defaults screens: ids, summaries, the
// apply checklist and its diff, stale drafts, and what a level's save sends.
import type { FactoryDelegation } from "../shared/factory/delegation";
import { sameConfig } from "../shared/factory/edits";
import {
  draftDirty,
  type PipelineDraft,
} from "../shared/factory/pipeline-edit";
import {
  presetTargetKey,
  type Preset,
  type PresetTarget,
} from "../shared/factory/presets";
import type { PipelineFile } from "../shared/factory/schema";
import { delegationSummary, type OwnAgent } from "./stage-agent";

/** A slug of `name` (lowercase letters, digits, dashes) that `taken` lacks; `-2`, `-3`... on repeats. */
export function presetIdFor(name: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  const slug =
    name
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 70)
      .replace(/-+$/g, "") || "preset";
  let id = slug;
  for (let n = 2; used.has(id); n++) id = `${slug}-${n}`;
  return id;
}

/** Whether a level sets any of its own model, thinking or delegation (a preset is not "own"). */
export function hasOwnAgentFields(own: OwnAgent): boolean {
  return (
    own.model !== undefined ||
    own.thinking !== undefined ||
    Object.keys(own.delegation ?? {}).length > 0
  );
}

/** The preset file a level's own fields make, for "Save as preset...". */
export function presetFromOwn(name: string, own: OwnAgent) {
  return {
    name: name.trim(),
    ...(own.model !== undefined ? { model: own.model } : {}),
    ...(own.thinking !== undefined ? { thinking: own.thinking } : {}),
    ...(Object.keys(own.delegation ?? {}).length
      ? { delegation: own.delegation }
      : {}),
  };
}

/** What `agent-settings.save` takes to turn `saved` into `draft`: only the keys that differ,
 * null removing a key. */
export type AgentSettingsPatch = {
  preset?: string | null;
  model?: string | null;
  thinking?: string | null;
  delegation?: FactoryDelegation | null;
};
export function agentSettingsPatch(
  saved: OwnAgent,
  draft: OwnAgent,
): AgentSettingsPatch {
  const patch: AgentSettingsPatch = {};
  if (saved.preset !== draft.preset) patch.preset = draft.preset ?? null;
  if (saved.model !== draft.model) patch.model = draft.model ?? null;
  // The save cannot write an explicit null thinking: null removes the key.
  if (saved.thinking !== draft.thinking)
    patch.thinking = draft.thinking ?? null;
  if (!sameConfig(saved.delegation ?? {}, draft.delegation ?? {}))
    patch.delegation = draft.delegation ?? null;
  return patch;
}

/**
 * What a worker's save sends. `agent-settings.save` cannot write an explicit null thinking (null
 * removes the key); `orchestrator-save` can, so a new one is flagged and left out of the patch.
 */
export function workerSavePlan(
  saved: OwnAgent,
  draft: OwnAgent,
): { patch: AgentSettingsPatch; nullThinking: boolean } {
  const patch = agentSettingsPatch(saved, draft);
  const nullThinking = draft.thinking === null && saved.thinking !== null;
  if (nullThinking) delete patch.thinking;
  return { patch, nullThinking };
}

/** A preset in one line: model · thinking · delegation. */
export function presetSummary(
  preset: {
    model?: string;
    thinking?: string | null;
    delegation: FactoryDelegation;
  },
  words: { on: string; off: string },
): string {
  const parts = [
    preset.model,
    preset.thinking ?? undefined,
    ...delegationSummary(preset.delegation, words),
  ].filter((part): part is string => !!part);
  return parts.join(" · ");
}

export type ApplyRow = { target: PresetTarget; key: string; label: string };
export type ApplyGroup = { title: string; rows: ApplyRow[] };

/**
 * The checklist of "Apply to...": every non-pm stage of every pipeline (grouped by pipeline),
 * every worker, and the factory defaults. A pm stage is left out: it runs in the PM chat.
 */
export function applyChecklist(
  view: {
    pipelines: Record<string, PipelineFile>;
    workers?: Record<string, string>;
  },
  defaultsLabel: string,
  workersTitle: string,
): ApplyGroup[] {
  const row = (target: PresetTarget, label: string): ApplyRow => ({
    target,
    key: presetTargetKey(target),
    label,
  });
  const groups: ApplyGroup[] = Object.entries(view.pipelines).map(
    ([pipeline, file]) => ({
      title: pipeline,
      rows: Object.entries(file.stages)
        .filter(([, stage]) => stage.role !== "pm")
        .map(([stage]) => row({ kind: "stage", pipeline, stage }, stage)),
    }),
  );
  groups.push({
    title: workersTitle,
    rows: Object.entries(view.workers ?? {}).map(([id, name]) =>
      row({ kind: "worker", id }, name),
    ),
  });
  groups.push({
    title: defaultsLabel,
    rows: [row({ kind: "defaults" }, defaultsLabel)],
  });
  return groups.filter((group) => group.rows.length > 0);
}

/**
 * The targets an Apply sends: the checked ones the preset is not on yet. With "clear their own
 * overrides" on, the checked targets it already is on are sent too, since clearing is the point.
 */
export function targetsToApply(
  checked: ReadonlySet<string>,
  rows: readonly ApplyRow[],
  usedBy: readonly PresetTarget[],
  clearOverrides: boolean,
): PresetTarget[] {
  const used = new Set(usedBy.map(presetTargetKey));
  return rows
    .filter(
      (row) => checked.has(row.key) && (clearOverrides || !used.has(row.key)),
    )
    .map((row) => row.target);
}

/** Pipelines whose unsaved draft no longer matches the file the view now has. */
export function stalePipelines(
  drafts: Record<string, PipelineDraft>,
  pipelines: Record<string, PipelineFile>,
): string[] {
  return Object.entries(drafts)
    .filter(
      ([id, draft]) =>
        draftDirty(draft) &&
        Object.hasOwn(pipelines, id) &&
        !sameConfig(draft.base, pipelines[id]),
    )
    .map(([id]) => id);
}

/** "worker paseo, stage flow/build, defaults": who still uses a preset. */
export function usedByText(usedBy: readonly PresetTarget[]): string {
  return usedBy.map(presetTargetKey).join(", ");
}

/** The preset file a view entry stands for (what `presets.save` takes as `base`). */
export function presetOfView(view: {
  name: string;
  description: string;
  model?: string;
  thinking?: string | null;
  delegation: FactoryDelegation;
}): Preset {
  return {
    name: view.name,
    ...(view.description ? { description: view.description } : {}),
    ...(view.model !== undefined ? { model: view.model } : {}),
    ...(view.thinking !== undefined ? { thinking: view.thinking } : {}),
    ...(Object.keys(view.delegation).length
      ? { delegation: view.delegation }
      : {}),
  };
}

/**
 * The factory id of a live orchestrator: its own id when the factory has that worker, else the one
 * worker with its name (the board's id map is not on the client). Null when none or several fit.
 */
export function factoryWorkerId(
  orchestrator: { id: string; name: string },
  workers: Record<string, string>,
): string | null {
  if (Object.hasOwn(workers, orchestrator.id)) return orchestrator.id;
  const named = Object.entries(workers).filter(
    ([, name]) => name === orchestrator.name,
  );
  return named.length === 1 ? named[0]![0] : null;
}
