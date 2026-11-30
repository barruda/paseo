import { describe, expect, it } from "vitest";
import { parseEmbedLocation } from "./embed-mode";

describe("parseEmbedLocation", () => {
  it("returns the target for an agent path with embed=1", () => {
    expect(parseEmbedLocation("/h/srv-1/agent/agent-9", "?embed=1")).toEqual({
      kind: "agent",
      serverId: "srv-1",
      agentId: "agent-9",
    });
  });

  it("decodes encoded segments and ignores other query params", () => {
    expect(parseEmbedLocation("/h/srv%3A1/agent/a%20b", "?x=1&embed=1")).toEqual({
      kind: "agent",
      serverId: "srv:1",
      agentId: "a b",
    });
  });

  it("returns null when embed is missing or not 1", () => {
    expect(parseEmbedLocation("/h/srv-1/agent/agent-9", "")).toBeNull();
    expect(parseEmbedLocation("/h/srv-1/agent/agent-9", "?embed=0")).toBeNull();
    expect(parseEmbedLocation("/h/srv-1/agent/agent-9", "?embed=true")).toBeNull();
  });

  it("returns null for other paths", () => {
    expect(parseEmbedLocation("/", "?embed=1")).toBeNull();
    expect(parseEmbedLocation("/h/srv-1", "?embed=1")).toBeNull();
    expect(parseEmbedLocation("/h/srv-1/workspace/ws-1", "?embed=1")).toBeNull();
    expect(parseEmbedLocation("/h/srv-1/sessions/agent-9", "?embed=1")).toBeNull();
  });

  it("returns null for extra segments or malformed encoding", () => {
    expect(parseEmbedLocation("/h/srv-1/agent/agent-9/extra", "?embed=1")).toBeNull();
    expect(parseEmbedLocation("/h/srv-1/agent/%E0%A4%A", "?embed=1")).toBeNull();
  });

  // CUSTOM(plugin-embed)
  describe("plugin screens", () => {
    const path = "/h/srv-1/plugin/power-workboard/surface/power-workboard";

    it("keeps every param except embed", () => {
      expect(parseEmbedLocation(path, "?embed=1&scope=dreammmo&tab=board")).toEqual({
        kind: "plugin-screen",
        serverId: "srv-1",
        pluginId: "power-workboard",
        screenId: "power-workboard",
        params: { scope: "dreammmo", tab: "board" },
      });
    });

    it("returns empty params and decodes segments and values", () => {
      expect(parseEmbedLocation("/h/srv%3A1/plugin/p%20q/surface/s%2F1", "?embed=1")).toEqual({
        kind: "plugin-screen",
        serverId: "srv:1",
        pluginId: "p q",
        screenId: "s/1",
        params: {},
      });
      expect(parseEmbedLocation(path, "?embed=1&q=a%20b")).toMatchObject({
        params: { q: "a b" },
      });
    });

    it("requires embed=1", () => {
      expect(parseEmbedLocation(path, "?scope=dreammmo")).toBeNull();
      expect(parseEmbedLocation(path, "?embed=0&scope=dreammmo")).toBeNull();
    });

    it("rejects other kinds, missing or extra segments and bad encoding", () => {
      expect(parseEmbedLocation("/h/srv-1/plugin/p/sidebar/s", "?embed=1")).toBeNull();
      expect(parseEmbedLocation("/h/srv-1/plugin/p/surface", "?embed=1")).toBeNull();
      expect(parseEmbedLocation("/h/srv-1/plugin/p", "?embed=1")).toBeNull();
      expect(parseEmbedLocation(`${path}/extra`, "?embed=1")).toBeNull();
      expect(parseEmbedLocation("/h/srv-1/plugin/p/surface/%E0%A4%A", "?embed=1")).toBeNull();
      expect(parseEmbedLocation("/x/srv-1/plugin/p/surface/s", "?embed=1")).toBeNull();
    });
  });
});
