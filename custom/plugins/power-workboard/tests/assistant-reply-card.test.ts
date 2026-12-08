// CUSTOM(pm-reply-created, pm-reply-labels): the Project Manager's `pwb` card draws a `criei` line
// with the task's project icon and creation column, and the `seu` pill as "Pra você: X" or
// "Nada pra você agora", right after the `próximo` chip.
import { createElement } from "react";
import TestRenderer, { act } from "react-test-renderer";
import { beforeEach, expect, it, vi } from "vitest";
import type { ReplyTaskState } from "../shared/reply-task-sync";

const taskStates = vi.hoisted(() => ({
  data: undefined as { tasks: ReplyTaskState[] } | undefined,
  calls: [] as string[][],
}));

vi.mock("@getpaseo/plugin/client", () => ({
  useAgent: () => false,
  usePaseo: () => ({ agents: { ref: () => ({ send: async () => {} }) } }),
  useRpc: () => async () => ({}),
}));
vi.mock("@getpaseo/plugin/client/react-native", () => ({
  Icon: ({ name }: { name: string }) => createElement("Icon", { name }),
}));
vi.mock("@getpaseo/plugin/client/ui", () => ({ Icon: () => null }));
vi.mock("../client/paseo-language", () => ({ usePaseoLocale: () => "pt" }));
vi.mock("../client/assistant/TaskReportCard", () => ({
  MarkdownText: ({ text }: { text: string }) =>
    createElement("Markdown", null, text),
  wash: (color: string) => color,
}));
vi.mock("../client/assistant/newest-reply", () => ({
  useIsNewestReply: () => false,
}));
vi.mock("../client/assistant/pm-board/pm-cards-query", () => ({
  usePmCards: () => ({ data: undefined, isError: false }),
  useRefreshPmCards: () => async () => {},
}));
vi.mock("../client/assistant/task-states-query", () => ({
  useCitedTaskStates: (
    _host: string,
    ids: readonly string[],
    createdIds: readonly string[] = [],
  ) => {
    taskStates.calls.push([...ids, ...createdIds]);
    return { data: taskStates.data, isError: false };
  },
}));
vi.mock("../client/project-icons", () => ({
  useHostProjectIcons: () => new Map(),
  projectIconFor: () => null,
}));

import { AssistantReplyItem } from "../client/assistant/AssistantReplyCard";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

interface JsonNode {
  type: string;
  props: Record<string, unknown>;
  children: Array<JsonNode | string> | null;
}

const ID = "10b1b0d7-1111-4222-8333-444455556666";

const theme = {
  colors: {
    surface0: "#000000",
    surface1: "#111111",
    surface2: "#222222",
    border: "#333333",
    foreground: "#ffffff",
    foregroundMuted: "#aaaaaa",
    accent: "#3b82f6",
    statusSuccess: "#22c55e",
    statusWarning: "#f59e0b",
    statusDanger: "#ef4444",
  },
};

const state = (over: Partial<ReplyTaskState> = {}): ReplyTaskState => ({
  ref: "10b1b0d7",
  id: ID,
  number: 186,
  columnId: "backlog",
  column: "Backlog",
  phase: "other",
  needsYou: false,
  changedAt: null,
  project: { id: "prj_1", name: "paseo", accent: null },
  createdColumn: { id: "ready", kind: "ready", name: "Ready to start" },
  ...over,
});

function render(body: string): JsonNode {
  let renderer!: TestRenderer.ReactTestRenderer;
  act(() => {
    renderer = TestRenderer.create(
      createElement(AssistantReplyItem, {
        item: { data: { text: "Feito.\n\n```pwb\n" + body + "\n```" } },
        theme,
        layout: { platform: "native", compact: true },
        agentId: "agent-1",
        timestamp: new Date("2026-12-01T10:00:00Z"),
        host: { id: "host-1" },
      } as never),
    );
  });
  return renderer.toJSON() as JsonNode;
}

function textOf(node: JsonNode | string): string {
  if (typeof node === "string") return node;
  return (node.children ?? []).map(textOf).join("");
}

function findAll(
  node: JsonNode | string,
  match: (node: JsonNode) => boolean,
): JsonNode[] {
  if (typeof node === "string") return [];
  const found = match(node) ? [node] : [];
  for (const child of node.children ?? []) found.push(...findAll(child, match));
  return found;
}

const labelled = (label: string) => (node: JsonNode) =>
  node.props.accessibilityLabel === label;

beforeEach(() => {
  taskStates.data = undefined;
  taskStates.calls = [];
});

it("asks for the task of a `criei` line and draws its project icon and creation column", () => {
  taskStates.data = { tasks: [state()] };
  const tree = render(`feito: criei Melhorias de UI [${ID.slice(0, 8)}]`);
  expect(taskStates.calls.at(-1)).toEqual(["10b1b0d7"]);
  const icon = findAll(tree, labelled("paseo"));
  expect(icon).toHaveLength(1);
  // The generated letter, before the title.
  expect(textOf(icon[0])).toBe("P");
  const chip = findAll(tree, labelled("Ready"));
  expect(chip).toHaveLength(1);
  expect(textOf(chip[0])).toBe("Ready");
  const text = textOf(tree);
  expect(text.indexOf("P")).toBeLessThan(text.indexOf("Melhorias de UI"));
  expect(text.indexOf("Melhorias de UI")).toBeLessThan(text.indexOf("Ready"));
});

it("draws a `criei` line as before when the board does not know the task", () => {
  taskStates.data = { tasks: [] };
  const tree = render(`feito: criei Melhorias de UI [${ID.slice(0, 8)}]`);
  expect(findAll(tree, labelled("paseo"))).toHaveLength(0);
  expect(findAll(tree, labelled("Ready"))).toHaveLength(0);
  expect(findAll(tree, labelled("Backlog"))).toHaveLength(0);
  expect(textOf(tree)).toContain("Melhorias de UI");
});

it("leaves other `feito` lines alone", () => {
  taskStates.data = { tasks: [state()] };
  const tree = render(`feito: movi Melhorias de UI [${ID.slice(0, 8)}]`);
  expect(taskStates.calls.at(-1)).toEqual([]);
  expect(findAll(tree, labelled("paseo"))).toHaveLength(0);
  expect(findAll(tree, labelled("Ready"))).toHaveLength(0);
});

it("labels the `seu` pill 'Pra você:' and keeps it right after the `próximo` chip", () => {
  const tree = render("próximo: você\nseu: aprovar o merge");
  const text = textOf(tree);
  expect(text).toContain("Pra você:");
  expect(text).toContain("aprovar o merge");
  expect(text).not.toContain("seu:");
  const footer = findAll(
    tree,
    (node) =>
      Array.isArray(node.props.style) === false &&
      (node.props.style as { flexWrap?: string } | undefined)?.flexWrap ===
        "wrap",
  )[0];
  const children = (footer.children ?? []) as JsonNode[];
  expect(textOf(children[0])).toContain("você");
  expect(textOf(children[1])).toContain("Pra você:");
  for (const node of findAll(footer, () => true)) {
    const styles = [node.props.style].flat(3) as Array<
      Record<string, unknown> | undefined
    >;
    expect(styles.some((style) => style?.marginLeft === "auto")).toBe(false);
  }
});

it("labels an empty `seu` 'Nada pra você agora'", () => {
  const tree = render("próximo: fim\nseu: nada");
  expect(findAll(tree, labelled("Nada pra você agora"))).toHaveLength(1);
  expect(textOf(tree)).not.toContain("seu: nada");
});
