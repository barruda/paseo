// CUSTOM(project-icon-colors): the board draws the same image the app shows for a project.
// The snapshot only carries each project's icon revision; this query fetches the images apart.
// The revision is part of the query key, so a changed icon refetches on its own and the query
// never needs a periodic poll.
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useRpc } from "@getpaseo/plugin/client";
import type { Board, ProjectIconData } from "../shared/model";
import { projectIconsRpc } from "../shared/rpc";

export type ProjectIcons = ReadonlyMap<string, ProjectIconData | null>;

function iconSignature(projects: Board["projects"]): string {
  return projects
    .map((project) => `${project.id}:${project.iconRevision ?? ""}`)
    .sort()
    .join("\u0000");
}

export function useProjectIcons(
  hostId: string,
  projects: Board["projects"],
): ProjectIcons {
  const call = useRpc(projectIconsRpc);
  const signature = iconSignature(projects);
  const query = useQuery({
    queryKey: ["power-workboard", "project-icons", hostId, signature],
    queryFn: () => call({}),
    staleTime: Infinity,
  });
  return useMemo(
    () =>
      new Map(
        (query.data?.projects ?? []).map((project) => [
          project.id,
          project.icon,
        ]),
      ),
    [query.data],
  );
}

export function projectIconFor(
  icons: ProjectIcons,
  projectId: string | null | undefined,
): ProjectIconData | null {
  return (projectId && icons.get(projectId)) || null;
}

/**
 * CUSTOM(pm-reply-created): every project icon of the host, for a view without the board
 * snapshot (the Project Manager chat's `criei` lines). It holds the answer for a few minutes
 * instead of following each icon's revision.
 */
export function useHostProjectIcons(
  hostId: string,
  enabled: boolean,
): ProjectIcons {
  const call = useRpc(projectIconsRpc);
  const query = useQuery({
    queryKey: ["power-workboard", "project-icons", hostId, "chat"],
    queryFn: () => call({}),
    staleTime: 5 * 60_000,
    enabled,
  });
  return useMemo(
    () =>
      new Map(
        (query.data?.projects ?? []).map((project) => [
          project.id,
          project.icon,
        ]),
      ),
    [query.data],
  );
}
