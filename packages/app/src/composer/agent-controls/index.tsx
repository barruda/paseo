import {
  Fragment,
  memo,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useTranslation } from "react-i18next";
import { router } from "expo-router";
import {
  View,
  Pressable,
  Keyboard,
  useWindowDimensions,
  type LayoutChangeEvent,
} from "react-native";
import { StyleSheet, useUnistyles } from "react-native-unistyles";
import { useShallow } from "zustand/shallow";
import { Settings2 } from "lucide-react-native";
import { readSelectOption, type ComposerOptionControls } from "@/agent-controls/option-controls";
import { formatThinkingOptionLabel } from "@/agent-controls/labels";
import { CombinedModelSelector } from "@/components/combined-model-selector";
import {
  buildProviderSelectorProviders,
  buildSelectorProvider,
  resolveSelectedModelLabel,
  type ProviderSelectorProvider,
} from "@/provider-selection/provider-selection";
import { filterSelectableModels } from "@/provider-selection/model-catalog";
import { useSessionStore } from "@/stores/session-store";
import { useProvidersSnapshot } from "@/hooks/use-providers-snapshot";
import { resolveProviderDefinition } from "@/utils/provider-definitions";
import { mergeProviderPreferences, useFormPreferences } from "@/hooks/use-form-preferences";
import {
  AgentModeControl,
  useLiveAgentModeControl,
  type AgentModeControlValue,
} from "@/composer/agent-controls/mode-control";
import { AdaptiveModalSheet, type SheetHeader } from "@/components/adaptive-modal-sheet";
import type {
  AgentOptionControl,
  JsonValue,
  ProviderOptions,
  AgentMode,
  AgentModelDefinition,
  AgentProvider,
} from "@getpaseo/protocol/agent-types";
import type { AgentProviderDefinition } from "@getpaseo/protocol/provider-manifest";
import {
  getAgentControlHintKey,
  resolveAgentModelSelection,
  resolveProviderSnapshotEntry,
  shortModelLabel,
} from "@/composer/agent-controls/utils";
import { useIsCompactFormFactor } from "@/constants/layout";
import {
  composerToolbarSizing,
  TOOLBAR_CONTROL_GAP,
  toolbarGlyphColor,
  type ToolbarGlyphs,
  toolbarSlot,
} from "@/components/ui/control-geometry";
import { readMeasuredWidth } from "@/hooks/use-container-width";
import { useToast } from "@/contexts/toast-context";
import { toErrorMessage } from "@/utils/error-messages";
import { showProviderNoticeToast } from "@/utils/provider-notice-toast";
import {
  useAgentControlCommandCenterActions,
  type AgentControlCommandCenterSource,
} from "@/command-center/agent-control-registration";
import { useShortcutKeys } from "@/hooks/use-shortcut-keys";
import { useComposerKeyboardScope } from "@/composer/keyboard-scope";
import {
  composerToolbarGeometry,
  resolveComposerControlDensity,
  resolveComposerControlPresentation,
  type ComposerControlDensity,
  type ComposerControlPresentation,
} from "@/composer/agent-controls/layout";
import { ComposerControlLayoutProvider } from "@/composer/agent-controls/layout-context";
import { ComposerToolbarGlyph } from "@/composer/agent-controls/glyph";
import {
  ComposerControls,
  ControlTooltipHint,
  type ComposerControlItem,
} from "@/composer/agent-controls/composer-control";
import {
  useAgentControlItems,
  useEffortCycleShortcut,
  useModelPickerShortcut,
} from "@/composer/agent-controls/control-items";
import { CompactModelSheet } from "@/composer/agent-controls/model-sheet";
import { useComposerSheetBridge } from "@/composer/agent-controls/sheet-bridge";
import { draftComposerAgent } from "@/composer/draft/composer-agent";
import { agentComposer } from "@/composer/agent-composer";
import { composerModelFromHalves } from "@/composer/halves-model";
import { ComposerModelProvider } from "@/composer/model";
import { ComposerAgentProvider, useComposerInput } from "@/composer/session";
import { PluginComposerItems, usePluginComposerItemCount } from "@/plugins/composer-items";
import {
  PluginToolbarSlot,
  usePluginToolbarWidth,
} from "@/composer/agent-controls/plugin-toolbar-slot";
import {
  useAgentProfileEditor,
  useAgentProfilePicker,
  type AgentProfileApplyTarget,
  type AgentProfileEditorControls,
  type AgentProfilePicker,
  type AgentProfileSeed,
  type DraftAgentProfileControls,
} from "@/agent-profiles";
import { buildSettingsHostSectionRoute } from "@/utils/host-routes";
import { isEmbedMode } from "@/embed/embed-mode"; // CUSTOM(agent-embed)
import { isEmbedHiddenFeature } from "@/embed/embed-chat-options"; // CUSTOM(agent-embed)
// CUSTOM(model-picker)
import { useModelPickerSource } from "@/model-picker/use-model-picker-source";
import { isComposerKeyboardTarget } from "@/composer/focused-composer"; // CUSTOM(model-picker-focus)
import { useModelPickerStore } from "@/model-picker/store";
import { useModelFavoritesStore } from "@/model-picker/favorites-store";
import {
  nextEffortId,
  nextModelSelection,
  previousModelSelection,
  resolveDraftModelId,
} from "@/composer/empty-shortcuts";
import { effortFavoriteKey, getEffortFavorites } from "@/composer/effort-favorites-store";
import type { ModelPickerProjectSource } from "@/model-picker/project";
import { ModelPickerShortcutChip } from "@/model-picker/shortcut-chip";
import { ComposerToolsButton, type ComposerToolKey } from "@/composer/agent-controls/tools-menu"; // CUSTOM(composer-tools-menu)
import { CacheWarmupToggle } from "@/cache-warmup/toggle"; // CUSTOM(cache-warmup)
import { CriticToggle } from "@/critic/toggle"; // CUSTOM(critic)
import { JevRouterToggle } from "@/jev-router/toggle"; // CUSTOM(jev-router)
import { DelegationToggle } from "@/delegation/toggle"; // CUSTOM(delegation)
import { isFocusedComposerCaretAtEnd } from "@/jev-router/cycle"; // CUSTOM(jev-router)
import { useLockedCycleKeys } from "@/jev-router/use-locked-cycle-keys"; // CUSTOM(jev-router)
import { ChangeFlash } from "@/composer/agent-controls/change-flash"; // CUSTOM(jev-router)
import { useJevChipSignal } from "@/jev-router/flash-signal"; // CUSTOM(jev-router)
import { useAppSettings } from "@/hooks/use-settings"; // CUSTOM(bruno-customizations)
import { useComposerAttachmentSlot } from "@/composer/attachment-slot"; // CUSTOM(chat-options)
import { useKeyboardActionHandler } from "@/hooks/use-keyboard-action-handler";
import {
  chatOptionEnabled,
  featureChatOptionKey,
  movableChatOptions,
  orderChatOptions,
} from "@/composer/chat-options";

interface AgentControlOption {
  id: string;
  label: string;
}

const EMPTY_AGENT_PROVIDER_DEFINITIONS: AgentProviderDefinition[] = [];
const EMPTY_OPTIONS: ProviderOptions = {};

interface ControlledAgentControlsProps {
  provider: string;
  modelOptions?: AgentControlOption[];
  selectedModelId?: string;
  onSelectModel?: (modelId: string) => void;
  onSelectProviderAndModel?: (provider: string, modelId: string) => void;
  thinkingOptions?: AgentControlOption[];
  selectedThinkingOptionId?: string;
  onSelectThinkingOption?: (thinkingOptionId: string) => void;
  disabled?: boolean;
  isModelLoading?: boolean;
  modelSelectorProviders?: ProviderSelectorProvider[];
  agentProfiles?: AgentProfilePicker | null;
  onApplyAgentProfile?: (profileId: string) => void;
  onEditAgentProfiles?: () => void;
  onCreateAgentProfile?: (seed: AgentProfileSeed) => void;
  onEditAgentProfile?: (profileId: string) => void;
  optionControls?: ComposerOptionControls;
  onDropdownClose?: () => void;
  onModelSelectorOpen?: () => void;
  // CUSTOM(model-picker): clicking the model chip opens the Ctrl+M picker.
  onOpenModelPicker?: () => void;
  // CUSTOM(chip-cycle): clicking the model or effort chip outside its chevron cycles favorites.
  cycleControls?: AgentControlCommandCenterSource;
  // CUSTOM(cache-warmup): the running agent, for the keep-cache-warm toggle after the Ctrl+M chip.
  cacheWarmupAgentId?: string;
  // CUSTOM(draft-composer-ready): a draft's key, so the flame and critic work before the session.
  draftKey?: string;
  onRetryModelProvider?: (provider: AgentProvider) => void;
  isRetryingModelProvider?: boolean;
  modeControl?: AgentModeControlValue | null;
  modelSelectorServerId?: string | null;
  isCompactLayout?: boolean;
}

export interface DraftAgentControlsProps {
  providerDefinitions: AgentProviderDefinition[];
  selectedProvider: AgentProvider | null;
  modeOptions: AgentMode[];
  selectedMode: string;
  onSelectMode: (modeId: string) => void;
  models: AgentModelDefinition[];
  selectedModel: string;
  effectiveModelId: string;
  onSelectModel: (modelId: string) => void;
  isModelLoading: boolean;
  modelSelectorProviders: ProviderSelectorProvider[];
  isAllModelsLoading: boolean;
  /** `false` when the provider is unknown or not ready. */
  onSelectProviderAndModel: (provider: AgentProvider, modelId: string) => boolean;
  thinkingOptions: NonNullable<AgentModelDefinition["thinkingOptions"]>;
  selectedThinkingOptionId: string;
  onSelectThinkingOption: (thinkingOptionId: string) => void;
  onApplyAgentProfile: DraftAgentProfileControls["applyProfile"];
  /** The controls the daemon described for the draft; absent until it answers. */
  optionControls?: ComposerOptionControls;
  /** What the draft will create with, edits included, whether or not the daemon has answered. */
  options: ProviderOptions;
  onSetOption: (key: string, value: unknown) => void;
  onDropdownClose?: () => void;
  onModelSelectorOpen?: () => void;
  onRetryModelProvider?: (provider: AgentProvider) => void;
  isRetryingModelProvider?: boolean;
  disabled?: boolean;
  modelSelectorServerId?: string | null;
  isCompactLayout?: boolean;
  /** Which composer a plugin's `useComposer()` reports. */
  context?: "draft" | "new-workspace";
  /** What plugins set on the agent this draft creates. */
  metadata: Record<string, JsonValue>;
  onSetMetadata: (patch: Record<string, JsonValue>) => void;
  // CUSTOM(model-picker-project): the project row of the Ctrl+M picker.
  modelPickerProject?: ModelPickerProjectSource | null;
  // CUSTOM(draft-composer-ready): the draft's key for the flame and critic toggles.
  draftKey?: string;
}

interface AgentControlsProps {
  // CUSTOM(task-shortcuts): ←/→ cycle the model and effort only while the composer is empty.
  isInputEmpty?: () => boolean;
  showToolbar: boolean;
  agentId: string;
  serverId: string;
  onDropdownClose?: () => void;
  isCompactLayout?: boolean;
}

const EMPTY_COMPOSER_CYCLE_ACTIONS = ["task.draft.model", "task.draft.effort"] as const;

// CUSTOM(chip-cycle): a click on the model chip moves to the next favorite model, and one on the
// effort chip to the next effort level (only starred ones when any are starred).
function cycleFavoriteModel(controls: AgentControlCommandCenterSource): boolean {
  const next = nextModelSelection(
    controls.models.providers,
    controls.models.selectedProvider ?? null,
    controls.models.selectedModelId ?? null,
    useModelFavoritesStore.getState().favoriteKeys,
  );
  if (!next) return false;
  controls.models.select(next.provider, next.modelId);
  return true;
}

function cycleFavoriteEffort(controls: AgentControlCommandCenterSource): void {
  const next = nextEffortId(
    controls.thinking.options,
    controls.thinking.selectedId,
    getEffortFavorites(controls.models.selectedProvider, controls.models.selectedModelId),
  );
  if (next) void controls.thinking.select(next);
}

function useChipCycle(controls: AgentControlCommandCenterSource | undefined) {
  return useMemo(
    () =>
      controls
        ? {
            onCycleModel: () => cycleFavoriteModel(controls),
            onCycleEffort: () => cycleFavoriteEffort(controls),
          }
        : { onCycleModel: undefined, onCycleEffort: undefined },
    [controls],
  );
}

function AgentControlCommandCenterRegistration({
  sourceId,
  enabled,
  controls,
  isInputEmpty,
}: {
  sourceId: string;
  enabled: boolean;
  controls: AgentControlCommandCenterSource;
  isInputEmpty?: () => boolean;
}) {
  const { isCommandCenterTarget, isActiveComposer, composerId } = useComposerKeyboardScope();
  useAgentControlCommandCenterActions({
    sourceId,
    enabled: enabled && isCommandCenterTarget,
    controls,
  });
  // CUSTOM(model-picker-focus): Ctrl+M and ←/→ act on the composer holding the caret.
  const isKeyboardTarget = useCallback(() => isComposerKeyboardTarget(composerId), [composerId]);
  // CUSTOM(model-picker)
  useModelPickerSource({
    sourceId,
    enabled: enabled && isActiveComposer,
    controls,
    isActive: isKeyboardTarget,
  });
  // CUSTOM(jev-router): Effort focused's lock keeps ←/→ on its models and efforts.
  useLockedCycleKeys({
    sourceId,
    enabled: enabled && isActiveComposer,
    controls,
    isActive: isKeyboardTarget,
  });
  // CUSTOM(task-shortcuts): ← cycles favorite models and → the effort in an ongoing chat.
  useKeyboardActionHandler({
    handlerId: `empty-composer-cycle:${sourceId}`,
    actions: EMPTY_COMPOSER_CYCLE_ACTIONS,
    enabled: enabled && isActiveComposer && Boolean(isInputEmpty),
    priority: 200,
    isActive: isKeyboardTarget,
    handle: (action) => {
      // CUSTOM(jev-router): with text, → still changes the effort when the caret is at the end.
      const caretAtEnd = action.id === "task.draft.effort" && isFocusedComposerCaretAtEnd();
      if (!isInputEmpty?.() && !caretAtEnd) return false;
      if (action.id === "task.draft.model") {
        const next = previousModelSelection(
          controls.models.providers,
          controls.models.selectedProvider ?? null,
          controls.models.selectedModelId ?? null,
          useModelFavoritesStore.getState().favoriteKeys,
        );
        if (!next) return false;
        controls.models.select(next.provider, next.modelId);
        return true;
      }
      if (action.id === "task.draft.effort") {
        const next = nextEffortId(
          controls.thinking.options,
          controls.thinking.selectedId,
          getEffortFavorites(controls.models.selectedProvider, controls.models.selectedModelId),
        );
        if (!next) return false;
        void controls.thinking.select(next);
        return true;
      }
      return false;
    },
  });
  return null;
}

function findOptionLabel(
  options: AgentControlOption[] | undefined,
  selectedId: string | undefined,
  fallback: string,
) {
  if (!options || options.length === 0) {
    return fallback;
  }
  const selected = options.find((option) => option.id === selectedId);
  return selected?.label ?? fallback;
}

function toCommandCenterModes(modeControl: AgentModeControlValue | null) {
  if (!modeControl) return undefined;
  return {
    options: modeControl.modeOptions,
    selectedId: modeControl.selectedModeId,
    select: modeControl.onSelectMode,
  };
}

function getModeProviderDefinitions(modeControl: AgentModeControlValue | null) {
  return modeControl?.providerDefinitions ?? EMPTY_AGENT_PROVIDER_DEFINITIONS;
}

type ActiveSheet = "features" | null;

function resolveHasAnyControl({
  canSelectModel,
  thinkingOptions,
  controls,
  hasMode,
  pluginItemCount,
}: {
  canSelectModel: boolean;
  thinkingOptions: AgentControlOption[] | undefined;
  controls: readonly AgentOptionControl[] | undefined;
  hasMode: boolean;
  pluginItemCount: number;
}) {
  return (
    canSelectModel ||
    Boolean(thinkingOptions?.length) ||
    Boolean(controls?.length) ||
    hasMode ||
    pluginItemCount > 0
  );
}

function toThinkingControlOptions(options: AgentControlOption[] | undefined): AgentControlOption[] {
  return (options ?? []).map((option) => ({
    id: option.id,
    label: formatThinkingOptionLabel(option),
  }));
}

/**
 * The picker's edit shortcut. Agent profiles are host config, so it lands on the
 * host settings section that owns the list.
 */
function useEditAgentProfilesNavigation(
  serverId: string | null,
  isSupported: boolean,
): (() => void) | undefined {
  const handleEdit = useCallback(() => {
    if (!serverId) return;
    router.push(buildSettingsHostSectionRoute(serverId, "agents"));
  }, [serverId]);
  return serverId && isSupported ? handleEdit : undefined;
}

function resolveAgentProfileEditorActions(
  isSupported: boolean,
  editor: AgentProfileEditorControls,
): {
  create?: (seed: AgentProfileSeed) => void;
  edit?: (profileId: string) => void;
} {
  if (!isSupported) {
    return {};
  }
  return {
    create: editor.openCreateFromModel,
    edit: editor.openEdit,
  };
}

function buildFallbackModelSelectorProviders(
  provider: string,
  modelOptions: AgentControlOption[] | undefined,
): ProviderSelectorProvider[] {
  if (!modelOptions || modelOptions.length === 0) {
    return [];
  }
  return [
    {
      id: provider,
      label: provider,
      modelSelection: {
        kind: "models",
        rows: modelOptions.map((option) => ({
          favoriteKey: `${provider}:${option.id}`,
          provider,
          providerLabel: provider,
          modelId: option.id,
          modelLabel: option.label,
        })),
      },
    },
  ];
}

function pickSheetModel({
  nextProviderId,
  modelId,
  onSelectProviderAndModel,
  onSelectModel,
}: {
  nextProviderId: string;
  modelId: string;
  onSelectProviderAndModel?: (provider: string, modelId: string) => void;
  onSelectModel?: (modelId: string) => void;
}) {
  if (onSelectProviderAndModel) {
    onSelectProviderAndModel(nextProviderId, modelId);
    return;
  }
  onSelectModel?.(modelId);
}

function pickDesktopModel({
  nextProviderId,
  modelId,
  currentProvider,
  onSelectModel,
  onSelectProviderAndModel,
}: {
  nextProviderId: string;
  modelId: string;
  currentProvider: string;
  onSelectModel?: (modelId: string) => void;
  onSelectProviderAndModel?: (provider: string, modelId: string) => void;
}) {
  if (onSelectProviderAndModel) {
    onSelectProviderAndModel(nextProviderId, modelId);
    return;
  }
  if (nextProviderId === currentProvider) {
    onSelectModel?.(modelId);
  }
}

type AgentControlsSlice = {
  provider: string;
  cwd: string | null;
  runtimeModelId: string | null;
  model: string | null | undefined;
  options: ProviderOptions | undefined;
  controls: AgentOptionControl[] | undefined;
  runtimeThinkingOptionId: string | null;
  thinkingOptionId: string | null | undefined;
  lastUsage: unknown;
  metadata: Record<string, JsonValue> | undefined;
} | null;

function selectAgentControlsSlice(
  state: ReturnType<typeof useSessionStore.getState>,
  serverId: string,
  agentId: string,
): AgentControlsSlice {
  const currentAgent = state.sessions[serverId]?.agents?.get(agentId) ?? null;
  if (!currentAgent) {
    return null;
  }
  return {
    provider: currentAgent.provider,
    cwd: currentAgent.cwd,
    runtimeModelId: currentAgent.runtimeInfo?.model ?? null,
    model: currentAgent.model,
    options: currentAgent.options,
    controls: currentAgent.controls,
    runtimeThinkingOptionId: currentAgent.runtimeInfo?.thinkingOptionId ?? null,
    thinkingOptionId: currentAgent.thinkingOptionId,
    lastUsage: currentAgent.lastUsage,
    metadata: currentAgent.metadata,
  };
}

function resolveSnapshotModeIds(
  entry: ReturnType<typeof resolveProviderSnapshotEntry>,
): string[] | null {
  if (entry?.status !== "ready" || !entry.modes) {
    return null;
  }
  return entry.modes.map((mode) => mode.id);
}

function buildAgentProviderDefinitions(
  agentProvider: string | undefined,
  snapshotEntries: ReturnType<typeof useProvidersSnapshot>["entries"],
): AgentProviderDefinition[] {
  const definition = agentProvider
    ? resolveProviderDefinition(agentProvider, snapshotEntries)
    : undefined;
  return definition ? [definition] : [];
}

function buildAgentProviderModels(
  agentProvider: string | undefined,
  models: AgentModelDefinition[] | null,
): Map<string, AgentModelDefinition[]> {
  const map = new Map<string, AgentModelDefinition[]>();
  if (agentProvider && models) {
    map.set(agentProvider, models);
  }
  return map;
}

function densityFolds(density: ComposerControlDensity): boolean {
  return resolveComposerControlPresentation(density).foldControls;
}

// The toolbar combines provider controls and independently configurable custom actions.
// eslint-disable-next-line complexity
function ControlledAgentControls({
  provider,
  modelOptions,
  selectedModelId,
  onSelectModel,
  onSelectProviderAndModel,
  thinkingOptions,
  selectedThinkingOptionId,
  onSelectThinkingOption,
  disabled = false,
  isModelLoading = false,
  modelSelectorProviders,
  agentProfiles = null,
  onApplyAgentProfile,
  onEditAgentProfiles,
  onCreateAgentProfile,
  onEditAgentProfile,
  optionControls,
  onDropdownClose,
  onModelSelectorOpen,
  onOpenModelPicker,
  cycleControls,
  cacheWarmupAgentId,
  draftKey,
  onRetryModelProvider,
  isRetryingModelProvider = false,
  modeControl: rawModeControl,
  modelSelectorServerId = null,
  isCompactLayout,
}: ControlledAgentControlsProps) {
  const chipCycle = useChipCycle(cycleControls); // CUSTOM(chip-cycle)
  // CUSTOM(bruno-customizations): Settings > Bruno's Customizations > Composer.
  const chatSettings = useAppSettings().settings;
  const attachmentSlot = useComposerAttachmentSlot(); // CUSTOM(chat-options)
  const options = chatSettings.chatOptions;
  const showCriticToggle = chatSettings.showCriticToggle;
  const showJevRouterToggle = chatSettings.showJevRouterToggle;
  // CUSTOM(agent-embed): the board's narrow panel hides every speed control, including
  // provider-specific ones whose chat-option key is `feature:other`.
  const embed = isEmbedMode();
  const visibleOptionControls = useMemo<ComposerOptionControls | undefined>(
    () =>
      optionControls
        ? {
            ...optionControls,
            controls: optionControls.controls.filter(
              (control) =>
                chatOptionEnabled(options, featureChatOptionKey(control.key)) &&
                !(embed && isEmbedHiddenFeature(control)),
            ),
          }
        : undefined,
    [embed, optionControls, options],
  );
  const modeControl = chatOptionEnabled(options, "mode") ? rawModeControl : null;
  const { t } = useTranslation();
  const isCompactFormFactor = useIsCompactFormFactor();
  const isCompact = isCompactLayout ?? isCompactFormFactor;
  // Control sizes follow the window layout, as the toolbar's stylesheet does. A narrow pane in a
  // wide window (`isCompactLayout`) changes which labels show, never how large a control is.
  const toolbarSizing = composerToolbarSizing(isCompactFormFactor);
  const toolbarGeometry = useMemo(() => composerToolbarGeometry(toolbarSizing), [toolbarSizing]);
  const { fontScale } = useWindowDimensions();
  const [activeSheet, setActiveSheet] = useState<ActiveSheet>(null);
  const [openSelector, setOpenSelector] = useState<string | null>(null);
  const [modelSheetOpen, setModelSheetOpen] = useState(false); // CUSTOM(composer-tools-menu)
  // A compact composer always folds its controls into the model sheet; the width budget only
  // decides whether the model keeps its label.
  const minimumDensity: ComposerControlDensity = isCompact ? "compact" : "full";
  const initialDensity = minimumDensity;
  const [density, setDensity] = useState<ComposerControlDensity>(initialDensity);
  const densityRef = useRef<ComposerControlDensity>(initialDensity);
  const availableWidthRef = useRef(0);

  const canSelectModel = Boolean(onSelectModel);
  const canSelectThinking = Boolean(
    onSelectThinkingOption && thinkingOptions && thinkingOptions.length > 0,
  );
  const pluginItemCount = usePluginComposerItemCount(modelSelectorServerId);
  const { width: pluginItemsWidth, onLayout: handlePluginItemsLayout } = usePluginToolbarWidth();

  const formattedThinkingOptions = useMemo(
    () => toThinkingControlOptions(thinkingOptions),
    [thinkingOptions],
  );
  const displayThinking = findOptionLabel(
    formattedThinkingOptions,
    selectedThinkingOptionId,
    formattedThinkingOptions[0]?.label ?? t("agentControls.thinking.unknown"),
  );

  const hasAnyControl = resolveHasAnyControl({
    canSelectModel,
    thinkingOptions,
    controls: visibleOptionControls?.controls,
    hasMode: modeControl !== null && modeControl !== undefined,
    pluginItemCount,
  });
  const featureControls = useMemo(
    () =>
      (visibleOptionControls?.controls ?? []).map((control) => {
        if (control.type === "toggle") return { type: "toggle" as const };
        if (control.desktopTrigger === "icon") return { type: "select" as const, label: null };
        const selected = readSelectOption(control, visibleOptionControls?.options ?? {});
        const choice = control.choices.find((candidate) => candidate.value === selected);
        return {
          type: "select" as const,
          label: choice?.label ?? control.label,
        };
      }),
    [visibleOptionControls],
  );
  const controlPresence = useMemo(
    () => ({
      hasModel: canSelectModel,
      hasThinking: canSelectThinking,
      hasMode: modeControl !== null && modeControl !== undefined,
      features: featureControls,
      pluginItemsWidth,
      fontScale,
    }),
    [canSelectModel, canSelectThinking, featureControls, fontScale, modeControl, pluginItemsWidth],
  );
  const presentation = useMemo(() => resolveComposerControlPresentation(density), [density]);
  const layoutContextValue = useMemo(
    () => ({
      glyphs: toolbarGeometry.glyphs,
      presentation,
    }),
    [presentation, toolbarGeometry],
  );

  const updateDensityForWidth = useCallback(
    (availableWidth: number) => {
      const nextDensity = resolveComposerControlDensity({
        availableWidth,
        currentDensity: densityRef.current,
        controls: controlPresence,
        geometry: toolbarGeometry,
        minimumDensity,
      });
      if (nextDensity === densityRef.current) return;
      // Folding swaps the toolbar controls for the model sheet and back, so whatever menu or
      // sheet was open belonged to controls that are gone.
      if (densityFolds(nextDensity) !== densityFolds(densityRef.current)) {
        setOpenSelector(null);
        setActiveSheet(null);
      }
      densityRef.current = nextDensity;
      setDensity(nextDensity);
    },
    [controlPresence, minimumDensity, toolbarGeometry],
  );

  const handleLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const availableWidth = readMeasuredWidth(event);
      if (availableWidth === null) return;
      availableWidthRef.current = availableWidth;
      updateDensityForWidth(availableWidth);
    },
    [updateDensityForWidth],
  );

  useEffect(() => {
    if (availableWidthRef.current > 0) {
      updateDensityForWidth(availableWidthRef.current);
    }
  }, [updateDensityForWidth]);

  const fallbackModelSelectorProviders = useMemo(
    () => buildFallbackModelSelectorProviders(provider, modelOptions),
    [modelOptions, provider],
  );
  const effectiveModelSelectorProviders = modelSelectorProviders ?? fallbackModelSelectorProviders;

  // CUSTOM(effort-favorites): stars belong to the model the → handlers cycle, so they read the
  // same resolved model as `cycleControls`.
  const effortFavoritesModelKey = effortFavoriteKey(
    cycleControls?.models.selectedProvider,
    cycleControls?.models.selectedModelId,
  );
  const thinking = useMemo(
    () =>
      canSelectThinking && onSelectThinkingOption
        ? {
            options: formattedThinkingOptions,
            selectedId: selectedThinkingOptionId,
            onSelect: onSelectThinkingOption,
            displayLabel: displayThinking,
            onBodyPress: chipCycle.onCycleEffort, // CUSTOM(chip-cycle)
            favoritesModelKey: effortFavoritesModelKey, // CUSTOM(effort-favorites)
          }
        : null,
    [
      canSelectThinking,
      chipCycle.onCycleEffort,
      displayThinking,
      effortFavoritesModelKey,
      formattedThinkingOptions,
      onSelectThinkingOption,
      selectedThinkingOptionId,
    ],
  );
  const effortKeys = useEffortCycleShortcut(thinking, disabled);
  const items = useAgentControlItems({
    surface: presentation.foldControls ? "sheet" : "toolbar",
    presentation,
    thinking,
    optionControls: visibleOptionControls,
  });

  const handleToolbarOpenChange = useCallback(
    (id: string | null) => {
      setOpenSelector(id);
      if (id === null) onDropdownClose?.();
    },
    [onDropdownClose],
  );

  const handleDesktopModelSelect = useCallback(
    (nextProviderId: string, modelId: string) => {
      pickDesktopModel({
        nextProviderId,
        modelId,
        currentProvider: provider,
        onSelectModel,
        onSelectProviderAndModel,
      });
    },
    [onSelectModel, onSelectProviderAndModel, provider],
  );

  const handleOpenSheet = useCallback((sheet: Exclude<ActiveSheet, null>) => {
    Keyboard.dismiss();
    setActiveSheet(sheet);
  }, []);

  const handleCloseSheet = useCallback(() => {
    setActiveSheet(null);
    if (!presentation.foldControls) onDropdownClose?.();
  }, [onDropdownClose, presentation.foldControls]);

  const handleSheetModelSelect = useCallback(
    (nextProviderId: string, modelId: string) => {
      pickSheetModel({
        nextProviderId,
        modelId,
        onSelectProviderAndModel,
        onSelectModel,
      });
    },
    [onSelectModel, onSelectProviderAndModel],
  );

  if (!hasAnyControl) {
    // CUSTOM(chat-options): the "+" never disappears with the controls.
    return attachmentSlot ? <View style={styles.attachmentOnly}>{attachmentSlot}</View> : null;
  }

  // CUSTOM(chat-options): the trailing chips follow Settings > Chat Options > Inside left.
  // eslint-disable-next-line react-perf/jsx-no-new-object-as-prop -- rebuilt with the settings each render
  const trailingChips: Record<string, ReactNode> = {
    // CUSTOM(model-picker)
    "model-shortcut":
      !isCompact && chatOptionEnabled(options, "model-shortcut") ? (
        <ModelPickerShortcutChip />
      ) : null,
    // CUSTOM(cache-warmup)
    "cache-warmup": chatOptionEnabled(options, "cache-warmup") ? (
      <CacheWarmupToggle
        provider={provider}
        serverId={modelSelectorServerId}
        agentId={cacheWarmupAgentId}
        draftKey={draftKey}
      />
    ) : null,
    // CUSTOM(critic): the critic toggle, for any provider.
    // CUSTOM(bruno-customizations): unless hidden in Settings.
    critic: showCriticToggle ? (
      <CriticToggle
        serverId={modelSelectorServerId}
        agentId={cacheWarmupAgentId}
        draftKey={draftKey}
      />
    ) : null,
    // CUSTOM(jev-router): drafts show it too (it routes their first prompt). Hidden in Settings,
    // it still feeds the left/right lock and shows the route chip.
    jev: (
      <JevRouterToggle
        serverId={modelSelectorServerId}
        agentId={cacheWarmupAgentId}
        showIcon={showJevRouterToggle}
      />
    ),
    // CUSTOM(delegation): it sets how the host's new sessions start, so drafts show it too.
    delegation: chatOptionEnabled(options, "delegation") ? (
      <DelegationToggle serverId={modelSelectorServerId} />
    ) : null,
  };
  const leftKeys = orderChatOptions(movableChatOptions("left"), chatSettings.chatOptionOrder.left);
  const trailingKeys = leftKeys.filter((key) => key in trailingChips);
  // CUSTOM(composer-tools-menu): the chips the Tools menu lists, in the same order and filtering.
  const toolKeys = trailingKeys.filter(
    (key): key is ComposerToolKey =>
      (key === "cache-warmup" || key === "critic" || key === "delegation" || key === "jev") &&
      (key === "jev" ? showJevRouterToggle : trailingChips[key] !== null),
  );
  const openModelSheet = () => {
    Keyboard.dismiss();
    setModelSheetOpen(true);
  };
  // eslint-disable-next-line react-perf/jsx-no-new-object-as-prop -- rebuilt with the model each render
  const toolsModel = canSelectModel
    ? {
        label: shortModelLabel(
          resolveSelectedModelLabel({
            providers: effectiveModelSelectorProviders,
            selectedProvider: provider,
            selectedModel: selectedModelId ?? "",
            isLoading: isModelLoading,
          }),
        ),
        thinkingLabel: thinking ? displayThinking : null,
        onOpen: openModelSheet,
      }
    : null;

  return (
    <ComposerControlLayoutProvider value={layoutContextValue}>
      <View style={styles.container} onLayout={handleLayout} testID="agent-controls-toolbar">
        {!presentation.foldControls ? (
          <DesktopAgentControlsContent
            provider={provider}
            selectedModelId={selectedModelId}
            thinkingItems={items.thinking}
            effortKeys={effortKeys}
            featureItems={items.features}
            onApplyAgentProfile={onApplyAgentProfile}
            onEditAgentProfiles={onEditAgentProfiles}
            onCreateAgentProfile={onCreateAgentProfile}
            onEditAgentProfile={onEditAgentProfile}
            onDropdownClose={onDropdownClose}
            onModelSelectorOpen={onModelSelectorOpen}
            onOpenModelPicker={onOpenModelPicker}
            onCycleModel={chipCycle.onCycleModel}
            onRetryModelProvider={onRetryModelProvider}
            isRetryingModelProvider={isRetryingModelProvider}
            agentProfiles={agentProfiles}
            disabled={disabled}
            isModelLoading={isModelLoading}
            canSelectModel={canSelectModel}
            modelSelectorProviders={effectiveModelSelectorProviders}
            openSelector={openSelector}
            handleDesktopModelSelect={handleDesktopModelSelect}
            handleToolbarOpenChange={handleToolbarOpenChange}
            handleSheetOpenChange={setOpenSelector}
            modeControl={modeControl}
            presentation={presentation}
            hasPluginItems={pluginItemsWidth > 0}
            glyphs={layoutContextValue.glyphs}
            activeSheet={activeSheet}
            handleOpenSheet={handleOpenSheet}
            handleCloseSheet={handleCloseSheet}
            modelSelectorServerId={modelSelectorServerId}
            draftKey={draftKey} // CUSTOM(jev-router): the green flash of a new tab moved by Jev
            order={leftKeys}
            chips={trailingChips}
            attachment={attachmentSlot}
          />
        ) : (
          <SheetAgentControlsContent
            provider={provider}
            selectedModelId={selectedModelId}
            thinkingItems={items.thinking}
            effortKeys={effortKeys}
            featureItems={items.features}
            onApplyAgentProfile={onApplyAgentProfile}
            onEditAgentProfiles={onEditAgentProfiles}
            onCreateAgentProfile={onCreateAgentProfile}
            onEditAgentProfile={onEditAgentProfile}
            onDropdownClose={onDropdownClose}
            onModelSelectorOpen={onModelSelectorOpen}
            onRetryModelProvider={onRetryModelProvider}
            isRetryingModelProvider={isRetryingModelProvider}
            agentProfiles={agentProfiles}
            disabled={disabled}
            isModelLoading={isModelLoading}
            canSelectModel={canSelectModel}
            modelSelectorProviders={effectiveModelSelectorProviders}
            openSelector={openSelector}
            displayThinking={thinking ? displayThinking : null}
            handleSheetModelSelect={handleSheetModelSelect}
            handleSheetOpenChange={setOpenSelector}
            modeControl={modeControl}
            glyphs={layoutContextValue.glyphs}
            showLabels={presentation.showModelLabel}
            modelSelectorServerId={modelSelectorServerId}
            canSwitchProvider={Boolean(onSelectProviderAndModel)}
            sheetOpen={modelSheetOpen}
            onSheetOpenChange={setModelSheetOpen}
          />
        )}
        {/* CUSTOM(composer-tools-menu): on a phone the model, effort, mode and chips live behind one
            Tools button. The Jev toggle stays mounted without its icon: it still feeds the lock and
            shows the route chip, as it does when the icon is hidden in Settings. */}
        {isCompact ? (
          <>
            <ComposerToolsButton
              provider={provider}
              serverId={modelSelectorServerId}
              agentId={cacheWarmupAgentId}
              draftKey={draftKey}
              disabled={disabled}
              toolKeys={toolKeys}
              model={toolsModel}
            />
            {trailingChips.jev ? (
              <JevRouterToggle
                serverId={modelSelectorServerId}
                agentId={cacheWarmupAgentId}
                showIcon={false}
              />
            ) : null}
          </>
        ) : null}
        {!isCompact ? (
          <PluginToolbarSlot
            serverId={modelSelectorServerId}
            width={pluginItemsWidth}
            fits={!presentation.aggregateFeatures}
            onLayout={handlePluginItemsLayout}
          />
        ) : null}
      </View>
    </ComposerControlLayoutProvider>
  );
}

interface AgentControlsContentProps {
  provider: string;
  selectedModelId?: string;
  thinkingItems: ComposerControlItem[];
  effortKeys: ReturnType<typeof useShortcutKeys>;
  featureItems: ComposerControlItem[];
  onApplyAgentProfile?: (profileId: string) => void;
  onEditAgentProfiles?: () => void;
  onCreateAgentProfile?: (seed: AgentProfileSeed) => void;
  onEditAgentProfile?: (profileId: string) => void;
  onDropdownClose?: () => void;
  onModelSelectorOpen?: () => void;
  onRetryModelProvider?: (provider: AgentProvider) => void;
  isRetryingModelProvider: boolean;
  agentProfiles: AgentProfilePicker | null;
  disabled: boolean;
  isModelLoading: boolean;
  canSelectModel: boolean;
  modelSelectorProviders: ProviderSelectorProvider[];
  openSelector: string | null;
  handleSheetOpenChange: (id: string | null) => void;
  modeControl?: AgentModeControlValue | null;
  glyphs: ToolbarGlyphs;
  modelSelectorServerId: string | null;
}

interface DesktopAgentControlsContentProps extends AgentControlsContentProps {
  /** CUSTOM(chat-options): the whole left row in this order; chips and the "+" come from the parent. */
  order: string[];
  chips: Record<string, ReactNode>;
  attachment: ReactNode;
  // CUSTOM(jev-router): a draft's key, for the green flash when Jev moves a new tab.
  draftKey?: string;
  onOpenModelPicker?: () => void;
  onCycleModel?: () => boolean;
  handleDesktopModelSelect: (providerId: string, modelId: string) => void;
  handleToolbarOpenChange: (id: string | null) => void;
  presentation: ComposerControlPresentation;
  hasPluginItems: boolean;
  activeSheet: ActiveSheet;
  handleOpenSheet: (sheet: Exclude<ActiveSheet, null>) => void;
  handleCloseSheet: () => void;
}

// One branch per optional control.
// eslint-disable-next-line complexity
function DesktopAgentControlsContent(props: DesktopAgentControlsContentProps) {
  const sheetBridge = useComposerSheetBridge();
  const { theme } = useUnistyles();
  const { t } = useTranslation();
  // CUSTOM(jev-router): the chips Jev changed on a new tab flash green.
  const jevModelFlash = useJevChipSignal(props.draftKey, "model");
  const jevEffortFlash = useJevChipSignal(props.draftKey, "effort");
  const {
    provider,
    selectedModelId,
    thinkingItems,
    effortKeys,
    featureItems,
    onApplyAgentProfile,
    onEditAgentProfiles,
    onCreateAgentProfile,
    onEditAgentProfile,
    onDropdownClose,
    onModelSelectorOpen,
    onOpenModelPicker,
    onCycleModel,
    onRetryModelProvider,
    isRetryingModelProvider,
    agentProfiles,
    disabled,
    isModelLoading,
    canSelectModel,
    modelSelectorProviders,
    openSelector,
    handleDesktopModelSelect,
    handleToolbarOpenChange,
    handleSheetOpenChange,
    modeControl,
    presentation,
    hasPluginItems,
    glyphs,
    activeSheet,
    handleOpenSheet,
    handleCloseSheet,
    modelSelectorServerId,
    order,
    chips,
    attachment,
  } = props;
  const { action: toggleAction, keys: modelKeys } = useModelPickerShortcut(disabled);
  const modelTooltipLabel = t(getAgentControlHintKey("model"));
  const modelToolbar = useMemo(
    () => ({
      glyph: glyphs.label,
      showCaret: presentation.showCarets,
      tooltip: <ControlTooltipHint label={modelTooltipLabel} shortcutKeys={modelKeys} />,
    }),
    [glyphs.label, presentation.showCarets, modelTooltipLabel, modelKeys],
  );
  const featuresSheetHeader = useMemo<SheetHeader>(
    () => ({ title: t("agentControls.features.title") }),
    [t],
  );
  const handleOpenFeatures = useCallback(() => handleOpenSheet("features"), [handleOpenSheet]);
  const hasFeatures = featureItems.length > 0 || hasPluginItems;
  // CUSTOM(chat-options): features share a slot per key (several `feature:other` stay together);
  // the aggregated button sits at the earliest feature key present.
  const featureSlots = new Map<string, ComposerControlItem[]>();
  for (const item of featureItems) {
    const key = featureChatOptionKey(item.id.replace(/^feature-/, ""));
    featureSlots.set(key, [...(featureSlots.get(key) ?? []), item]);
  }
  const nodes: Record<string, ReactNode> = {
    ...chips,
    attachments: attachment ? <View style={styles.attachmentSlot}>{attachment}</View> : null,
    // CUSTOM(chat-options): the model selector is one slot.
    model: canSelectModel ? (
      // CUSTOM(jev-router): the chip flashes when the model changes.
      <ChangeFlash
        value={selectedModelId}
        jevSignal={jevModelFlash.signal}
        onJevSignalShown={jevModelFlash.consume}
      >
        <View style={styles.modelControl}>
          <CombinedModelSelector
            providers={modelSelectorProviders}
            selectedProvider={provider}
            selectedModel={selectedModelId ?? ""}
            onSelect={handleDesktopModelSelect}
            profiles={agentProfiles}
            onApplyProfile={onApplyAgentProfile}
            onEditProfiles={onEditAgentProfiles}
            onCreateProfile={onCreateAgentProfile}
            onEditProfile={onEditAgentProfile}
            isLoading={isModelLoading}
            disabled={disabled}
            toggleAction={toggleAction}
            onOpen={onModelSelectorOpen}
            onTriggerPress={onOpenModelPicker}
            onBodyPress={onCycleModel}
            onClose={onDropdownClose}
            onRetryProvider={onRetryModelProvider}
            isRetryingProvider={isRetryingModelProvider}
            serverId={modelSelectorServerId}
            desktopPlacement="top-start"
            desktopMinWidth={360}
            toolbar={modelToolbar}
          />
        </View>
      </ChangeFlash>
    ) : null,
    effort:
      thinkingItems.length > 0 ? (
        // CUSTOM(jev-router): the chip flashes when the effort changes.
        <ChangeFlash
          value={thinkingItems[0]?.type === "select" ? thinkingItems[0].value : null}
          jevSignal={jevEffortFlash.signal}
          onJevSignalShown={jevEffortFlash.consume}
        >
          <ComposerControls
            items={thinkingItems}
            shortcutKeys={effortKeys}
            surface="toolbar"
            disabled={disabled}
            openId={openSelector}
            onOpenIdChange={handleToolbarOpenChange}
          />
        </ChangeFlash>
      ) : null,
    mode: modeControl ? <AgentModeControl {...modeControl} onClose={onDropdownClose} /> : null,
  };
  if (presentation.aggregateFeatures && hasFeatures) {
    const first =
      order.find((key) => featureSlots.has(key)) ??
      (order.includes("feature:other") ? "feature:other" : null);
    if (first) {
      nodes[first] = (
        <>
          <Pressable
            onPress={handleOpenFeatures}
            disabled={disabled}
            style={styles.modeIconBadge}
            accessibilityRole="button"
            accessibilityLabel={t("agentControls.features.open")}
            testID="agent-controls-features"
          >
            <ComposerToolbarGlyph role="icon">
              <Settings2
                size={glyphs.icon.size}
                strokeWidth={glyphs.icon.strokeWidth}
                color={toolbarGlyphColor(theme, glyphs.icon.tone)}
              />
            </ComposerToolbarGlyph>
          </Pressable>
          <AdaptiveModalSheet
            header={featuresSheetHeader}
            visible={activeSheet === "features"}
            onClose={handleCloseSheet}
            contextBridge={sheetBridge}
            testID="agent-features-sheet"
          >
            <ComposerControls
              items={featureItems}
              surface="sheet"
              disabled={disabled}
              openId={openSelector}
              onOpenIdChange={handleSheetOpenChange}
            />
            <PluginComposerItems serverId={modelSelectorServerId} surface="sheet" />
          </AdaptiveModalSheet>
        </>
      );
    }
  } else {
    for (const [key, items] of featureSlots) {
      nodes[key] = (
        <ComposerControls
          items={items}
          surface="toolbar"
          disabled={disabled}
          openId={openSelector}
          onOpenIdChange={handleToolbarOpenChange}
          onActionComplete={onDropdownClose}
        />
      );
    }
  }
  return (
    <>
      {order.map((key) => (
        <Fragment key={key}>{nodes[key]}</Fragment>
      ))}
    </>
  );
}

interface SheetAgentControlsContentProps extends AgentControlsContentProps {
  showLabels: boolean;
  displayThinking: string | null;
  handleSheetModelSelect: (providerId: string, modelId: string) => void;
  canSwitchProvider: boolean;
  /** CUSTOM(composer-tools-menu): the Tools menu's Model row opens the sheet. */
  sheetOpen: boolean;
  onSheetOpenChange: (open: boolean) => void;
}

function SheetAgentControlsContent(props: SheetAgentControlsContentProps) {
  const sheetBridge = useComposerSheetBridge();
  const {
    provider,
    selectedModelId,
    thinkingItems,
    effortKeys,
    featureItems,
    onApplyAgentProfile,
    onEditAgentProfiles,
    onCreateAgentProfile,
    onEditAgentProfile,
    onDropdownClose,
    onModelSelectorOpen,
    onRetryModelProvider,
    isRetryingModelProvider,
    agentProfiles,
    disabled,
    isModelLoading,
    canSelectModel,
    modelSelectorProviders,
    openSelector,
    displayThinking,
    handleSheetModelSelect,
    handleSheetOpenChange,
    modeControl,
    glyphs,
    showLabels,
    modelSelectorServerId,
    canSwitchProvider,
    sheetOpen,
    onSheetOpenChange,
  } = props;

  const sheetControls = (
    <View style={styles.combinedSheetControls} testID="agent-controls-combined-sheet-controls">
      <ComposerControls
        items={thinkingItems}
        surface="sheet"
        disabled={disabled}
        openId={openSelector}
        onOpenIdChange={handleSheetOpenChange}
      />

      {modeControl ? <AgentModeControl {...modeControl} surface="sheet" /> : null}

      <ComposerControls
        items={featureItems}
        surface="sheet"
        disabled={disabled}
        openId={openSelector}
        onOpenIdChange={handleSheetOpenChange}
      />
      <PluginComposerItems serverId={modelSelectorServerId} surface="sheet" />
    </View>
  );

  return canSelectModel ? (
    <CompactModelSheet
      providers={modelSelectorProviders}
      selectedProvider={provider}
      selectedModel={selectedModelId ?? ""}
      thinkingLabel={displayThinking}
      effortKeys={effortKeys}
      onSelect={handleSheetModelSelect}
      profiles={agentProfiles}
      onApplyProfile={onApplyAgentProfile}
      onEditProfiles={onEditAgentProfiles}
      onCreateProfile={onCreateAgentProfile}
      onEditProfile={onEditAgentProfile}
      contextBridge={sheetBridge}
      isLoading={isModelLoading}
      disabled={disabled}
      onOpen={onModelSelectorOpen}
      onClose={onDropdownClose}
      onRetryProvider={onRetryModelProvider}
      isRetryingProvider={isRetryingModelProvider}
      serverId={modelSelectorServerId}
      glyphs={glyphs}
      showLabels={showLabels}
      canSwitchProvider={canSwitchProvider}
      open={sheetOpen}
      onOpenChange={onSheetOpenChange}
      hideTrigger
    >
      {sheetControls}
    </CompactModelSheet>
  ) : null;
}

function useAgentOptionControls(
  agent: { controls?: AgentOptionControl[]; options?: ProviderOptions } | null | undefined,
  onSetOption: ComposerOptionControls["onSetOption"],
): ComposerOptionControls {
  const controls = agent?.controls;
  const options = agent?.options;
  return useMemo(
    () => ({ controls: controls ?? [], options: options ?? EMPTY_OPTIONS, onSetOption }),
    [controls, onSetOption, options],
  );
}

/** CUSTOM(chat-options): the attachment "+" alone, when there are no controls to order it with. */
function AttachmentSlotOnly() {
  const attachmentSlot = useComposerAttachmentSlot();
  return attachmentSlot ? <View style={styles.attachmentOnly}>{attachmentSlot}</View> : null;
}

export const AgentControls = memo(function AgentControls({
  isInputEmpty,
  showToolbar,
  agentId,
  serverId,
  onDropdownClose,
  isCompactLayout,
}: AgentControlsProps) {
  const { updatePreferences } = useFormPreferences();
  const agent = useSessionStore(
    useShallow((state) => selectAgentControlsSlice(state, serverId, agentId)),
  );
  const client = useSessionStore((state) => state.sessions[serverId]?.client ?? null);
  const toast = useToast();
  const modeControl = useLiveAgentModeControl(serverId, agentId);
  const commandCenterModes = toCommandCenterModes(modeControl);
  const modeProviderDefinitions = getModeProviderDefinitions(modeControl);

  const {
    entries: snapshotEntries,
    isLoading: snapshotIsLoading,
    isRefreshing: snapshotIsRefreshing,
    refresh: refreshSnapshot,
    refetchIfStale: refetchSnapshotIfStale,
  } = useProvidersSnapshot(serverId, { cwd: agent?.cwd });

  const snapshotSelectedEntry = useMemo(
    () => resolveProviderSnapshotEntry(snapshotEntries, agent?.provider),
    [snapshotEntries, agent?.provider],
  );

  const models = filterSelectableModels(snapshotSelectedEntry?.models ?? null);
  const selectedProviderIsLoading = snapshotSelectedEntry?.status === "loading";

  const agentProviderDefinitions = useMemo(
    () => buildAgentProviderDefinitions(agent?.provider, snapshotEntries),
    [agent?.provider, snapshotEntries],
  );

  const agentProviderModels = useMemo(
    () => buildAgentProviderModels(agent?.provider, models),
    [agent?.provider, models],
  );
  const agentModelSelectorProviders = useMemo(() => {
    if (snapshotSelectedEntry) {
      return [buildSelectorProvider(snapshotSelectedEntry)];
    }
    return buildProviderSelectorProviders({
      providerDefinitions: agentProviderDefinitions,
      modelsByProvider: agentProviderModels,
    });
  }, [agentProviderDefinitions, agentProviderModels, snapshotSelectedEntry]);

  const modelSelection = resolveAgentModelSelection({
    models,
    runtimeModelId: agent?.runtimeModelId,
    configuredModelId: agent?.model,
    runtimeThinkingOptionId: agent?.runtimeThinkingOptionId,
    explicitThinkingOptionId: agent?.thinkingOptionId,
  });

  const modelOptions = useMemo<AgentControlOption[]>(() => {
    return (models ?? []).map((model) => ({ id: model.id, label: model.label }));
  }, [models]);

  const thinkingOptions = useMemo<AgentControlOption[]>(() => {
    return (modelSelection.thinkingOptions ?? []).map((option) => ({
      id: option.id,
      label: formatThinkingOptionLabel(option),
    }));
  }, [modelSelection.thinkingOptions]);

  const agentProvider = agent?.provider;
  const activeModelId = modelSelection.activeModelId;

  const handleSelectModel = useCallback(
    async (modelId: string) => {
      if (!client || !agentProvider) {
        return;
      }
      try {
        await client.setAgentModel(agentId, modelId);
        await updatePreferences((current) =>
          mergeProviderPreferences({
            preferences: current,
            provider: agentProvider,
            updates: { model: modelId },
          }),
        );
      } catch (error) {
        console.warn("[AgentControls] setAgentModel or persist preference failed", error);
        toast.error(toErrorMessage(error));
      }
    },
    [agentId, agentProvider, client, toast, updatePreferences],
  );
  const handleSelectCommandCenterModel = useCallback(
    (_provider: AgentProvider, modelId: string) => handleSelectModel(modelId),
    [handleSelectModel],
  );

  // A running agent is one provider's process, so only that provider's profiles
  // can apply to it.
  const profileProviders = useMemo(() => (agentProvider ? [agentProvider] : []), [agentProvider]);
  const profileModeIds = useMemo(
    () => resolveSnapshotModeIds(snapshotSelectedEntry),
    [snapshotSelectedEntry],
  );
  const profileTarget = useMemo<AgentProfileApplyTarget>(
    () => ({ kind: "agent", agentId, availableModeIds: profileModeIds }),
    [agentId, profileModeIds],
  );
  const agentProfiles = useAgentProfilePicker({
    serverId,
    availableProviders: profileProviders,
    target: profileTarget,
  });
  const handleEditAgentProfiles = useEditAgentProfilesNavigation(serverId, agentProfiles !== null);
  const profileEditor = useAgentProfileEditor(serverId);
  const profileActions = resolveAgentProfileEditorActions(agentProfiles !== null, profileEditor);

  const handleSelectThinkingOption = useCallback(
    (thinkingOptionId: string) => {
      if (!client || !agentProvider) {
        return;
      }
      if (activeModelId) {
        void updatePreferences((current) =>
          mergeProviderPreferences({
            preferences: current,
            provider: agentProvider,
            updates: {
              model: activeModelId,
              thinkingByModel: {
                [activeModelId]: thinkingOptionId,
              },
            },
          }),
        ).catch((error) => {
          console.warn("[AgentControls] persist thinking preference failed", error);
        });
      }
      // CUSTOM(btw): publish the selection before the daemon acknowledges it, so a command
      // submitted immediately uses the same selection as the composer.
      const store = useSessionStore.getState();
      const updateSelection = (agents: NonNullable<(typeof store.sessions)[string]>["agents"]) => {
        const current = agents.get(agentId);
        if (!current) return agents;
        return new Map(agents).set(agentId, {
          ...current,
          thinkingOptionId,
          runtimeInfo: current.runtimeInfo && { ...current.runtimeInfo, thinkingOptionId },
        });
      };
      const previous = store.sessions[serverId];
      store.setAgents(serverId, updateSelection);
      store.setAgentDetails(serverId, updateSelection);
      const optimistic = useSessionStore.getState().sessions[serverId];
      void client
        .setAgentThinkingOption(agentId, thinkingOptionId)
        .then((notice) => showProviderNoticeToast(toast, notice))
        .catch((error) => {
          const restore =
            (before: typeof previous.agents, after: typeof previous.agents) =>
            (agents: typeof previous.agents) => {
              const original = before.get(agentId);
              return original && agents.get(agentId) === after.get(agentId)
                ? new Map(agents).set(agentId, original)
                : agents;
            };
          if (previous && optimistic) {
            store.setAgents(serverId, restore(previous.agents, optimistic.agents));
            store.setAgentDetails(
              serverId,
              restore(previous.agentDetails, optimistic.agentDetails),
            );
          }
          console.warn("[AgentControls] setAgentThinkingOption failed", error);
          toast.error(toErrorMessage(error));
        });
    },
    [activeModelId, agentId, agentProvider, client, serverId, toast, updatePreferences],
  );

  const handleSetOption = useCallback(
    (key: string, value: unknown) => {
      if (!client || !agentProvider) {
        return;
      }
      void updatePreferences((current) =>
        mergeProviderPreferences({
          preferences: current,
          provider: agentProvider,
          updates: {
            options: {
              [key]: value,
            },
          },
        }),
      ).catch((error) => {
        console.warn("[AgentControls] persist option preference failed", error);
      });
      void client.setAgentOptions(agentId, { [key]: value }).catch((error) => {
        console.warn("[AgentControls] setAgentOptions failed", error);
        toast.error(toErrorMessage(error));
      });
    },
    [agentId, agentProvider, client, toast, updatePreferences],
  );

  const agentOptionControls = useAgentOptionControls(agent, handleSetOption);

  // The agent's composer exists apart from this component; while this is mounted, prompt
  // commands go through the input the user is typing in.
  const composer = useMemo(() => agentComposer(serverId, agentId), [agentId, serverId]);
  const composerInput = useComposerInput();
  useEffect(
    () =>
      composerInput
        ? composer.attachInput({
            isLive: composerInput.isLive,
            setText: composerInput.setText,
            insertText: composerInput.insertText,
            isRevealed: composerInput.isRevealed,
            focus: composerInput.focus,
          })
        : undefined,
    [composer, composerInput],
  );

  const commandCenterControls = useMemo<AgentControlCommandCenterSource>(
    () => ({
      serverId,
      ownerKey: agentId,
      provider: agentProvider,
      providerDefinitions: modeProviderDefinitions,
      models: {
        providers: agentModelSelectorProviders,
        selectedProvider: agentProvider,
        selectedModelId: activeModelId,
        select: handleSelectCommandCenterModel,
      },
      thinking: {
        options: modelSelection.thinkingOptions,
        selectedId: modelSelection.selectedThinkingId,
        select: handleSelectThinkingOption,
      },
      modes: commandCenterModes,
      optionControls: client ? agentOptionControls : null,
    }),
    [
      activeModelId,
      agentOptionControls,
      client,
      agentId,
      agentModelSelectorProviders,
      agentProvider,
      commandCenterModes,
      handleSelectCommandCenterModel,
      handleSelectThinkingOption,
      modeProviderDefinitions,
      modelSelection.selectedThinkingId,
      modelSelection.thinkingOptions,
      serverId,
    ],
  );

  const commandCenterRegistration = (
    <AgentControlCommandCenterRegistration
      sourceId={`agent:${serverId}:${agentId}`}
      enabled={Boolean(client)}
      controls={commandCenterControls}
      isInputEmpty={isInputEmpty}
    />
  );

  // CUSTOM(model-picker): the model chip opens the Ctrl+M picker on this agent.
  const openModelPicker = useCallback(() => {
    refetchSnapshotIfStale(agentProvider);
    useModelPickerStore
      .getState()
      .open(`agent:${serverId}:${agentId}`, commandCenterControls, null);
  }, [agentId, agentProvider, commandCenterControls, refetchSnapshotIfStale, serverId]);

  const handleModelSelectorOpen = useCallback(() => {
    refetchSnapshotIfStale(agentProvider);
  }, [agentProvider, refetchSnapshotIfStale]);

  const handleRetryModelProvider = useCallback(
    (provider: AgentProvider) => {
      void refreshSnapshot([provider]);
    },
    [refreshSnapshot],
  );

  if (!agent) {
    // CUSTOM(chat-options): the "+" stays while the agent loads.
    return <AttachmentSlotOnly />;
  }

  return (
    <ComposerModelProvider value={composer}>
      {commandCenterRegistration}
      {showToolbar ? (
        <>
          {profileEditor.element}
          <ControlledAgentControls
            provider={agent.provider}
            modelSelectorProviders={agentModelSelectorProviders}
            modelOptions={modelOptions}
            selectedModelId={modelSelection.activeModelId ?? undefined}
            onSelectModel={handleSelectModel}
            agentProfiles={agentProfiles}
            onApplyAgentProfile={agentProfiles?.applyProfile}
            onEditAgentProfiles={handleEditAgentProfiles}
            onCreateAgentProfile={profileActions.create}
            onEditAgentProfile={profileActions.edit}
            thinkingOptions={thinkingOptions.length > 0 ? thinkingOptions : undefined}
            selectedThinkingOptionId={modelSelection.selectedThinkingId ?? undefined}
            onSelectThinkingOption={handleSelectThinkingOption}
            optionControls={agentOptionControls}
            isModelLoading={snapshotIsLoading || selectedProviderIsLoading}
            onModelSelectorOpen={handleModelSelectorOpen}
            onOpenModelPicker={openModelPicker}
            cycleControls={commandCenterControls}
            cacheWarmupAgentId={agentId}
            onRetryModelProvider={handleRetryModelProvider}
            isRetryingModelProvider={snapshotIsRefreshing}
            onDropdownClose={onDropdownClose}
            disabled={!client}
            modeControl={modeControl}
            modelSelectorServerId={serverId}
            isCompactLayout={isCompactLayout}
          />
        </>
      ) : null}
    </ComposerModelProvider>
  );
});

export function DraftAgentControls({
  showToolbar,
  draftId,
  serverId,
  providerDefinitions,
  selectedProvider,
  modeOptions,
  selectedMode,
  onSelectMode,
  models,
  selectedModel,
  effectiveModelId,
  onSelectModel,
  isModelLoading: _isModelLoading,
  modelSelectorProviders,
  isAllModelsLoading,
  onSelectProviderAndModel,
  thinkingOptions,
  selectedThinkingOptionId,
  onSelectThinkingOption,
  onApplyAgentProfile,
  optionControls,
  options,
  onSetOption,
  onDropdownClose,
  onModelSelectorOpen,
  onRetryModelProvider,
  isRetryingModelProvider = false,
  disabled = false,
  modelSelectorServerId = null,
  isCompactLayout,
  context = "draft",
  metadata,
  onSetMetadata,
  modelPickerProject = null,
  draftKey,
}: DraftAgentControlsProps & { draftId: string; serverId: string; showToolbar: boolean }) {
  const mappedThinkingOptions = useMemo<AgentControlOption[]>(() => {
    return toThinkingControlOptions(thinkingOptions);
  }, [thinkingOptions]);

  const effectiveSelectedThinkingOption = selectedThinkingOptionId || mappedThinkingOptions[0]?.id;

  const modelOptions = useMemo<AgentControlOption[]>(
    () =>
      models.map((model) => ({
        id: model.id,
        label: model.label,
      })),
    [models],
  );

  // The draft form is the one surface that can switch provider, so every profile
  // the host can actually run is offered here.
  const profileProviders = useMemo(
    () => modelSelectorProviders.map((entry) => entry.id),
    [modelSelectorProviders],
  );
  const profileTarget = useMemo<AgentProfileApplyTarget>(
    () => ({
      kind: "draft",
      controls: {
        applyProfile: onApplyAgentProfile,
      },
    }),
    [onApplyAgentProfile],
  );
  const agentProfiles = useAgentProfilePicker({
    serverId: modelSelectorServerId,
    availableProviders: profileProviders,
    target: profileTarget,
  });
  const handleEditAgentProfiles = useEditAgentProfilesNavigation(
    modelSelectorServerId,
    agentProfiles !== null,
  );
  const profileEditor = useAgentProfileEditor(modelSelectorServerId);
  const profileActions = resolveAgentProfileEditorActions(agentProfiles !== null, profileEditor);

  const modeControl = useMemo<AgentModeControlValue | null>(
    () =>
      selectedProvider && modeOptions.length > 0
        ? {
            provider: selectedProvider,
            providerDefinitions,
            modeOptions,
            selectedModeId: selectedMode,
            onSelectMode,
            disabled,
          }
        : null,
    [selectedProvider, providerDefinitions, modeOptions, selectedMode, onSelectMode, disabled],
  );

  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;
  const isLocked = useCallback(() => disabledRef.current, []);
  const composerAgent = useMemo(
    () =>
      draftComposerAgent({
        context,
        disabled,
        isLocked,
        selectedProvider,
        selectedModel,
        selectedMode,
        thinking: effectiveSelectedThinkingOption ?? null,
        options,
        metadata,
        onSelectProviderAndModel,
        onSelectModel,
        onSelectMode,
        onSelectThinkingOption,
        onSetOption,
        onSetMetadata,
      }),
    [
      context,
      disabled,
      isLocked,
      effectiveSelectedThinkingOption,
      metadata,
      onSelectMode,
      onSelectModel,
      onSelectProviderAndModel,
      onSelectThinkingOption,
      onSetMetadata,
      onSetOption,
      options,
      selectedMode,
      selectedModel,
      selectedProvider,
    ],
  );

  const composerInput = useComposerInput();
  const composerModel = useMemo(
    () =>
      composerInput
        ? composerModelFromHalves({ agent: composerAgent, input: composerInput })
        : null,
    [composerAgent, composerInput],
  );

  const commandCenterControls = useMemo<AgentControlCommandCenterSource>(
    () => ({
      serverId,
      ownerKey: draftId,
      provider: selectedProvider,
      providerDefinitions,
      models: {
        providers: modelSelectorProviders,
        selectedProvider,
        selectedModelId: effectiveModelId,
        select: (provider, modelId) => {
          onSelectProviderAndModel(provider, modelId);
        },
      },
      thinking: {
        options: thinkingOptions,
        selectedId: selectedThinkingOptionId,
        select: onSelectThinkingOption,
      },
      modes: toCommandCenterModes(modeControl),
      optionControls: optionControls ?? null,
    }),
    [
      serverId,
      draftId,
      selectedProvider,
      providerDefinitions,
      modelSelectorProviders,
      effectiveModelId,
      onSelectProviderAndModel,
      thinkingOptions,
      selectedThinkingOptionId,
      onSelectThinkingOption,
      modeControl,
      optionControls,
    ],
  );

  // CUSTOM(model-picker): every draft composer (New Workspace screen and draft tabs) feeds the
  // Ctrl+M model picker; upstream only registers draft tabs with the command center.
  const pickerSourceId = `draft-controls:${useId()}`;
  const { isActiveComposer, composerId } = useComposerKeyboardScope();
  // CUSTOM(model-picker-focus): Ctrl+M and ←/→ act on the composer holding the caret.
  const isKeyboardTarget = useCallback(() => isComposerKeyboardTarget(composerId), [composerId]);
  const pickerControls = useMemo<AgentControlCommandCenterSource>(
    () => ({
      serverId: modelSelectorServerId ?? "",
      ownerKey: pickerSourceId,
      provider: selectedProvider,
      providerDefinitions,
      models: {
        providers: modelSelectorProviders,
        selectedProvider,
        // An untouched draft leaves the model empty and runs the provider's default.
        selectedModelId: resolveDraftModelId(selectedModel, models),
        select: (provider, modelId) => {
          onSelectProviderAndModel(provider, modelId);
        },
      },
      thinking: {
        options: thinkingOptions,
        selectedId: effectiveSelectedThinkingOption ?? null,
        select: onSelectThinkingOption,
      },
      optionControls: optionControls ?? null,
    }),
    [
      effectiveSelectedThinkingOption,
      models,
      modelSelectorProviders,
      modelSelectorServerId,
      onSelectProviderAndModel,
      onSelectThinkingOption,
      optionControls,
      pickerSourceId,
      providerDefinitions,
      selectedModel,
      selectedProvider,
      thinkingOptions,
    ],
  );
  const openModelPicker = useModelPickerSource({
    sourceId: pickerSourceId,
    enabled: isActiveComposer && !disabled,
    controls: pickerControls,
    project: modelPickerProject,
    isActive: isKeyboardTarget,
  });
  // CUSTOM(jev-router): Effort focused's lock keeps ←/→ on its models and efforts.
  useLockedCycleKeys({
    sourceId: pickerSourceId,
    enabled: isActiveComposer && !disabled,
    controls: pickerControls,
    isActive: isKeyboardTarget,
  });

  return (
    <ComposerAgentProvider value={composerAgent}>
      <ComposerModelProvider value={composerModel}>
        <AgentControlCommandCenterRegistration
          sourceId={`draft:${serverId}:${draftId}`}
          enabled={!disabled}
          controls={commandCenterControls}
        />
        {showToolbar ? (
          <>
            {profileEditor.element}
            <ControlledAgentControls
              provider={selectedProvider ?? ""}
              modelSelectorProviders={modelSelectorProviders}
              modelOptions={modelOptions}
              selectedModelId={selectedModel}
              onSelectModel={onSelectModel}
              onSelectProviderAndModel={onSelectProviderAndModel}
              isModelLoading={isAllModelsLoading}
              agentProfiles={agentProfiles}
              onApplyAgentProfile={agentProfiles?.applyProfile}
              onEditAgentProfiles={handleEditAgentProfiles}
              onCreateAgentProfile={profileActions.create}
              onEditAgentProfile={profileActions.edit}
              thinkingOptions={mappedThinkingOptions.length > 0 ? mappedThinkingOptions : undefined}
              selectedThinkingOptionId={effectiveSelectedThinkingOption}
              onSelectThinkingOption={onSelectThinkingOption}
              optionControls={optionControls}
              onDropdownClose={onDropdownClose}
              onModelSelectorOpen={onModelSelectorOpen}
              onOpenModelPicker={openModelPicker}
              cycleControls={pickerControls}
              onRetryModelProvider={onRetryModelProvider}
              isRetryingModelProvider={isRetryingModelProvider}
              disabled={disabled}
              modeControl={modeControl}
              modelSelectorServerId={modelSelectorServerId}
              isCompactLayout={isCompactLayout}
              draftKey={draftKey}
            />
          </>
        ) : null}
      </ComposerModelProvider>
    </ComposerAgentProvider>
  );
}

const styles = StyleSheet.create((theme) => ({
  // CUSTOM(chat-options): the container gap is wider than the input's left group; the margin keeps
  // the "+" as close to its neighbour as before.
  attachmentSlot: {
    marginRight: -theme.spacing[1],
  },
  attachmentOnly: {
    flexDirection: "row",
    alignItems: "center",
  },
  container: {
    minWidth: 0,
    flexGrow: 1,
    flexShrink: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: TOOLBAR_CONTROL_GAP,
    // Clips pickers that run out of room.
    overflow: "hidden",
  },
  modelControl: {
    minWidth: 0,
    flexShrink: 1,
  },
  modeIconBadge: {
    ...toolbarSlot(),
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 0,
    flexShrink: 0,
    backgroundColor: "transparent",
    borderRadius: theme.borderRadius.full,
  },
  combinedSheetControls: {
    gap: theme.spacing[1],
  },
}));
