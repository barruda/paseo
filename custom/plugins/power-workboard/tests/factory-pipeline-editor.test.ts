// CUSTOM(factory): the pipeline editor's writes (docs/factory.md, ticket 14): Save writes
// pipelines/<id>.yaml through the factory writer and commits; the autonomy comboboxes set or
// remove `autonomy` in pipelines/<id>.yaml and projects/<id>.yaml.
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  autonomyOfChoice,
  autonomyOptions,
  autonomySummary,
  INHERIT_AUTONOMY,
  pipelineInheritedAutonomy,
  projectInheritedAutonomy,
} from "../client/pipeline-view";
import { pipelineStrings } from "../client/pipeline-strings";
import {
  FACTORY_CHANGED_ERROR,
  FACTORY_PIPELINE_MISSING_ERROR,
  FACTORY_PM_STAGE_PRESET_ERROR,
  FACTORY_PRESET_MISSING_ERROR,
  FACTORY_WORKER_MISSING_ERROR,
  FACTORY_RENAME_COLLISION_ERROR,
  renameCollides,
} from "../server/factory/shadow";
import {
  factoryPipelinesView,
  projectRoleWorkers,
} from "../shared/factory/active";
import {
  moveNode,
  renameStage,
  startDraft,
  updateStage,
  type PipelineDraft,
} from "../shared/factory/pipeline-edit";
import {
  factoryAgentSettingsSaveRpc,
  factoryPipelineCustomizeRpc,
  factoryPipelineSaveRpc,
  factoryPipelinesRpc,
  factoryProjectPipelineSetRpc,
  factoryPresetApplyRpc,
  factoryPresetDeleteRpc,
  factoryPresetSaveRpc,
} from "../shared/rpc";
import {
  boot,
  disposeBooted,
  gitLog,
  gitOut,
  readRoot,
  temp,
  type Booted,
} from "./factory-boot";

afterEach(disposeBooted);

const FLOW = `# yaml-language-server: $schema=../.schema/pipeline.json
description: The fixture's two-step flow
start: implement
stages:
  # Write the code.
  implement:
    role: implement
    prompt: Implement it.
    to: check # then the checks
  check:
    role: verify # evidence, always
    to:
      - stage: deliver
        when: Every check passed.
      - stage: implement
        when: A check failed.
# Editor positions only.
layout:
  implement: { x: 0, y: 0 }
  check: { x: 0, y: 128 }
  deliver: { x: 0, y: 256 }
`;

const PM_STANDARD = `---
model: claude/claude-sonnet-5-5
thinking: high
autonomy: cautious # the board's preset
---

You are the factory's Project Manager.
`;

const bootFlow = () =>
  boot({
    files: {
      "pipelines/flow.yaml": FLOW,
      "pm/worker.md": PM_STANDARD,
      "roles/verify.md": "Verify it, with evidence.\n",
    },
  });

const view = (s: Booted) =>
  factoryPipelinesRpc.output.parse(factoryPipelinesView(s.factory.applied()!));

const draftOf = (s: Booted) => startDraft(view(s).pipelines.flow!);
const save = (s: Booted, draft: PipelineDraft) => {
  const input = factoryPipelineSaveRpc.input.parse({
    id: "flow",
    base: draft.base,
    pipeline: draft.pipeline,
    renames: draft.renames,
  });
  return s.factory.writePipeline(
    input.id,
    input.base,
    input.pipeline,
    input.renames,
  );
};
const ok = (result: PipelineDraft | { error: string }): PipelineDraft => {
  if ("error" in result) throw new Error(result.error);
  return result;
};

describe("pipeline editor: Save", () => {
  it("writes the edits into the commented YAML, renames keys in place, and commits", async () => {
    const s = await bootFlow();
    let draft = ok(renameStage(draftOf(s), "check", "verify"));
    draft = updateStage(draft, "verify", { session: "fresh", maxVisits: 4 });
    draft = moveNode(
      draft,
      "implement",
      { x: 40, y: 0 },
      draft.pipeline.layout!,
    );
    await save(s, draft);

    expect(await readRoot(s.root, "pipelines/flow.yaml"))
      .toBe(`# yaml-language-server: $schema=../.schema/pipeline.json
description: The fixture's two-step flow
start: implement
stages:
  # Write the code.
  implement:
    role: implement
    prompt: Implement it.
    to: verify # then the checks
  verify:
    role: verify # evidence, always
    to:
      - stage: deliver
        when: Every check passed.
      - stage: implement
        when: A check failed.
    session: fresh
    maxVisits: 4
# Editor positions only.
layout:
  implement: { x: 40, y: 0 }
  verify: { x: 0, y: 128 }
  deliver: { x: 0, y: 256 }
`);
    expect(gitLog(s.root)[0]).toBe("ui: pipelines/flow stages, layout");
    expect(gitOut(s.root, "status", "--porcelain")).toBe("");
    // The reply already reads the new pipeline.
    expect(view(s).pipelines.flow!.stages.verify).toMatchObject({
      role: "verify",
      session: "fresh",
    });
  });

  it("writes a stage's model, thinking and nested delegation, and removes them when emptied", async () => {
    const s = await bootFlow();
    let draft = updateStage(draftOf(s), "implement", {
      model: "claude/claude-opus-5-5",
      thinking: "high",
      delegation: { enabled: true, when: "aggressive" },
    });
    await save(s, draft);
    const written = await readRoot(s.root, "pipelines/flow.yaml");
    expect(written).toContain("model: claude/claude-opus-5-5");
    expect(written).toContain("thinking: high");
    expect(written).toMatch(
      /delegation:\s+enabled: true\s+when: aggressive|delegation: \{/,
    );
    expect(view(s).pipelines.flow!.stages.implement).toMatchObject({
      model: "claude/claude-opus-5-5",
      thinking: "high",
      delegation: { enabled: true, when: "aggressive" },
    });
    // One field removed, then every field: the key leaves the file, and Inherit removes the rest.
    draft = draftOf(s);
    draft = updateStage(draft, "implement", {
      delegation: { enabled: true },
    });
    await save(s, draft);
    expect(view(s).pipelines.flow!.stages.implement.delegation).toEqual({
      enabled: true,
    });
    draft = updateStage(draftOf(s), "implement", {
      delegation: undefined,
      model: undefined,
      thinking: undefined,
    });
    await save(s, draft);
    const cleared = await readRoot(s.root, "pipelines/flow.yaml");
    expect(cleared).not.toMatch(/delegation|model:|thinking:/);
    expect(view(s).pipelines.flow!.stages.implement).toEqual({
      role: "implement",
      prompt: "Implement it.",
      to: "check",
    });
    expect(gitOut(s.root, "status", "--porcelain")).toBe("");
  });

  it("the view carries each worker's model, thinking and own delegation, and the defaults'", async () => {
    const s = await boot({
      files: {
        "pipelines/flow.yaml": FLOW,
        "roles/verify.md": "Verify it, with evidence.\n",
        "factory.yaml": `schemaVersion: pwb/v1alpha1
name: active-fixture
defaults:
  worker:
    model: claude/claude-opus-5-5
    thinking: medium
    delegation: { enabled: true, review: true }
`,
        "workers/night/worker.md": `---
name: Night
project: proj
model: claude/claude-sonnet-5-5
schedule: automatic
delegation: { review: false }
---

Work at night, from the factory.
`,
      },
    });
    const current = view(s);
    expect(current.workerAgents).toEqual({
      night: {
        role: "implement",
        model: "claude/claude-sonnet-5-5",
        thinking: "medium",
        delegation: { review: false },
        own: {
          model: "claude/claude-sonnet-5-5",
          delegation: { review: false },
        },
      },
    });
    expect(current.defaultDelegation).toEqual({ enabled: true, review: true });
    expect(current.workers).toEqual({ night: "Night" });
  });

  it("writes nothing and commits nothing when the draft is unchanged", async () => {
    const s = await bootFlow();
    await save(s, draftOf(s));
    expect(gitLog(s.root)).toEqual(["fixture"]);
  });

  it("refuses a rename onto a base stage that keeps its id, before writing anything", async () => {
    const s = await bootFlow();
    const draft = draftOf(s);
    // What an old client could send: check removed, implement renamed to check.
    const { check: _removed, ...stages } = draft.pipeline.stages;
    const pipeline = {
      ...draft.pipeline,
      start: "check",
      stages: { check: { ...stages.implement!, to: "deliver" } },
      layout: undefined,
    };
    await expect(
      save(s, { ...draft, pipeline, renames: { implement: "check" } }),
    ).rejects.toThrow(FACTORY_RENAME_COLLISION_ERROR);
    expect(await readRoot(s.root, "pipelines/flow.yaml")).toBe(FLOW);
    expect(gitLog(s.root)).toEqual(["fixture"]);
    expect(gitOut(s.root, "status", "--porcelain")).toBe("");
    // Two renames onto one id collide too; a swap does not.
    const base = draft.base;
    expect(renameCollides(base, { implement: "x", check: "x" })).toBe(true);
    expect(
      renameCollides(base, { implement: "check", check: "implement" }),
    ).toBe(false);
    expect(renameCollides(base, { implement: "build" })).toBe(false);
  });

  it("swaps two stage ids in place", async () => {
    const s = await bootFlow();
    let draft = ok(renameStage(draftOf(s), "implement", "tmp"));
    draft = ok(renameStage(draft, "check", "implement"));
    draft = ok(renameStage(draft, "tmp", "check"));
    expect(draft.renames).toEqual({ implement: "check", check: "implement" });
    await save(s, draft);
    const text = await readRoot(s.root, "pipelines/flow.yaml");
    expect(text).toContain(`stages:
  # Write the code.
  check:
    role: implement
    prompt: Implement it.
    to: implement # then the checks
  implement:
    role: verify # evidence, always
    to:
      - stage: deliver
        when: Every check passed.
      - stage: check
        when: A check failed.`);
    expect(text).toContain("start: check\n");
    expect(view(s).pipelines.flow!.start).toBe("check");
    expect(gitLog(s.root)[0]).toBe("ui: pipelines/flow stages, layout, start");
  });

  it("refuses a draft whose base is no longer the file", async () => {
    const s = await bootFlow();
    const draft = draftOf(s);
    const stale = {
      ...draft,
      base: { ...draft.base, description: "Older" },
      pipeline: { ...draft.pipeline, description: "Mine" },
    };
    await expect(save(s, stale)).rejects.toThrow(FACTORY_CHANGED_ERROR);
    await expect(
      s.factory.writePipeline("gone", draft.base, draft.pipeline, {}),
    ).rejects.toThrow(FACTORY_PIPELINE_MISSING_ERROR);
    expect(gitLog(s.root)).toEqual(["fixture"]);
  });

  it("undoes an edit the factory rejects across files (a pinned worker that does not exist)", async () => {
    const s = await bootFlow();
    const draft = updateStage(draftOf(s), "check", { worker: "ghost" });
    await expect(save(s, draft)).rejects.toThrow(
      /The factory edit is invalid: pipelines\/flow\.yaml/,
    );
    expect(await readRoot(s.root, "pipelines/flow.yaml")).toBe(FLOW);
    expect(gitLog(s.root)).toEqual(["fixture"]);
  });

  it("keeps an autonomy set meanwhile: Save never writes the key", async () => {
    const s = await bootFlow();
    const draft = updateStage(draftOf(s), "implement", { session: "fresh" });
    await s.factory.setAutonomy("pipeline", "flow", "autonomous");
    await save(s, draft);
    const text = await readRoot(s.root, "pipelines/flow.yaml");
    expect(text).toContain("autonomy: autonomous");
    expect(text).toContain("    session: fresh\n");
  });
});

describe("pipeline editor: autonomy", () => {
  const s_ = pipelineStrings("pt");

  it("shows the inherited value: pipeline from pm/worker.md, project from its pipeline", async () => {
    const s = await bootFlow();
    let current = view(s);
    expect(current.pmAutonomy).toBe("cautious");
    expect(pipelineInheritedAutonomy(current)).toBe("cautious");
    // Project p runs `simple`, which sets none: it inherits pm/worker.md's.
    expect(projectInheritedAutonomy(current, "p")).toBe("cautious");
    expect(
      autonomyOptions(projectInheritedAutonomy(current, "p"), s_)[0],
    ).toEqual({
      value: INHERIT_AUTONOMY,
      label: "Herdar (Cauteloso)",
    });
    await s.factory.setAutonomy("pipeline", "simple", "autonomous");
    current = view(s);
    expect(projectInheritedAutonomy(current, "p")).toBe("autonomous");
    expect(
      autonomyOptions(projectInheritedAutonomy(current, "p"), s_)[0].label,
    ).toBe("Herdar (Autônomo)");
    // With nothing set anywhere, Padrão.
    expect(pipelineInheritedAutonomy({ ...current, pmAutonomy: null })).toBe(
      "standard",
    );
  });

  it("a pipeline preset is written and committed; Herdar removes the key", async () => {
    const s = await bootFlow();
    await s.factory.setAutonomy("pipeline", "flow", "standard");
    expect(await readRoot(s.root, "pipelines/flow.yaml")).toContain(
      "\nautonomy: standard\n",
    );
    expect(gitLog(s.root)[0]).toBe("ui: pipelines/flow autonomy");
    expect(view(s).pipelines.flow!.autonomy).toBe("standard");

    await s.factory.setAutonomy(
      "pipeline",
      "flow",
      autonomyOfChoice("inherit"),
    );
    expect(await readRoot(s.root, "pipelines/flow.yaml")).toBe(FLOW);
    expect(gitLog(s.root).slice(0, 2)).toEqual([
      "ui: pipelines/flow autonomy",
      "ui: pipelines/flow autonomy",
    ]);
    expect(view(s).pipelines.flow!.autonomy).toBeUndefined();
    // Inherit again is no edit.
    await s.factory.setAutonomy("pipeline", "flow", null);
    expect(gitLog(s.root)).toHaveLength(3);
  });

  it("a project preset goes to its projects/<id>.yaml, keeping its comments", async () => {
    const s = await bootFlow();
    await s.factory.setAutonomy("project", "p", "autonomous");
    const text = await readRoot(s.root, "projects/proj.yaml");
    expect(text).toContain("# The fixture project.");
    expect(text).toContain("  action: review # the PM reviews first");
    expect(text).toContain("\nautonomy: autonomous\n");
    expect(gitLog(s.root)[0]).toBe("ui: projects/proj autonomy");
    expect(view(s).projectAutonomy).toEqual({ p: "autonomous" });
    expect(s.factory.applied()!.compiled.projects[0]!.autonomy).toBe(
      "autonomous",
    );

    await s.factory.setAutonomy("project", "p", null);
    expect(await readRoot(s.root, "projects/proj.yaml")).not.toContain(
      "autonomy",
    );
    expect(view(s).projectAutonomy).toEqual({});
    expect(gitLog(s.root)).toHaveLength(3);
  });

  it("a project with no file gets one with its path and the preset", async () => {
    const s = await bootFlow();
    const other = path.join(await temp("pwb-editor-"), "other-app");
    await mkdir(other);
    s.inventory.projects.push({
      id: "q",
      name: "Other",
      directory: other,
      isGit: false,
    });
    await s.board.refresh();
    await s.factory.setAutonomy("project", "q", null);
    expect(gitLog(s.root)).toEqual(["fixture"]);
    await s.factory.setAutonomy("project", "q", "cautious");
    const text = await readRoot(s.root, "projects/other-app.yaml");
    expect(text).toContain(`path: ${JSON.stringify(other)}`);
    expect(text).toContain("autonomy: cautious");
    expect(gitLog(s.root)[0]).toBe("ui: add projects/other-app");
    expect(view(s).projectAutonomy).toMatchObject({ q: "cautious" });
  });

  it("the summary line comes from the preset's data", () => {
    expect(autonomySummary("autonomous", s_)).toBe(
      "O usuário decide: decisões de produto; ações sem backup e sem volta. Disjuntor: 15 min.",
    );
    expect(autonomySummary("cautious", s_)).toMatch(/Disjuntor: desligado\.$/);
    expect(autonomySummary("standard", pipelineStrings("en"))).toBe(
      "The user decides: the merge ok of a critical project; product decisions; actions with no backup and no revert. Breaker: 15 min.",
    );
  });
});

// CUSTOM(factory): presets and the agent settings of workers and defaults.
describe("presets: writes and view", () => {
  const FAST = `name: Fast
description: Cheap and quick
model: claude/claude-haiku-4-5
thinking: low
delegation: { when: aggressive }
`;
  const PM_FLOW = `start: review
stages:
  review:
    role: pm
    prompt: Review it.
    to: deliver
`;
  const bootPresets = () =>
    boot({
      files: {
        "pipelines/flow.yaml": FLOW,
        "pipelines/pmflow.yaml": PM_FLOW,
        "pm/worker.md": PM_STANDARD,
        "roles/verify.md": "Verify it, with evidence.\n",
        "presets/fast.yaml": FAST,
        "presets/deep.yaml": "name: Deep\nthinking: high\n",
      },
    });
  const agent = (s: Booted, input: unknown) => {
    const { target, ...change } =
      factoryAgentSettingsSaveRpc.input.parse(input);
    return s.factory.saveAgentSettings(target, change);
  };
  const apply = (s: Booted, input: unknown) => {
    const parsed = factoryPresetApplyRpc.input.parse(input);
    return s.factory.applyPreset(
      parsed.id,
      parsed.targets,
      parsed.clearOverrides,
    );
  };

  it("the view lists presets with who uses them, the defaults' and workers' own values, and no host delegation", async () => {
    const s = await bootPresets();
    await agent(s, {
      target: { kind: "worker", id: "night" },
      preset: "fast",
    });
    await apply(s, {
      id: "deep",
      targets: [
        { kind: "stage", pipeline: "flow", stage: "check" },
        { kind: "defaults" },
      ],
      clearOverrides: false,
    });
    const current = view(s);
    expect(current.hostDelegation).toBeNull();
    expect(current.presets!.fast).toEqual({
      name: "Fast",
      description: "Cheap and quick",
      model: "claude/claude-haiku-4-5",
      thinking: "low",
      delegation: { when: "aggressive" },
      usedBy: [{ kind: "worker", id: "night" }],
    });
    expect(current.presets!.deep!.usedBy).toEqual([
      { kind: "defaults" },
      { kind: "stage", pipeline: "flow", stage: "check" },
    ]);
    expect(current.defaults).toEqual({
      preset: "deep",
      model: "claude/claude-opus-5-5",
      thinking: "medium",
    });
    expect(current.workerAgents!.night!.own).toMatchObject({ preset: "fast" });
    // Effective: the worker's own model and thinking beat its preset's.
    expect(current.workerAgents!.night).toMatchObject({
      model: "claude/claude-sonnet-5-5",
      thinking: "high",
      delegation: { when: "aggressive" },
    });
  });

  it("agentSettings.save sets and removes keys of a worker, one commit each, other keys kept", async () => {
    const s = await bootPresets();
    await agent(s, {
      target: { kind: "worker", id: "night" },
      preset: "fast",
      delegation: { enabled: true },
    });
    const written = await readRoot(s.root, "workers/night/worker.md");
    expect(written).toContain("preset: fast");
    expect(written).toMatch(/delegation:\s+enabled: true|delegation: \{/);
    expect(written).toContain("# The night shift runs on Sonnet.");
    expect(gitLog(s.root)).toEqual([
      "ui: workers/night preset, delegation",
      "fixture",
    ]);
    // Omitted keys stay; null removes; an empty delegation removes too.
    await agent(s, {
      target: { kind: "worker", id: "night" },
      model: null,
      delegation: {},
    });
    const after = await readRoot(s.root, "workers/night/worker.md");
    expect(after).toContain("preset: fast");
    expect(after).not.toMatch(/delegation|model:/);
    expect(after).toContain("thinking: high");
    expect(gitOut(s.root, "status", "--porcelain")).toBe("");
  });

  it("agentSettings.save writes defaults.worker keeping its other keys", async () => {
    const s = await bootPresets();
    await agent(s, {
      target: { kind: "defaults" },
      preset: "deep",
      thinking: null,
      delegation: { review: false },
    });
    const text = await readRoot(s.root, "factory.yaml");
    expect(text).toContain("preset: deep");
    expect(text).toContain("model: claude/claude-opus-5-5");
    expect(text).not.toContain("thinking:");
    expect(text).toContain("action: notify");
    expect(view(s).defaults).toEqual({
      preset: "deep",
      model: "claude/claude-opus-5-5",
      delegation: { review: false },
    });
    expect(gitLog(s.root)).toHaveLength(2);
  });

  it("agentSettings.save refuses an unknown preset or worker and writes nothing", async () => {
    const s = await bootPresets();
    await expect(
      agent(s, { target: { kind: "defaults" }, preset: "nope" }),
    ).rejects.toThrow(FACTORY_PRESET_MISSING_ERROR);
    await expect(
      agent(s, { target: { kind: "worker", id: "ghost" }, model: null }),
    ).rejects.toThrow(FACTORY_WORKER_MISSING_ERROR);
    expect(gitLog(s.root)).toEqual(["fixture"]);
    expect(gitOut(s.root, "status", "--porcelain")).toBe("");
  });

  it("presets.save creates, updates, and refuses a stale base", async () => {
    const s = await bootPresets();
    const save = (input: unknown) => {
      const parsed = factoryPresetSaveRpc.input.parse(input);
      return s.factory.savePreset(parsed.id, parsed.base, parsed.preset);
    };
    await save({
      id: "new-one",
      base: null,
      preset: { name: "New", model: "codex/gpt-5" },
    });
    expect(await readRoot(s.root, "presets/new-one.yaml")).toBe(
      "# yaml-language-server: $schema=../.schema/preset.json\n\nname: New\nmodel: codex/gpt-5\n",
    );
    expect(gitLog(s.root)[0]).toBe("ui: add presets/new-one");
    // Update keeps comments of untouched keys.
    const base = view(s).presets!.fast!;
    const { usedBy: _usedBy, ...baseFile } = base;
    await save({
      id: "fast",
      base: {
        name: baseFile.name,
        description: baseFile.description,
        model: baseFile.model,
        thinking: baseFile.thinking,
        delegation: baseFile.delegation,
      },
      preset: {
        name: "Fast!",
        model: "claude/claude-haiku-4-5",
        thinking: "low",
        delegation: { when: "aggressive" },
        description: "Cheap and quick",
      },
    });
    const updated = await readRoot(s.root, "presets/fast.yaml");
    expect(updated).toContain("name: Fast!");
    expect(gitLog(s.root)[0]).toBe("ui: presets/fast name");
    // A base that is not what the file holds is a conflict; so is "new" over an existing file.
    await expect(
      save({ id: "fast", base: { name: "Old" }, preset: { name: "X" } }),
    ).rejects.toThrow(FACTORY_CHANGED_ERROR);
    await expect(
      save({ id: "deep", base: null, preset: { name: "X" } }),
    ).rejects.toThrow(FACTORY_CHANGED_ERROR);
    expect(await readRoot(s.root, "presets/fast.yaml")).toBe(updated);
    expect(gitOut(s.root, "status", "--porcelain")).toBe("");
  });

  it("presets.delete refuses while anything uses the preset, naming the users, then deletes it", async () => {
    const s = await bootPresets();
    await apply(s, {
      id: "fast",
      targets: [
        { kind: "worker", id: "night" },
        { kind: "stage", pipeline: "flow", stage: "implement" },
        { kind: "defaults" },
      ],
      clearOverrides: false,
    });
    const del = (id: string) =>
      s.factory.deletePreset(factoryPresetDeleteRpc.input.parse({ id }).id);
    await expect(del("fast")).rejects.toThrow(
      'The preset "fast" is still used by: defaults, worker night, stage flow/implement',
    );
    expect(await readRoot(s.root, "presets/fast.yaml")).toBe(FAST);
    await expect(del("ghost")).rejects.toThrow(FACTORY_PRESET_MISSING_ERROR);
    const commits = gitLog(s.root).length;
    await del("deep");
    expect(gitLog(s.root)).toHaveLength(commits + 1);
    expect(gitLog(s.root)[0]).toBe("ui: remove presets/deep");
    expect(Object.keys(view(s).presets!)).toEqual(["fast"]);
    expect(gitOut(s.root, "status", "--porcelain")).toBe("");
  });

  it("presets.apply sets preset on every target in one commit and keeps their own values", async () => {
    const s = await bootPresets();
    await apply(s, {
      id: "fast",
      targets: [
        { kind: "worker", id: "night" },
        { kind: "stage", pipeline: "flow", stage: "implement" },
        { kind: "stage", pipeline: "flow", stage: "check" },
        { kind: "stage", pipeline: "flow", stage: "check" },
        { kind: "defaults" },
      ],
      clearOverrides: false,
    });
    expect(gitLog(s.root)).toEqual([
      "ui: apply preset fast to 5 targets",
      "fixture",
    ]);
    const worker = await readRoot(s.root, "workers/night/worker.md");
    expect(worker).toContain("preset: fast");
    expect(worker).toContain("model: claude/claude-sonnet-5-5");
    const flow = await readRoot(s.root, "pipelines/flow.yaml");
    expect(flow.match(/preset: fast/g)).toHaveLength(2);
    expect(await readRoot(s.root, "factory.yaml")).toContain("preset: fast");
    expect(gitOut(s.root, "status", "--porcelain")).toBe("");
  });

  it("presets.apply with clearOverrides removes the targets' own model, thinking and delegation", async () => {
    const s = await bootPresets();
    await agent(s, {
      target: { kind: "worker", id: "night" },
      delegation: { review: false },
    });
    const before = gitLog(s.root).length;
    await apply(s, {
      id: "fast",
      targets: [
        { kind: "worker", id: "night" },
        { kind: "defaults" },
        { kind: "stage", pipeline: "flow", stage: "implement" },
      ],
      clearOverrides: true,
    });
    expect(gitLog(s.root)).toHaveLength(before + 1);
    expect(gitLog(s.root)[0]).toBe(
      "ui: apply preset fast to 3 targets (overrides cleared)",
    );
    const worker = await readRoot(s.root, "workers/night/worker.md");
    expect(worker).toContain("preset: fast");
    expect(worker).not.toMatch(/model:|thinking:|delegation/);
    const defaults = await readRoot(s.root, "factory.yaml");
    expect(defaults).toContain("preset: fast");
    expect(defaults).not.toMatch(/model:|thinking:/);
    expect(defaults).toContain("action: notify");
    // The preset's values now take effect.
    expect(view(s).workerAgents!.night).toMatchObject({
      model: "claude/claude-haiku-4-5",
      thinking: "low",
      delegation: { when: "aggressive" },
    });
  });

  it("presets.apply refuses a pm stage, an unknown preset or target, and writes nothing", async () => {
    const s = await bootPresets();
    await expect(
      apply(s, {
        id: "fast",
        targets: [
          { kind: "worker", id: "night" },
          { kind: "stage", pipeline: "pmflow", stage: "review" },
        ],
        clearOverrides: false,
      }),
    ).rejects.toThrow(FACTORY_PM_STAGE_PRESET_ERROR);
    await expect(
      apply(s, {
        id: "nope",
        targets: [{ kind: "defaults" }],
        clearOverrides: false,
      }),
    ).rejects.toThrow(FACTORY_PRESET_MISSING_ERROR);
    await expect(
      apply(s, {
        id: "fast",
        targets: [{ kind: "stage", pipeline: "flow", stage: "ghost" }],
        clearOverrides: false,
      }),
    ).rejects.toThrow("no longer in the factory");
    expect(gitLog(s.root)).toEqual(["fixture"]);
    expect(gitOut(s.root, "status", "--porcelain")).toBe("");
  });
});

describe("pipeline editor: templates", () => {
  const addOther = async (s: Booted, id = "q", dir = "other-app") => {
    const other = path.join(await temp("pwb-editor-"), dir);
    await mkdir(other);
    s.inventory.projects.push({ id, name: id, directory: other, isGit: false });
    await s.board.refresh();
    return other;
  };
  const customize = (s: Booted, raw: Record<string, unknown>) =>
    s.factory.customizePipeline(factoryPipelineCustomizeRpc.input.parse(raw));
  const full = (s: Booted) =>
    factoryPipelinesView(s.factory.applied()!, ["p", "q"]);

  it("copies a pipeline for a project with a file and points the project at it", async () => {
    const s = await bootFlow();
    await customize(s, { projectId: "p", from: "flow" });
    expect(await readRoot(s.root, "pipelines/proj.yaml")).toContain(
      "start: implement",
    );
    const project = await readRoot(s.root, "projects/proj.yaml");
    expect(project).toContain("pipeline: proj\n");
    expect(project).toContain("# The fixture project.");
    expect(gitLog(s.root)).toEqual([
      "ui: customize pipeline flow for proj",
      "fixture",
    ]);
    const current = view(s);
    expect(current.projects.p).toBe("proj");
    expect(current.pipelines.proj).toEqual(current.pipelines.flow);
    expect(current.pipelines.proj!.layout).toEqual(
      current.pipelines.flow!.layout,
    );
    expect(await readRoot(s.root, "pipelines/flow.yaml")).toBe(FLOW);
  });

  it("creates the project file when there is none, and saves the draft's content", async () => {
    const s = await bootFlow();
    const other = await addOther(s);
    const draft = updateStage(draftOf(s), "implement", { session: "fresh" });
    await customize(s, {
      projectId: "q",
      from: "flow",
      pipeline: draft.pipeline,
    });
    expect(await readRoot(s.root, "projects/other-app.yaml")).toContain(
      `path: ${JSON.stringify(other)}`,
    );
    expect(await readRoot(s.root, "projects/other-app.yaml")).toContain(
      "pipeline: other-app\n",
    );
    const copy = await readRoot(s.root, "pipelines/other-app.yaml");
    expect(copy).toContain("session: fresh");
    expect(copy).toContain("layout:");
    expect(gitLog(s.root)[0]).toBe("ui: customize pipeline flow for other-app");
    expect(gitLog(s.root)).toHaveLength(2);
    const current = factoryPipelinesView(s.factory.applied()!, ["p", "q"]);
    expect(current.projects.q).toBe("other-app");
    expect(current.pipelines["other-app"]!.stages.implement!.session).toBe(
      "fresh",
    );
    expect(current.pipelines.flow!.stages.implement!.session).toBeUndefined();
  });

  it("makes the id unique, or takes the one given", async () => {
    const s = await bootFlow();
    await customize(s, { projectId: "p", from: "flow", id: "proj" });
    await customize(s, { projectId: "p", from: "proj" });
    expect(view(s).projects.p).toBe("proj-2");
    await customize(s, { projectId: "p", from: "proj", id: "mine" });
    expect(Object.keys(view(s).pipelines).sort()).toEqual([
      "flow",
      "mine",
      "proj",
      "proj-2",
      "simple",
    ]);
  });

  it("refuses an unknown pipeline, project or id and leaves the factory alone", async () => {
    const s = await bootFlow();
    await expect(
      customize(s, { projectId: "p", from: "nope" }),
    ).rejects.toThrow(FACTORY_PIPELINE_MISSING_ERROR);
    await expect(
      customize(s, { projectId: "zzz", from: "flow" }),
    ).rejects.toThrow("no longer in Paseo");
    expect(() =>
      factoryPipelineCustomizeRpc.input.parse({
        projectId: "p",
        from: "flow",
        id: "Bad Id",
      }),
    ).toThrow();
    expect(gitLog(s.root)).toEqual(["fixture"]);
  });

  it("sets and unsets a project's pipeline", async () => {
    const s = await bootFlow();
    const set = (projectId: string, pipeline: string | null) =>
      s.factory.setProjectPipeline(
        ...(Object.values(
          factoryProjectPipelineSetRpc.input.parse({ projectId, pipeline }),
        ) as [string, string | null]),
      );
    await set("p", "flow");
    expect(view(s).projects.p).toBe("flow");
    expect(gitLog(s.root)[0]).toBe("ui: set pipeline flow for proj");
    await set("p", null);
    expect(await readRoot(s.root, "projects/proj.yaml")).not.toContain(
      "pipeline:",
    );
    expect(view(s).projects.p).toBeUndefined();
    await expect(set("p", "nope")).rejects.toThrow(
      FACTORY_PIPELINE_MISSING_ERROR,
    );
    // No file and no pipeline: nothing to write.
    await addOther(s);
    const before = gitLog(s.root).length;
    await set("q", null);
    expect(gitLog(s.root)).toHaveLength(before);
    await set("q", "flow");
    expect(await readRoot(s.root, "projects/other-app.yaml")).toContain(
      "pipeline: flow",
    );
    expect(gitLog(s.root)[0]).toBe("ui: set pipeline flow for other-app");
  });

  it("lists each pipeline's projects, file-less ones included", async () => {
    const s = await bootFlow();
    await addOther(s);
    expect(full(s).pipelineUsers).toEqual({ simple: ["p"], default: ["q"] });
    await s.factory.setProjectPipeline("q", "flow");
    await s.factory.setProjectPipeline("p", null);
    expect(full(s).pipelineUsers).toEqual({ default: ["p"], flow: ["q"] });
    // Parses as the RPC's output.
    factoryPipelinesRpc.output.parse(full(s));
  });

  it("resolves a project's worker per role as the engine does", () => {
    const worker = (
      id: string,
      role: "implement" | "verify" | "review",
      projectId: string | null,
    ) => ({
      id,
      role,
      config: { projectId },
    });
    const workers = [
      worker("a", "implement", "p"),
      worker("b", "verify", "p"),
      worker("c", "implement", "p"),
      worker("g", "review", null),
    ];
    expect(projectRoleWorkers(workers, "p")).toEqual({
      implement: "a",
      byRole: { implement: "a", verify: "b" },
    });
    // A project with no worker of its own takes the ones with no project.
    expect(projectRoleWorkers(workers, "q")).toEqual({
      implement: null,
      byRole: { review: "g" },
    });
    expect(projectRoleWorkers([], "p")).toEqual({
      implement: null,
      byRole: {},
    });
  });

  it("puts projectWorkers in the view from the compiled workers", async () => {
    const s = await bootFlow();
    await addOther(s);
    expect(full(s).projectWorkers).toEqual({
      p: { implement: "night", byRole: { implement: "night" } },
      q: { implement: null, byRole: {} },
    });
  });
});
