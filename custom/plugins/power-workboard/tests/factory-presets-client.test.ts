// CUSTOM(factory): the pure logic of the presets and defaults screens.
import { describe, expect, it } from "vitest";
import {
  agentSettingsPatch,
  applyChecklist,
  factoryWorkerId,
  hasOwnAgentFields,
  presetFromOwn,
  presetIdFor,
  presetOfView,
  presetSummary,
  stalePipelines,
  targetsToApply,
  usedByText,
  workerSavePlan,
} from "../client/factory-presets";
import { startDraft, updateStage } from "../shared/factory/pipeline-edit";
import type { PipelineFile } from "../shared/factory/schema";

const flow: PipelineFile = {
  start: "build",
  stages: {
    build: { role: "implement", to: "review" },
    review: { role: "pm", to: "deliver" },
  },
};

describe("presetIdFor", () => {
  it("slugs the name and keeps it unique", () => {
    expect(presetIdFor("Fast & Cheap!", [])).toBe("fast-cheap");
    expect(presetIdFor("Rápido", [])).toBe("rapido");
    expect(presetIdFor("Fast", ["fast", "fast-2"])).toBe("fast-3");
    expect(presetIdFor("!!!", [])).toBe("preset");
    expect(presetIdFor("x".repeat(200), [])).toHaveLength(70);
    expect(presetIdFor("Fast", [])).toMatch(/^[a-z0-9][a-z0-9-]*$/);
  });
});

describe("own fields and saves", () => {
  it("only model, thinking and a non-empty delegation count as own", () => {
    expect(hasOwnAgentFields({ preset: "fast" })).toBe(false);
    expect(hasOwnAgentFields({ delegation: {} })).toBe(false);
    expect(hasOwnAgentFields({ thinking: null })).toBe(true);
    expect(hasOwnAgentFields({ delegation: { review: true } })).toBe(true);
  });

  it("presetFromOwn keeps what is set", () => {
    expect(
      presetFromOwn(" Deep ", {
        preset: "x",
        model: "claude/claude-opus-5-5",
        delegation: { when: "aggressive" },
      }),
    ).toEqual({
      name: "Deep",
      model: "claude/claude-opus-5-5",
      delegation: { when: "aggressive" },
    });
  });

  it("agentSettingsPatch sends only what changed, null removing a key", () => {
    expect(agentSettingsPatch({ model: "a/b" }, { model: "a/b" })).toEqual({});
    expect(
      agentSettingsPatch(
        { model: "a/b", delegation: { review: true } },
        { preset: "fast", delegation: { review: true } },
      ),
    ).toEqual({ preset: "fast", model: null });
    expect(
      agentSettingsPatch(
        { delegation: { review: true } },
        { delegation: undefined },
      ),
    ).toEqual({ delegation: null });
    expect(agentSettingsPatch({}, { thinking: "high" })).toEqual({
      thinking: "high",
    });
  });

  it("workerSavePlan leaves a new explicit default thinking to the orchestrator's save", () => {
    expect(
      workerSavePlan({ thinking: "high" }, { thinking: null, model: "a/b" }),
    ).toEqual({ patch: { model: "a/b" }, nullThinking: true });
    expect(workerSavePlan({}, { thinking: null })).toEqual({
      patch: {},
      nullThinking: true,
    });
    expect(workerSavePlan({ thinking: null }, {})).toEqual({
      patch: { thinking: null },
      nullThinking: false,
    });
    expect(workerSavePlan({ thinking: "high" }, {})).toEqual({
      patch: { thinking: null },
      nullThinking: false,
    });
  });

  it("presetOfView is the file the server holds", () => {
    expect(
      presetOfView({ name: "Fast", description: "", delegation: {} }),
    ).toEqual({ name: "Fast" });
    expect(
      presetOfView({
        name: "Fast",
        description: "Cheap",
        model: "claude/claude-haiku",
        thinking: null,
        delegation: { when: "aggressive" },
      }),
    ).toEqual({
      name: "Fast",
      description: "Cheap",
      model: "claude/claude-haiku",
      thinking: null,
      delegation: { when: "aggressive" },
    });
  });
});

describe("presetSummary", () => {
  it("is model, thinking and the delegation summary in one line", () => {
    expect(
      presetSummary(
        {
          model: "claude/claude-haiku",
          thinking: "low",
          delegation: { enabled: true, implementerModel: "sonnet" },
        },
        { on: "on", off: "off" },
      ),
    ).toBe("claude/claude-haiku · low · On · sonnet");
    expect(presetSummary({ delegation: {} }, { on: "on", off: "off" })).toBe(
      "",
    );
  });
});

describe("apply", () => {
  const view = {
    pipelines: { flow },
    workers: { paseo: "Paseo", night: "Night" },
  };

  it("lists every non-pm stage, worker and the defaults, grouped", () => {
    const groups = applyChecklist(view, "Factory defaults", "Workers");
    expect(groups.map((group) => group.title)).toEqual([
      "flow",
      "Workers",
      "Factory defaults",
    ]);
    expect(groups[0]!.rows.map((row) => row.key)).toEqual(["stage flow/build"]);
    expect(groups[1]!.rows.map((row) => row.key)).toEqual([
      "worker paseo",
      "worker night",
    ]);
    expect(groups[2]!.rows[0]!.key).toBe("defaults");
  });

  it("sends the newly checked targets, and the already used ones when clearing", () => {
    const rows = applyChecklist(view, "Factory defaults", "Workers").flatMap(
      (group) => group.rows,
    );
    const used = [{ kind: "worker" as const, id: "paseo" }];
    const checked = new Set(["worker paseo", "defaults", "stage flow/build"]);
    expect(targetsToApply(checked, rows, used, false)).toEqual([
      { kind: "stage", pipeline: "flow", stage: "build" },
      { kind: "defaults" },
    ]);
    expect(targetsToApply(checked, rows, used, true)).toHaveLength(3);
    expect(targetsToApply(new Set(), rows, used, true)).toEqual([]);
    expect(usedByText([...used, { kind: "defaults" }])).toBe(
      "worker paseo, defaults",
    );
  });
});

describe("stalePipelines", () => {
  it("flags a dirty draft whose file changed on disk", () => {
    const draft = updateStage(startDraft(flow), "build", { maxVisits: 5 });
    const changed: PipelineFile = {
      ...flow,
      stages: {
        ...flow.stages,
        build: { ...flow.stages.build!, preset: "fast" },
      },
    };
    expect(stalePipelines({ flow: draft }, { flow })).toEqual([]);
    expect(stalePipelines({ flow: draft }, { flow: changed })).toEqual([
      "flow",
    ]);
    // A clean draft is simply replaced by the new file; a deleted pipeline is not stale.
    expect(
      stalePipelines({ flow: startDraft(flow) }, { flow: changed }),
    ).toEqual([]);
    expect(stalePipelines({ flow: draft }, {})).toEqual([]);
  });
});

describe("factoryWorkerId", () => {
  const workers = { paseo: "Paseo", night: "Night", copy: "Night" };
  it("takes the id, else the one worker with the name", () => {
    expect(factoryWorkerId({ id: "paseo", name: "x" }, workers)).toBe("paseo");
    expect(factoryWorkerId({ id: "uuid-1", name: "Paseo" }, workers)).toBe(
      "paseo",
    );
    expect(
      factoryWorkerId({ id: "uuid-2", name: "Night" }, workers),
    ).toBeNull();
    expect(factoryWorkerId({ id: "uuid-3", name: "Gone" }, workers)).toBeNull();
  });
});
