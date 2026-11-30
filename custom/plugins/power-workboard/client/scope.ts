// CUSTOM(scoped-pm): the Workboard for one scoped Project Manager (docs/factory.md, "pms/<id>.yaml").
// `params.scope` locks the screen to that PM's projects and leaves only the Board and Decisões;
// without it the Board is unchanged and Decisões may filter by PM.
import { useQuery } from "@tanstack/react-query";
import { useRpc } from "@getpaseo/plugin/client";
import { assistantScopesListRpc } from "../shared/assistant-rpc";
import type { Board } from "../shared/model";

/** The tabs a scoped view keeps; the rest belong to the global app. */
export const SCOPED_TABS: readonly string[] = ["board", "pm-board"];

const param = (params: unknown, key: string): string | null => {
  const value = (params as Record<string, unknown> | undefined)?.[key];
  return typeof value === "string" && value ? value : null;
};

/** The scope id the screen was opened with, or null. */
export const scopeParam = (params: unknown): string | null =>
  param(params, "scope");

/** Whether the screen is embedded in another page (`embed=1`): no app navigation there. */
export const isEmbedded = (params: unknown): boolean =>
  param(params, "embed") === "1";

export function tabAllowed(tab: string, scoped: boolean): boolean {
  return !scoped || SCOPED_TABS.includes(tab);
}

/** The tab to show: the requested one when the view may show it, else the Board. */
export function scopedTab(tab: string, scoped: boolean): string {
  return tabAllowed(tab, scoped) ? tab : "board";
}

/** The Board of one scope: only its projects' cards, projects and packages. */
export function scopeBoard(board: Board, projectIds: readonly string[]): Board {
  const own = new Set(projectIds);
  return {
    ...board,
    projects: board.projects.filter((project) => own.has(project.id)),
    cards: board.cards.filter(
      (card) => !!card.projectId && own.has(card.projectId),
    ),
    packages: board.packages.filter((pkg) => own.has(pkg.projectId)),
    orchestrators: board.orchestrators.filter(
      (item) => !item.projectId || own.has(item.projectId),
    ),
  };
}

/** The Decisões filter of the global view: the global PM, every card, or one scope's. */
export type PmFilter = "global" | "all" | (string & {});

/** The `pm.cards` input a filter asks for: absent is the global PM's, `*` is everything. */
export function pmCardsInput(filter: PmFilter): { scope?: string } {
  if (filter === "global") return {};
  return { scope: filter === "all" ? "*" : filter };
}

/** A saved filter, or the global PM when the scope it names is gone. */
export function resolvePmFilter(
  saved: string | null,
  scopeIds: readonly string[],
): PmFilter {
  if (saved === "all" || (saved && scopeIds.includes(saved))) return saved;
  return "global";
}

type StorageLike = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};
declare const localStorage: StorageLike | undefined;
const filterKey = (host: string) => `power-workboard:pm-filter:${host}`;

export function loadPmFilter(host: string): string | null {
  try {
    return typeof localStorage === "undefined"
      ? null
      : localStorage.getItem(filterKey(host));
  } catch {
    return null;
  }
}

export function savePmFilter(host: string, filter: PmFilter): void {
  try {
    if (typeof localStorage !== "undefined")
      localStorage.setItem(filterKey(host), filter);
  } catch {
    // The choice is not remembered; the page still works.
  }
}

export function scopesQueryKey(hostId: string) {
  return ["power-workboard", "scopes", hostId] as const;
}

/** The scoped PMs of this host; an empty list when the factory has no pms/. */
export function useScopes(hostId: string, enabled = true) {
  const callScopes = useRpc(assistantScopesListRpc);
  return useQuery({
    queryKey: scopesQueryKey(hostId),
    queryFn: () => callScopes({}),
    refetchInterval: 30_000,
    enabled,
  });
}
