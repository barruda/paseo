// CUSTOM(scoped-pm): scoped Project Managers (docs/factory.md, "Scoped Project Managers"). The
// factory's pms/<id>.yaml gives each game project its own PM chat. A scope owns projects: its chat
// sees only their tasks and cards, and the global Project Manager ignores them. Without a pms/
// folder (or outside active mode) the map is empty and every filter here lets everything through.
import type { CompiledPm } from "../../shared/factory/compile";

/** The label a scoped PM's chat carries, with the id of its scope. */
export const PM_SCOPE_LABEL = "pwb/pm-scope";

export type ScopeDef = CompiledPm;

/** The scope id in a chat's labels, or null for the global Project Manager. */
export function scopeOfLabels(
  labels: Readonly<Record<string, string>> | undefined | null,
): string | null {
  const value = labels?.[PM_SCOPE_LABEL];
  return typeof value === "string" && value ? value : null;
}

const GLOBAL_NAME = "the global Project Manager";

/** Who owns which project. Only an active scope owns projects. */
export class ScopeMap {
  static readonly empty = new ScopeMap([]);
  private readonly owners = new Map<string, ScopeDef>();

  constructor(private readonly defs: readonly ScopeDef[]) {
    for (const def of defs) {
      if (!def.active) continue;
      for (const project of def.projects)
        if (project.projectId && !this.owners.has(project.projectId))
          this.owners.set(project.projectId, def);
    }
  }

  /** Every scope the factory defines, active or not. */
  all(): readonly ScopeDef[] {
    return this.defs;
  }

  active(): ScopeDef[] {
    return this.defs.filter((def) => def.active);
  }

  get(id: string): ScopeDef | undefined {
    return this.defs.find((def) => def.id === id);
  }

  /** The active scope that owns this Paseo project, or null when the global PM does. */
  ownerOf(projectId: string | null | undefined): ScopeDef | null {
    return projectId ? (this.owners.get(projectId) ?? null) : null;
  }

  /** True when at least one active scope owns a project: the global PM then filters. */
  get filtering(): boolean {
    return this.owners.size > 0;
  }

  /** The Paseo project ids an active scope owns. */
  projectIds(scopeId: string): string[] {
    const def = this.get(scopeId);
    if (!def?.active) return [];
    return def.projects.flatMap((project) =>
      project.projectId ? [project.projectId] : [],
    );
  }
}

/** What one chat (a scope's, or the global one when `id` is null) may see and touch. */
export interface ScopeView {
  id: string | null;
  scoped: boolean;
  /** False when nothing is filtered (the global chat, with no active scope). */
  filtering: boolean;
  /** The scope's name, or "the global Project Manager". */
  name: string;
  allows(projectId: string | null | undefined): boolean;
  /** Who a project's tasks belong to, for a refusal. */
  ownerName(projectId: string | null | undefined): string;
  /** "Task #5 belongs to PM DreamMMO", or null when this chat may act on the project. */
  refusal(what: string, projectId: string | null | undefined): string | null;
  /** The Paseo projects of the scope (empty for the global chat). */
  projectIds: string[];
}

export function scopeView(map: ScopeMap, scopeId: string | null): ScopeView {
  const own = scopeId ? new Set(map.projectIds(scopeId)) : null;
  const allows = (projectId: string | null | undefined) =>
    own ? !!projectId && own.has(projectId) : map.ownerOf(projectId) === null;
  const ownerName = (projectId: string | null | undefined) =>
    map.ownerOf(projectId)?.name ?? GLOBAL_NAME;
  return {
    id: scopeId,
    scoped: scopeId !== null,
    filtering: scopeId !== null || map.filtering,
    name: scopeId ? (map.get(scopeId)?.name ?? scopeId) : GLOBAL_NAME,
    allows,
    ownerName,
    refusal: (what, projectId) =>
      allows(projectId) ? null : `${what} belongs to ${ownerName(projectId)}`,
    projectIds: own ? [...own] : [],
  };
}

/** The view of a board that may not know scopes (a fake in a test): nothing is filtered. */
export function scopeViewOf(
  board: { scopeMap?: () => ScopeMap },
  scopeId: string | null,
): ScopeView {
  return scopeView(board.scopeMap?.() ?? ScopeMap.empty, scopeId);
}

/** "Task #5", or "Task <id>" for a task with no number. */
export function taskLabel(task: { id: string; number?: number }): string {
  return task.number && task.number > 0
    ? `Task #${task.number}`
    : `Task ${task.id}`;
}
