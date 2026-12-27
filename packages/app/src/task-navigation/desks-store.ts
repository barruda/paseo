// CUSTOM(desks): presentation references only; workspace/session ownership stays on the daemon.
// A Desk is a workspace-style split layout plus the workspace each of its tabs belongs to, so the
// standard SplitContainer renders it and every layout rule is shared with workspaces.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { z } from "zod";
import type { JsonValue } from "@getpaseo/protocol/agent-types";
import type { WorkspaceTab, WorkspaceTabTarget } from "@/workspace-tabs/model";
import { workspaceTabTargetsEqual } from "@/workspace-tabs/identity";
import { deskPreviewTabsEnabled } from "./preview-tabs";
import {
  WorkspaceLayoutStorageSchema,
  WorkspaceTabTargetStorageSchema,
} from "@/stores/workspace-layout-storage";
import {
  closeTabInLayout,
  collectAllPanes,
  collectAllTabs,
  createDefaultLayout,
  createTabInLayout,
  DEFAULT_PANE_ID,
  FOCUSED_PANE_PLACEMENT,
  findPaneById,
  findPaneContainingTab,
  focusPaneInLayout,
  focusTabInLayout,
  moveTabToPaneInLayout,
  normalizeLayout,
  reorderPaneTabsInLayout,
  replaceTabTargetInLayout,
  resizeSplitInLayout,
  selectTabInPaneInLayout,
  setTabStateInLayout,
  splitPaneEmptyInLayout,
  splitPaneInLayout,
  type WorkspaceLayout,
  type WorkspaceTabPlacement,
} from "@/stores/workspace-layout-actions";
import { defaultWorkspaceLayoutIds } from "@/stores/workspace-layout-ids";
import { isNative } from "@/constants/platform";
import { createValidatedPersistStorage } from "@/storage/validated-persist-storage";
import {
  toggleBottomPanelInLayout,
  type BottomPanelToggleResult,
} from "@/workspace-tabs/bottom-panel";

export interface DeskTabOwner {
  serverId: string;
  workspaceId: string;
}
export interface DeskTab extends DeskTabOwner {
  id: string;
  target: WorkspaceTabTarget;
  state?: JsonValue;
}
export type DeskTabInput = Omit<DeskTab, "id">;
export interface Desk {
  id: string;
  name: string;
  layout: WorkspaceLayout;
  /** Tabs without an owner (a fresh new-tab launcher) use the screen's current scope. */
  owners: Record<string, DeskTabOwner>;
  previewTabId: string | null;
  /** CUSTOM(desk-explorer): tabs that show their workspace's Explorer beside them. */
  explorerTabIds?: string[];
  /**
   * CUSTOM(desk-context-tab): the last focused agent or draft tab. The Explorer and the header's
   * project and Git actions follow it, so focusing a terminal or browser keeps the agent's project.
   */
  agentTabId?: string;
}
export type DeskTabPatch = Partial<Pick<DeskTab, "target" | "state" | "serverId" | "workspaceId">>;
export type DeskSplitPosition = "left" | "right" | "top" | "bottom";
export type TaskSort = "attention" | "activity" | "opened" | "title";
interface DesksState {
  desks: Desk[];
  activeDeskId: string;
  initialized: boolean;
  projectKeys: string[] | null;
  sort: TaskSort;
  openedAt: Record<string, number>;
  initialize(tab?: DeskTabInput): void;
  createDesk(name: string): void;
  renameDesk(id: string, name: string): void;
  /** Drops a Desk; its tabs are only references, so the agents and workspaces stay. Keeps one Desk. */
  deleteDesk(id: string): void;
  selectDesk(id: string): void;
  /**
   * CUSTOM(assistant-desk): shows the Projects Assistant chat in its own Desk, created when
   * missing, reusing the tab the chat already has there; selects that Desk.
   */
  showAssistantChat(input: {
    tab: DeskTabInput;
    isChatTab: (tab: DeskTab) => boolean;
    /** CUSTOM(assistant-desk-newest): false updates the Desk only; no select, no create. */
    select?: boolean;
  }): void;
  /** CUSTOM(assistant-desk): selects the assistant Desk, creating it when missing. */
  selectAssistantDesk(): void;
  /** Unpinned opens replace the Desk's preview tab; pinned opens keep their tab. */
  openTab(tab: DeskTabInput, pin?: boolean, placement?: WorkspaceTabPlacement): void;
  /** CUSTOM(link-context-tab): opens a kept tab and leaves the focus on the tab you were in. */
  openTabInBackground(tab: DeskTabInput): void;
  selectTab(id: string): void;
  closeTab(id: string): void;
  /**
   * CUSTOM(desk-dead-terminals): closes, in every Desk, the workspace's terminal tabs whose
   * terminal the daemon no longer runs (the shell exited, or the daemon restarted on boot).
   */
  closeDeadTerminalTabs(owner: DeskTabOwner, liveTerminalIds: ReadonlySet<string>): void;
  /**
   * CUSTOM(desk-archive-close): closes, in every Desk, the tabs of agents archived while the app
   * was watching. Like closeTab, but never archives anything.
   */
  closeAgentTabs(input: { serverId: string; agentIds: ReadonlySet<string> }): void;
  /**
   * CUSTOM(agent-successor): in every Desk, the tabs of agent `from` show agent `to` instead; a
   * Desk that already shows `to` just closes them.
   */
  followAgentTabs(input: {
    serverId: string;
    from: string;
    to: string;
    toWorkspaceId: string | null;
    /** CUSTOM(assistant-desk-newest): Desks left alone (the assistant Desk while in view). */
    exceptDeskIds?: readonly string[];
  }): void;
  /** Moves a tab of the active Desk into another Desk as a kept tab, leaving that Desk unselected. */
  moveTabToDesk(id: string, deskId: string): void;
  keepPreview(): void;
  /** serverId with workspaceId gives an unowned tab (a new-tab launcher) its workspace. */
  updateTab(id: string, patch: DeskTabPatch): void;
  createNewTab(owner: DeskTabOwner | null, paneId?: string): void;
  splitPane(input: { tabId: string; targetPaneId: string; position: DeskSplitPosition }): void;
  splitPaneEmpty(
    input: { targetPaneId: string; position: DeskSplitPosition },
    owner: DeskTabOwner | null,
  ): void;
  moveTabToPane(tabId: string, toPaneId: string): void;
  focusPane(paneId: string): void;
  selectTabInPane(paneId: string, tabId: string): void;
  resizeSplit(groupId: string, sizes: number[]): void;
  reorderTabsInPane(paneId: string, tabIds: string[]): void;
  setTabExplorerOpen(tabId: string, open: boolean): void;
  /**
   * CUSTOM(desk-bottom-panel): the workspace bottom panel, as a pane of the Desk layout. A new
   * panel's launcher tab belongs to `owner`.
   */
  toggleBottomPanel(owner: DeskTabOwner): BottomPanelToggleResult | null;
  setProjects(keys: string[] | null): void;
  setSort(sort: TaskSort): void;
}

const MAX_TREE_DEPTH = 5;
const ownerSchema = z.object({ serverId: z.string(), workspaceId: z.string() });
const deskSchema = z.object({
  id: z.string(),
  name: z.string(),
  layout: WorkspaceLayoutStorageSchema,
  owners: z.record(z.string(), ownerSchema),
  previewTabId: z.string().nullable(),
  explorerTabIds: z.array(z.string()).optional(),
  agentTabId: z.string().optional(),
});
// COMPAT(desk-layouts): Desks before split panes kept a flat tab list; migrated on load.
const legacyTabSchema = z.object({
  id: z.string(),
  serverId: z.string(),
  workspaceId: z.string(),
  target: WorkspaceTabTargetStorageSchema,
  state: z.json().optional(),
});
const legacyDeskSchema = z.object({
  id: z.string(),
  name: z.string(),
  tabs: z.array(legacyTabSchema),
  preview: legacyTabSchema.nullable(),
  activeTabId: z.string().nullable(),
});
type LegacyDesk = z.infer<typeof legacyDeskSchema>;
const schema = z.object({
  desks: z.array(z.union([deskSchema, legacyDeskSchema])).min(1),
  activeDeskId: z.string(),
  initialized: z.boolean(),
  projectKeys: z.array(z.string()).nullable(),
  sort: z.enum(["attention", "activity", "opened", "title"]),
  openedAt: z.record(z.string(), z.number()),
});
type PersistedDesks = z.infer<typeof schema>;

const newId = () => `desk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
const createNodeId = defaultWorkspaceLayoutIds.createNodeId;
function createDesk(id: string, name: string): Desk {
  return { id, name, layout: createDefaultLayout(), owners: {}, previewTabId: null };
}
/** CUSTOM(assistant-desk): the Desk that holds the Projects Assistant chat. */
export const ASSISTANT_DESK_ID = "projects-assistant";
const ASSISTANT_DESK_NAME = "Project Manager";

/**
 * CUSTOM(assistant-desk): pure layout rule of showAssistantChat. The tab of the same chat is
 * focused; else an older chat tab is retargeted in place; else the chat opens as a kept tab.
 * Only one chat tab remains.
 */
export function showAssistantChatInDesk(
  desk: Desk,
  input: { tab: DeskTabInput; isChatTab: (tab: DeskTab) => boolean },
): Desk {
  const chatTabs = deskTabs(desk).filter(input.isChatTab);
  const same = deskTabs(desk).find((tab) => sameDeskTarget(tab, input.tab));
  const keep = same ?? chatTabs[0];
  if (!keep)
    return openInDesk({ ...desk, previewTabId: null }, input.tab, true, FOCUSED_PANE_PLACEMENT);
  let next = desk;
  let keepId = keep.id;
  if (!same) {
    next = updateDeskTab(next, keep.id, {
      serverId: input.tab.serverId,
      workspaceId: input.tab.workspaceId,
      target: input.tab.target,
    });
    keepId = deskTabs(next).find((tab) => sameDeskTarget(tab, input.tab))?.id ?? keep.id;
  }
  for (const tab of chatTabs) {
    if (tab.id === keep.id || tab.id === keepId) continue;
    next = withLayout(
      next,
      closeTabInLayout({ layout: next.layout, tabId: tab.id, explorerSidebarPaneId: null }),
    );
  }
  return withLayout(next, focusTabInLayout({ layout: next.layout, tabId: keepId }));
}

export const initialDesks = (): Desk[] => [createDesk("primary", "Primary tasks")];

function migrateLegacyDesk(persisted: LegacyDesk | Desk): Desk {
  // CUSTOM(project-manager-rename): rename the assistant Desk saved under its old default name.
  const desk =
    persisted.id === ASSISTANT_DESK_ID && persisted.name === "Projects Assistant"
      ? { ...persisted, name: ASSISTANT_DESK_NAME }
      : persisted;
  if ("layout" in desk) return { ...desk, layout: normalizeLayout(desk.layout) };
  const tabs = [...(desk.preview ? [desk.preview] : []), ...desk.tabs];
  if (tabs.length === 0) return createDesk(desk.id, desk.name);
  const createdAt = Date.now();
  const layoutTabs: WorkspaceTab[] = tabs.map((tab) => ({
    tabId: tab.id,
    target: tab.target,
    createdAt,
    ...(tab.state !== undefined ? { state: tab.state } : {}),
  }));
  const tabIds = layoutTabs.map((tab) => tab.tabId);
  const focusedTabId =
    desk.activeTabId && tabIds.includes(desk.activeTabId) ? desk.activeTabId : tabIds[0]!;
  return {
    id: desk.id,
    name: desk.name,
    layout: normalizeLayout({
      root: {
        kind: "pane",
        pane: { id: DEFAULT_PANE_ID, tabIds, focusedTabId, tabs: layoutTabs },
      },
      focusedPaneId: DEFAULT_PANE_ID,
    }),
    owners: Object.fromEntries(
      tabs.map((tab) => [tab.id, { serverId: tab.serverId, workspaceId: tab.workspaceId }]),
    ),
    previewTabId: desk.preview?.id ?? null,
  };
}

export function sameDeskTarget(a: DeskTabInput, b: DeskTabInput) {
  return (
    a.serverId === b.serverId &&
    a.workspaceId === b.workspaceId &&
    workspaceTabTargetsEqual(a.target, b.target)
  );
}

const tabsByDesk = new WeakMap<Desk, DeskTab[]>();
/** The Desk's owned tabs in layout order; cached per Desk value so selectors stay stable. */
export function deskTabs(desk: Desk): DeskTab[] {
  const cached = tabsByDesk.get(desk);
  if (cached) return cached;
  const tabs = collectAllTabs(desk.layout.root).flatMap((tab) => {
    const owner = desk.owners[tab.tabId];
    if (!owner) return [];
    return [
      {
        id: tab.tabId,
        serverId: owner.serverId,
        workspaceId: owner.workspaceId,
        target: tab.target,
        ...(tab.state !== undefined ? { state: tab.state } : {}),
      },
    ];
  });
  tabsByDesk.set(desk, tabs);
  return tabs;
}
export function activeDesk(state: Pick<DesksState, "desks" | "activeDeskId">): Desk {
  return state.desks.find((desk) => desk.id === state.activeDeskId) ?? state.desks[0]!;
}
/** The focused pane's selected tab. */
export function activeDeskTab(state: Pick<DesksState, "desks" | "activeDeskId">): DeskTab | null {
  const desk = activeDesk(state);
  const tabId = findPaneById(desk.layout.root, desk.layout.focusedPaneId)?.focusedTabId;
  return tabId ? (deskTabs(desk).find((tab) => tab.id === tabId) ?? null) : null;
}

const isAgentTabKind = (kind: WorkspaceTabTarget["kind"] | undefined) =>
  kind === "agent" || kind === "draft";

/**
 * CUSTOM(desk-context-tab): the tab whose project the Explorer and header show: the last focused
 * agent or draft tab, else an agent tab shown in any pane, else the focused tab.
 */
export function deskContextTab(state: Pick<DesksState, "desks" | "activeDeskId">): DeskTab | null {
  const desk = activeDesk(state);
  const tabs = deskTabs(desk);
  const remembered = desk.agentTabId ? tabs.find((tab) => tab.id === desk.agentTabId) : undefined;
  if (remembered) return remembered;
  const shown = new Set(collectAllPanes(desk.layout.root).map((pane) => pane.focusedTabId));
  return (
    tabs.find((tab) => shown.has(tab.id) && isAgentTabKind(tab.target.kind)) ?? activeDeskTab(state)
  );
}

// Keeping the owners object stable spares every tab chip and panel a re-render on focus changes.
function sameOwners(a: Record<string, DeskTabOwner>, b: Record<string, DeskTabOwner>): boolean {
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((key) => a[key] === b[key]);
}

/** Applies a layout change, keeping owners and the preview in step with the tabs that remain. */
function withLayout(
  desk: Desk,
  layout: WorkspaceLayout | null,
  owners: Record<string, DeskTabOwner> = desk.owners,
  fallback: DeskTabOwner | null = null,
): Desk {
  if (!layout) return desk;
  const nextOwners: Record<string, DeskTabOwner> = {};
  const tabIds = new Set<string>();
  const agentTabIds = new Set<string>();
  for (const tab of collectAllTabs(layout.root)) {
    tabIds.add(tab.tabId);
    if (isAgentTabKind(tab.target.kind)) agentTabIds.add(tab.tabId);
    const owner = owners[tab.tabId] ?? fallback;
    if (owner) nextOwners[tab.tabId] = owner;
  }
  const focusedTabId = findPaneById(layout.root, layout.focusedPaneId)?.focusedTabId;
  let agentTabId =
    desk.agentTabId && agentTabIds.has(desk.agentTabId) ? desk.agentTabId : undefined;
  if (focusedTabId && agentTabIds.has(focusedTabId)) agentTabId = focusedTabId;
  const previewTabId =
    desk.previewTabId && findPaneContainingTab(layout.root, desk.previewTabId)
      ? desk.previewTabId
      : null;
  const explorerTabIds = desk.explorerTabIds?.filter((tabId) => tabIds.has(tabId));
  return {
    ...desk,
    layout,
    owners: sameOwners(desk.owners, nextOwners) ? desk.owners : nextOwners,
    previewTabId,
    explorerTabIds:
      explorerTabIds?.length === desk.explorerTabIds?.length ? desk.explorerTabIds : explorerTabIds,
    agentTabId,
  };
}

/** A retargeted tab can get a new id; its Explorer and agent-tab memory follow that id. */
function renameExplorerTab(desk: Desk, from: string, to: string): Desk {
  if (from === to) return desk;
  const agentTabId = desk.agentTabId === from ? to : desk.agentTabId;
  if (!desk.explorerTabIds?.includes(from)) return { ...desk, agentTabId };
  return {
    ...desk,
    agentTabId,
    explorerTabIds: desk.explorerTabIds.map((id) => (id === from ? to : id)),
  };
}

// CUSTOM(desk-close-returns): a tab opened from another remembers it as its parent, so closing it
// returns to the tab the user was on (closeTabInLayout prefers an open parent) instead of its
// neighbor. The workspace screen passes parents itself; Desks open tabs without one.
function openInDesk(
  desk: Desk,
  input: DeskTabInput,
  pin: boolean,
  placement: WorkspaceTabPlacement,
): Desk {
  const previousTabId = findPaneById(desk.layout.root, desk.layout.focusedPaneId)?.focusedTabId;
  const next = openInDeskWithoutParent(desk, input, pin, placement);
  const openedTabId = findPaneById(next.layout.root, next.layout.focusedPaneId)?.focusedTabId;
  if (!previousTabId || !openedTabId || previousTabId === openedTabId) return next;
  if (!findPaneContainingTab(next.layout.root, previousTabId)) return next;
  return {
    ...next,
    layout: {
      ...next.layout,
      parentTabIdByTabId: { ...next.layout.parentTabIdByTabId, [openedTabId]: previousTabId },
    },
  };
}

// CUSTOM(workspace-content-search): another line of an open file moves that file's tab there, as
// the workspace layout does; a tab per line would pile up with every search result opened.
function retargetOpenFile(desk: Desk, input: DeskTabInput): Desk {
  const { target } = input;
  if (target.kind !== "file") return desk;
  const open = deskTabs(desk).find(
    (tab) =>
      tab.serverId === input.serverId &&
      tab.workspaceId === input.workspaceId &&
      tab.target.kind === "file" &&
      tab.target.path === target.path,
  );
  return open ? updateDeskTab(desk, open.id, { target }) : desk;
}

function openInDeskWithoutParent(
  current: Desk,
  input: DeskTabInput,
  pin: boolean,
  placement: WorkspaceTabPlacement,
): Desk {
  const desk = retargetOpenFile(current, input);
  const existing = deskTabs(desk).find((tab) => sameDeskTarget(tab, input));
  if (existing) {
    const layout = focusTabInLayout({ layout: desk.layout, tabId: existing.id }) ?? desk.layout;
    return {
      ...desk,
      layout,
      previewTabId: pin && desk.previewTabId === existing.id ? null : desk.previewTabId,
    };
  }
  const owner = { serverId: input.serverId, workspaceId: input.workspaceId };
  if (!pin && desk.previewTabId && findPaneContainingTab(desk.layout.root, desk.previewTabId)) {
    // The content key includes the owner, so a preview reused across workspaces still remounts.
    const replaced = replaceTabTargetInLayout({
      layout: desk.layout,
      tabId: desk.previewTabId,
      target: input.target,
      state: input.state,
      createTabId: newId,
    });
    if (replaced) {
      const layout =
        focusTabInLayout({ layout: replaced.layout, tabId: replaced.tabId }) ?? replaced.layout;
      return {
        ...withLayout(renameExplorerTab(desk, desk.previewTabId, replaced.tabId), layout, {
          ...desk.owners,
          [replaced.tabId]: owner,
        }),
        previewTabId: replaced.tabId,
      };
    }
  }
  const created = createTabInLayout({
    layout: desk.layout,
    target: input.target,
    state: input.state,
    now: Date.now(),
    placement,
    explorerSidebarPaneId: null,
    createTabId: newId,
  });
  if (!created) return desk;
  const next = withLayout(desk, created.layout, { ...desk.owners, [created.tabId]: owner }, owner);
  return pin ? next : { ...next, previewTabId: created.tabId };
}

function patchOwner(owner: DeskTabOwner | undefined, patch: DeskTabPatch): DeskTabOwner | null {
  const serverId = patch.serverId ?? owner?.serverId;
  const workspaceId = patch.workspaceId ?? owner?.workspaceId;
  return serverId && workspaceId ? { serverId, workspaceId } : null;
}

function updateDeskTab(desk: Desk, id: string, patch: DeskTabPatch): Desk {
  if (!findPaneContainingTab(desk.layout.root, id)) return desk;
  let next = desk;
  let tabId = id;
  const patchedOwner = patchOwner(next.owners[tabId], patch);
  if (patchedOwner) next = { ...next, owners: { ...next.owners, [tabId]: patchedOwner } };
  if (patch.target) {
    const replaced = replaceTabTargetInLayout({
      layout: next.layout,
      tabId,
      target: patch.target,
      createTabId: newId,
    });
    if (replaced) {
      const owner = next.owners[tabId];
      const owners = owner ? { ...next.owners, [replaced.tabId]: owner } : next.owners;
      const previewTabId = next.previewTabId === tabId ? replaced.tabId : next.previewTabId;
      next = withLayout(
        { ...renameExplorerTab(next, tabId, replaced.tabId), previewTabId },
        replaced.layout,
        owners,
      );
      tabId = replaced.tabId;
    }
  }
  if ("state" in patch) {
    next = withLayout(
      next,
      setTabStateInLayout({ layout: next.layout, tabId, state: patch.state }),
    );
  }
  return next;
}

/**
 * CUSTOM(phone-tasks-parity): the phone app lists tasks by last activity, without the attention
 * groups. "Attention first" was the only default before version 3, so a phone that saved it moves
 * over once; choosing it again afterwards sticks.
 */
export function migrateTaskSort(sort: TaskSort, version: number, native: boolean): TaskSort {
  return native && version < 3 && sort === "attention" ? "activity" : sort;
}

export const useDesksStore = create<DesksState>()(
  persist(
    (set, get) => {
      const change = (update: (desk: Desk) => Desk) =>
        set((state) => {
          const current = activeDesk(state);
          return {
            desks: state.desks.map((desk) => (desk.id === current.id ? update(desk) : desk)),
          };
        });
      const changeLayout = (
        update: (layout: WorkspaceLayout) => WorkspaceLayout | null,
        fallback: DeskTabOwner | null = null,
      ) => change((desk) => withLayout(desk, update(desk.layout), desk.owners, fallback));
      return {
        desks: initialDesks(),
        activeDeskId: "primary",
        initialized: false,
        projectKeys: null,
        sort: isNative ? "activity" : "attention", // CUSTOM(phone-tasks-parity)
        openedAt: {},
        initialize: (tab) => {
          if (get().initialized) return;
          set({ initialized: true });
          if (tab) get().openTab(tab);
        },
        createDesk: (name) => {
          if (!name.trim()) return;
          const desk = createDesk(newId(), name.trim());
          set((state) => ({ desks: [...state.desks, desk], activeDeskId: desk.id }));
        },
        renameDesk: (id, name) => {
          if (!name.trim()) return;
          set((state) => ({
            desks: state.desks.map((desk) =>
              desk.id === id ? { ...desk, name: name.trim() } : desk,
            ),
          }));
        },
        deleteDesk: (id) =>
          set((state) => {
            const index = state.desks.findIndex((desk) => desk.id === id);
            if (index < 0 || state.desks.length <= 1) return {};
            const desks = state.desks.filter((desk) => desk.id !== id);
            const activeDeskId =
              state.activeDeskId === id ? desks[Math.max(0, index - 1)]!.id : state.activeDeskId;
            return { desks, activeDeskId };
          }),
        selectDesk: (id) => {
          if (get().desks.some((d) => d.id === id)) set({ activeDeskId: id });
        },
        showAssistantChat: (input) => {
          // CUSTOM(assistant-desk-newest): select: false only updates an existing Desk.
          if (input.select === false) {
            if (!get().desks.some((desk) => desk.id === ASSISTANT_DESK_ID)) return;
            set((state) => ({
              desks: state.desks.map((desk) =>
                desk.id === ASSISTANT_DESK_ID ? showAssistantChatInDesk(desk, input) : desk,
              ),
            }));
            return;
          }
          if (!get().initialized) set({ initialized: true });
          set((state) => {
            const base = state.desks.some((desk) => desk.id === ASSISTANT_DESK_ID)
              ? state.desks
              : [...state.desks, createDesk(ASSISTANT_DESK_ID, ASSISTANT_DESK_NAME)];
            return {
              desks: base.map((desk) =>
                desk.id === ASSISTANT_DESK_ID ? showAssistantChatInDesk(desk, input) : desk,
              ),
              activeDeskId: ASSISTANT_DESK_ID,
            };
          });
        },
        selectAssistantDesk: () =>
          set((state) => ({
            desks: state.desks.some((desk) => desk.id === ASSISTANT_DESK_ID)
              ? state.desks
              : [...state.desks, createDesk(ASSISTANT_DESK_ID, ASSISTANT_DESK_NAME)],
            activeDeskId: ASSISTANT_DESK_ID,
          })),
        openTab: (input, pin = false, placement = FOCUSED_PANE_PLACEMENT) => {
          if (!get().initialized) set({ initialized: true });
          if (input.target.kind === "agent") {
            const key = `${input.serverId}:${input.target.agentId}`;
            set((state) => ({ openedAt: { ...state.openedAt, [key]: Date.now() } }));
          }
          // CUSTOM(desk-preview-tabs): with preview tabs off every open keeps its tab, and a
          // preview left from before the setting changed becomes a kept tab.
          const previews = deskPreviewTabsEnabled();
          change((desk) =>
            openInDesk(
              previews ? desk : { ...desk, previewTabId: null },
              input,
              pin || !previews,
              placement,
            ),
          );
        },
        openTabInBackground: (input) => {
          if (!get().initialized) set({ initialized: true });
          change((desk) => {
            const previousTabId = findPaneById(
              desk.layout.root,
              desk.layout.focusedPaneId,
            )?.focusedTabId;
            const next = openInDesk(desk, input, true, FOCUSED_PANE_PLACEMENT);
            if (!previousTabId) return next;
            return withLayout(
              next,
              focusTabInLayout({ layout: next.layout, tabId: previousTabId }),
            );
          });
        },
        selectTab: (id) =>
          change((desk) => withLayout(desk, focusTabInLayout({ layout: desk.layout, tabId: id }))),
        closeTab: (id) =>
          set((state) => ({
            desks: state.desks.map((desk) =>
              withLayout(
                desk,
                closeTabInLayout({ layout: desk.layout, tabId: id, explorerSidebarPaneId: null }),
              ),
            ),
          })),
        closeDeadTerminalTabs: (owner, liveTerminalIds) =>
          set((state) => {
            let changed = false;
            const desks = state.desks.map((desk) => {
              let layout = desk.layout;
              for (const tab of deskTabs(desk)) {
                if (tab.target.kind !== "terminal") continue;
                if (liveTerminalIds.has(tab.target.terminalId)) continue;
                if (tab.serverId !== owner.serverId || tab.workspaceId !== owner.workspaceId) {
                  continue;
                }
                layout =
                  closeTabInLayout({ layout, tabId: tab.id, explorerSidebarPaneId: null }) ??
                  layout;
              }
              if (layout === desk.layout) return desk;
              changed = true;
              return withLayout(desk, layout);
            });
            return changed ? { desks } : {};
          }),
        closeAgentTabs: ({ serverId, agentIds }) =>
          set((state) => {
            let changed = false;
            const desks = state.desks.map((desk) => {
              let layout = desk.layout;
              for (const tab of deskTabs(desk)) {
                if (tab.target.kind !== "agent" || tab.serverId !== serverId) continue;
                if (!agentIds.has(tab.target.agentId)) continue;
                layout =
                  closeTabInLayout({ layout, tabId: tab.id, explorerSidebarPaneId: null }) ??
                  layout;
              }
              if (layout === desk.layout) return desk;
              changed = true;
              return withLayout(desk, layout);
            });
            return changed ? { desks } : {};
          }),
        followAgentTabs: ({ serverId, from, to, toWorkspaceId, exceptDeskIds }) =>
          set((state) => {
            let changed = false;
            const desks = state.desks.map((desk) => {
              if (exceptDeskIds?.includes(desk.id)) return desk; // CUSTOM(assistant-desk-newest)
              const agentTab = (agentId: string) => (tab: DeskTab) =>
                tab.serverId === serverId &&
                tab.target.kind === "agent" &&
                tab.target.agentId === agentId;
              const followed = deskTabs(desk).filter(agentTab(from));
              if (followed.length === 0) return desk;
              changed = true;
              let next = desk;
              let showsSuccessor = deskTabs(desk).some(agentTab(to));
              for (const tab of followed) {
                if (showsSuccessor) {
                  const layout =
                    closeTabInLayout({
                      layout: next.layout,
                      tabId: tab.id,
                      explorerSidebarPaneId: null,
                    }) ?? next.layout;
                  next = withLayout(next, layout);
                  continue;
                }
                next = updateDeskTab(next, tab.id, {
                  serverId,
                  workspaceId: toWorkspaceId ?? tab.workspaceId,
                  target: { kind: "agent", agentId: to },
                });
                showsSuccessor = true;
              }
              return next;
            });
            return changed ? { desks } : {};
          }),
        moveTabToDesk: (id, deskId) =>
          set((state) => {
            const source = activeDesk(state);
            const tab = deskTabs(source).find((entry) => entry.id === id);
            if (!tab || deskId === source.id) return {};
            const layout = closeTabInLayout({
              layout: source.layout,
              tabId: id,
              explorerSidebarPaneId: null,
            });
            const { id: _id, ...input } = tab;
            return {
              desks: state.desks.map((desk) => {
                if (desk.id === source.id) return withLayout(desk, layout);
                if (desk.id === deskId)
                  return openInDesk(desk, input, true, FOCUSED_PANE_PLACEMENT);
                return desk;
              }),
            };
          }),
        keepPreview: () => change((desk) => ({ ...desk, previewTabId: null })),
        updateTab: (id, patch) =>
          set((state) => ({ desks: state.desks.map((desk) => updateDeskTab(desk, id, patch)) })),
        createNewTab: (owner, paneId) =>
          changeLayout(
            (layout) =>
              createTabInLayout({
                layout,
                target: { kind: "new_tab" },
                now: Date.now(),
                placement: paneId ? { mode: "pane", paneId } : FOCUSED_PANE_PLACEMENT,
                explorerSidebarPaneId: null,
                createTabId: newId,
              })?.layout ?? null,
            owner,
          ),
        splitPane: (input) =>
          changeLayout(
            (layout) =>
              splitPaneInLayout({ layout, ...input, createNodeId, maxTreeDepth: MAX_TREE_DEPTH })
                ?.layout ?? null,
          ),
        splitPaneEmpty: (input, owner) =>
          changeLayout(
            (layout) =>
              splitPaneEmptyInLayout({
                layout,
                ...input,
                createNodeId,
                maxTreeDepth: MAX_TREE_DEPTH,
              })?.layout ?? null,
            owner,
          ),
        moveTabToPane: (tabId, toPaneId) =>
          changeLayout((layout) => moveTabToPaneInLayout({ layout, tabId, toPaneId })),
        focusPane: (paneId) => changeLayout((layout) => focusPaneInLayout({ layout, paneId })),
        selectTabInPane: (paneId, tabId) =>
          changeLayout((layout) => selectTabInPaneInLayout({ layout, paneId, tabId })),
        resizeSplit: (groupId, sizes) =>
          changeLayout((layout) => resizeSplitInLayout({ layout, groupId, sizes })),
        reorderTabsInPane: (paneId, tabIds) =>
          changeLayout((layout) => reorderPaneTabsInLayout({ layout, paneId, tabIds })),
        setTabExplorerOpen: (tabId, open) =>
          change((desk) => {
            const current = desk.explorerTabIds ?? [];
            if (current.includes(tabId) === open) return desk;
            const explorerTabIds = open
              ? [...current, tabId]
              : current.filter((id) => id !== tabId);
            return { ...desk, explorerTabIds };
          }),
        toggleBottomPanel: (owner) => {
          const result = toggleBottomPanelInLayout({
            layout: activeDesk(get()).layout,
            explorerSidebarPaneId: null,
            createNodeId,
          });
          if (result) changeLayout(() => result.layout, owner);
          return result;
        },
        setProjects: (projectKeys) => set({ projectKeys }),
        setSort: (sort) => set({ sort }),
      };
    },
    {
      name: "custom-desks",
      version: 3,
      storage: createValidatedPersistStorage(AsyncStorage, schema),
      migrate: (persisted, version) => {
        const state = persisted as PersistedDesks;
        return { ...state, sort: migrateTaskSort(state.sort, version, isNative) };
      },
      merge: (persisted, current) => {
        const state = persisted as Partial<PersistedDesks> | undefined;
        if (!state?.desks) return current;
        return { ...current, ...state, desks: state.desks.map(migrateLegacyDesk) };
      },
      partialize: ({ desks, activeDeskId, initialized, projectKeys, sort, openedAt }) => ({
        desks,
        activeDeskId,
        initialized,
        projectKeys,
        sort,
        openedAt,
      }),
    },
  ),
);
