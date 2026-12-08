export interface SlashCommandDescriptor {
  name: string;
  aliases?: readonly string[];
  acceptsImages?: boolean; // CUSTOM(btw)
}

export type AvailableSlashCommand<
  BuiltIn extends SlashCommandDescriptor,
  Plugin extends SlashCommandDescriptor,
  Provider extends SlashCommandDescriptor,
> =
  | { source: "built-in"; command: BuiltIn }
  | { source: "plugin"; command: Plugin }
  | { source: "provider"; command: Provider };

export function mergeSlashCommandSources<
  BuiltIn extends SlashCommandDescriptor,
  Plugin extends SlashCommandDescriptor,
  Provider extends SlashCommandDescriptor,
>(input: {
  builtIn: readonly BuiltIn[];
  plugins: readonly Plugin[];
  provider: readonly Provider[];
  onPluginCollision(command: Plugin, winner: "built-in" | "plugin"): void;
}): Array<AvailableSlashCommand<BuiltIn, Plugin, Provider>> {
  const commands: Array<AvailableSlashCommand<BuiltIn, Plugin, Provider>> = input.builtIn.map(
    (command) => ({ source: "built-in", command }),
  );
  const claimed = new Map<string, "built-in" | "plugin">();
  for (const command of input.builtIn) {
    claimed.set(command.name, "built-in");
    for (const alias of command.aliases ?? []) claimed.set(alias, "built-in");
  }
  for (const command of input.plugins) {
    const winner = claimed.get(command.name);
    if (winner) {
      input.onPluginCollision(command, winner);
      continue;
    }
    claimed.set(command.name, "plugin");
    commands.push({ source: "plugin", command });
  }
  for (const command of input.provider) {
    if (!claimed.has(command.name)) commands.push({ source: "provider", command });
  }
  return commands;
}

export const BANG_COMMAND_NAME = "sh";

export function resolvePluginClientSlashCommand<Command extends SlashCommandDescriptor>(input: {
  text: string;
  hasAttachments: boolean;
  attachmentsAreImagesOnly?: boolean; // CUSTOM(btw)
  commands: readonly Command[];
}): { command: Command; args: string } | null {
  // CUSTOM(shell-command): `!<command>` is shorthand for the shell-command plugin's `/sh <command>`.
  // A bare `git status [args]` counts as `!git status ...`: easy to forget the `!`.
  const trimmed = input.text.trim();
  const bang = /^!\s*([\s\S]+)$/.exec(trimmed) ?? /^(git\s+status(?:\s[^\n]*)?)$/.exec(trimmed);
  if (bang) {
    if (input.hasAttachments) return null;
    const command = input.commands.find((candidate) => candidate.name === BANG_COMMAND_NAME);
    return command ? { command, args: bang[1]!.trim() } : null;
  }
  const match = /^\/([^\s]+)(?:\s+([\s\S]*))?$/.exec(input.text.trim());
  if (!match) return null;
  const command = input.commands.find((candidate) => candidate.name === match[1]);
  // CUSTOM(btw): only explicitly opted-in commands accept image-only attachments.
  if (input.hasAttachments && !(input.attachmentsAreImagesOnly && command?.acceptsImages))
    return null;
  return command ? { command, args: (match[2] ?? "").trim() } : null;
}

export function executePluginClientSlashCommand(input: {
  command: {
    run(args: string, options?: { images?: { data: string; mimeType: string }[] }): Promise<void>;
  };
  args: string;
  images?: { data: string; mimeType: string }[]; // CUSTOM(btw)
  onError(error: unknown): void;
  onStart?(): void;
  // CUSTOM(draft-project-browse): a workspace command is still bound to the source workspace.
  projectPreview?: {
    context: "workspace" | "agent";
    onConfirmationRequired(): void;
  };
}): void {
  if (input.projectPreview?.context === "workspace") {
    input.projectPreview.onConfirmationRequired();
    return;
  }
  try {
    input.onStart?.();
    void (
      input.images
        ? input.command.run(input.args, { images: input.images })
        : input.command.run(input.args)
    ).catch(input.onError);
  } catch (error) {
    input.onError(error);
  }
}
