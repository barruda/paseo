// CUSTOM(factory): active mode (docs/factory.md, "Active mode"). The compiled factory replaces the
// config fields of the board data on every read, and every write puts the JSON's own values back,
// so `workboard-data.json` keeps its config untouched and only its runtime state changes.
import {
  defaultGroup,
  defaultWorkspaceGroup,
  type Data,
  type Group,
  type Settings,
} from "../model";
import type { AssistantSettings } from "../assistant";
import type { AutonomyPresetId } from "../autonomy";
import type { CompiledFactory, CompiledWorker } from "./compile";
import type { FactoryDelegation } from "./delegation";
import { presetReferrers, type AgentOwn, type PresetView } from "./presets";
import { projectWorkers } from "./pipeline";
import type { PipelineFile, PresetFile } from "./schema";

/** Live id → factory id, as `.factory-ids.json` and `data.factoryIds` keep them. */
export type FactoryIdMap = {
  workers: Record<string, string>;
  pools: Record<string, string>;
};

/** What the board needs of a factory that active mode applies. */
export type AppliedFactory = {
  root: string;
  revision: string | null;
  compiled: CompiledFactory;
  /** `.factory-ids.json`; null when the file is missing. */
  fileIds: FactoryIdMap | null;
  /** `pipelines/*.yaml` as loaded, for the Pipelines tab. */
  pipelines: Record<string, PipelineFile>;
  /** `presets/*.yaml` as loaded. */
  presets: Record<string, PresetFile>;
  /** `defaults.worker`'s own preset, model, thinking and delegation. */
  defaultsOwn: AgentOwn;
  /** Each worker file's own preset, model, thinking and delegation, by worker id. */
  workersOwn: Record<string, AgentOwn>;
  /** `defaults.pipeline` of factory.yaml. */
  defaultPipeline: string | null;
  /** pm/worker.md's own autonomy preset, for the pipeline editor's "Inherit" label. */
  pmAutonomy: AutonomyPresetId | null;
  /** Each project file's own autonomy preset, by factory project id (projects/<id>.yaml). */
  projectAutonomy: Record<string, AutonomyPresetId>;
};

/** A worker's agent as the stage editor shows it: effective model and thinking (worker over
 * defaults), and the worker's own delegation (the defaults' come apart in `defaultDelegation`). */
export type WorkerAgentView = {
  /** The worker's factory role (implement when it has none). */
  role: string;
  model: string;
  thinking: string | null;
  delegation: FactoryDelegation;
  /** What the worker's file sets itself, preset included (the three above are effective). */
  own: AgentOwn;
};

/** The workers that run a project's stages: its implement worker and the first one per role. */
export type ProjectWorkersView = {
  implement: string | null;
  byRole: Record<string, string>;
};

/**
 * The factory worker that runs each role for a Paseo project, as the engine resolves it
 * (`stageOrchestrator`): the project's own workers, else those with no project, in priority order;
 * the first with the role runs it, and a role with no worker falls back to `implement`.
 */
export function projectRoleWorkers(
  workers: ReadonlyArray<
    Pick<CompiledWorker, "id" | "role"> & {
      config: { projectId: string | null };
    }
  >,
  projectId: string,
): ProjectWorkersView {
  const byRole: Record<string, string> = {};
  for (const worker of projectWorkers(
    projectId,
    workers.map((w) => ({
      id: w.id,
      project: w.config.projectId,
      role: w.role,
    })),
  ))
    byRole[worker.role] ??= worker.id;
  return { implement: byRole["implement"] ?? null, byRole };
}

/**
 * The Pipelines tab's source in active mode: the factory's pipelines and each project's.
 * `projectIds`: the board's projects (Paseo ids); `projectWorkers` and `pipelineUsers` cover them,
 * the projects the factory has a file for when omitted.
 */
export function factoryPipelinesView(
  applied: AppliedFactory,
  projectIds?: ReadonlyArray<string>,
): {
  source: "factory";
  pipelines: Record<string, PipelineFile>;
  projects: Record<string, string>;
  defaultPipeline: string;
  pmAutonomy: AutonomyPresetId | null;
  projectAutonomy: Record<string, AutonomyPresetId>;
  workers: Record<string, string>;
  workerAgents: Record<string, WorkerAgentView>;
  defaultDelegation: FactoryDelegation;
  presets: Record<string, PresetView>;
  defaults: AgentOwn;
  /** Each board project's worker per role (see `projectRoleWorkers`), by Paseo project id. */
  projectWorkers: Record<string, ProjectWorkersView>;
  /** The projects that run each pipeline (own `pipeline:` or `defaults.pipeline`), by pipeline id. */
  pipelineUsers: Record<string, string[]>;
  /** The host delegation plugin's settings; index.server.ts fills them from its settings file. */
  hostDelegation: FactoryDelegation | null;
} {
  const projects: Record<string, string> = {};
  const projectAutonomy: Record<string, AutonomyPresetId> = {};
  for (const project of applied.compiled.projects) {
    if (project.pipeline) projects[project.projectId] = project.pipeline;
    const own = applied.projectAutonomy[project.id];
    if (own) projectAutonomy[project.projectId] = own;
  }
  const defaultPipeline = applied.defaultPipeline ?? "default";
  const everyProject = [
    ...new Set([
      ...(projectIds ?? []),
      ...applied.compiled.projects.map((project) => project.projectId),
    ]),
  ];
  const pipelineUsers: Record<string, string[]> = {};
  for (const id of everyProject)
    (pipelineUsers[projects[id] ?? defaultPipeline] ??= []).push(id);
  return {
    source: "factory",
    pipelines: applied.pipelines,
    projects,
    defaultPipeline,
    pmAutonomy: applied.pmAutonomy,
    projectAutonomy,
    workers: Object.fromEntries(
      applied.compiled.workers.map((worker) => [worker.id, worker.config.name]),
    ),
    workerAgents: Object.fromEntries(
      applied.compiled.workers.map((worker) => [
        worker.id,
        {
          role: worker.role,
          model: worker.config.provider,
          thinking: worker.config.thinkingOptionId,
          delegation: worker.ownDelegation ?? {},
          own: applied.workersOwn[worker.id] ?? {},
        },
      ]),
    ),
    defaultDelegation: applied.compiled.defaultDelegation ?? {},
    presets: Object.fromEntries(
      Object.entries(applied.compiled.presets).map(([id, preset]) => [
        id,
        {
          ...preset,
          usedBy: presetReferrers(id, {
            pipelines: applied.pipelines,
            defaults: applied.defaultsOwn,
            workers: applied.workersOwn,
          }),
        },
      ]),
    ),
    defaults: applied.defaultsOwn,
    projectWorkers: Object.fromEntries(
      everyProject.map((id) => [
        id,
        projectRoleWorkers(applied.compiled.workers, id),
      ]),
    ),
    pipelineUsers,
    hostDelegation: null, // filled by index.server.ts (server/factory/host-delegation.ts)
  };
}

/** The `settings` fields board.yaml owns; the default-column preferences stay in the JSON. */
export const FACTORY_SETTINGS_KEYS = [
  "groups",
  "groupOrder",
  "pools",
  "autoArchive",
  "archiveAfterDays",
  "pinInProgressWorkspaces",
  "tmpCleanup",
] as const satisfies ReadonlyArray<keyof Settings>;

/** The `assistant.settings` fields the factory owns; `factory` and the legacy `reviews` map stay in the JSON (the export reads `reviews`; nothing writes it). */
export const FACTORY_ASSISTANT_KEYS = [
  "enabled",
  "defaultAction",
  "projects",
  "chat",
] as const satisfies ReadonlyArray<keyof AssistantSettings>;

/**
 * Both directions of the id map; the data's entries win over the file's, both for a live id the
 * two map differently and for a factory id two live ids map to (an orchestrator recreated under
 * the same name before a new export): the first live id the data has keeps the worker.
 */
export class FactoryIds {
  private readonly toFactory: FactoryIdMap;
  private readonly toLive: FactoryIdMap = { workers: {}, pools: {} };

  constructor(data: FactoryIdMap, file: FactoryIdMap | null) {
    this.toFactory = {
      workers: { ...file?.workers, ...data.workers },
      pools: { ...file?.pools, ...data.pools },
    };
    for (const kind of ["workers", "pools"] as const)
      for (const entries of [data[kind], file?.[kind] ?? {}])
        for (const [live, factory] of Object.entries(entries))
          if (this.toFactory[kind][live] === factory)
            this.toLive[kind][factory] ??= live;
  }

  /** The orchestrator id a factory worker runs under: its live id when it had one. */
  liveWorker(factoryId: string): string {
    return this.toLive.workers[factoryId] ?? factoryId;
  }

  livePool(factoryId: string): string {
    return this.toLive.pools[factoryId] ?? factoryId;
  }

  factoryWorker(liveId: string): string {
    return this.toFactory.workers[liveId] ?? liveId;
  }
}

/** The compiled worker an orchestrator id runs, or null when the factory has none. */
export function workerOf(
  applied: AppliedFactory,
  ids: FactoryIds,
  orchestratorId: string,
): CompiledWorker | null {
  return (
    applied.compiled.workers.find(
      (worker) => ids.liveWorker(worker.id) === orchestratorId,
    ) ?? null
  );
}

/** Entries of `.factory-ids.json` the data does not have yet; null when there are none. */
export function missingFactoryIds(
  data: FactoryIdMap,
  file: FactoryIdMap | null,
): FactoryIdMap | null {
  if (!file) return null;
  const missing: FactoryIdMap = { workers: {}, pools: {} };
  let any = false;
  for (const kind of ["workers", "pools"] as const)
    for (const [live, factory] of Object.entries(file[kind]))
      if (!(live in data[kind])) {
        missing[kind][live] = factory;
        any = true;
      }
  return any ? missing : null;
}

/**
 * Puts the compiled factory into `data` (a copy the caller owns). Orchestrators and pools keep the
 * ids they had on the live board, so running tasks, runtime state and logs stay theirs.
 */
export function applyFactory(data: Data, applied: AppliedFactory): void {
  const { compiled } = applied;
  const ids = new FactoryIds(data.factoryIds, applied.fileIds);
  const pool = (id: string | null) => (id === null ? null : ids.livePool(id));
  // The default task prompt of new orchestrators has no place in the factory and stays in the JSON.
  data.orchestrator = {
    ...structuredClone(compiled.orchestrator),
    instructions: data.orchestrator.instructions,
  };
  data.orchestrators = compiled.orchestrators.map((config) => ({
    ...structuredClone(config),
    id: ids.liveWorker(config.id),
    poolId: pool(config.poolId),
  }));
  const settings = structuredClone(compiled.settings);
  settings.pools = settings.pools.map((entry) => ({
    ...entry,
    id: ids.livePool(entry.id),
  }));
  for (const key of FACTORY_SETTINGS_KEYS)
    (data.settings as Record<string, unknown>)[key] = settings[key];
  data.night = structuredClone(compiled.night);
  const assistant = structuredClone(compiled.assistant);
  data.assistant.settings.enabled = assistant.enabled;
  data.assistant.settings.defaultAction = assistant.defaultAction;
  data.assistant.settings.projects = assistant.projects;
  data.assistant.settings.chat = assistant.chat;
}

/** Undoes `applyFactory` on `next` before a save: the JSON keeps its own config fields. */
export function restoreJsonConfig(next: Data, saved: Readonly<Data>): void {
  next.orchestrator = {
    ...structuredClone(saved.orchestrator),
    instructions: next.orchestrator.instructions,
  };
  next.orchestrators = structuredClone(saved.orchestrators);
  for (const key of FACTORY_SETTINGS_KEYS)
    (next.settings as Record<string, unknown>)[key] = structuredClone(
      saved.settings[key],
    );
  next.night = structuredClone(saved.night);
  for (const key of FACTORY_ASSISTANT_KEYS)
    (next.assistant.settings as Record<string, unknown>)[key] = structuredClone(
      saved.assistant.settings[key],
    );
}

/** A task `moveOffUnknownColumns` moved. */
export type ColumnMove = {
  taskId: string;
  title: string;
  from: string;
  to: string;
};

/**
 * Leaving active mode: the JSON's `groups` come back, and a task in a column only the factory had
 * would sit in an unknown one. Moves each to the JSON's default column (its default draft column,
 * or for a task with a workspace the default start column) and returns the moves.
 */
export function moveOffUnknownColumns(
  data: Data,
  groups: readonly Group[],
): ColumnMove[] {
  const known = new Set(groups.map((group) => group.id));
  const moves: ColumnMove[] = [];
  for (const task of data.tasks) {
    const from = task.workspaceId ? task.lastStage : task.draftStage;
    if (from === "conflict" || known.has(from)) continue;
    const to = task.workspaceId
      ? defaultWorkspaceGroup(groups, data.settings.defaultStartGroup)
      : defaultGroup(groups, data.settings.defaultDraftGroup);
    if (task.workspaceId) task.lastStage = to;
    else task.draftStage = to;
    moves.push({ taskId: task.id, title: task.title, from, to });
  }
  return moves;
}
