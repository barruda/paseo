// CUSTOM(factory): turns a loaded factory into the structures the engine uses today, each parsed by
// its own schema, so the board can apply it without knowing about files.
import { z } from "zod";
import {
  assistantChatSettingsSchema,
  assistantDefaultActionSchema,
  projectPolicySchema,
  type AssistantChatSettings,
  type ProjectPolicy,
} from "../assistant";
import { DEFAULT_AUTONOMY, type AutonomyPresetId } from "../autonomy";
import {
  DEFAULT_GROUPS,
  DEFAULT_LABELS,
  nightSettingsSchema,
  orchestratorConfigSchema,
  orchestratorSchema,
  settingsSchema,
  type Group,
  type NightSettings,
  type Orchestrator,
  type OrchestratorConfig,
  type Settings,
} from "../model";
import type { SkillSelection } from "../profiles";
import { AUTOMATIC_SCHEDULE, type Schedule } from "../schedule";
import { DEFAULT_MAX_VISITS, DEFAULT_WORKER_ROLE } from "./pipeline";
import type {
  FactoryDelegation,
  FactoryIssue,
  FactorySchedule,
  LoadedFactory,
  PipelineStage,
  StageRole,
  WorkerRole,
} from "./schema";

export type CompiledWorker = {
  id: string;
  /** The orchestrator it compiles to; its id is the worker id. */
  config: OrchestratorConfig;
  /** Defaults to implement, the role of every orchestrator today. */
  role: WorkerRole;
  /** `priority` of worker.md, 0 when it has none. */
  priority: number;
  description: string;
  systemPrompt: string;
  /** Names of workers/<id>/skills/*. */
  ownSkills: string[];
  /** The resolved autonomy preset of its project (the board's for a worker of no project). */
  autonomy: AutonomyPresetId;
  /** The worker's own `delegation` (without the defaults'), for the editor's "Inherit" labels. */
  ownDelegation?: FactoryDelegation;
};

/** A preset as the editor shows it: what it sets (an unset field is absent or empty). */
export type CompiledPreset = {
  name: string;
  description: string;
  model?: string;
  thinking?: string | null;
  delegation: FactoryDelegation;
};

export type CompiledProject = {
  id: string;
  realPath: string;
  /** The Paseo project the path resolved to. */
  projectId: string;
  pipeline: string | null;
  /** Path of the spec template relative to the factory root, or null. */
  specTemplate: string | null;
  /** Resolved: the project's own, its pipeline's, pm/worker.md's, else `standard`. */
  autonomy: AutonomyPresetId;
};

/**
 * CUSTOM(scoped-pm): a scoped Project Manager (pms/<id>.yaml). `active` is false when the file is
 * disabled or any of its folders or projects did not resolve; an inactive PM owns no project.
 */
export type CompiledPm = {
  id: string;
  name: string;
  enabled: boolean;
  active: boolean;
  /** Why it is inactive, for the scopes list. */
  problems: string[];
  /** `id` is the factory's projects/<id>.yaml; `projectId` the Paseo project, null when unresolved. */
  projects: Array<{
    id: string;
    projectId: string | null;
    path: string | null;
  }>;
  home: string | null;
  shared: string | null;
  cwd: string | null;
  model: string | null;
  /** undefined: the global chat's thinking. */
  thinking?: string | null;
};

export type CompiledStage = {
  id: string;
  role: StageRole;
  /** The pinned worker; null: the project's worker with the role, else its implement worker. */
  worker: string | null;
  /** The stage procedure: its prompt, its file's text, or roles/<role>.md. */
  prompt: string;
  session: "continue" | "fresh";
  maxVisits: number;
  /** Gate options always name their next stage once loaded. */
  gate: {
    question: string;
    options: Array<{ id: string; label: string; to: string }>;
  } | null;
  /** One stage (the board advances), conditions (the Project Manager chooses), or null with a gate. */
  to: string | Array<{ stage: string; when: string }> | null;
  /** Agent overrides of the stage, in the orchestrator config's terms; absent: the worker's. */
  provider?: string;
  thinkingOptionId?: string | null;
  delegation?: FactoryDelegation;
};

export type CompiledPipeline = {
  id: string;
  description: string;
  start: string;
  /** The pipeline's own autonomy preset, or null when it sets none. */
  autonomy: AutonomyPresetId | null;
  /** In file order. */
  stages: CompiledStage[];
  layout: Record<string, { x: number; y: number }>;
};

export type CompiledFactory = {
  name: string;
  /** Agent settings new orchestrators and refinement chats start from (`data.orchestrator`). */
  orchestrator: Orchestrator;
  /** In priority order (`data.orchestrators`). */
  orchestrators: OrchestratorConfig[];
  workers: CompiledWorker[];
  /** `data.settings`. */
  settings: Settings;
  /** `data.night`. */
  night: NightSettings;
  /** The config fields of `data.assistant.settings`; a project's pipeline comes from its project file; the legacy `reviews` map is not compiled. */
  assistant: {
    enabled: boolean;
    defaultAction: z.infer<typeof assistantDefaultActionSchema>;
    /** Keyed by Paseo project id. */
    projects: Record<string, ProjectPolicy>;
    chat: AssistantChatSettings;
  };
  pm: { systemPrompt: string; ownSkills: string[] };
  /** The preset of a project with no file: `defaults.pipeline`'s, pm/worker.md's, else `standard`. */
  autonomy: AutonomyPresetId;
  projects: CompiledProject[];
  /** CUSTOM(scoped-pm): empty without a pms/ folder. */
  pms: CompiledPm[];
  pipelines: CompiledPipeline[];
  /** Names of skills/*, for every worker. */
  sharedSkills: string[];
  /** `defaults.worker.delegation` (its preset's under it), for the editor's "Inherit" labels. */
  defaultDelegation: FactoryDelegation;
  /** presets/*.yaml by id. */
  presets: Record<string, CompiledPreset>;
};

export type CompileOptions = {
  /** The Paseo project id of a checkout's real path; null when Paseo has no such project. */
  projectIdForPath: (realPath: string) => string | null;
};

export type CompileResult = {
  compiled: CompiledFactory | null;
  errors: FactoryIssue[];
  warnings: FactoryIssue[];
};

/** Drops undefined values, so a schema default fills them in. */
function defined<T extends Record<string, unknown>>(value: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(value).filter(([, entry]) => entry !== undefined),
  ) as Partial<T>;
}

/** `base` with `over`'s set fields on top; undefined when neither sets any (nothing to pass on). */
export function mergeDelegation(
  base: FactoryDelegation | undefined,
  over: FactoryDelegation | undefined,
): FactoryDelegation | undefined {
  const merged = { ...defined(base ?? {}), ...defined(over ?? {}) };
  return Object.keys(merged).length ? merged : undefined;
}

type AgentLevel = {
  preset?: string;
  model?: string;
  thinking?: string | null;
  delegation?: FactoryDelegation;
};

/**
 * A level (a worker, `defaults.worker` or a stage) with its preset flattened in: the level's own
 * model, thinking and delegation over the preset's, delegation field by field. The preset id stays
 * out of what comes next, so only effective values reach the hashes and the agent.
 */
export function flattenLevel<T extends AgentLevel>(
  level: T,
  presets: Readonly<Record<string, CompiledPreset>>,
): T {
  const preset = level.preset ? presets[level.preset] : undefined;
  if (!preset) return level;
  const flat: T = { ...level };
  const model = pick(level.model, preset.model);
  const thinking = pick(level.thinking, preset.thinking);
  const delegation = mergeDelegation(preset.delegation, level.delegation);
  if (model !== undefined) flat.model = model;
  if (thinking !== undefined) flat.thinking = thinking;
  if (delegation !== undefined) flat.delegation = delegation;
  return flat;
}

/** The first value that is not undefined (null counts as set). */
function pick<T>(...values: Array<T | undefined>): T | undefined {
  return values.find((value) => value !== undefined);
}

const modeIdOf = (permission: string | undefined) =>
  permission === undefined
    ? undefined
    : permission === "full"
      ? null
      : permission;

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
export function scheduleOf(schedule: FactorySchedule): Schedule {
  if (schedule === "automatic") return AUTOMATIC_SCHEDULE;
  if (schedule === "manual") return { kind: "manual" };
  if ("window" in schedule)
    return {
      kind: "window",
      days: schedule.window.days ?? ALL_DAYS,
      start: schedule.window.start,
      end: schedule.window.end,
    };
  return {
    kind: "daily",
    days: schedule.daily.days ?? ALL_DAYS,
    times: schedule.daily.times,
  };
}

export function skillsOf(skills: "all" | string[]): SkillSelection {
  return skills === "all"
    ? { mode: "all", names: [] }
    : { mode: "selected", names: skills };
}

/** Today's groups from board.yaml's columns; the first column of each kind keeps its `pwb:*` label. */
function groupsOf(factory: LoadedFactory): Group[] {
  const columns = factory.board.columns;
  if (!columns) return DEFAULT_GROUPS;
  const labeled = new Set<string>();
  return columns.map((column) => {
    let label = column.label;
    if (!label) {
      label = labeled.has(column.kind)
        ? `pwb:${column.id}`
        : DEFAULT_LABELS[column.kind];
      labeled.add(column.kind);
    }
    return {
      id: column.id,
      kind: column.kind,
      name: column.name ?? null,
      label,
      ...(column.color ? { color: column.color } : {}),
    };
  });
}

function parseOrIssue<T>(
  schema: z.ZodType<T>,
  input: unknown,
  file: string,
  what: string,
  errors: FactoryIssue[],
): T | null {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  for (const issue of result.error.issues)
    errors.push({
      kind: "compile",
      file,
      line: null,
      message: `${what}${issue.path.length ? `.${issue.path.join(".")}` : ""}: ${issue.message}`,
    });
  return null;
}

export function compileFactory(
  factory: LoadedFactory,
  options: CompileOptions,
): CompileResult {
  const errors: FactoryIssue[] = [];
  const warnings: FactoryIssue[] = [];
  const defaults = factory.factory.defaults ?? {};
  const presets: Record<string, CompiledPreset> = Object.fromEntries(
    (factory.presets ?? []).map(({ id, settings }) => [
      id,
      {
        name: settings.name,
        description: settings.description ?? "",
        ...(settings.model !== undefined ? { model: settings.model } : {}),
        ...(settings.thinking !== undefined
          ? { thinking: settings.thinking }
          : {}),
        delegation: settings.delegation ?? {},
      },
    ]),
  );
  const workerDefaults = flattenLevel(defaults.worker ?? {}, presets);
  const pm = factory.pm.settings;
  // Project > pipeline > pm > standard.
  const pipelineAutonomy = (id: string | null | undefined) =>
    factory.pipelines.find((entry) => entry.id === id)?.pipeline.autonomy;
  const boardAutonomy =
    pipelineAutonomy(defaults.pipeline) ?? pm.autonomy ?? DEFAULT_AUTONOMY;

  const projects: CompiledProject[] = [];
  const activeProjects = new Map<string, CompiledProject>();
  for (const project of factory.projects) {
    if (!project.realPath) continue; // The loader already warned.
    const projectId = options.projectIdForPath(project.realPath);
    if (!projectId) {
      warnings.push({
        kind: "inactive-project",
        file: project.file,
        line: null,
        message: `No Paseo project at ${project.realPath}; project "${project.id}" stays inactive`,
      });
      continue;
    }
    const pipeline = project.settings.pipeline ?? defaults.pipeline ?? null;
    const compiled: CompiledProject = {
      id: project.id,
      realPath: project.realPath,
      projectId,
      pipeline,
      specTemplate: project.settings.templates?.spec ?? null,
      autonomy:
        project.settings.autonomy ??
        pipelineAutonomy(pipeline) ??
        pm.autonomy ??
        DEFAULT_AUTONOMY,
    };
    projects.push(compiled);
    activeProjects.set(project.id, compiled);
  }

  const orchestrator = parseOrIssue(
    orchestratorSchema,
    defined({
      provider: workerDefaults.model,
      modeId: modeIdOf(workerDefaults.permission),
      autoAccept: workerDefaults.autoAccept,
      thinkingOptionId: workerDefaults.thinking,
      useWorktree:
        workerDefaults.workspace === undefined
          ? undefined
          : workerDefaults.workspace === "worktree",
      refineModeId: modeIdOf(pm.interactivePermission),
    }),
    "factory.yaml",
    "orchestrator",
    errors,
  );

  const workers: CompiledWorker[] = [];
  const sorted = [...factory.workers].sort(
    (a, b) =>
      (a.settings.priority ?? 0) - (b.settings.priority ?? 0) ||
      a.id.localeCompare(b.id),
  );
  for (const worker of sorted) {
    const own = flattenLevel(worker.settings, presets);
    let projectId: string | null = null;
    let autonomy = boardAutonomy;
    if (own.project) {
      const project = activeProjects.get(own.project);
      if (!project) {
        warnings.push({
          kind: "inactive-project",
          file: worker.file,
          line: null,
          message: `Worker "${worker.id}" is off: its project "${own.project}" is inactive`,
        });
        continue;
      }
      projectId = project.projectId;
      autonomy = project.autonomy;
    }
    const setting = <K extends keyof typeof workerDefaults>(key: K) =>
      pick(own[key], workerDefaults[key]);
    const schedule = setting("schedule");
    const skills = setting("skills");
    const workspace = setting("workspace");
    const config = parseOrIssue(
      orchestratorConfigSchema,
      defined({
        id: worker.id,
        name: own.name ?? worker.id,
        projectId,
        enabled: own.enabled,
        schedule: schedule === undefined ? undefined : scheduleOf(schedule),
        maxConcurrent: setting("maxConcurrent"),
        batchSize: setting("batchSize"),
        provider: setting("model"),
        modeId: modeIdOf(setting("permission")),
        autoAccept: setting("autoAccept"),
        thinkingOptionId: setting("thinking"),
        useWorktree:
          workspace === undefined ? undefined : workspace === "worktree",
        instructions: worker.taskPrompt,
        skills: skills === undefined ? undefined : skillsOf(skills),
        memory: setting("memory"),
        poolId: setting("pool"),
        maxCheckpoints: setting("maxCheckpoints"),
        // CUSTOM(factory): the worker's delegation over the defaults', field by field.
        delegation: mergeDelegation(workerDefaults.delegation, own.delegation),
      }),
      worker.file,
      "worker",
      errors,
    );
    if (!config) continue;
    workers.push({
      id: worker.id,
      config,
      role: own.role ?? DEFAULT_WORKER_ROLE,
      priority: own.priority ?? 0,
      description: own.description ?? "",
      systemPrompt: worker.systemPrompt,
      ownSkills: worker.skills.map((skill) => skill.name),
      autonomy,
      ownDelegation: own.delegation ?? {},
    });
  }

  const housekeeping = factory.board.housekeeping ?? {};
  const columns = groupsOf(factory);
  // The board adds these to the JSON's columns on its own; active mode reads board.yaml as it is.
  for (const kind of ["ready", "scheduled"] as const)
    if (!columns.some((column) => column.kind === kind))
      warnings.push({
        kind: "compile",
        file: "board.yaml",
        line: null,
        message:
          kind === "ready"
            ? "No ready column: in active mode no task starts"
            : "No scheduled column: in active mode night and scheduled tasks have nowhere to wait",
      });
  const settings = parseOrIssue(
    settingsSchema,
    defined({
      autoArchive: housekeeping.autoArchive,
      archiveAfterDays: housekeeping.archiveAfterDays,
      pinInProgressWorkspaces: housekeeping.pinInProgressWorkspaces,
      groups: columns,
      groupOrder: columns.map((group) => group.id),
      pools: factory.board.pools,
      tmpCleanup: housekeeping.tmpCleanup,
    }),
    "board.yaml",
    "settings",
    errors,
  );
  const night = parseOrIssue(
    nightSettingsSchema,
    factory.board.night ?? {},
    "board.yaml",
    "night",
    errors,
  );

  const defaultAction = defaults.delivery?.action ?? "review";
  const policies: Record<string, ProjectPolicy> = {};
  for (const project of factory.projects) {
    const active = activeProjects.get(project.id);
    const { delivery, tests } = project.settings;
    // A project with neither block follows `defaults.delivery`, as one with no policy does today.
    if (!active || (!delivery && !tests)) continue;
    const gate = tests?.gate ?? {};
    const policy = parseOrIssue(
      projectPolicySchema,
      defined({
        action: delivery?.action ?? defaultAction,
        observe: delivery?.observe,
        verifyCommand: delivery?.verifyCommand,
        autoFixes: delivery?.autoFixes,
        baseBranch: delivery?.baseBranch,
        tests: defined({
          gateCommand: gate.command,
          gateSetupCommand: gate.setup,
          gateRequiredEnv: gate.requiredEnv,
          gateEnv: gate.env,
          gateRunIn: gate.runIn,
          gateRiskPaths: gate.riskPaths,
        }),
      }),
      project.file,
      "project",
      errors,
    );
    if (policy) policies[active.projectId] = policy;
  }

  const chat = parseOrIssue(
    assistantChatSettingsSchema,
    defined({
      provider: pm.model,
      thinkingOptionId: pm.thinking,
      modeId: modeIdOf(pm.permission),
      autoAccept: pm.autoAccept,
      skills: pm.skills === undefined ? undefined : skillsOf(pm.skills),
      memory: pm.memory,
      wakeOnNeedsYou: pm.wake?.onNeedsYou,
      wakeDelaySeconds: pm.wake?.delaySeconds,
      compactAtTokens: pm.compactAtTokens,
    }),
    "pm/worker.md",
    "pm",
    errors,
  );

  if (errors.length > 0 || !orchestrator || !settings || !night || !chat)
    return { compiled: null, errors, warnings };
  return {
    compiled: {
      name: factory.factory.name,
      orchestrator,
      orchestrators: workers.map((worker) => worker.config),
      workers,
      settings,
      night,
      assistant: {
        enabled: pm.enabled ?? true,
        defaultAction,
        projects: policies,
        chat,
      },
      pm: {
        systemPrompt: factory.pm.systemPrompt,
        ownSkills: factory.pm.skills.map((skill) => skill.name),
      },
      autonomy: boardAutonomy,
      projects,
      pms: compilePms(factory, activeProjects), // CUSTOM(scoped-pm)
      pipelines: factory.pipelines.map(({ id, pipeline, prompts }) => ({
        id,
        description: pipeline.description ?? "",
        start: pipeline.start,
        autonomy: pipeline.autonomy ?? null,
        stages: Object.entries(pipeline.stages).map(([stageId, stage]) =>
          compileStage(stageId, stage, prompts[stageId] ?? "", presets),
        ),
        layout: pipeline.layout ?? {},
      })),
      sharedSkills: factory.skills.map((skill) => skill.name),
      defaultDelegation: workerDefaults.delegation ?? {},
      presets,
    },
    errors,
    warnings,
  };
}

/** CUSTOM(scoped-pm): resolves each PM's projects to the Paseo projects the factory compiled. */
function compilePms(
  factory: LoadedFactory,
  active: ReadonlyMap<string, CompiledProject>,
): CompiledPm[] {
  return (factory.pms ?? []).map((pm) => {
    const projects = pm.settings.projects.map((id) => ({
      id,
      projectId: active.get(id)?.projectId ?? null,
      path: active.get(id)?.realPath ?? null,
    }));
    const problems = [...pm.problems];
    for (const project of projects)
      if (!project.projectId && !problems.some((p) => p.includes(project.id)))
        problems.push(`projects: ${project.id} has no Paseo project`);
    const enabled = pm.settings.enabled ?? true;
    return {
      id: pm.id,
      name: pm.settings.name ?? `PM ${pm.id}`,
      enabled,
      active: enabled && problems.length === 0,
      problems,
      projects,
      home: pm.home,
      shared: pm.shared,
      cwd: pm.cwd,
      model: pm.settings.model ?? null,
      ...(pm.settings.thinking !== undefined
        ? { thinking: pm.settings.thinking }
        : {}),
    };
  });
}

function compileStage(
  id: string,
  declared: PipelineStage,
  prompt: string,
  presets: Readonly<Record<string, CompiledPreset>>,
): CompiledStage {
  const stage = flattenLevel(declared, presets);
  return {
    id,
    role: stage.role,
    worker: stage.worker ?? null,
    prompt,
    session: stage.session ?? "continue",
    maxVisits: stage.maxVisits ?? DEFAULT_MAX_VISITS,
    gate: stage.gate
      ? {
          question: stage.gate.question,
          // The pipeline schema rejects an option without `to`.
          options: stage.gate.options.map((option) => ({
            id: option.id,
            label: option.label,
            to: option.to ?? "",
          })),
        }
      : null,
    to: stage.to ?? null,
    // The same mapping as a worker's `model` and `thinking` (see the worker config above).
    ...defined({
      provider: stage.model,
      thinkingOptionId: stage.thinking,
      delegation: mergeDelegation(undefined, stage.delegation),
    }),
  };
}
