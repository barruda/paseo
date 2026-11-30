// CUSTOM(scoped-pm): scoped Project Managers (docs/factory.md, "Scoped Project Managers"). The
// factory's pms/<id>.yaml gives each game project its own PM chat. A scope owns projects: its chat
// sees only their tasks and cards, and the global Project Manager ignores them. Without a pms/
// folder (or outside active mode) the map is empty and every filter here lets everything through.
import type { CompiledPm } from "../../shared/factory/compile";
import type { Delivery } from "../../shared/assistant";
import type { Task } from "../../shared/model";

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
  refusal(
    what: string,
    projectId: string | null | undefined,
  ): string | null;
  /** The Paseo projects of the scope (empty for the global chat). */
  projectIds: string[];
}

export function scopeView(
  map: ScopeMap,
  scopeId: string | null,
): ScopeView {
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

// ---- Scoped wake -----------------------------------------------------------------------------

type Activity = "idle" | "running" | "waiting" | "attention" | "error";

export interface NeedsYouEntry {
  id: string;
  task: Task;
  delivery: Delivery;
}

export interface ScopedWakeDeps {
  scopes(): readonly ScopeDef[];
  /** The scope's chat agent id, or null when it has none yet. */
  chatId(scopeId: string): string | null;
  /** Whether the chats are told at all (the global `wakeOnNeedsYou`). */
  enabled(): boolean;
  /** Every needs-you entry of the scope's projects, oldest first. */
  entries(scopeId: string): NeedsYouEntry[];
  /** The entry was never told, or waited past the reminder and nobody handled it. */
  due(entry: NeedsYouEntry): boolean;
  line(entry: NeedsYouEntry): string;
  /** The text after the lines: what the PM does with them. */
  instructions: string;
  activity(agentId: string): Promise<Activity | null>;
  send(agentId: string, text: string): Promise<void>;
  /** Stores `toldAt`/`firstToldAt` (and `remindedAt` for the reminded ones). */
  markTold(ids: string[], reminded: Set<string>): Promise<void>;
  delayMs(): number;
  busyRetryMs: number;
  onError?(error: unknown): void;
}

/**
 * CUSTOM(scoped-pm): the wake of the scoped chats, apart from the global one. Per scope, the
 * needs-you tasks nobody told it about are sent in one `[Board]` message once the chat is idle,
 * after the wake delay. The global wake's usage-limit tracking (`wakeTurn`) and the board's chat
 * compaction are skipped on purpose: a scoped chat is Claude Code's own session, which compacts
 * itself, and a usage limit simply leaves its tasks untold until the next pass.
 */
export class ScopedWake {
  private timers = new Map<string, ReturnType<typeof setTimeout>>();
  private sending = new Set<string>();
  private disposed = false;

  constructor(private readonly deps: ScopedWakeDeps) {}

  /** Called on every refresh pass: arms a timer for each scope with something to tell. */
  refresh(): void {
    if (this.disposed) return;
    for (const scope of this.deps.scopes()) {
      if (!scope.active || this.pending(scope.id)) continue;
      if (!this.deps.enabled() || !this.deps.chatId(scope.id)) continue;
      if (this.deps.entries(scope.id).some((entry) => this.deps.due(entry)))
        this.arm(scope.id, this.deps.delayMs());
    }
  }

  dispose(): void {
    this.disposed = true;
    for (const timer of this.timers.values()) clearTimeout(timer);
    this.timers.clear();
  }

  /** Whether a wake for this scope is armed or being sent. */
  pending(scopeId: string): boolean {
    return this.timers.has(scopeId) || this.sending.has(scopeId);
  }

  private arm(scopeId: string, delayMs: number): void {
    clearTimeout(this.timers.get(scopeId));
    this.timers.set(
      scopeId,
      setTimeout(() => void this.wake(scopeId), delayMs),
    );
  }

  /** Runs the wake of one scope now (the timer calls it). */
  async wake(scopeId: string): Promise<void> {
    this.timers.delete(scopeId);
    if (this.disposed) return;
    this.sending.add(scopeId);
    try {
      const agentId = this.deps.chatId(scopeId);
      const scope = this.deps.scopes().find((def) => def.id === scopeId);
      if (!scope?.active || !agentId || !this.deps.enabled()) return;
      const activity = await this.deps.activity(agentId);
      if (activity === null) return;
      // Never interrupt it: look again soon, so the batch lands on the first idle moment.
      if (activity === "running" || activity === "waiting") {
        this.arm(scopeId, this.deps.busyRetryMs);
        return;
      }
      const entries = this.deps.entries(scopeId);
      const due = entries.filter((entry) => this.deps.due(entry));
      if (!due.length) return;
      // The message lists every task still waiting, not only the new ones, as the global wake does.
      const reminded = new Set(
        due.filter((entry) => entry.delivery.toldAt).map((entry) => entry.id),
      );
      await this.deps.send(
        agentId,
        [
          `[Board] These tasks of ${scope.name} finished or stopped and wait for you, its Project Manager, first:`,
          "This list is every task still on Needs you, including ones you were told about before and left waiting.",
          ...entries.map((entry) => this.deps.line(entry)),
          this.deps.instructions,
        ].join("\n"),
      );
      await this.deps.markTold(
        entries.map((entry) => entry.id),
        reminded,
      );
    } catch (error) {
      // Nothing was marked told: the next pass tries again.
      this.deps.onError?.(error);
    } finally {
      this.sending.delete(scopeId);
    }
  }
}
