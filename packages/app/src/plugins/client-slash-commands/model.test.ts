import { describe, expect, it, vi } from "vitest";
import {
  executePluginClientSlashCommand,
  mergeSlashCommandSources,
  resolvePluginClientSlashCommand,
} from "./model";

describe("plugin client slash commands", () => {
  it("keeps the workspace command in the composer until the project is confirmed", () => {
    const sourceCommand = { run: vi.fn().mockResolvedValue(undefined) };
    const destinationCommand = { run: vi.fn().mockResolvedValue(undefined) };
    const onStart = vi.fn();
    const onConfirmationRequired = vi.fn();
    const onError = vi.fn();
    executePluginClientSlashCommand({
      command: sourceCommand,
      args: "details",
      onStart,
      onError,
      projectPreview: { context: "workspace", onConfirmationRequired },
    });
    expect(onConfirmationRequired).toHaveBeenCalledOnce();
    expect(sourceCommand.run).not.toHaveBeenCalled();
    expect(onStart).not.toHaveBeenCalled();

    executePluginClientSlashCommand({
      command: destinationCommand,
      args: "details",
      onStart,
      onError,
    });
    expect(destinationCommand.run).toHaveBeenCalledWith("details");
    expect(onStart).toHaveBeenCalledOnce();
    expect(onError).not.toHaveBeenCalled();
  });

  it("uses built-in, plugin, then provider precedence", () => {
    const collision = vi.fn();
    const result = mergeSlashCommandSources({
      builtIn: [{ name: "clear", aliases: ["new"] }],
      plugins: [
        { name: "clear", pluginId: "review" },
        { name: "new", pluginId: "alias-collision" },
        { name: "review", pluginId: "alpha" },
        { name: "review", pluginId: "beta" },
      ],
      provider: [{ name: "review" }, { name: "usage" }],
      onPluginCollision: collision,
    });

    expect(result.map(({ source, command }) => `${source}:${command.name}`)).toEqual([
      "built-in:clear",
      "plugin:review",
      "provider:usage",
    ]);
    expect(collision).toHaveBeenCalledTimes(3);
  });

  it("passes the trimmed raw remainder as args", () => {
    const command = { name: "review" };
    expect(
      resolvePluginClientSlashCommand({
        text: "  /review   foo bar  ",
        hasAttachments: false,
        commands: [command],
      }),
    ).toEqual({ command, args: "foo bar" });
    expect(
      resolvePluginClientSlashCommand({
        text: "/review foo",
        hasAttachments: true,
        commands: [command],
      }),
    ).toBeNull();
  });

  it("routes a bare git status to the sh plugin command", () => {
    const sh = { name: "sh" };
    expect(
      resolvePluginClientSlashCommand({
        text: " git status -sb ",
        hasAttachments: false,
        commands: [sh],
      }),
    ).toEqual({ command: sh, args: "git status -sb" });
    expect(
      resolvePluginClientSlashCommand({
        text: "git statuses",
        hasAttachments: false,
        commands: [sh],
      }),
    ).toBeNull();
  });

  it("only resolves opted-in commands for image-only attachments", () => {
    const command = { name: "btw", acceptsImages: true };
    const input = {
      text: "/btw question",
      hasAttachments: true,
      attachmentsAreImagesOnly: true,
      commands: [command],
    };
    expect(resolvePluginClientSlashCommand(input)).toEqual({ command, args: "question" });
    expect(
      resolvePluginClientSlashCommand({ ...input, attachmentsAreImagesOnly: false }),
    ).toBeNull();
    expect(resolvePluginClientSlashCommand({ ...input, commands: [{ name: "btw" }] })).toBeNull();
    expect(
      resolvePluginClientSlashCommand({
        ...input,
        text: "!ls",
        commands: [{ name: "sh", acceptsImages: true }],
      }),
    ).toBeNull();
    expect(
      resolvePluginClientSlashCommand({
        ...input,
        text: "git status",
        commands: [{ name: "sh", acceptsImages: true }],
      }),
    ).toBeNull();
  });

  it("routes !<command> to the sh plugin command", () => {
    const sh = { name: "sh" };
    expect(
      resolvePluginClientSlashCommand({
        text: "  !git status | head ",
        hasAttachments: false,
        commands: [sh],
      }),
    ).toEqual({ command: sh, args: "git status | head" });
    expect(
      resolvePluginClientSlashCommand({ text: "!ls", hasAttachments: false, commands: [] }),
    ).toBeNull();
    expect(
      resolvePluginClientSlashCommand({ text: "!", hasAttachments: false, commands: [sh] }),
    ).toBeNull();
  });

  it("runs the client handler and reports failures", async () => {
    const run = vi.fn(async (_args: string) => undefined);
    const onError = vi.fn();
    await executePluginClientSlashCommand({ command: { run }, args: "foo", onError });
    expect(run).toHaveBeenCalledWith("foo");
    expect(onError).not.toHaveBeenCalled();

    const failure = new Error("review failed");
    await executePluginClientSlashCommand({
      command: { run: vi.fn().mockRejectedValue(failure) },
      args: "bar",
      onError,
    });
    expect(onError).toHaveBeenCalledWith(failure);
  });

  it("does not make the composer wait for a never-resolving handler", () => {
    const run = vi.fn(() => new Promise<void>(() => undefined));

    expect(
      executePluginClientSlashCommand({ command: { run }, args: "foo", onError: vi.fn() }),
    ).toBeUndefined();
    expect(run).toHaveBeenCalledWith("foo");
  });
});
