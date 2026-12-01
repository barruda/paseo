// CUSTOM(factory): what the stage panel shows of a stage's agent settings: whose value an
// "Inherit" choice takes (worker, factory default, host setting) and whether delegation applies.
import type { FactoryDelegation } from "../shared/factory/delegation";
import type { PipelineStage } from "../shared/factory/schema";

/** A worker as the pipelines view gives it (`workerAgents`): the client reads only these fields. */
export type WorkerAgentView = {
  role: string;
  model: string;
  thinking: string | null;
  delegation: FactoryDelegation;
};

export type StageAgentView = {
  workerAgents?: Record<string, WorkerAgentView>;
  defaultDelegation?: FactoryDelegation;
};

/** The worker a stage most likely runs: the pinned one, else the first with its role, else the
 * first implement worker (the project's own choice is not known to a pipeline). */
export function stageWorker(
  view: StageAgentView,
  stage: Pick<PipelineStage, "role" | "worker">,
): { id: string; agent: WorkerAgentView } | null {
  const entries = Object.entries(view.workerAgents ?? {});
  const found = stage.worker
    ? entries.find(([id]) => id === stage.worker)
    : (entries.find(([, agent]) => agent.role === stage.role) ??
      entries.find(([, agent]) => agent.role === "implement"));
  return found ? { id: found[0], agent: found[1] } : null;
}

/** Where an inherited value comes from. */
export type InheritSource =
  | { kind: "worker"; name: string }
  | { kind: "default" }
  | { kind: "host" };
export type InheritedValue<T = unknown> = { value: T; source: InheritSource };
/** For each delegation field, the value the level below would give it. */
export type InheritedDelegation = {
  [K in keyof FactoryDelegation]-?: InheritedValue<
    NonNullable<FactoryDelegation[K]>
  >;
};

/**
 * The delegation plugin's defaults (`DEFAULT_DELEGATION` in packages/protocol/src/delegation.ts),
 * shown for a value no factory level sets. The view does not carry the host's real settings yet;
 * when it does, pass them as `host` to `inheritedDelegation` and nothing else changes.
 */
export const HOST_DELEGATION_DEFAULTS: Required<FactoryDelegation> = {
  enabled: false,
  implementerRunner: "claude",
  implementerModel: "sonnet",
  implementerEffort: "medium",
  paseoProvider: "claude",
  paseoModel: "",
  paseoThinkingOptionId: "",
  implementerUnattended: true,
  when: "balanced",
  review: true,
  searchModel: "off",
  extraInstructions: "",
  subagentContext: "full",
  subagentInstructions: "",
  subagentCacheTtl: "5m",
};

/**
 * What every delegation field inherits: the worker's own value, else the factory default's, else
 * the host's. `worker` is null when no worker is known.
 */
export function inheritedDelegation(
  worker: { name: string; delegation: FactoryDelegation } | null,
  defaults: FactoryDelegation | undefined,
  host: Required<FactoryDelegation> = HOST_DELEGATION_DEFAULTS,
): InheritedDelegation {
  const out: Record<string, InheritedValue> = {};
  for (const key of Object.keys(host) as Array<keyof FactoryDelegation>) {
    const own = worker?.delegation[key];
    const fallback = defaults?.[key];
    out[key] =
      own !== undefined
        ? { value: own, source: { kind: "worker", name: worker!.name } }
        : fallback !== undefined
          ? { value: fallback, source: { kind: "default" } }
          : { value: host[key], source: { kind: "host" } };
  }
  return out as InheritedDelegation;
}

/** The source in words: "worker paseo", "factory default" or "host". */
export function sourceLabel(
  source: InheritSource,
  words: { sourceWorker: string; sourceDefault: string; sourceHost: string },
): string {
  return source.kind === "worker"
    ? `${words.sourceWorker} ${source.name}`
    : source.kind === "default"
      ? words.sourceDefault
      : words.sourceHost;
}

/** `Inherit · value (source)` from the template `Inherit · {value} ({source})`. */
export function inheritLabel(
  template: string,
  value: string,
  source: InheritSource,
  words: { sourceWorker: string; sourceDefault: string; sourceHost: string },
): string {
  return template
    .replace("{value}", value)
    .replace("{source}", sourceLabel(source, words));
}

export type VisibleDelegationFields = {
  /** Delegate and Implementer, always. */
  top: Array<keyof FactoryDelegation>;
  /** The fields of the effective implementer type. */
  implementer: Array<keyof FactoryDelegation>;
  when: Array<keyof FactoryDelegation>;
  /** Behind "Advanced". */
  advanced: Array<keyof FactoryDelegation>;
};

/**
 * Which delegation fields the editor shows, from the effective values (the stage's own, else the
 * inherited). Delegation off hides everything but the top row; the other implementer type's
 * fields are hidden, never cleared. All five advanced fields apply to both implementer types
 * (see docs: custom/plugins/delegation `buildImplementerAgent`, `sessionOpenEnv`, `subagentEnv`).
 */
export function visibleDelegationFields(
  effective: Pick<FactoryDelegation, "enabled" | "implementerRunner">,
): VisibleDelegationFields {
  const top: VisibleDelegationFields["top"] = ["enabled", "implementerRunner"];
  if (!effective.enabled)
    return { top, implementer: [], when: [], advanced: [] };
  return {
    top,
    implementer:
      effective.implementerRunner === "paseo"
        ? [
            "paseoProvider",
            "paseoModel",
            "paseoThinkingOptionId",
            "implementerUnattended",
          ]
        : ["implementerModel", "implementerEffort"],
    when: ["when", "review"],
    advanced: [
      "searchModel",
      "extraInstructions",
      "subagentInstructions",
      "subagentContext",
      "subagentCacheTtl",
    ],
  };
}

/** Delegation applies to Claude Opus and Fable sessions only. */
export function delegationApplies(provider: string | undefined): boolean {
  if (!provider) return true; // Unknown: no hint.
  const slash = provider.indexOf("/");
  const name = provider.slice(0, slash === -1 ? undefined : slash);
  const model = slash === -1 ? "" : provider.slice(slash + 1).toLowerCase();
  return (
    name === "claude" && (model.includes("opus") || model.includes("fable"))
  );
}

export const DELEGATION_FIELDS = [
  { key: "enabled", kind: "boolean" },
  { key: "implementerRunner", kind: "enum", options: ["claude", "paseo"] },
  {
    key: "implementerModel",
    kind: "enum",
    options: ["sonnet", "opus", "haiku"],
  },
  {
    key: "implementerEffort",
    kind: "enum",
    options: ["low", "medium", "high", "xhigh"],
  },
  { key: "paseoProvider", kind: "text", max: 100 },
  { key: "paseoModel", kind: "text", max: 200 },
  { key: "paseoThinkingOptionId", kind: "text", max: 100 },
  { key: "implementerUnattended", kind: "boolean" },
  {
    key: "when",
    kind: "enum",
    options: ["conservative", "balanced", "aggressive"],
  },
  { key: "review", kind: "boolean" },
  { key: "searchModel", kind: "enum", options: ["off", "haiku", "sonnet"] },
  { key: "extraInstructions", kind: "text", max: 4000 },
  {
    key: "subagentContext",
    kind: "enum",
    options: ["full", "project", "none"],
  },
  { key: "subagentInstructions", kind: "text", max: 4000 },
  { key: "subagentCacheTtl", kind: "enum", options: ["5m", "1h"] },
] as const satisfies ReadonlyArray<
  | { key: keyof FactoryDelegation; kind: "boolean" }
  | { key: keyof FactoryDelegation; kind: "enum"; options: readonly string[] }
  | { key: keyof FactoryDelegation; kind: "text"; max: number }
>;

/** `delegation` after setting or (undefined) removing one field; undefined once empty, so the
 * key leaves the file. */
export function withDelegationField(
  current: FactoryDelegation | undefined,
  key: keyof FactoryDelegation,
  value: FactoryDelegation[keyof FactoryDelegation],
): FactoryDelegation | undefined {
  const next: Record<string, unknown> = { ...current };
  if (value === undefined) delete next[key];
  else next[key] = value;
  return Object.keys(next).length ? (next as FactoryDelegation) : undefined;
}

/** The values the collapsed Delegation header shows, in order: on/off, model, effort, when. Empty
 * when nothing is set anywhere (the host's settings decide). */
export function delegationSummary(
  effective: FactoryDelegation,
  words: { on: string; off: string },
): string[] {
  const parts: string[] = [];
  if (effective.enabled !== undefined) {
    const word = effective.enabled ? words.on : words.off;
    parts.push(word.charAt(0).toUpperCase() + word.slice(1));
  }
  if (effective.implementerModel) parts.push(effective.implementerModel);
  if (effective.implementerEffort) parts.push(effective.implementerEffort);
  if (effective.when) parts.push(effective.when);
  if (!parts.length && Object.keys(effective).length)
    parts.push(String(Object.keys(effective).length));
  return parts;
}
