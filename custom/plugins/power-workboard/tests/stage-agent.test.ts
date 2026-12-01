// CUSTOM(factory): what the stage panel's Inherit choices say and which delegation fields show.
import { describe, expect, it } from "vitest";
import {
  HOST_DELEGATION_DEFAULTS,
  inheritLabel,
  inheritChain,
  sourceLabel,
  projectsServedBy,
  stageWorker,
  workerSourceName,
  visibleDelegationFields,
  withDelegationField,
} from "../client/stage-agent";
import { pipelineStrings } from "../client/pipeline-strings";

const words = pipelineStrings("en");

const presets = {
  fast: {
    name: "Fast",
    model: "claude/claude-haiku",
    delegation: { when: "aggressive" as const },
  },
  deep: {
    name: "Deep",
    thinking: "high",
    delegation: { implementerModel: "opus" as const },
  },
};

describe("inheritChain", () => {
  it("walks own preset, worker, worker preset, defaults, defaults preset, host", () => {
    const chain = inheritChain({
      presets: {
        ...presets,
        mid: { name: "Mid", delegation: { review: false } },
        base: { name: "Base", delegation: { searchModel: "haiku" as const } },
      },
      selfPreset: "fast",
      below: [
        {
          kind: "worker",
          name: "paseo",
          own: {
            preset: "deep",
            delegation: { implementerEffort: "high" as const },
          },
        },
        {
          kind: "default",
          own: {
            preset: "base",
            delegation: { review: true, enabled: true },
          },
        },
      ],
    });
    // The edited level's own preset wins over everything below.
    expect(chain.delegation.when).toEqual({
      value: "aggressive",
      source: { kind: "preset", preset: "Fast" },
    });
    expect(chain.model).toEqual({
      value: "claude/claude-haiku",
      source: { kind: "preset", preset: "Fast" },
    });
    // The worker's own value, then its preset's.
    expect(chain.delegation.implementerEffort.source).toEqual({
      kind: "worker",
      name: "paseo",
    });
    expect(chain.delegation.implementerModel).toEqual({
      value: "opus",
      source: { kind: "worker", name: "paseo", preset: "Deep" },
    });
    expect(chain.thinking).toEqual({
      value: "high",
      source: { kind: "worker", name: "paseo", preset: "Deep" },
    });
    // The defaults' own, then their preset, then the host.
    expect(chain.delegation.review).toEqual({
      value: true,
      source: { kind: "default" },
    });
    expect(chain.delegation.searchModel).toEqual({
      value: "haiku",
      source: { kind: "default", preset: "Base" },
    });
    expect(chain.delegation.subagentCacheTtl).toEqual({
      value: "5m",
      source: { kind: "host" },
    });
  });

  it("a null thinking is a value, an unknown preset is skipped, host values replace the defaults", () => {
    const chain = inheritChain({
      presets: {},
      selfPreset: "gone",
      below: [{ kind: "default", own: { thinking: null } }],
      host: { implementerModel: "haiku" },
    });
    expect(chain.thinking).toEqual({
      value: null,
      source: { kind: "default" },
    });
    expect(chain.model).toBeUndefined();
    expect(chain.delegation.implementerModel).toEqual({
      value: "haiku",
      source: { kind: "host" },
    });
    expect(chain.delegation.when.value).toBe("balanced");
  });

  it("unset (a preset's editor) inherits nothing but still gives the fields' values", () => {
    const chain = inheritChain({ presets, below: [], unset: true });
    expect(chain.model).toBeUndefined();
    expect(chain.delegation.when.source).toEqual({ kind: "none" });
    expect(Object.keys(chain.delegation).sort()).toEqual(
      Object.keys(HOST_DELEGATION_DEFAULTS).sort(),
    );
  });
});

describe("source labels", () => {
  it("puts the value first: high (inherit DreamMMO), on (inherit global)", () => {
    expect(
      inheritLabel(
        words.inheritValueFrom,
        "sonnet",
        { kind: "worker", name: "DreamMMO", preset: "Deep" },
        words,
      ),
    ).toBe("sonnet (inherit DreamMMO · preset Deep)");
    expect(
      inheritLabel(words.inheritValueFrom, "on", { kind: "host" }, words),
    ).toBe("on (inherit global)");
  });

  it("names the worker, the factory default and the host", () => {
    expect(sourceLabel({ kind: "worker", name: "paseo" }, words)).toBe("paseo");
    expect(sourceLabel({ kind: "default" }, words)).toBe("factory defaults");
    expect(sourceLabel({ kind: "host" }, words)).toBe("global");
    expect(
      sourceLabel({ kind: "worker", name: "paseo", preset: "Deep" }, words),
    ).toBe("paseo · preset Deep");
    expect(sourceLabel({ kind: "preset", preset: "Fast" }, words)).toBe(
      "preset Fast",
    );
    expect(sourceLabel({ kind: "default", preset: "Base" }, words)).toBe(
      "factory defaults · preset Base",
    );
    expect(
      inheritLabel(words.inheritValueFrom, "x", { kind: "none" }, words),
    ).toBe("Not set");
    expect(
      inheritLabel(
        words.inheritValueFrom,
        "sonnet",
        { kind: "worker", name: "paseo" },
        words,
      ),
    ).toBe("sonnet (inherit paseo)");
    expect(
      inheritLabel(
        words.inheritValueFrom,
        "medium",
        { kind: "default" },
        words,
      ),
    ).toBe("medium (inherit factory defaults)");
  });
});

describe("visibleDelegationFields", () => {
  it("off: only Delegate and Implementer", () => {
    expect(
      visibleDelegationFields({ enabled: false, implementerRunner: "claude" }),
    ).toEqual({
      top: ["enabled", "implementerRunner"],
      implementer: [],
      when: [],
      advanced: [],
    });
  });

  it("a Claude subagent shows its model and effort, a Paseo agent its own four", () => {
    expect(
      visibleDelegationFields({ enabled: true, implementerRunner: "claude" })
        .implementer,
    ).toEqual(["implementerModel", "implementerEffort"]);
    const paseo = visibleDelegationFields({
      enabled: true,
      implementerRunner: "paseo",
    });
    expect(paseo.implementer).toEqual([
      "paseoProvider",
      "paseoModel",
      "paseoThinkingOptionId",
      "implementerUnattended",
    ]);
    expect(paseo.when).toEqual(["when", "review"]);
    expect(paseo.advanced).toHaveLength(5);
  });
});

describe("stageWorker and withDelegationField", () => {
  it("picks the pinned worker, else the role's, else an implement worker", () => {
    const view = {
      workerAgents: {
        a: { role: "implement", model: "m", thinking: null, delegation: {} },
        b: { role: "review", model: "m", thinking: null, delegation: {} },
      },
    };
    expect(stageWorker(view, { role: "review" })?.id).toBe("b");
    expect(stageWorker(view, { role: "spec" })?.id).toBe("a");
    expect(stageWorker(view, { role: "review", worker: "a" })?.id).toBe("a");
    expect(stageWorker(view, { role: "review", worker: "x" })).toBeNull();
  });

  it("an emptied delegation is undefined, so the key leaves the file", () => {
    expect(withDelegationField({ enabled: true }, "enabled", undefined)).toBe(
      undefined,
    );
    expect(withDelegationField(undefined, "when", "aggressive")).toEqual({
      when: "aggressive",
    });
  });
});

describe("stageWorker with a project", () => {
  const agent = (role: string) => ({
    role,
    model: "m",
    thinking: null,
    delegation: {},
  });
  const view = {
    workerAgents: {
      dream: agent("implement"),
      dreamreview: agent("review"),
      pinned: agent("implement"),
      default: agent("implement"),
    },
    projectWorkers: {
      p1: { implement: "dream", byRole: { review: "dreamreview" } },
      p2: { implement: "default", byRole: {} },
      p3: { implement: "default", byRole: {} },
    },
  };

  it("the pinned worker, else the project's worker for the role, else its implement worker", () => {
    expect(
      stageWorker(view, { role: "review", worker: "pinned" }, "p1")?.id,
    ).toBe("pinned");
    expect(stageWorker(view, { role: "review" }, "p1")?.id).toBe("dreamreview");
    expect(stageWorker(view, { role: "spec" }, "p1")?.id).toBe("dream");
    expect(stageWorker(view, { role: "spec" }, "p2")?.id).toBe("default");
    expect(stageWorker(view, { role: "spec" }, "gone")?.id).toBeTruthy();
  });

  it("names the worker level by the project, unless the worker serves several", () => {
    expect(projectsServedBy("default", view.projectWorkers)).toBe(2);
    expect(
      workerSourceName("dream", "Dream", "DreamMMO", view.projectWorkers),
    ).toBe("DreamMMO");
    expect(
      workerSourceName("default", "Default", "tdwey", view.projectWorkers),
    ).toBe("Default");
  });
});
