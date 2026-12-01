import type {
  Board,
  Card,
  ConversationAgent,
  ConversationDisplay,
  ConversationGate,
  ConversationReason,
  ProjectAccent,
  ProjectIconData,
  StartInput,
} from "../shared/model";
import {
  identityAccent,
  projectViewKeys,
  resolveProjectAccent,
  resolveProjectDefinitions,
} from "../shared/project-color";
import type { ConversationWindow, TimelineReader } from "./conversations";
import { readConversationTime } from "./conversations";
import { dominantColorFromIcon } from "./dominant-color";
import { execFile } from "node:child_process";
import { realpath } from "node:fs/promises";
import { resolve } from "node:path";
import { promisify } from "node:util";
import { z } from "zod";
import { checkGitSafety } from "./git-safety";
import { PLUGIN_ID, type PaseoApi, type PaseoCompat } from "./paseo-compat";

const execute = promisify(execFile);

type PaseoWorkspace = Awaited<
  ReturnType<PaseoApi["workspaces"]["list"]>
>["entries"][number];
type PaseoAgent = Awaited<
  ReturnType<PaseoApi["agents"]["list"]>
>["entries"][number]["agent"];
type EventSubscription = ReturnType<PaseoApi["observeEvents"]>;
type Observer = Parameters<EventSubscription["subscribe"]>[0];
type SessionOutboundMessage = Parameters<Observer["update"]>[0];
type Subscription = {
  release(): Promise<void>;
  subscribe(
    observer: Omit<Observer, "snapshot"> & { snapshot(): void },
  ): unknown;
};
export type ProviderChild = Awaited<
  ReturnType<PaseoCompat["subagents"]>
>[number];
interface ChildRecord {
  parentUpdatedAt: string;
  seenWhileLive: boolean;
  children: ProviderChild[];
  refused: boolean;
}

export type Workspace = Pick<
  PaseoWorkspace,
  | "id"
  | "name"
  | "pinnedAt"
  | "projectId"
  | "projectDisplayName"
  | "workspaceDirectory"
  | "projectKind"
  | "workspaceKind"
  | "archivingAt"
  | "status"
  | "scripts"
  | "gitRuntime"
  | "githubRuntime"
  | "forge"
  | "syncSeq"
> & { labels: string[] };
export type Agent = Pick<
  PaseoAgent,
  | "id"
  | "workspaceId"
  | "title"
  | "updatedAt"
  | "lastUserMessageAt"
  | "archivedAt"
> & {
  /** CUSTOM(unattended-automation): board labels, for finding hidden board subagents. */
  labels?: Record<string, string>;
  activity: Card["activity"];
  /** CUSTOM(unattended-automation): the wait is a permission prompt, not just idle input. */
  waitingPermission?: boolean;
  /**
   * CUSTOM(resource-pools): false when `activity` is "running" only because the agent awaits
   * background work, with no turn of its own. Absent means unknown (treated as a turn).
   */
  turnActive?: boolean;
  /** CUSTOM(usage-limit): the error the agent stopped with, such as the plan's usage limit. */
  lastError?: string | null;
  parentAgentId?: string;
  subagentId?: string;
  /** Whether this parent's provider children could be listed in this inventory. */
  childEnumeration?: "complete" | "refused" | "unavailable";
};
/**
 * One agent's conversation evidence. Display and gate stay separate because Paseo records
 * neither a trustworthy exact time nor a single usable bound for every provider.
 */
export interface ConversationEvidence {
  displayAt: string | null;
  display: ConversationDisplay;
  gateAt: string | null;
  gate: ConversationGate;
  reason: ConversationReason | null;
}
export interface Inventory {
  workspaces: Workspace[];
  agents: Agent[];
  projects: Board["projects"];
}
export interface AgentStart {
  provider: string;
  modeId: string | null;
  thinkingOptionId: string | null;
  title: string;
  prompt: string;
  labels?: Record<string, string>; // CUSTOM(projects-assistant)
  /**
   * CUSTOM(unattended-automation): let the daemon resolve the provider's full-access mode.
   * Undefined leaves the agent asking, which is what a disabled setting means.
   */
  unattended?: boolean;
  /** CUSTOM(agent-profiles): appended to the agent's system prompt. */
  systemPrompt?: string;
  /** CUSTOM(agent-profiles): provider options (Claude: plugins, skills, memory folder). */
  providerOptions?: Record<string, unknown>;
  /** CUSTOM(factory): environment of the agent's process (PASEO_DELEGATION_OVERRIDE). */
  env?: Record<string, string>;
}
// CUSTOM(agent-profiles): the plugin compiles against its pinned @getpaseo/client, whose create
// config may lack these fields; the daemon accepts them.
const profileConfig = (start: AgentStart) => ({
  ...(start.systemPrompt ? { systemPrompt: start.systemPrompt } : {}),
  ...(start.providerOptions ? { providerOptions: start.providerOptions } : {}),
});
/** CUSTOM(assistant-compact): what the board reads of the chat before compacting it. */
export interface AgentContext {
  activity: Card["activity"];
  /** Tokens in the context window after the last turn; null when the provider reports none. */
  usedTokens: number | null;
  lastUserMessageAt: string | null;
  /** Messages sent during a turn that the agent has not taken yet. */
  queued: boolean;
}
// CUSTOM(projects-assistant)
export interface MergeOptions {
  baseRef?: string;
  strategy?: "merge" | "squash";
  requireCleanTarget?: boolean;
}
export interface Host {
  /** CUSTOM(restart-resume): `startedAt` is when the daemon started, when it reports it. */
  identity: { serverId: string; version: string; startedAt?: string | null };
  /** With `tracked`, only those workspaces (and their agents) are listed and observed. */
  inventory(tracked?: ReadonlySet<string>): Promise<Inventory>;
  /** CUSTOM(project-icon-colors): the icon image the app shows, keyed by board project. */
  projectIcons(): {
    projects: { id: string; revision: string; icon: ProjectIconData | null }[];
  };
  workspace(id: string): Promise<Workspace | null>;
  conversation(
    agent: Agent,
    now: number,
    options?: { archivedTimeline?: boolean },
  ): Promise<ConversationEvidence>;
  setLabel(
    workspaceId: string,
    name: string,
    color: string,
    assigned: boolean,
  ): Promise<string[]>;
  setPinned(workspaceId: string, pinned: boolean): Promise<string | null>;
  /** CUSTOM(worktree-base): `baseBranch` is the branch a new worktree starts from and records. */
  create(
    source: Extract<StartInput["target"], { kind: "new" }>["source"],
    title: string,
    key: string,
    baseBranch?: string,
  ): Promise<string>;
  /** CUSTOM(worktree-base): the checkout's current branch, or null when detached or unreadable. */
  currentBranch(directory: string): Promise<string | null>;
  startAgent(workspaceId: string, start: AgentStart): Promise<string>;
  /** Start an agent in a directory, outside any board workspace. */
  startAgentIn(cwd: string, start: AgentStart): Promise<string>;
  /** Whether the agent still exists and is not archived. */
  agentAlive(agentId: string): Promise<boolean>;
  /** CUSTOM(assistant-wake): the agent's activity, or null when it is gone or archived. */
  agentActivity(agentId: string): Promise<Card["activity"] | null>;
  /** CUSTOM(assistant-compact): the agent's activity and context use, or null when it is gone or archived. */
  agentContext(agentId: string): Promise<AgentContext | null>;
  /** Send a message and wait for that turn; resolves with the agent's last message. */
  runAgent(agentId: string, text: string): Promise<string>;
  /** Send a message to an agent without waiting for its turn. */
  sendAgent(agentId: string, text: string): Promise<void>;
  /** CUSTOM(assistant-wake): add to an agent's running turn instead of interrupting it. */
  steerAgent(agentId: string, text: string): Promise<void>;
  /** The agent's last reply, or null when there is none or it can't be read. */
  lastReply(agentId: string): Promise<string | null>;
  /** Ask from a fork of the agent's context; the question stays out of its history. */
  askAgent(agentId: string, question: string): Promise<string>;
  /** Whether the checkout has uncommitted changes. */
  gitDirty(directory: string): Promise<boolean>;
  /** CUSTOM(assistant-autonomy): the paths `git status --porcelain` lists, one `XY path` line each. */
  gitStatusLines(directory: string): Promise<string[]>;
  /** CUSTOM(orchestrator-in-place): the checkout's HEAD, the base an in-place task's diff uses. */
  gitHead(directory: string): Promise<string>;
  /**
   * Commit everything in the checkout with a generated message, as the app's Git menu does.
   * CUSTOM(orchestrator-in-place): with `paths`, commit only those (the daemon's commit-selection);
   * with `message`, use it instead of the generated one.
   */
  commit(directory: string, paths?: string[], message?: string): Promise<void>;
  /** Merge the checkout's branch into its base branch in the main checkout. */
  // CUSTOM(projects-assistant): optional target and strictness for the assistant's merge.
  mergeToBase(directory: string, options?: MergeOptions): Promise<void>;
  /** CUSTOM(projects-assistant): reads one agent's timeline, for the Projects Conversations page. */
  timeline(agentId: string): TimelineReader;
  safety(
    workspace: Workspace,
    policyBase?: string | null,
  ): Promise<string | null>;
  archive(
    id: string,
  ): Promise<{ archivedAt: string | null; error: string | null }>;
  /** CUSTOM(assistant-restart-pill): archive one agent. */
  archiveAgent(agentId: string): Promise<void>;
  /** CUSTOM(assistant-wake): reload this plugin; the daemon restarts it with fresh code. */
  reloadPlugin(): Promise<void>;
  /**
   * CUSTOM(night-tasks): every agent on the daemon that is working or waiting on a permission,
   * board or not; the night power-off waits for them.
   */
  busyAgents(): Promise<Array<{ id: string; workspaceId: string | null }>>;
  dispose(): void;
}
interface Page<T> {
  entries: T[];
  pageInfo: { nextCursor: string | null; hasMore: boolean };
}
export async function allPages<T>(
  read: (cursor?: string) => Promise<Page<T>>,
): Promise<T[]> {
  const result: T[] = [];
  const seen = new Set<string>();
  let cursor: string | undefined;
  do {
    const page = await read(cursor);
    result.push(...page.entries);
    if (!page.pageInfo.hasMore) return result;
    const next = page.pageInfo.nextCursor;
    if (!next || seen.has(next))
      throw new Error("Paseo directory pagination is incomplete");
    seen.add(next);
    cursor = next;
  } while (true);
}
// CUSTOM(board-turn-end): the plugin compiles against its installed, pinned @getpaseo/client,
// which predates this optional snapshot field; older daemons simply never send it.
function activity(
  agent: PaseoAgent & { awaitingBackgroundWork?: boolean },
): Card["activity"] {
  if (agent.archivedAt) return "idle";
  if (agent.pendingPermissions.length || agent.attentionReason === "permission")
    return "waiting";
  if (
    agent.status === "running" ||
    agent.status === "initializing" ||
    agent.activeTurn ||
    // CUSTOM(board-turn-end): the turn ended but background subagents will wake the agent.
    agent.awaitingBackgroundWork
  )
    return "running";
  if (
    agent.status === "error" ||
    agent.lastError ||
    agent.attentionReason === "error"
  )
    return "error";
  return agent.requiresAttention ? "attention" : "idle";
}
/** CUSTOM(unattended-automation): the agent is blocked on a permission prompt. */
function waitingPermission(agent: PaseoAgent): boolean {
  return (
    !agent.archivedAt &&
    (agent.pendingPermissions.length > 0 ||
      agent.attentionReason === "permission")
  );
}
/** CUSTOM(resource-pools): the agent is in a turn (not just waiting on background work). */
function turnActive(agent: PaseoAgent): boolean {
  return (
    agent.status === "running" ||
    agent.status === "initializing" ||
    Boolean(agent.activeTurn)
  );
}
const normalize = (workspace: PaseoWorkspace): Workspace => ({
  ...workspace,
  labels: workspace.labels ?? [],
});

export class PaseoHost implements Host {
  private subscriptions: Array<() => Promise<void>> = [];
  private disposed = false;
  private subscriptionsFailed = false;
  private workspaceUpdates = new Map<string, Workspace | null>();
  private agentUpdates = new Map<string, Agent | null>();
  private agentWorkspaces = new Map<string, string | undefined>();
  /** Provider children per parent, keyed by the parent activity Paseo last reported. */
  private childRecords = new Map<string, ChildRecord>();
  /** CUSTOM(project-icon-colors): the icon per project and revision, read once. */
  private projectIconCache = new Map<
    string,
    { revision: string; icon: ProjectIconData | null }
  >();
  /** The definition each board project resolved to, after matching symlinked roots. */
  private resolvedProjectIcons = new Map<
    string,
    { revision: string; icon: ProjectIconData | null }
  >();
  /** The accent per project, icon revision and view key, so its image is decoded once. */
  private projectAccentCache = new Map<
    string,
    { revision: string; viewKey: string; accent: ProjectAccent | undefined }
  >();
  /** A failing icon RPC waits a minute instead of running on every inventory pass. */
  private projectIconFailures = new Map<
    string,
    { revision: string; retryAt: number }
  >();
  /** Root path to its real path, so a symlink and its target match once. */
  private projectRealPaths = new Map<string, string>();
  constructor(
    private api: PaseoApi,
    private compat: PaseoCompat,
    readonly identity: Host["identity"],
    // CUSTOM(assistant-compact): `agentId` names the agent an `agent_update` was about.
    private changed: (workspaceId?: string, agentId?: string) => void,
  ) {}
  private own(subscription: Subscription): void {
    let initial = true;
    subscription.subscribe({
      snapshot: () => {
        if (initial) initial = false;
        else this.changed();
      },
      update: (message) => this.update(message),
      error: () => {
        this.subscriptionsFailed = true;
        this.changed();
      },
    });
    this.subscriptions.push(() => subscription.release());
  }
  private update(message: SessionOutboundMessage): void {
    if (message.type === "workspace_update") {
      const change = message.payload;
      const id = change.kind === "upsert" ? change.workspace.id : change.id;
      this.workspaceUpdates.set(
        id,
        change.kind === "upsert" ? normalize(change.workspace) : null,
      );
      this.changed(id);
    } else if (message.type === "agent_update") {
      const change = message.payload;
      if (change.kind === "upsert") {
        this.agentUpdates.set(change.agent.id, {
          ...change.agent,
          activity: activity(change.agent),
          waitingPermission: waitingPermission(change.agent),
          turnActive: turnActive(change.agent),
        });
        this.changed(change.agent.workspaceId, change.agent.id);
      } else {
        this.childRecords.delete(change.agentId);
        this.agentUpdates.set(change.agentId, null);
        const workspaceId = this.agentWorkspaces.get(change.agentId);
        this.agentWorkspaces.delete(change.agentId);
        this.changed(workspaceId);
      }
    } else if (message.type === "agent.provider_subagents.update") {
      const change = message.payload;
      const parentAgentId =
        change.kind === "upsert"
          ? change.subagent.parentAgentId
          : change.parentAgentId;
      // A child change does not have to touch the parent, so the cache cannot wait for
      // the parent's updatedAt to move.
      this.childRecords.delete(parentAgentId);
      this.changed(this.agentWorkspaces.get(parentAgentId));
    }
  }
  async inventory(tracked?: ReadonlySet<string>): Promise<Inventory> {
    if (this.disposed) throw new Error("Workboard stopped");
    this.workspaceUpdates.clear();
    this.agentUpdates.clear();
    if (this.subscriptionsFailed) {
      await Promise.allSettled(this.subscriptions.map((release) => release()));
      this.subscriptions = [];
      this.subscriptionsFailed = false;
    }
    if (!this.subscriptions.length) {
      try {
        // In 0.9.1 the subscription is filtered, not paged (session.ts handleFetch*).
        // A single unfiltered subscription covers updates beyond the first 200 rows.
        this.own(
          (
            await this.api.workspaces.list({
              page: { limit: 200 },
              subscribe: {},
            })
          ).subscription,
        );
        this.own(
          (
            await this.api.agents.list({
              filter: { includeArchived: true },
              page: { limit: 200 },
              subscribe: {},
            })
          ).subscription,
        );
        const events = this.api.observeEvents([
          "agent.provider_subagents.update",
        ]);
        this.own(events);
        // CUSTOM(project-icon-colors): an icon or name change in the app refreshes the board.
        const releaseProjects = this.api.projects.subscribe(() =>
          this.changed(),
        );
        this.subscriptions.push(async () => releaseProjects());
        await events.ready;
      } catch (error) {
        await Promise.allSettled(
          this.subscriptions.map((release) => release()),
        );
        this.subscriptions = [];
        throw error;
      }
    }
    const [workspaces, agents, projects] = await Promise.all([
      allPages((cursor) =>
        this.api.workspaces.list({ page: { limit: 200, cursor } }),
      ),
      allPages((cursor) =>
        this.api.agents.list({
          filter: { includeArchived: true },
          page: { limit: 200, cursor },
        }),
      ),
      this.api.projects.list(),
    ]);
    if (this.disposed) throw new Error("Workboard stopped");
    const workspaceMap = new Map(
      workspaces
        .filter((w) => !tracked || tracked.has(w.id))
        .map((w) => [w.id, normalize(w)]),
    );
    const agentMap = new Map<string, Agent>(
      agents.map(({ agent }) => [
        agent.id,
        {
          ...agent,
          activity: activity(agent),
          waitingPermission: waitingPermission(agent),
          turnActive: turnActive(agent),
        },
      ]),
    );
    for (const [id, value] of this.workspaceUpdates) {
      if (tracked && !tracked.has(id)) continue;
      if (!value) workspaceMap.delete(id);
      else if (
        (value.syncSeq ?? Infinity) >= (workspaceMap.get(id)?.syncSeq ?? 0)
      )
        workspaceMap.set(id, value);
    }
    for (const [id, value] of this.agentUpdates) {
      if (!value) agentMap.delete(id);
      else if (
        !agentMap.has(id) ||
        Date.parse(value.updatedAt) >= Date.parse(agentMap.get(id)!.updatedAt)
      )
        agentMap.set(id, value);
    }
    for (const agent of [...agentMap.values()]) {
      this.agentWorkspaces.set(agent.id, agent.workspaceId);
      if (!agent.workspaceId || !workspaceMap.has(agent.workspaceId)) continue;
      const record = await this.childRecord(agent);
      agent.childEnumeration = record.refused
        ? agent.archivedAt
          ? "refused"
          : "unavailable"
        : "complete";
      for (const child of record.children)
        agentMap.set(`${agent.id}/provider/${child.id}`, {
          id: `${agent.id}/provider/${child.id}`,
          workspaceId: agent.workspaceId,
          parentAgentId: agent.id,
          subagentId: child.id,
          title: child.title,
          updatedAt: child.updatedAt,
          lastUserMessageAt: null,
          activity:
            child.status === "running"
              ? "running"
              : child.status === "failed"
                ? "error"
                : "idle",
        });
    }
    const viewKeys = projectViewKeys(projects.projects, this.identity.serverId);
    const icons = new Map<
      string,
      { revision: string; icon: ProjectIconData | null } | undefined
    >();
    const realPaths = new Map<string, string>();
    await Promise.all(
      projects.projects.map(async (project) => {
        const [icon, realPath] = await Promise.all([
          this.projectIcon(project),
          this.projectRealPath(project.projectRootPath),
        ]);
        icons.set(project.projectId, icon);
        realPaths.set(project.projectId, realPath);
      }),
    );
    // CUSTOM(project-icon-colors): a symlink and its target are the same project. Both board
    // entries take the icon from the best definition on that real path.
    const definitions = resolveProjectDefinitions(
      projects.projects.map((project) => ({
        projectId: project.projectId,
        realPath: realPaths.get(project.projectId) ?? project.projectRootPath,
        hasIcon: icons.get(project.projectId)?.icon != null,
        customIcon: Boolean(project.projectCustomIconRevision),
      })),
    );
    const projectEntries = projects.projects.map((project) => {
      const viewKey = viewKeys.get(project.projectId);
      const sourceId = definitions.get(project.projectId) ?? project.projectId;
      const source = icons.get(sourceId);
      if (source) this.resolvedProjectIcons.set(project.projectId, source);
      else this.resolvedProjectIcons.delete(project.projectId);
      const revision = source?.revision ?? "unreadable";
      const key = viewKey ?? "";
      const cached = this.projectAccentCache.get(project.projectId);
      let accent: ProjectAccent | undefined;
      if (cached && cached.revision === revision && cached.viewKey === key) {
        accent = cached.accent;
      } else {
        const image =
          source === undefined
            ? undefined
            : source.icon
              ? dominantColorFromIcon(
                  Buffer.from(source.icon.data, "base64"),
                  source.icon.mimeType,
                )
              : null;
        accent =
          image === undefined
            ? undefined
            : resolveProjectAccent({
                id: project.projectId,
                viewKey,
                image,
              });
        this.projectAccentCache.set(project.projectId, {
          revision,
          viewKey: key,
          accent,
        });
      }
      return {
        id: project.projectId,
        name: project.projectDisplayName,
        directory: project.projectRootPath,
        isGit: project.projectKind === "git",
        accent,
        // The app's letter box keeps one fill in both themes, whatever the accent does.
        letterFill: viewKey ? identityAccent(viewKey).light : undefined,
        iconRevision: source?.revision,
      };
    });
    return {
      workspaces: [...workspaceMap.values()],
      agents: [...agentMap.values()].filter(
        (agent) =>
          !tracked || (!!agent.workspaceId && tracked.has(agent.workspaceId)),
      ),
      projects: projectEntries,
    };
  }
  /**
   * CUSTOM(project-icon-colors): the icons the board resolved, for the client to draw. Kept out
   * of the snapshot so its 1.5 s poll never carries the images.
   */
  projectIcons(): {
    projects: { id: string; revision: string; icon: ProjectIconData | null }[];
  } {
    return {
      projects: [...this.resolvedProjectIcons].map(([id, record]) => ({
        id,
        revision: record.revision,
        icon:
          record.icon?.mimeType === "image/svg+xml"
            ? {
                ...record.icon,
                svg: Buffer.from(record.icon.data, "base64").toString("utf8"),
              }
            : record.icon,
      })),
    };
  }
  /**
   * CUSTOM(project-icon-colors): the icon the app shows for the project. Keyed by the daemon's
   * icon revision, so an unchanged icon costs no request.
   */
  private async projectIcon(project: {
    projectId: string;
    projectIconRevision?: string;
  }): Promise<{ revision: string; icon: ProjectIconData | null } | undefined> {
    const revision = project.projectIconRevision ?? "";
    const cached = this.projectIconCache.get(project.projectId);
    if (cached && cached.revision === revision) return cached;
    const failure = this.projectIconFailures.get(project.projectId);
    if (
      failure &&
      failure.revision === revision &&
      Date.now() < failure.retryAt
    )
      return undefined;
    let icon: ProjectIconData | null;
    try {
      icon = await this.compat.projectIcon(project.projectId);
    } catch {
      // An unreadable icon leaves the client on the stable palette.
      this.projectIconFailures.set(project.projectId, {
        revision,
        retryAt: Date.now() + 60_000,
      });
      return undefined;
    }
    this.projectIconFailures.delete(project.projectId);
    const record = { revision, icon };
    this.projectIconCache.set(project.projectId, record);
    return record;
  }
  /** A root path with symlinks resolved, cached: two registered roots can be one project. */
  private async projectRealPath(rootPath: string): Promise<string> {
    const cached = this.projectRealPaths.get(rootPath);
    if (cached) return cached;
    let real: string;
    try {
      real = await realpath(rootPath);
    } catch {
      real = resolve(rootPath);
    }
    this.projectRealPaths.set(rootPath, real);
    return real;
  }
  /**
   * Provider children are cached per parent activity. Re-listing them costs the daemon one
   * request per agent on every pass, and an archived parent cannot be re-listed at all, so
   * the children observed while it was live are kept instead of its chat going unknown.
   */
  private async childRecord(agent: Agent): Promise<ChildRecord> {
    const cached = this.childRecords.get(agent.id);
    if (cached && cached.parentUpdatedAt === agent.updatedAt) return cached;
    let record: ChildRecord;
    if (agent.archivedAt) {
      record = {
        parentUpdatedAt: agent.updatedAt,
        seenWhileLive: false,
        children: cached?.children ?? [],
        refused: true,
      };
    } else {
      try {
        record = {
          parentUpdatedAt: agent.updatedAt,
          seenWhileLive: true,
          children: await this.compat.subagents(agent.id),
          refused: false,
        };
      } catch {
        record = {
          parentUpdatedAt: agent.updatedAt,
          seenWhileLive: false,
          children: cached?.children ?? [],
          refused: true,
        };
      }
    }
    this.childRecords.set(agent.id, record);
    return record;
  }
  async workspace(id: string): Promise<Workspace | null> {
    const value = await this.api.workspaces.ref(id).refresh();
    return value ? normalize(value) : null;
  }
  /**
   * Read one agent's conversation evidence. `archivedTimeline` is opt-in because Paseo
   * re-projects an archived agent's whole history on every read (7.2-19.3s for pi), which
   * must not sit in the periodic refresh path; only the archive recheck asks for it.
   */
  async conversation(
    agent: Agent,
    now: number,
    options: { archivedTimeline?: boolean } = {},
  ): Promise<ConversationEvidence> {
    const isChild = Boolean(agent.parentAgentId && agent.subagentId);
    const parse = (value: string | null | undefined): number | null => {
      if (!value) return null;
      const time = Date.parse(value);
      return Number.isFinite(time) ? time : null;
    };
    // A recorded user message is a lower bound of the last message. A provider child's
    // descriptor timestamp is a hydration stamp, so only its parent bounds that window.
    const recordedLower = parse(agent.lastUserMessageAt);
    const recordedUpper = isChild ? null : parse(agent.updatedAt);
    const evidenceFor = (
      lower: number | null,
      reason: ConversationReason | null,
    ): ConversationEvidence => {
      // The gate is a max of upper bounds, so folding a lower bound in can only delay it.
      const gate = (value: number | null) => {
        if (value === null)
          return { gateAt: null, gate: "unknown" as ConversationGate };
        const bound = lower === null ? value : Math.max(value, lower);
        return {
          gateAt: new Date(bound).toISOString(),
          gate: "upper-bound" as ConversationGate,
        };
      };
      if (lower !== null)
        return {
          displayAt: new Date(lower).toISOString(),
          display: "lower-bound",
          ...gate(recordedUpper),
          reason,
        };
      if (recordedUpper !== null)
        return {
          displayAt: new Date(recordedUpper).toISOString(),
          display: "upper-bound",
          ...gate(recordedUpper),
          reason,
        };
      return {
        displayAt: null,
        display: "unknown",
        gateAt: null,
        gate: "unknown",
        reason,
      };
    };
    if (agent.archivedAt && !options.archivedTimeline)
      return evidenceFor(recordedLower, null);
    let window: ConversationWindow;
    try {
      const read = isChild
        ? this.compat.subagentTimeline(agent.parentAgentId!, agent.subagentId!)
        : (timeline: Parameters<TimelineReader>[0]) =>
            this.api.agents.ref(agent.id).timeline.refetch(timeline);
      window = await readConversationTime(read, {
        now,
        observedUpdatedAt: agent.updatedAt,
        observedUserMessageAt: agent.lastUserMessageAt ?? undefined,
      });
    } catch {
      return evidenceFor(recordedLower, "timeline-unreadable");
    }
    const admitted = parse(window.latest);
    const lower =
      admitted === null
        ? recordedLower
        : recordedLower === null
          ? admitted
          : Math.max(admitted, recordedLower);
    // An exact time needs every message row, no re-projected batch, and a timeline that
    // already contains the recorded user message; otherwise the value is only a bound.
    if (
      window.messages > 0 &&
      window.replayStamped === 0 &&
      !window.reproduced &&
      admitted !== null &&
      (recordedLower === null || admitted >= recordedLower)
    )
      return {
        displayAt: new Date(admitted).toISOString(),
        display: "exact",
        gateAt: new Date(admitted).toISOString(),
        gate: "exact",
        reason: null,
      };
    if (
      window.messages === 0 &&
      window.replayStamped === 0 &&
      !window.truncated &&
      recordedLower === null
    )
      return {
        displayAt: null,
        display: "none",
        gateAt: null,
        gate: "unknown",
        reason: null,
      };
    return evidenceFor(
      lower,
      window.truncated
        ? "truncated-window"
        : recordedLower !== null &&
            admitted !== null &&
            recordedLower > admitted
          ? "timeline-unreadable"
          : "replay-timestamp",
    );
  }
  setLabel(id: string, name: string, color: string, assigned: boolean) {
    return this.compat.setLabel(id, name, color, assigned);
  }
  setPinned(id: string, pinned: boolean) {
    return this.compat.setPinned(id, pinned);
  }
  async create(
    source: Extract<StartInput["target"], { kind: "new" }>["source"],
    title: string,
    key: string,
    baseBranch?: string,
  ) {
    // CUSTOM(worktree-base): `refName` makes the daemon branch off it and store it as the
    // worktree's base, instead of the repository's default branch.
    const wire =
      source.kind === "worktree" && baseBranch
        ? { ...source, refName: baseBranch }
        : source;
    return (
      await this.api.workspaces.create({
        source: wire,
        title,
        idempotencyKey: key,
      })
    ).id;
  }
  // CUSTOM(worktree-base)
  async currentBranch(directory: string): Promise<string | null> {
    try {
      const { stdout } = await execute(
        "git",
        ["-C", directory, "symbolic-ref", "--quiet", "--short", "HEAD"],
        {
          timeout: 15000,
          env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
        },
      );
      return stdout.trim() || null;
    } catch {
      return null;
    }
  }
  async startAgent(workspaceId: string, start: AgentStart): Promise<string> {
    const agent = await this.api.workspaces.ref(workspaceId).agents.create({
      config: {
        provider: start.provider,
        ...(start.modeId ? { modeId: start.modeId } : {}),
        ...(start.thinkingOptionId
          ? { thinkingOptionId: start.thinkingOptionId }
          : {}),
        ...profileConfig(start), // CUSTOM(agent-profiles)
      },
      title: start.title,
      prompt: start.prompt,
      ...(start.env ? { env: { ...start.env } } : {}), // CUSTOM(factory)
      ...(start.labels ? { labels: { ...start.labels } } : {}), // CUSTOM(hidden-board-agents)
      // CUSTOM(unattended-automation): the pinned @getpaseo/client predates the field; the
      // daemon accepts it and resolves the provider's full-access mode.
      ...(start.unattended !== undefined
        ? ({ unattended: start.unattended } as Record<string, boolean>)
        : {}),
    });
    return agent.id;
  }
  async startAgentIn(cwd: string, start: AgentStart): Promise<string> {
    const agent = await this.api.agents.create({
      cwd,
      config: {
        provider: start.provider,
        ...(start.modeId ? { modeId: start.modeId } : {}),
        ...(start.thinkingOptionId
          ? { thinkingOptionId: start.thinkingOptionId }
          : {}),
        ...profileConfig(start), // CUSTOM(agent-profiles)
      },
      title: start.title,
      prompt: start.prompt,
      ...(start.env ? { env: { ...start.env } } : {}), // CUSTOM(factory)
      ...(start.labels ? { labels: start.labels } : {}), // CUSTOM(projects-assistant)
      // CUSTOM(unattended-automation)
      ...(start.unattended !== undefined
        ? ({ unattended: start.unattended } as Record<string, boolean>)
        : {}),
    });
    return agent.id;
  }
  // CUSTOM(night-tasks)
  async busyAgents(): Promise<
    Array<{ id: string; workspaceId: string | null }>
  > {
    const agents = await allPages((cursor) =>
      this.api.agents.list({ page: { limit: 200, cursor } }),
    );
    return agents
      .map(({ agent }) => agent)
      .filter((agent) => {
        const state = activity(agent);
        return state === "running" || state === "waiting";
      })
      .map((agent) => ({
        id: agent.id,
        workspaceId: agent.workspaceId ?? null,
      }));
  }
  async agentAlive(agentId: string): Promise<boolean> {
    try {
      const result = await this.api.agents.ref(agentId).refresh();
      return !!result && !result.agent.archivedAt;
    } catch {
      return false;
    }
  }
  // CUSTOM(assistant-restart-pill)
  async archiveAgent(agentId: string): Promise<void> {
    await this.api.agents.ref(agentId).archive();
  }
  // CUSTOM(assistant-wake): the daemon stops this plugin process to reload it, so the reply
  // never arrives; the reload itself is what matters, and its timeout is success.
  async reloadPlugin(): Promise<void> {
    try {
      await this.compat.request(
        "plugin.reload.request",
        { pluginId: PLUGIN_ID },
        "plugin.reload.response",
        5000,
      );
    } catch (error) {
      if (
        !(error instanceof Error) ||
        !error.message.includes("Paseo request timed out")
      )
        throw error;
    }
  }
  async agentActivity(agentId: string): Promise<Card["activity"] | null> {
    try {
      const result = await this.api.agents.ref(agentId).refresh();
      return result && !result.agent.archivedAt ? activity(result.agent) : null;
    } catch {
      return null;
    }
  }
  // CUSTOM(assistant-compact)
  async agentContext(agentId: string): Promise<AgentContext | null> {
    try {
      const result = await this.api.agents.ref(agentId).refresh();
      if (!result || result.agent.archivedAt) return null;
      // The pinned client types may predate the steer queue; the daemon sends it when it has one.
      const agent = result.agent as PaseoAgent & {
        pendingSteerMessageIds?: string[];
      };
      const used = agent.lastUsage?.contextWindowUsedTokens;
      return {
        activity: activity(agent),
        usedTokens: typeof used === "number" ? used : null,
        lastUserMessageAt: agent.lastUserMessageAt ?? null,
        queued: (agent.pendingSteerMessageIds?.length ?? 0) > 0,
      };
    } catch {
      return null;
    }
  }
  async runAgent(agentId: string, text: string): Promise<string> {
    // A ticket can take a while; the turn may also stop for a permission.
    const result = await this.api.agents
      .ref(agentId)
      .run(text, { timeoutMs: 30 * 60_000 });
    if (result.status !== "idle")
      throw new Error(result.error ?? `The agent stopped: ${result.status}`);
    if (!result.lastMessage) throw new Error("The agent wrote no ticket");
    return result.lastMessage;
  }
  async sendAgent(agentId: string, text: string): Promise<void> {
    await this.api.agents.ref(agentId).send(text);
  }
  // CUSTOM(assistant-wake): the pinned client types predate `activeTurnBehavior`; the daemon's
  // client sends it, and without it a send with no source agent interrupts the running turn.
  async steerAgent(agentId: string, text: string): Promise<void> {
    const handle = this.api.agents.ref(agentId) as unknown as {
      send(
        text: string,
        options?: { activeTurnBehavior?: "steer" | "interrupt" },
      ): Promise<void>;
    };
    await handle.send(text, { activeTurnBehavior: "steer" });
  }
  async lastReply(agentId: string): Promise<string | null> {
    try {
      const page = await this.api.agents
        .ref(agentId)
        .timeline.refetch({ direction: "tail", limit: 200 });
      // Claude streams a reply as several contiguous assistant rows.
      const chunks: string[] = [];
      for (let i = page.entries.length - 1; i >= 0; i--) {
        const item = page.entries[i].item as { type: string; text?: string };
        if (item.type !== "assistant_message") {
          if (chunks.length) break;
          continue;
        }
        chunks.push(item.text ?? "");
      }
      const reply = chunks.reverse().join("").trim();
      return reply || null;
    } catch {
      return null;
    }
  }
  async askAgent(agentId: string, question: string): Promise<string> {
    // Our Paseo build has it (CUSTOM(btw)); the published client types don't.
    const handle = this.api.agents.ref(agentId) as unknown as {
      askSideQuestion?(
        question: string,
      ): Promise<{ answer: string | null; error: string | null }>;
    };
    if (!handle.askSideQuestion)
      throw new Error("This Paseo cannot ask an agent side questions");
    const result = await handle.askSideQuestion(question);
    if (result.error) throw new Error(result.error);
    if (!result.answer) throw new Error("The agent gave no answer");
    return result.answer;
  }
  async gitDirty(directory: string): Promise<boolean> {
    return (await this.gitStatusLines(directory)).length > 0;
  }
  // CUSTOM(assistant-autonomy)
  async gitStatusLines(directory: string): Promise<string[]> {
    const { stdout } = await execute(
      "git",
      ["-C", directory, "status", "--porcelain"],
      {
        timeout: 15000,
        maxBuffer: 8 * 1024 * 1024,
        env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
      },
    );
    return stdout.split("\n").filter((line) => line.trim().length > 0);
  }
  // CUSTOM(orchestrator-in-place)
  async gitHead(directory: string): Promise<string> {
    const { stdout } = await execute(
      "git",
      ["-C", directory, "rev-parse", "HEAD"],
      {
        timeout: 15000,
        env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
      },
    );
    return stdout.trim();
  }
  async commit(
    directory: string,
    paths?: string[],
    message?: string,
  ): Promise<void> {
    await this.checkout("checkout_commit", {
      cwd: directory,
      addAll: true,
      ...(message ? { message } : {}),
      // CUSTOM(orchestrator-in-place): needs `features.checkoutCommitPaths` (commit-selection);
      // this plugin runs only on the custom daemon, which has it.
      ...(paths ? { paths } : {}),
    });
  }
  // CUSTOM(projects-assistant): options default to the old behavior.
  async mergeToBase(
    directory: string,
    options: MergeOptions = {},
  ): Promise<void> {
    await this.checkout("checkout_merge", {
      cwd: directory,
      strategy: options.strategy ?? "merge",
      ...(options.baseRef ? { baseRef: options.baseRef } : {}),
      ...(options.requireCleanTarget ? { requireCleanTarget: true } : {}),
    });
  }
  // CUSTOM(projects-assistant)
  timeline(agentId: string): TimelineReader {
    return (options) => this.api.agents.ref(agentId).timeline.refetch(options);
  }
  private async checkout(name: string, fields: Record<string, unknown>) {
    const result = z
      .object({
        success: z.boolean(),
        error: z.object({ message: z.string() }).nullable(),
      })
      .parse(
        await this.compat.request(
          `${name}_request`,
          fields,
          `${name}_response`,
          // Commit messages are generated by an agent; a merge may check out a large tree.
          180_000,
        ),
      );
    if (!result.success)
      throw new Error(result.error?.message ?? "The git action failed");
  }
  async safety(
    workspace: Workspace,
    policyBase?: string | null,
  ): Promise<string | null> {
    if (workspace.scripts.some((script) => script.lifecycle === "running"))
      return "script-running";
    if (
      (await this.api.terminals.list({ workspaceId: workspace.id })).entries
        .length
    )
      return "terminal-open";
    if (
      workspace.workspaceKind === "worktree" &&
      workspace.gitRuntime?.isPaseoOwnedWorktree !== true
    )
      return "git-unknown";
    return checkGitSafety(
      workspace.workspaceDirectory,
      workspace.projectKind === "git",
      policyBase,
    );
  }
  archive(id: string) {
    return this.api.workspaces.archive(id);
  }
  dispose() {
    this.disposed = true;
    void Promise.allSettled(this.subscriptions.map((release) => release()));
    this.subscriptions = [];
  }
}
