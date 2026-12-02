import { describe, expect, it } from "vitest";
import {
  availableCommandCenterTabs,
  resolveCommandCenterTab,
  rotateCommandCenterTab,
  type CommandCenterTab,
} from "./tabs";

const IN_WORKSPACE = availableCommandCenterTabs({ hasWorkspace: true });
const NO_WORKSPACE = availableCommandCenterTabs({ hasWorkspace: false });

function walk(available: readonly CommandCenterTab[], direction: "next" | "previous") {
  const walked: CommandCenterTab[] = ["all"];
  for (let step = 0; step < available.length; step += 1) {
    walked.push(rotateCommandCenterTab(walked[walked.length - 1], direction, available));
  }
  return walked;
}

describe("command center tabs", () => {
  it("walks All, Workspaces, Files, Actions in a workspace and wraps", () => {
    expect(walk(IN_WORKSPACE, "next")).toEqual(["all", "workspaces", "files", "actions", "all"]);
    expect(walk(IN_WORKSPACE, "previous")).toEqual([
      "all",
      "actions",
      "files",
      "workspaces",
      "all",
    ]);
  });

  it("offers no Files tab outside a workspace, and Tab skips it", () => {
    expect(NO_WORKSPACE).toEqual(["all", "workspaces", "actions"]);
    expect(walk(NO_WORKSPACE, "next")).toEqual(["all", "workspaces", "actions", "all"]);
    expect(walk(NO_WORKSPACE, "previous")).toEqual(["all", "actions", "workspaces", "all"]);
  });

  it("offers Agents last in Tasks mode and falls back to the first visible tab", () => {
    const inWorkspace = availableCommandCenterTabs({ hasWorkspace: true, tasksMode: true });
    const noWorkspace = availableCommandCenterTabs({ hasWorkspace: false, tasksMode: true });

    expect(inWorkspace).toEqual(["files", "actions", "agents"]);
    expect(noWorkspace).toEqual(["actions", "agents"]);
    expect(resolveCommandCenterTab("all", inWorkspace)).toBe("files");
    expect(resolveCommandCenterTab("workspaces", noWorkspace)).toBe("actions");
    expect(resolveCommandCenterTab("agents", IN_WORKSPACE)).toBe("all");
    expect(rotateCommandCenterTab("agents", "next", inWorkspace)).toBe("files");
  });

  it("opens a requested tab only when it is on offer", () => {
    expect(resolveCommandCenterTab("files", IN_WORKSPACE)).toBe("files");
    expect(resolveCommandCenterTab("files", NO_WORKSPACE)).toBe("all");
    expect(resolveCommandCenterTab("actions", NO_WORKSPACE)).toBe("actions");
  });
});
