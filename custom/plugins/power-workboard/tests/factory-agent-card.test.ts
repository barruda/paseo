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
  /** Set to hold the answer of listModes("codex") / listModels("codex"). */
  modesGate: null as Promise<void> | null,
  modelsGate: null as Promise<void> | null,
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
      listModels: async (provider: string) => {
        if (provider === "codex") await daemon.modelsGate;
        return {
          models: (provider === "claude"
            ? ["claude-opus-5-5", "claude-sonnet-5-5"]
            : ["gpt-5"]
          ).map((id, index) => ({
            id,
            label: id,
            isDefault: index === 0,
            thinkingOptions: [{ id: "high", label: "High" }],
          })),
        };
      },
      listModes: async (provider: string) => {
        if (provider === "codex") await daemon.modesGate;
        return {
          modes: (provider === "claude"
            ? ["plan", "bypassPermissions"]
            : ["full-access"]
          ).map((id) => ({ id, label: id })),
        };
      },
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
  daemon.modesGate = daemon.modelsGate = null;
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
  /** `gate` holds the board's save; `fail` makes it answer as WorkboardScreen does on an error. */
  const board = { gate: null as Promise<void> | null, fail: false };
  // `files` may add workers: the tab is always Night's.
  const id = s.board
    .snapshot()
    .orchestrators.find((o) => o.name === "Night")!.id;
  const mutate = vi.fn(async (input: Mutation) => {
    await board.gate;
    return board.fail ? undefined : s.board.mutate(input);
  });
  const client = new QueryClient();
  const element = () =>
    createElement(
      QueryClientProvider,
      { client },
      createElement(OrchestratorTab, {
        id,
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
  const remount = async () => {
    await act(async () => renderer.unmount());
    await act(async () => {
      renderer = TestRenderer.create(element());
    });
  };
  const type = (from: string, to: string) =>
    act(async () => {
      renderer.root
        .findAll(
          (node) =>
            (node.type as string) === "TextInput" && node.props.value === from,
        )[0]!
        .props.onChangeText(to);
    });
  const rerender = () => act(async () => renderer.update(element()));
  /** The Thinking select of AgentFields, what the tab shows when it knows no worker. */
  const agentFields = () =>
    renderer.root.findAll(
      (node) =>
        (node.type as string) === "SettingsSelect" &&
        node.props.label === "Thinking",
    );
  const unsaved = () => texts().includes(strings("en").panel.unsaved);
  await press("Agent");
  await settled(() =>
    expect(labels().some((name) => name.startsWith("Thinking: "))).toBe(true),
  );
  return {
    s,
    id,
    mutate,
    board,
    texts,
    labels,
    button,
    press,
    pick,
    save,
    settled,
    remount,
    rerender,
    type,
    unsaved,
    agentFields,
  };
}

const count = (labels: string[], prefix: string) =>
  labels.filter((name) => name.startsWith(prefix)).length;

const hold = () => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  return { gate, release };
};
const night = (tab: Awaited<ReturnType<typeof openTab>>) =>
  tab.s.board.snapshot().orchestrators.find((o) => o.id === tab.id)!;

const DAY_FILE = "workers/day/worker.md";
const DAY = WORKER("model: claude/claude-sonnet-5-5").replace("Night", "Day");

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

describe("the Agent card's Save against late and failed answers", () => {
  it("a name saved after a bulk Set agent, over the cached view, keeps the new agent", async () => {
    const tab = await openTab(OPUS);
    await act(async () => {
      await tab.s.board.mutate({
        action: "orchestrators-set-agent",
        ids: [night(tab).id],
        provider: "codex/gpt-5",
        modeId: null,
        thinkingOptionId: "high",
      });
    });
    await tab.remount();
    await tab.press("General");
    await tab.type("Night", "Night 2");
    await tab.save();
    const text = await readRoot(tab.s.root, FILE);
    expect(text).toContain("name: Night 2");
    expect(text).toContain("model: codex/gpt-5");
    expect(text).toContain("thinking: high");
    // The card shows it too: the view was read again.
    await tab.press("Agent");
    await tab.settled(() => expect(tab.labels()).toContain("Provider: codex"));
    expect(tab.labels()).toContain("Thinking: High");
  });

  it("a name saved before the board shows the agent just saved keeps that agent", async () => {
    const tab = await openTab(OPUS);
    await tab.pick("Provider", "codex");
    await tab.settled(() => expect(tab.labels()).toContain("Model: gpt-5"));
    // The board's props still say Opus: nothing re-rendered the tab with a new snapshot.
    await tab.press("Save");
    await tab.settled(() => expect(tab.unsaved()).toBe(false));
    await tab.press("General");
    await tab.type("Night", "Night 2");
    await tab.save();
    const text = await readRoot(tab.s.root, FILE);
    expect(text).toContain("name: Night 2");
    expect(text).toContain("model: codex/gpt-5");
  });

  it("keeps what is edited while Save runs, in the agent and in the form", async () => {
    const tab = await openTab(OPUS);
    await tab.pick("Permissions", "bypassPermissions (default)");
    const { gate, release } = hold();
    tab.board.gate = gate;
    await tab.press("Save");
    await tab.settled(() => expect(tab.mutate).toHaveBeenCalled());
    await tab.pick("Thinking", "High");
    await tab.press("General");
    await tab.type("Night", "Night 2");
    await tab.press("Agent");
    release();
    await tab.settled(() => expect(night(tab).modeId).not.toBe("plan"));
    await tab.rerender();
    await tab.settled(() =>
      expect(tab.button("Save").props.disabled).toBe(false),
    );
    expect(tab.labels()).toContain("Thinking: High");
    expect(await readRoot(tab.s.root, FILE)).not.toMatch(/thinking|Night 2/);

    await tab.save();
    const text = await readRoot(tab.s.root, FILE);
    expect(text).toContain("thinking: high");
    expect(text).toContain("name: Night 2");
    expect(text).not.toContain("permission: plan");
  });

  it("going back to the old value while Save writes a new one is an edit", async () => {
    const tab = await openTab(OPUS);
    await tab.pick("Permissions", "bypassPermissions (default)");
    await tab.pick("Thinking", "High");
    const { gate, release } = hold();
    const write = daemon.calls[factoryAgentSettingsSaveRpc.name]!;
    daemon.calls[factoryAgentSettingsSaveRpc.name] = async (input) => {
      await gate;
      return write(input);
    };
    await tab.press("Save");
    await tab.pick("Thinking", "medium (inherit factory defaults)");
    release();
    await tab.settled(() =>
      expect(tab.button("Save").props.disabled).toBe(false),
    );
    expect(await readRoot(tab.s.root, FILE)).toContain("thinking: high");
    await tab.save();
    expect(await readRoot(tab.s.root, FILE)).not.toContain("thinking");
  });

  it("a failed board save keeps the pending default thinking, and Save again writes it", async () => {
    const tab = await openTab(`${OPUS}\npreset: deep`, {
      "presets/deep.yaml": "name: Deep\nthinking: high\n",
    });
    await tab.pick("Code delegation", "Off");
    await tab.pick("Thinking", "Default");
    tab.board.fail = true;
    await tab.press("Save");
    await tab.settled(() => {
      expect(tab.mutate).toHaveBeenCalledTimes(1);
      expect(tab.button("Save").props.disabled).toBe(false);
    });
    expect(await readRoot(tab.s.root, FILE)).toContain("enabled: false");
    expect(tab.labels()).toContain("Thinking: Default");
    expect(tab.unsaved()).toBe(true);

    tab.board.fail = false;
    await tab.save();
    const text = await readRoot(tab.s.root, FILE);
    expect(text).toContain("thinking: null");
    expect(text).toContain("enabled: false");
    expect(tab.labels()).toContain("Thinking: Default");
  });

  it("a thinking picked while the new provider's modes load stays, and Save waits for them", async () => {
    const tab = await openTab(OPUS);
    const { gate, release } = hold();
    daemon.modesGate = gate;
    await tab.pick("Provider", "codex");
    await tab.pick("Thinking", "High");
    expect(tab.button("Save").props.disabled).toBe(true);
    release();
    await tab.settled(() =>
      expect(tab.button("Save").props.disabled).toBe(false),
    );
    expect(tab.labels()).toContain("Provider: codex");
    expect(tab.labels()).toContain("Thinking: High");
    await tab.save();
    const text = await readRoot(tab.s.root, FILE);
    expect(text).toContain("model: codex/gpt-5");
    expect(text).toContain("thinking: high");
    expect(text).toContain("permission: full");
  });

  it("a thinking picked while the new provider's models load stays", async () => {
    // The old thinking is none of codex's, so the late answer wants to clear it.
    const tab = await openTab(`${OPUS}\nthinking: low`);
    const { gate, release } = hold();
    daemon.modelsGate = gate;
    await tab.pick("Provider", "codex");
    await tab.pick("Thinking", "High");
    release();
    await tab.settled(() => expect(tab.labels()).toContain("Provider: codex"));
    expect(tab.labels()).toContain("Thinking: High");
  });
});

describe("the Agent card after a rename to another worker's name", () => {
  const rename = async () => {
    const tab = await openTab(OPUS, { [DAY_FILE]: DAY });
    await tab.press("General");
    await tab.type("Night", "Day");
    await tab.save();
    expect(night(tab).name).toBe("Day");
    return tab;
  };
  /** Night's file has the new thinking and Day's is untouched. */
  const onlyNight = async (tab: Awaited<ReturnType<typeof rename>>) => {
    const text = await readRoot(tab.s.root, FILE);
    expect(text).toContain("name: Day");
    expect(text).toContain(OPUS);
    expect(text).toContain("thinking: high");
    expect(await readRoot(tab.s.root, DAY_FILE)).toBe(DAY);
  };

  it("keeps writing its own worker in the same tab, over the cached and the fresh view", async () => {
    const tab = await rename();
    await tab.press("Agent");
    // The view still says "Night" for night, so "Day" would find only the other worker.
    await tab.settled(() =>
      expect(tab.labels()).toContain("Model: claude-opus-5-5"),
    );
    expect(tab.texts().join("\n")).toContain("~/factory/workers/night/");
    await tab.pick("Thinking", "High");
    await tab.save();
    await onlyNight(tab);

    // Now the view has both workers named "Day".
    await tab.pick("Code delegation", "Off");
    await tab.save();
    expect(await readRoot(tab.s.root, FILE)).toContain("enabled: false");
    await onlyNight(tab);
    expect(tab.texts().join("\n")).toContain("~/factory/workers/night/");
  });

  it("does not take the other worker when the tab opens again over the cached view", async () => {
    const tab = await rename();
    await tab.remount();
    expect(tab.texts().join("\n")).not.toContain("workers/day/");
    await tab.press("Agent");
    // Two workers have the name, so the card gives way to the board's own fields, by id.
    await tab.settled(() => expect(tab.agentFields()).toHaveLength(1));
    expect(tab.texts().join("\n")).not.toContain("workers/day/");
    await act(async () => tab.agentFields()[0]!.props.onValueChange("high"));
    await tab.save();
    await onlyNight(tab);
  });
});

describe("the Agent card's agent-only Save", () => {
  // The answer comes before or after the write, and React renders it in or out of act.
  for (const late of [false, true])
    for (const batched of [false, true])
      it(`going back to the old value meanwhile is an edit (late ${late}, batched ${batched})`, async () => {
        const tab = await openTab(OPUS);
        await tab.pick("Thinking", "High");
        const { gate, release } = hold();
        const write = daemon.calls[factoryAgentSettingsSaveRpc.name]!;
        const called = vi.fn();
        daemon.calls[factoryAgentSettingsSaveRpc.name] = async (input) => {
          called();
          if (!late) await gate;
          const view = await write(input);
          if (late) await gate;
          return view;
        };
        await tab.press("Save");
        await tab.settled(() => expect(called).toHaveBeenCalled());
        await tab.pick("Thinking", "medium (inherit factory defaults)");
        const env = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
        env.IS_REACT_ACT_ENVIRONMENT = batched;
        try {
          release();
          const done = () =>
            vi.waitFor(() =>
              expect(tab.button("Save").props.disabled).toBe(false),
            );
          if (batched) await act(() => new Promise((r) => setTimeout(r, 300)));
          await done();
        } finally {
          env.IS_REACT_ACT_ENVIRONMENT = true;
        }
        expect(await readRoot(tab.s.root, FILE)).toContain("thinking: high");
        expect(tab.labels()).toContain(
          "Thinking: medium (inherit factory defaults)",
        );
        expect(tab.unsaved()).toBe(true);
        expect(tab.mutate).not.toHaveBeenCalled();
        await tab.save();
        expect(await readRoot(tab.s.root, FILE)).not.toContain("thinking");
      });
});

describe("a form already edited when a bulk Set agent runs", () => {
  const bulk = (tab: Awaited<ReturnType<typeof openTab>>) =>
    act(async () => {
      await tab.s.board.mutate({
        action: "orchestrators-set-agent",
        ids: [tab.id],
        provider: "codex/gpt-5",
        modeId: "full-access",
        thinkingOptionId: "high",
        autoAccept: false,
      });
    });

  it("saves its own field and leaves the agent and the permission as set", async () => {
    const tab = await openTab(OPUS);
    await tab.press("General");
    await tab.type("Night", "Night 2");
    await bulk(tab);
    await tab.rerender();
    expect(tab.unsaved()).toBe(true);
    await tab.save();
    expect(night(tab)).toMatchObject({
      name: "Night 2",
      provider: "codex/gpt-5",
      thinkingOptionId: "high",
      modeId: "full-access",
      autoAccept: false,
    });
    expect(await readRoot(tab.s.root, FILE)).toContain(
      "permission: full-access",
    );
  });

  it("a permission edited here wins over the bulk one", async () => {
    const tab = await openTab(OPUS);
    await tab.pick("Permissions", "bypassPermissions (default)");
    await bulk(tab);
    await tab.rerender();
    await tab.save();
    expect(night(tab)).toMatchObject({
      provider: "codex/gpt-5",
      modeId: "bypassPermissions",
      autoAccept: false,
    });
  });
});
