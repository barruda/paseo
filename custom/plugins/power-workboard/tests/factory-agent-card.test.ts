// CUSTOM(factory): the orchestrator's Agent tab in active mode, rendered over a real factory: one
// card, one Save, the delegation modes, and what lands in worker.md.
import { createElement } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import TestRenderer, { act } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PluginSurfaceProps } from "@getpaseo/plugin/client";
import type { FactoryDelegation } from "../shared/factory/delegation";

const daemon = vi.hoisted(() => ({
  calls: {} as Record<string, (input: any) => Promise<unknown>>,
}));
vi.mock("@getpaseo/plugin/client", () => ({
  useRpc: (rpc: { name: string }) => (input: unknown) =>
    daemon.calls[rpc.name]!(input),
  usePaseo: () => ({
    providers: {
      listAvailable: async () => ({
        providers: ["claude", "codex"].map((provider) => ({
          provider,
          available: true,
        })),
      }),
      listModels: async (provider: string) => ({
        models: (provider === "claude"
          ? ["claude-opus-5-5", "claude-sonnet-5-5"]
          : ["gpt-5"]
        ).map((id, index) => ({
          id,
          label: id,
          isDefault: index === 0,
          thinkingOptions: [{ id: "high", label: "High" }],
        })),
      }),
      listModes: async (provider: string) => ({
        modes: (provider === "claude"
          ? ["plan", "bypassPermissions"]
          : ["full-access"]
        ).map((id) => ({ id, label: id })),
      }),
    },
  }),
}));
vi.mock("@getpaseo/plugin/client/react-native", () => {
  const host = (name: string) => (props: Record<string, unknown>) =>
    createElement(name, props);
  return {
    Icon: () => null,
    Modal: Object.assign(host("Modal"), { Content: host("ModalContent") }),
    FlatList: host("FlatList"),
    ScrollView: host("ScrollView"),
    TextInput: host("TextInput"),
    copyText: vi.fn(),
    useToast: () => ({ error: vi.fn(), show: vi.fn() }),
  };
});
vi.mock("@getpaseo/plugin/client/ui", () => {
  const host = (name: string) => (props: Record<string, unknown>) =>
    createElement(name, props);
  return {
    SettingsCard: host("SettingsCard"),
    SettingsRow: host("SettingsRow"),
    SettingsSelect: host("SettingsSelect"),
    SettingsSwitch: host("SettingsSwitch"),
  };
});

import { OrchestratorTab } from "../client/Orchestrators";
import { strings } from "../client/strings";
import { factoryPipelinesView } from "../shared/factory/active";
import {
  factoryAgentSettingsSaveRpc,
  factoryPipelinesRpc,
  type Mutation,
} from "../shared/rpc";
import { profilesGetRpc, profilesSkillsRpc } from "../shared/profiles";
import {
  boot,
  disposeBooted,
  gitLog,
  gitOut,
  readRoot,
  type Booted,
} from "./factory-boot";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const HOST: FactoryDelegation = {
  enabled: true,
  implementerRunner: "paseo",
  paseoProvider: "claude",
  paseoModel: "claude-sonnet-5-6",
  paseoThinkingOptionId: "medium",
  when: "balanced",
};
const GLOBAL_LINE = "Paseo · Sonnet 5.6 · medium · balanced (global)";
const WORKER = (front: string) => `---
name: Night
project: proj
${front}
permission: plan
schedule: automatic
---

Work at night.
`;
const OPUS = "model: claude/claude-opus-5-5";
const FILE = "workers/night/worker.md";

const open: Array<() => void> = [];
afterEach(() => {
  act(() => open.splice(0).forEach((close) => close()));
  disposeBooted();
});

async function openTab(
  front: string,
  files: Record<string, string> = {},
  host = HOST,
) {
  const s: Booted = await boot({ files: { [FILE]: WORKER(front), ...files } });
  const view = () =>
    factoryPipelinesRpc.output.parse({
      ...factoryPipelinesView(s.factory.applied()!),
      hostDelegation: host,
      root: "~/factory",
    });
  daemon.calls = {
    [factoryPipelinesRpc.name]: async () => view(),
    [factoryAgentSettingsSaveRpc.name]: async (input) => {
      const { target, ...change } =
        factoryAgentSettingsSaveRpc.input.parse(input);
      await s.factory.saveAgentSettings(target, change);
      return view();
    },
    [profilesGetRpc.name]: async () => ({
      directory: "/profile",
      systemPrompt: "",
      ownSkills: [],
    }),
    [profilesSkillsRpc.name]: async () => ({ skills: [] }),
  };
  const mutate = vi.fn(async (input: Mutation) => s.board.mutate(input));
  const client = new QueryClient();
  const element = () =>
    createElement(
      QueryClientProvider,
      { client },
      createElement(OrchestratorTab, {
        id: s.board.snapshot().orchestrators[0]!.id,
        board: { ...s.board.snapshot(), factory: s.factory.summary() },
        t: strings("en"),
        theme: { colors: {} } as PluginSurfaceProps["theme"],
        disabled: false,
        mutate,
        onOpenAgent: () => {},
        onDeleted: () => {},
      }),
    );
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(element());
  });
  open.push(() => {
    renderer.unmount();
    client.clear();
  });
  const buttons = () =>
    renderer.root.findAll((node) => (node.type as string) === "Pressable");
  const texts = () =>
    renderer.root
      .findAll((node) => (node.type as string) === "Text")
      .map((node) => [node.props.children].flat().join(""));
  const button = (name: string) => {
    const found = buttons().filter(
      (node) =>
        node.props.accessibilityLabel === name ||
        node.findAll(
          (child) =>
            (child.type as string) === "Text" && child.props.children === name,
        ).length > 0,
    );
    if (!found.length) throw new Error(`No button "${name}"`);
    return found[0]!;
  };
  const press = (name: string) =>
    act(async () => {
      await button(name).props.onPress();
    });
  const labels = () =>
    buttons().map((node) => String(node.props.accessibilityLabel ?? ""));
  /** Opens the select whose label starts with `label` and takes an option. */
  const pick = async (label: string, option: string) => {
    await press(labels().find((name) => name.startsWith(`${label}: `))!);
    await press(option);
  };
  const settled = (check: () => void) =>
    vi.waitFor(async () => {
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 5));
      });
      check();
    });
  const save = async () => {
    await press("Save");
    // The button is off while it saves; the note goes once nothing is left to save.
    await settled(() =>
      expect(texts()).not.toContain(strings("en").panel.unsaved),
    );
    await act(async () => renderer.update(element()));
  };
  await press("Agent");
  await settled(() =>
    expect(labels().some((name) => name.startsWith("Thinking: "))).toBe(true),
  );
  return { s, mutate, texts, labels, pick, save };
}

const count = (labels: string[], prefix: string) =>
  labels.filter((name) => name.startsWith(prefix)).length;

describe("the Agent card", () => {
  it("has each field and Save once, the target note, and no preset picker without presets", async () => {
    const tab = await openTab(OPUS);
    for (const field of ["Provider", "Model", "Thinking", "Permissions"])
      expect(count(tab.labels(), `${field}: `), field).toBe(1);
    expect(tab.texts().filter((text) => text === "Save")).toHaveLength(1);
    expect(tab.texts()).not.toContain("Discard");
    expect(tab.texts()).not.toContain("Stage model");
    expect(count(tab.labels(), "Preset: ")).toBe(0);
    expect(tab.texts()).toContain(
      "Factory is active: Save changes ~/factory/workers/night/worker.md and commits it in git.",
    );
  });

  it("goes through the three delegation modes and saves them in one commit each", async () => {
    const tab = await openTab(OPUS);
    expect(tab.texts()).toContain(GLOBAL_LINE);
    expect(count(tab.labels(), "Implementer: ")).toBe(0);

    await tab.pick("Code delegation", "Off");
    expect(tab.texts()).toContain("Off (this orchestrator)");
    expect(count(tab.labels(), "Implementer: ")).toBe(0);
    await tab.save();
    expect(await readRoot(tab.s.root, FILE)).toContain("enabled: false");
    expect(gitLog(tab.s.root)).toHaveLength(2);
    expect(tab.mutate).not.toHaveBeenCalled();

    await tab.pick("Code delegation", "Custom");
    expect(count(tab.labels(), "Implementer: ")).toBe(1);
    expect(count(tab.labels(), "Delegate: ")).toBe(0);
    await tab.pick("When", "aggressive");
    await tab.save();
    const custom = await readRoot(tab.s.root, FILE);
    expect(custom).toContain("enabled: true");
    expect(custom).toContain("when: aggressive");

    await tab.pick("Code delegation", "Use global");
    expect(tab.texts()).toContain(GLOBAL_LINE);
    await tab.save();
    expect(await readRoot(tab.s.root, FILE)).not.toContain("delegation");
    expect(gitLog(tab.s.root)).toHaveLength(4);
    expect(gitOut(tab.s.root, "status", "--porcelain")).toBe("");
  });

  it("says only that delegation does not apply to another model, and keeps what the file has", async () => {
    const tab = await openTab(
      "model: claude/claude-sonnet-5-5\ndelegation:\n  when: aggressive",
    );
    expect(tab.texts()).toContain("Does not apply to this model");
    expect(count(tab.labels(), "Code delegation: ")).toBe(0);
    expect(tab.texts().join("\n")).not.toMatch(/aggressive|\(global\)/);
    await tab.pick("Thinking", "High");
    await tab.save();
    const text = await readRoot(tab.s.root, FILE);
    expect(text).toContain("thinking: high");
    expect(text).toContain("when: aggressive");
  });

  it("shows the preset picker once a preset exists, and the origin of each value", async () => {
    const tab = await openTab(
      "preset: deep\ndelegation:\n  implementerRunner: paseo",
      {
        "presets/deep.yaml":
          "name: Deep\nmodel: claude/claude-opus-5-5\ndelegation:\n  when: aggressive\n",
        "factory.yaml":
          "schemaVersion: pwb/v1alpha1\nname: active-fixture\ndefaults:\n  worker:\n    model: claude/claude-sonnet-5-5\n    delegation:\n      paseoThinkingOptionId: high\n",
      },
    );
    expect(count(tab.labels(), "Preset: Deep")).toBe(1);
    // Custom: every inherited field names its own source.
    expect(tab.labels()).toContain("When: aggressive (inherit preset Deep)");
    await tab.pick("Code delegation", "Use global");
    expect(tab.texts()).toContain(
      "Paseo · Sonnet 5.6 (global) · high (factory defaults) · aggressive (preset Deep)",
    );
    await tab.pick("Preset", "None");
    expect(tab.texts()).toContain("Does not apply to this model");
    await tab.save();
    expect(await readRoot(tab.s.root, FILE)).not.toMatch(/preset|delegation/);
    expect(gitLog(tab.s.root)).toHaveLength(2);
  });

  it("one Save writes the model and the permission, dropping a mode the new provider lacks", async () => {
    const tab = await openTab(OPUS);
    await tab.pick("Provider", "codex");
    await tab.save();
    const text = await readRoot(tab.s.root, FILE);
    expect(text).toContain("model: codex/gpt-5");
    expect(text).toContain("permission: full");
    expect(tab.mutate).toHaveBeenCalledTimes(1);
    expect(tab.s.board.snapshot().orchestrators[0]).toMatchObject({
      provider: "codex/gpt-5",
      modeId: null,
    });
  });

  it("writes an explicit default thinking over an inherited one", async () => {
    const tab = await openTab(OPUS);
    expect(tab.labels()).toContain(
      "Thinking: medium (inherit factory defaults)",
    );
    await tab.pick("Thinking", "Default");
    await tab.save();
    expect(await readRoot(tab.s.root, FILE)).toContain("thinking: null");
    expect(await readRoot(tab.s.root, FILE)).toContain(OPUS);
  });
});
