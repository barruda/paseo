// CUSTOM(factory): what the stage panel's Inherit choices say and which delegation fields show.
import { describe, expect, it } from "vitest";
import {
  HOST_DELEGATION_DEFAULTS,
  inheritLabel,
  inheritedDelegation,
  sourceLabel,
  stageWorker,
  visibleDelegationFields,
  withDelegationField,
} from "../client/stage-agent";
import { pipelineStrings } from "../client/pipeline-strings";

const words = pipelineStrings("en");

describe("inheritedDelegation", () => {
  const worker = {
    name: "paseo",
    delegation: { implementerModel: "opus" as const },
  };
  it("takes the worker's value, then the factory default's, then the host's", () => {
    const inherited = inheritedDelegation(worker, {
      implementerModel: "haiku",
      implementerEffort: "high",
    });
    expect(inherited.implementerModel).toEqual({
      value: "opus",
      source: { kind: "worker", name: "paseo" },
    });
    expect(inherited.implementerEffort).toEqual({
      value: "high",
      source: { kind: "default" },
    });
    expect(inherited.when).toEqual({
      value: "balanced",
      source: { kind: "host" },
    });
  });

  it("without a worker or defaults every field is the host's, and the host can be replaced", () => {
    const inherited = inheritedDelegation(null, undefined);
    expect(Object.keys(inherited).sort()).toEqual(
      Object.keys(HOST_DELEGATION_DEFAULTS).sort(),
    );
    expect(inherited.implementerModel.source.kind).toBe("host");
    expect(
      inheritedDelegation(null, undefined, {
        ...HOST_DELEGATION_DEFAULTS,
        implementerModel: "haiku",
      }).implementerModel.value,
    ).toBe("haiku");
  });
});

describe("source labels", () => {
  it("names the worker, the factory default and the host", () => {
    expect(sourceLabel({ kind: "worker", name: "paseo" }, words)).toBe(
      "worker paseo",
    );
    expect(sourceLabel({ kind: "default" }, words)).toBe("factory default");
    expect(sourceLabel({ kind: "host" }, words)).toBe("host");
    expect(
      inheritLabel(
        words.inheritValueFrom,
        "sonnet",
        { kind: "worker", name: "paseo" },
        words,
      ),
    ).toBe("Inherit · sonnet (worker paseo)");
    expect(
      inheritLabel(
        words.inheritValueFrom,
        "medium",
        { kind: "default" },
        words,
      ),
    ).toBe("Inherit · medium (factory default)");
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
