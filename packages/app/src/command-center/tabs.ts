/**
 * The command center's tabs, in the order Tab walks them. All shows every kind of result; each
 * other tab shows one kind.
 */
const COMMAND_CENTER_TABS = ["all", "workspaces", "files", "actions", "agents"] as const;

export type CommandCenterTab = (typeof COMMAND_CENTER_TABS)[number];

/**
 * The tabs on offer, in the order Tab walks them. Files searches the open workspace, so it is
 * offered only when a workspace is open; without one, All lists no files either.
 */
export function availableCommandCenterTabs(context: {
  hasWorkspace: boolean;
  tasksMode?: boolean;
}): readonly CommandCenterTab[] {
  // CUSTOM(tasks-command-center): Tasks mode browses agents independently of workspaces.
  return COMMAND_CENTER_TABS.filter((tab) => {
    if (tab === "files") return context.hasWorkspace;
    if (tab === "agents") return context.tasksMode === true;
    if (tab === "all" || tab === "workspaces") return !context.tasksMode;
    return true;
  });
}

/** The tab to show for a requested one: itself when on offer, otherwise the first tab. */
export function resolveCommandCenterTab(
  requested: CommandCenterTab,
  available: readonly CommandCenterTab[],
): CommandCenterTab {
  return available.includes(requested) ? requested : (available[0] ?? "all");
}

/** The available tab after (or before) `tab`, wrapping at either end. */
export function rotateCommandCenterTab(
  tab: CommandCenterTab,
  direction: "next" | "previous",
  available: readonly CommandCenterTab[],
): CommandCenterTab {
  const index = available.indexOf(tab);
  const delta = direction === "next" ? 1 : -1;
  const count = available.length;
  return available[(index + delta + count) % count];
}
