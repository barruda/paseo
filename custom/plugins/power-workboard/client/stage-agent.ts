// CUSTOM(factory): what the stage panel shows of a stage's agent settings: whose value an
// "Inherit" choice takes (worker, factory default, host setting) and whether delegation applies.
import type { FactoryDelegation } from "../shared/factory/delegation";
import type { PipelineStage } from "../shared/factory/schema";

/** What one level (a stage, a worker, `defaults.worker`) sets itself. */
export type OwnAgent = {
  preset?: string;
  model?: string;
  thinking?: string | null;
  delegation?: FactoryDelegation;
};

/** The presets of the pipelines view, by id. */
export type PresetsView = Record<
  string,
  {
    name: string;
    model?: string;
    thinking?: string | null;
    delegation: FactoryDelegation;
  }
>;

/** A worker as the pipelines view gives it (`workerAgents`): the client reads only these fields. */
export type WorkerAgentView = {
  role: string;
  /** Effective, presets and defaults included. */
  model: string;
  thinking: string | null;
  delegation: FactoryDelegation;
  /** What the worker's file sets itself. */
  own?: OwnAgent;
};

export type StageAgentView = {
  workerAgents?: Record<string, WorkerAgentView>;
  defaultDelegation?: FactoryDelegation;
  presets?: PresetsView;
  /** `defaults.worker`'s own settings. */
  defaults?: OwnAgent;
  /** The delegation plugin's host settings; null or absent: the plugin's defaults are shown. */
  hostDelegation?: FactoryDelegation | null;
  /** The server's resolution of which worker runs each role for a project (by Paseo project id). */
  projectWorkers?: Record<
    string,
    { implement: string | null; byRole: Record<string, string> }
  >;
};

/**
 * The worker a stage runs for a project: the pinned one, else the project's worker for the role,
 * else its implement worker (the server's resolution, `projectWorkers`). Without a project or the
 * server's answer: the first worker with the role, else the first implement worker.
 */
export function stageWorker(
  view: StageAgentView,
  stage: Pick<PipelineStage, "role" | "worker">,
  projectId?: string | null,
): { id: string; agent: WorkerAgentView } | null {
  const agents = view.workerAgents ?? {};
  const byId = (id: string | null | undefined) =>
    id && agents[id] ? { id, agent: agents[id]! } : null;
  if (stage.worker) return byId(stage.worker);
  const project = projectId ? view.projectWorkers?.[projectId] : undefined;
  if (project) return byId(project.byRole[stage.role] ?? project.implement);
  const entries = Object.entries(agents);
  const found =
    entries.find(([, agent]) => agent.role === stage.role) ??
    entries.find(([, agent]) => agent.role === "implement");
  return found ? { id: found[0], agent: found[1] } : null;
}

/**
 * What the worker level is called in an Inherit label: the project's display name, since the
 * worker is the project's defaults; the worker's own name when it serves several projects (one
 * with no project of its own, like `Default`).
 */
export function workerSourceName(
  workerId: string,
  workerName: string,
  projectName: string,
  projectWorkers: StageAgentView["projectWorkers"],
): string {
  return projectsServedBy(workerId, projectWorkers) > 1
    ? workerName
    : projectName;
}

/** How many projects a worker runs tasks for (per the server's `projectWorkers`). */
export function projectsServedBy(
  workerId: string,
  projectWorkers: StageAgentView["projectWorkers"],
): number {
  return Object.values(projectWorkers ?? {}).filter(
    (entry) =>
      entry.implement === workerId ||
      Object.values(entry.byRole).includes(workerId),
  ).length;
}

/** Where an inherited value comes from. */
export type InheritSource =
  /** The edited level's own preset. */
  | { kind: "preset"; preset: string }
  | { kind: "worker"; name: string; preset?: string }
  | { kind: "default"; preset?: string }
  | { kind: "host" }
  /** Nothing below: a preset's "not set". */
  | { kind: "none" };
export type InheritedValue<T = unknown> = { value: T; source: InheritSource };
/** For each delegation field, the value the level below would give it. */
export type InheritedDelegation = {
  [K in keyof FactoryDelegation]-?: InheritedValue<
    NonNullable<FactoryDelegation[K]>
  >;
};
export type InheritedAgent = {
  model?: InheritedValue<string>;
  thinking?: InheritedValue<string | null>;
  delegation: InheritedDelegation;
};

/**
 * The delegation plugin's defaults (`DEFAULT_DELEGATION` in packages/protocol/src/delegation.ts),
 * shown for a value neither the factory nor the view's `hostDelegation` sets. The server fills
 * `hostDelegation` from the delegation plugin's settings file (server/factory/host-delegation.ts);
 * it is null when that file is missing or unreadable.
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

/** A level below the edited one: a worker, or `defaults.worker`. */
export type BelowLevel =
  | { kind: "worker"; name: string; own: OwnAgent }
  | { kind: "default"; own: OwnAgent };

/**
 * What each field takes when the edited level leaves it unset, walking the chain: the edited
 * level's own preset, then each level below (worker, then `defaults.worker`) with its own value
 * before its preset's, and last the host's. `unset` is for a preset: nothing is inherited, so
 * every field says "not set" (host values still decide which fields show).
 */
export function inheritChain(input: {
  presets: PresetsView;
  selfPreset?: string;
  below: BelowLevel[];
  host?: FactoryDelegation | null;
  unset?: boolean;
}): InheritedAgent {
  const host = { ...HOST_DELEGATION_DEFAULTS, ...input.host };
  const presetName = (id: string) => input.presets[id]?.name ?? id;
  type Step = {
    source: InheritSource;
    model?: string;
    thinking?: string | null;
    delegation?: FactoryDelegation;
  };
  const steps: Step[] = [];
  if (!input.unset) {
    const presetStep = (
      id: string | undefined,
      source: (name: string) => InheritSource,
    ) => {
      const preset = id ? input.presets[id] : undefined;
      if (id && preset)
        steps.push({ source: source(presetName(id)), ...preset });
    };
    presetStep(input.selfPreset, (preset) => ({ kind: "preset", preset }));
    for (const level of input.below) {
      const own = level.own;
      const base =
        level.kind === "worker"
          ? ({ kind: "worker", name: level.name } as const)
          : ({ kind: "default" } as const);
      steps.push({ source: base, ...own });
      presetStep(own.preset, (preset) => ({ ...base, preset }));
    }
  }
  const delegation: Record<string, InheritedValue> = {};
  for (const key of Object.keys(host) as Array<keyof FactoryDelegation>) {
    const step = steps.find((entry) => entry.delegation?.[key] !== undefined);
    delegation[key] = step
      ? { value: step.delegation![key], source: step.source }
      : {
          value: host[key],
          source: input.unset ? { kind: "none" } : { kind: "host" },
        };
  }
  const modelStep = steps.find((entry) => entry.model !== undefined);
  const thinkingStep = steps.find((entry) => entry.thinking !== undefined);
  return {
    ...(modelStep
      ? { model: { value: modelStep.model!, source: modelStep.source } }
      : {}),
    ...(thinkingStep
      ? {
          thinking: {
            value: thinkingStep.thinking ?? null,
            source: thinkingStep.source,
          },
        }
      : {}),
    delegation: delegation as InheritedDelegation,
  };
}

export type SourceWords = {
  sourceDefault: string;
  sourceHost: string;
  sourcePreset: string;
  inheritNone: string;
};

/**
 * The source in words: the project's (or worker's) name, "DreamMMO · preset Deep", "factory
 * defaults", "preset Fast" or "host".
 */
export function sourceLabel(source: InheritSource, words: SourceWords): string {
  const preset = (name?: string) =>
    name ? ` · ${words.sourcePreset} ${name}` : "";
  switch (source.kind) {
    case "preset":
      return `${words.sourcePreset} ${source.preset}`;
    case "worker":
      return `${source.name}${preset(source.preset)}`;
    case "default":
      return `${words.sourceDefault}${preset(source.preset)}`;
    case "host":
      return words.sourceHost;
    case "none":
      return words.inheritNone;
  }
}

/** `Inherit · value (source)` from the template `Inherit · {value} ({source})`; a preset's
 * "not set" has no value to show. */
export function inheritLabel(
  template: string,
  value: string,
  source: InheritSource,
  words: SourceWords,
): string {
  if (source.kind === "none") return words.inheritNone;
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

/**
 * Delegation applies to Claude Opus, Fable and Mythos sessions only. No model is the provider's
 * default, which is Opus: the rule of `isDelegationEligible` (custom/plugins/delegation).
 */
export function delegationApplies(provider: string | undefined): boolean {
  if (!provider) return true; // Unknown: no hint.
  const slash = provider.indexOf("/");
  const name = provider.slice(0, slash === -1 ? undefined : slash);
  const model = slash === -1 ? "" : provider.slice(slash + 1).toLowerCase();
  return name === "claude" && (!model || /opus|fable|mythos/.test(model));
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

/** The three choices of a worker's delegation in the Agent tab. */
export type DelegationMode = "global" | "off" | "custom";

export function delegationMode(
  own: FactoryDelegation | undefined,
): DelegationMode {
  if (!own || !Object.keys(own).length) return "global";
  return own.enabled === false ? "off" : "custom";
}

/**
 * `own` moved to a mode. Off keeps the other fields (hidden, never cleared); Custom takes back
 * `remembered`, what the level had before it went to global.
 */
export function withDelegationMode(
  own: FactoryDelegation | undefined,
  mode: DelegationMode,
  remembered?: FactoryDelegation,
): FactoryDelegation | undefined {
  if (mode === delegationMode(own)) return own;
  if (mode === "global") return undefined;
  if (mode === "off") return { ...own, enabled: false };
  const base = delegationMode(own) === "global" ? remembered : own;
  return delegationMode(base) === "custom" ? base : { ...base, enabled: true };
}

/** `claude-sonnet-5-6` and `sonnet` as "Sonnet 5.6" and "Sonnet"; any other id as it is. */
export function implementerModelLabel(id: string): string {
  const match =
    /^(?:claude-)?(opus|sonnet|haiku|fable|mythos)(?:-(\d+)(?:-(\d{1,2}))?)?(\[\w+\])?$/.exec(
      id,
    );
  if (!match) return id;
  const [, family, major, minor, suffix] = match;
  const version = [major, minor].filter(Boolean).join(".");
  return [family![0]!.toUpperCase() + family!.slice(1), version, suffix]
    .filter(Boolean)
    .join(" ");
}

/**
 * The effective delegation and where it comes from, in one line. The source closes each run of
 * values that share it: "Paseo · Sonnet 5.6 · medium · balanced (global)".
 */
export function delegationLine(
  own: FactoryDelegation | undefined,
  inherited: InheritedDelegation,
  words: SourceWords & {
    off: string;
    sourceOwn: string;
    delegationRunnerShort: { claude: string; paseo: string };
  },
): string {
  const value = <K extends keyof FactoryDelegation>(key: K) =>
    own?.[key] ?? inherited[key].value;
  const part = (key: keyof FactoryDelegation, text: string) => ({
    text,
    source:
      own?.[key] === undefined
        ? sourceLabel(inherited[key].source, words)
        : words.sourceOwn,
  });
  const paseo = value("implementerRunner") === "paseo";
  const modelKey = !paseo
    ? "implementerModel"
    : value("paseoModel")
      ? "paseoModel"
      : "paseoProvider";
  const effortKey = paseo ? "paseoThinkingOptionId" : "implementerEffort";
  const parts = value("enabled")
    ? [
        part(
          "implementerRunner",
          words.delegationRunnerShort[paseo ? "paseo" : "claude"],
        ),
        part(modelKey, implementerModelLabel(String(value(modelKey)))),
        part(effortKey, String(value(effortKey))),
        part("when", String(value("when"))),
      ].filter((entry) => entry.text)
    : [part("enabled", words.off.charAt(0).toUpperCase() + words.off.slice(1))];
  return parts
    .map((entry, index) =>
      parts[index + 1]?.source === entry.source
        ? entry.text
        : `${entry.text} (${entry.source})`,
    )
    .join(" · ");
}
