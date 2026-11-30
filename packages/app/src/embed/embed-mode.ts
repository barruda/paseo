// CUSTOM(agent-embed): embed mode renders one agent conversation, no app chrome, in an iframe.
import { isWeb } from "@/constants/platform";

// CUSTOM(plugin-embed): the embed also shows one plugin screen, with the query as its params.
export type EmbedTarget =
  | { kind: "agent"; serverId: string; agentId: string }
  | {
      kind: "plugin-screen";
      serverId: string;
      pluginId: string;
      screenId: string;
      /** Every query param except `embed`. */
      params: Record<string, string>;
    };

/**
 * Parses `/h/<serverId>/agent/<agentId>?embed=1` and
 * `/h/<serverId>/plugin/<pluginId>/surface/<screenId>?embed=1&...`. Anything else is not an embed URL.
 */
export function parseEmbedLocation(pathname: string, search: string): EmbedTarget | null {
  const query = new URLSearchParams(search);
  if (query.get("embed") !== "1") {
    return null;
  }
  const segments = pathname.split("/").filter((segment) => segment.length > 0);
  if (segments[0] !== "h") {
    return null;
  }
  try {
    const serverId = decodeURIComponent(segments[1] ?? "").trim();
    if (!serverId) {
      return null;
    }
    if (segments.length === 4 && segments[2] === "agent") {
      const agentId = decodeURIComponent(segments[3] ?? "").trim();
      return agentId ? { kind: "agent", serverId, agentId } : null;
    }
    if (segments.length === 6 && segments[2] === "plugin" && segments[4] === "surface") {
      const pluginId = decodeURIComponent(segments[3] ?? "").trim();
      const screenId = decodeURIComponent(segments[5] ?? "").trim();
      if (!pluginId || !screenId) {
        return null;
      }
      const params: Record<string, string> = {};
      for (const [key, value] of query) {
        if (key !== "embed") params[key] = value;
      }
      return { kind: "plugin-screen", serverId, pluginId, screenId, params };
    }
    return null;
  } catch {
    return null;
  }
}

function readInitialEmbedTarget(): EmbedTarget | null {
  if (!isWeb || typeof window === "undefined" || !window.location) {
    return null;
  }
  return parseEmbedLocation(window.location.pathname, window.location.search);
}

// Read once: router navigation may drop the query string, but the page stays an embed.
const initialEmbedTarget = readInitialEmbedTarget();

export function isEmbedMode(): boolean {
  return initialEmbedTarget !== null;
}

export function getEmbedTarget(): EmbedTarget | null {
  return initialEmbedTarget;
}
