// CUSTOM(factory): the project-first Pipelines tab: which projects share a pipeline (a template),
// what Save asks, and where a project's autonomy comes from. Pure.
import { DEFAULT_AUTONOMY, type AutonomyPresetId } from "../shared/autonomy";

type PipelinesLike = {
  pipelines: Record<string, { autonomy?: AutonomyPresetId }>;
  projects: Record<string, string>;
  defaultPipeline: string;
  pmAutonomy?: AutonomyPresetId | null;
  projectAutonomy?: Record<string, AutonomyPresetId>;
  pipelineUsers?: Record<string, string[]>;
};

/** The pipeline a project runs: its own entry, else the default. */
export const projectPipelineId = (
  view: Pick<PipelinesLike, "projects" | "defaultPipeline">,
  projectId: string,
): string => view.projects[projectId] ?? view.defaultPipeline;

/** The projects that run `pipelineId`: the server's list, else computed over the board's projects. */
export function pipelineUsers(
  view: PipelinesLike,
  boardProjectIds: readonly string[],
  pipelineId: string,
): string[] {
  const given = view.pipelineUsers?.[pipelineId];
  if (given) return given;
  return boardProjectIds.filter(
    (id) => projectPipelineId(view, id) === pipelineId,
  );
}

/** A pipeline several projects run is a template; one only this project runs is its own. */
export type PipelineSharing =
  | { kind: "own" }
  | { kind: "shared"; others: string[] };

export function pipelineSharing(
  users: readonly string[],
  projectId: string,
): PipelineSharing {
  const others = users.filter((id) => id !== projectId);
  return others.length ? { kind: "shared", others } : { kind: "own" };
}

/** What Save does: write the pipeline, or ask first because other projects run it too. */
export type SaveDecision =
  | { action: "save" }
  | { action: "confirm"; users: string[] };

export function saveDecision(users: readonly string[]): SaveDecision {
  return users.length > 1
    ? { action: "confirm", users: [...users] }
    : { action: "save" };
}

export type AutonomySource =
  | { kind: "pipeline"; id: string; shared: boolean }
  | { kind: "pm" }
  | { kind: "default" };

/**
 * What a project with no `autonomy` of its own takes, and from where: its pipeline's, else
 * pm/worker.md's, else `standard`.
 */
export function inheritedProjectAutonomy(
  view: PipelinesLike,
  projectId: string,
  shared: boolean,
): { preset: AutonomyPresetId; source: AutonomySource } {
  const id = projectPipelineId(view, projectId);
  const own = view.pipelines[id]?.autonomy;
  if (own) return { preset: own, source: { kind: "pipeline", id, shared } };
  if (view.pmAutonomy)
    return { preset: view.pmAutonomy, source: { kind: "pm" } };
  return { preset: DEFAULT_AUTONOMY, source: { kind: "default" } };
}
