// Moving and arranging windows through the same GNOME Shell extension as gui.ts. Moving a window
// sends it no input, so apps blocked for mouse and keyboard may be moved and no consent is asked.
import { z } from "zod";
import type { AgentToolDefinition } from "@getpaseo/plugin/server";
import type { GuiGate } from "../gui-policy";
import { tool, type ToolDeps } from "../tooling";
import { callAction, EXT_TIMEOUT_MS, quoteGvariant } from "./gui";

/** One window and what to do with it, as am_window_arrange takes it. */
const windowItem = z.object({
  window: z.number().int().describe("Id of the window, from am_windows."),
  place: z
    .enum([
      "left",
      "right",
      "top",
      "bottom",
      "top-left",
      "top-right",
      "bottom-left",
      "bottom-right",
      "maximize",
      "restore",
      "minimize",
    ])
    .optional()
    .describe(
      "Where the window goes: a side or corner of the screen, or maximize, restore, minimize.",
    ),
  monitor: z.enum(["other"]).optional().describe("Send the window to the other monitor."),
  workspace: z
    .union([z.number().int().min(1).max(9), z.enum(["next", "previous"])])
    .optional()
    .describe("Send the window to a workspace: 1 to 9, or the next or previous one."),
  focus: z.boolean().optional().describe("Give the window the focus after moving it."),
});

type WindowItem = z.output<typeof windowItem>;

/** The extension's step for one window: the id plus only the keys the model asked for. */
function stepOf(item: WindowItem): Record<string, unknown> {
  const step: Record<string, unknown> = { id: item.window };
  if (item.place !== undefined) step.place = item.place;
  if (item.monitor !== undefined) step.monitor = item.monitor;
  if (item.workspace !== undefined) step.workspace = item.workspace;
  if (item.focus === true) step.focus = true;
  return step;
}

export function windowTools(deps: ToolDeps, gate: GuiGate): AgentToolDefinition[] {
  return [
    tool(deps, {
      name: "am_window_arrange",
      description:
        "Moves, resizes, maximizes, minimizes or focuses windows, and sends them to the other monitor or a workspace. Several windows in one call; ids come from am_windows. am_window_undo puts them back.",
      input: z.object({
        windows: z
          .array(windowItem)
          .min(1)
          .max(6)
          .describe("The windows to move, and what to do with each one."),
      }),
      logged: (input) => ({
        windows: input.windows.map((item) => ({
          window: item.window,
          ...(item.place === undefined ? {} : { place: item.place }),
          ...(item.monitor === undefined ? {} : { monitor: item.monitor }),
          ...(item.workspace === undefined ? {} : { workspace: item.workspace }),
        })),
      }),
      run: async (input, call) => {
        const seen = new Set<number>();
        for (const item of input.windows) {
          const instructed =
            item.place !== undefined ||
            item.monitor !== undefined ||
            item.workspace !== undefined ||
            item.focus === true;
          if (!instructed) throw new Error(`Diga o que fazer com a janela ${item.window}.`);
          if (seen.has(item.window)) throw new Error(`A janela ${item.window} aparece duas vezes.`);
          seen.add(item.window);
        }
        const steps = input.windows.map(stepOf);
        return gate.exclusive(async () => {
          await callAction(deps.exec, "Arrange", [quoteGvariant(JSON.stringify(steps))], {
            signal: call.signal,
            timeoutMs: EXT_TIMEOUT_MS,
          });
          return "Janelas arrumadas.";
        });
      },
    }),
    tool(deps, {
      name: "am_window_undo",
      description: "Puts the windows of the last am_window_arrange back where they were.",
      input: z.object({}),
      run: async (_input, call) =>
        gate.exclusive(async () => {
          await callAction(deps.exec, "Undo", [], {
            signal: call.signal,
            timeoutMs: EXT_TIMEOUT_MS,
          });
          return "Voltei como estava.";
        }),
    }),
  ];
}
