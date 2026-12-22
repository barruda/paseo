import type { PluginSidebarItemProps } from "@getpaseo/plugin/client";
import { SidebarRow } from "@getpaseo/plugin/client/ui";
import { useOverview } from "./data.ts";
import { OVERVIEW_SCREEN, useRangeStart } from "./range.ts";
import { costOrTokens } from "./ui.tsx";

/** Today's usage at a glance. The row opens the overview on the same range. */
export function LedgerSidebarItem({ currentScreen, openScreen }: PluginSidebarItemProps) {
  const { data } = useOverview(useRangeStart("today"));
  const working = !!data?.groups.some((group) => group.agents.some((agent) => agent.active));
  const label = !data ? null : data.totals.turns === 0 ? "$0.00" : costOrTokens(data.totals);
  return (
    <SidebarRow
      icon={working ? "Activity" : "Coins"}
      // The row shares its line with the host vitals meters, so today's cost is its whole text.
      label={label ?? "…"}
      active={currentScreen?.screenId === OVERVIEW_SCREEN}
      onPress={() => openScreen({ screenId: OVERVIEW_SCREEN, params: { range: "today" } })}
    />
  );
}
