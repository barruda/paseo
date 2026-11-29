// CUSTOM(composer-tools-menu): on a phone the composer's bottom row has no room for the model, the
// effort, the mode and the chips. They fold behind one "Tools" button that opens a sheet menu: the
// Model row opens the existing model sheet (model list, effort, mode, features, plugin items), and
// the chips (cache warm-up, critic, Jev router, delegation) become rows that read and set the same
// state the chips do, through the hooks the chips use.

import { useCallback, useMemo, useState } from "react";
import { SlidersHorizontal } from "lucide-react-native";
import { DELEGATION_PLUGIN_ID } from "@getpaseo/protocol/delegation";
import { JEV_ROUTER_PLUGIN_ID } from "@getpaseo/protocol/jev-router";
import { AgentControlTrigger } from "@/composer/agent-controls/control";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSubTrigger,
  type MenuPageDefinition,
} from "@/components/ui/dropdown-menu";
import { useCacheWarmupTool } from "@/cache-warmup/toggle";
import { CriticSettingsSheet } from "@/critic/sheet";
import { useCriticEnabled } from "@/critic/toggle";
import { DelegationSheet } from "@/delegation/sheet";
import { useDelegationSwitch } from "@/delegation/toggle";
import { JevRouterSheet } from "@/jev-router/sheet";
import { useJevRouterSwitch } from "@/jev-router/toggle";
import { useInstalledPlugin } from "@/plugins/registry";

export type ComposerToolKey = "cache-warmup" | "critic" | "jev" | "delegation";

type ToolSheet = "critic" | "jev" | "delegation";

interface ToolTarget {
  provider: string;
  serverId: string | null;
  agentId: string | undefined;
  draftKey?: string;
}

interface ComposerToolsButtonProps extends ToolTarget {
  /** The chips to list, in the order Settings > Chat Options gives them. */
  toolKeys: readonly ComposerToolKey[];
  /** The model row; null when the model cannot be changed from here. */
  model: { label: string; thinkingLabel: string | null; onOpen: () => void } | null;
  disabled?: boolean;
}

export function describeToolState(enabled: boolean): string {
  return enabled ? "On" : "Off";
}

export function ComposerToolsButton({
  toolKeys,
  model,
  disabled = false,
  ...target
}: ComposerToolsButtonProps) {
  const [open, setOpen] = useState(false);
  const [sheet, setSheet] = useState<ToolSheet | null>(null);
  const handlePress = useCallback(() => setOpen((current) => !current), []);
  const closeSheet = useCallback(() => setSheet(null), []);

  const pages = useMemo<MenuPageDefinition[]>(
    () => [
      {
        id: "jev",
        title: "Jev router",
        content: <JevToolPage serverId={target.serverId} onOpenSheet={setSheet} />,
      },
      {
        id: "delegation",
        title: "Delegation",
        content: <DelegationToolPage serverId={target.serverId} onOpenSheet={setSheet} />,
      },
    ],
    [target.serverId],
  );

  const modelDescription = model
    ? [model.label, model.thinkingLabel].filter(Boolean).join(" · ")
    : undefined;

  return (
    <>
      <DropdownMenu compactMode="sheet" open={open} onOpenChange={setOpen}>
        <AgentControlTrigger
          icon={SlidersHorizontal}
          surface="toolbar"
          label="Tools"
          showCaret
          open={open}
          disabled={disabled}
          onPress={handlePress}
          accessibilityLabel="Tools"
          testID="composer-tools-button"
        />
        <DropdownMenuContent
          width={320}
          sheetTitle="Tools"
          pages={pages}
          testID="composer-tools-menu"
        >
          {model ? (
            <DropdownMenuItem
              description={modelDescription}
              onSelect={model.onOpen}
              testID="composer-tools-model"
            >
              Model
            </DropdownMenuItem>
          ) : null}
          {toolKeys.map((key) => (
            <ToolRow key={key} toolKey={key} target={target} onOpenSheet={setSheet} />
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      {sheet === "critic" && target.serverId ? (
        <CriticSettingsSheet
          key={`${target.serverId}:${target.agentId ?? target.draftKey}`}
          serverId={target.serverId}
          agentId={(target.agentId ?? target.draftKey) as string}
          isDraft={!target.agentId}
          onClose={closeSheet}
        />
      ) : null}
      {sheet === "jev" && target.serverId ? (
        <JevSheetHost serverId={target.serverId} onClose={closeSheet} />
      ) : null}
      {sheet === "delegation" && target.serverId ? (
        <DelegationSheetHost serverId={target.serverId} onClose={closeSheet} />
      ) : null}
    </>
  );
}

function ToolRow({
  toolKey,
  target,
  onOpenSheet,
}: {
  toolKey: ComposerToolKey;
  target: ToolTarget;
  onOpenSheet: (sheet: ToolSheet) => void;
}) {
  switch (toolKey) {
    case "cache-warmup":
      return <CacheWarmupRow target={target} />;
    case "critic":
      return <CriticRow target={target} onOpenSheet={onOpenSheet} />;
    case "jev":
      return <JevRow serverId={target.serverId} />;
    case "delegation":
      return <DelegationRow serverId={target.serverId} />;
  }
}

function CacheWarmupRow({ target }: { target: ToolTarget }) {
  const tool = useCacheWarmupTool(target);
  if (!tool) return null;
  return (
    <DropdownMenuItem
      selected={tool.enabled}
      description={describeToolState(tool.enabled)}
      closeOnSelect={false}
      onSelect={tool.toggle}
      testID="composer-tools-cache-warmup"
    >
      Keep cache warm
    </DropdownMenuItem>
  );
}

function CriticRow({
  target,
  onOpenSheet,
}: {
  target: ToolTarget;
  onOpenSheet: (sheet: ToolSheet) => void;
}) {
  const enabled = useCriticEnabled(target.serverId, target.agentId, target.draftKey);
  const handleSelect = useCallback(() => onOpenSheet("critic"), [onOpenSheet]);
  if (!target.serverId || !(target.agentId ?? target.draftKey)) return null;
  return (
    <DropdownMenuItem
      selected={enabled}
      description={describeToolState(enabled)}
      onSelect={handleSelect}
      testID="composer-tools-critic"
    >
      Critic
    </DropdownMenuItem>
  );
}

// The Jev router and delegation are a switch and a settings sheet: a page holds both.
function JevRow({ serverId }: { serverId: string | null }) {
  const plugin = useInstalledPlugin(serverId ?? "", JEV_ROUTER_PLUGIN_ID);
  if (!serverId || !plugin) return null;
  return <JevRowReady serverId={serverId} plugin={plugin} />;
}

function JevRowReady({
  serverId,
  plugin,
}: {
  serverId: string;
  plugin: NonNullable<ReturnType<typeof useInstalledPlugin>>;
}) {
  const { settings } = useJevRouterSwitch(plugin, serverId);
  if (!settings) return null;
  return (
    <DropdownMenuSubTrigger
      id="jev"
      value={describeToolState(settings.enabled)}
      testID="composer-tools-jev"
    >
      Jev router
    </DropdownMenuSubTrigger>
  );
}

function JevToolPage({
  serverId,
  onOpenSheet,
}: {
  serverId: string | null;
  onOpenSheet: (sheet: ToolSheet) => void;
}) {
  const plugin = useInstalledPlugin(serverId ?? "", JEV_ROUTER_PLUGIN_ID);
  if (!serverId || !plugin) return null;
  return <JevPageRows serverId={serverId} plugin={plugin} onOpenSheet={onOpenSheet} />;
}

function JevPageRows({
  serverId,
  plugin,
  onOpenSheet,
}: {
  serverId: string;
  plugin: NonNullable<ReturnType<typeof useInstalledPlugin>>;
  onOpenSheet: (sheet: ToolSheet) => void;
}) {
  const { settings, toggle } = useJevRouterSwitch(plugin, serverId);
  const handleToggle = useCallback(() => void toggle(), [toggle]);
  const handleSettings = useCallback(() => onOpenSheet("jev"), [onOpenSheet]);
  return (
    <>
      <DropdownMenuItem
        selected={settings?.enabled ?? false}
        closeOnSelect={false}
        disabled={!settings}
        onSelect={handleToggle}
        testID="composer-tools-jev-toggle"
      >
        Route with Jev
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={handleSettings} testID="composer-tools-jev-settings">
        Settings
      </DropdownMenuItem>
    </>
  );
}

function JevSheetHost({ serverId, onClose }: { serverId: string; onClose: () => void }) {
  const plugin = useInstalledPlugin(serverId, JEV_ROUTER_PLUGIN_ID);
  return plugin ? <JevRouterSheet plugin={plugin} onClose={onClose} /> : null;
}

function DelegationRow({ serverId }: { serverId: string | null }) {
  const plugin = useInstalledPlugin(serverId ?? "", DELEGATION_PLUGIN_ID);
  if (!serverId || !plugin) return null;
  return <DelegationRowReady plugin={plugin} />;
}

function DelegationRowReady({
  plugin,
}: {
  plugin: NonNullable<ReturnType<typeof useInstalledPlugin>>;
}) {
  const { settings } = useDelegationSwitch(plugin);
  if (!settings) return null;
  return (
    <DropdownMenuSubTrigger
      id="delegation"
      value={describeToolState(settings.enabled)}
      testID="composer-tools-delegation"
    >
      Delegation
    </DropdownMenuSubTrigger>
  );
}

function DelegationToolPage({
  serverId,
  onOpenSheet,
}: {
  serverId: string | null;
  onOpenSheet: (sheet: ToolSheet) => void;
}) {
  const plugin = useInstalledPlugin(serverId ?? "", DELEGATION_PLUGIN_ID);
  if (!plugin) return null;
  return <DelegationPageRows plugin={plugin} onOpenSheet={onOpenSheet} />;
}

function DelegationPageRows({
  plugin,
  onOpenSheet,
}: {
  plugin: NonNullable<ReturnType<typeof useInstalledPlugin>>;
  onOpenSheet: (sheet: ToolSheet) => void;
}) {
  const { settings, toggle } = useDelegationSwitch(plugin);
  const handleToggle = useCallback(() => void toggle(), [toggle]);
  const handleSettings = useCallback(() => onOpenSheet("delegation"), [onOpenSheet]);
  return (
    <>
      <DropdownMenuItem
        selected={settings?.enabled ?? false}
        closeOnSelect={false}
        disabled={!settings}
        onSelect={handleToggle}
        testID="composer-tools-delegation-toggle"
      >
        Delegate implementation
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={handleSettings} testID="composer-tools-delegation-settings">
        Settings
      </DropdownMenuItem>
    </>
  );
}

function DelegationSheetHost({ serverId, onClose }: { serverId: string; onClose: () => void }) {
  const plugin = useInstalledPlugin(serverId, DELEGATION_PLUGIN_ID);
  return plugin ? <DelegationSheet plugin={plugin} onClose={onClose} /> : null;
}
