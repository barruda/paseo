// CUSTOM(factory): the project-first Pipelines tab's pure rules.
import { describe, expect, it } from "vitest";
import { pipelineStrings } from "../client/pipeline-strings";
import {
  autonomyChoiceOptions,
  autonomySourceText,
} from "../client/pipeline-view";
import {
  inheritedProjectAutonomy,
  pipelineSharing,
  pipelineUsers,
  projectPipelineId,
  saveDecision,
} from "../client/project-pipeline";

const view = {
  pipelines: {
    critical: { autonomy: "cautious" as const },
    default: {},
    dreammmo: {},
  },
  projects: { dream: "dreammmo", tdwey: "critical", tower: "critical" },
  defaultPipeline: "default",
};
const ids = ["dream", "tdwey", "tower", "paseo"];

describe("pipeline users and sharing", () => {
  it("a project with no entry follows the default pipeline", () => {
    expect(projectPipelineId(view, "paseo")).toBe("default");
    expect(pipelineUsers(view, ids, "default")).toEqual(["paseo"]);
    expect(pipelineUsers(view, ids, "critical")).toEqual(["tdwey", "tower"]);
  });

  it("the server's list wins", () => {
    expect(
      pipelineUsers(
        { ...view, pipelineUsers: { critical: ["x"] } },
        ids,
        "critical",
      ),
    ).toEqual(["x"]);
  });

  it("one user is its own; several make a template, listing the others", () => {
    expect(pipelineSharing(["dream"], "dream")).toEqual({ kind: "own" });
    expect(pipelineSharing(["tdwey", "tower"], "tdwey")).toEqual({
      kind: "shared",
      others: ["tower"],
    });
  });
});

describe("saveDecision", () => {
  it("saves straight away for one project, asks for a shared template", () => {
    expect(saveDecision(["dream"])).toEqual({ action: "save" });
    expect(saveDecision([])).toEqual({ action: "save" });
    expect(saveDecision(["tdwey", "tower"])).toEqual({
      action: "confirm",
      users: ["tdwey", "tower"],
    });
  });
});

describe("project autonomy source", () => {
  const s = pipelineStrings("en");
  it("project > template > PM > standard", () => {
    expect(inheritedProjectAutonomy(view, "tdwey", true)).toEqual({
      preset: "cautious",
      source: { kind: "pipeline", id: "critical", shared: true },
    });
    expect(
      inheritedProjectAutonomy(
        { ...view, pmAutonomy: "autonomous" },
        "dream",
        false,
      ),
    ).toEqual({ preset: "autonomous", source: { kind: "pm" } });
    expect(inheritedProjectAutonomy(view, "paseo", false)).toEqual({
      preset: "standard",
      source: { kind: "default" },
    });
  });

  it("the Inherit option names the source", () => {
    const label = (shared: boolean) =>
      autonomyChoiceOptions(
        inheritedProjectAutonomy(view, "tdwey", shared),
        s,
      )[0]!.label;
    expect(label(true)).toMatch(/\(inherit template critical\)$/);
    expect(label(false)).toMatch(/\(inherit pipeline critical\)$/);
    expect(autonomySourceText({ kind: "pm" }, s)).toBe("PM");
  });
});
