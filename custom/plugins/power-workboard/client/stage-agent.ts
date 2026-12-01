// CUSTOM(factory): what the stage panel shows of a stage's agent settings: whose value an
// "Inherit" choice takes (worker, factory default, host setting) and whether delegation applies.
import type { WorkerAgentView } from "../shared/factory/active";
import type { FactoryDelegation } from "../shared/factory/delegation";
import type { PipelineStage } from "../shared/factory/schema";

export type StageAgentView = {
  workerAgents?: Record<string, WorkerAgentView>;
  defaultDelegation?: FactoryDelegation;
};

/** The worker a stage most likely runs: the pinned one, else the first with its role, else the
 * first implement worker (the project's own choice is not known to a pipeline). */
export function stageWorkerAgent(
  view: StageAgentView,
  stage: Pick<PipelineStage, "role" | "worker">,
): WorkerAgentView | null {
  const agents = view.workerAgents ?? {};
  if (stage.worker) return agents[stage.worker] ?? null;
  const all = Object.values(agents);
  return (
    all.find((agent) => agent.role === stage.role) ??
    all.find((agent) => agent.role === "implement") ??
    null
  );
}

export type DelegationSource = "worker" | "default" | "host";
export type InheritedDelegation = {
  source: DelegationSource;
  /** Undefined for `host`: the delegation plugin's own settings decide. */
  value?: FactoryDelegation[keyof FactoryDelegation];
};

/** Where an unset stage field gets its value: the worker's own, the defaults', else the host's. */
export function inheritedDelegation(
  key: keyof FactoryDelegation,
  worker: WorkerAgentView | null,
  defaults: FactoryDelegation | undefined,
): InheritedDelegation {
  const own = worker?.delegation[key];
  if (own !== undefined) return { source: "worker", value: own };
  const fallback = defaults?.[key];
  if (fallback !== undefined) return { source: "default", value: fallback };
  return { source: "host" };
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
