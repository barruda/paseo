// CUSTOM(factory): the orchestrator's Agent card in active mode. The model, thinking, preset and
// delegation are a draft over workers/<id>/worker.md that the editor's own Save writes through
// `agent-settings.save`; the permission belongs to the orchestrator form.
import { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { usePaseo, type PluginSurfaceProps } from "@getpaseo/plugin/client";
import type { FactoryDelegation } from "../shared/factory/delegation";
import { sameConfig } from "../shared/factory/edits";
import {
  DelegationFields,
  ModelSettingsFields,
  PresetPicker,
} from "./agent-settings-editor";
import { CompactSelect, Section } from "./compact-fields";
import {
  factoryWorkerId,
  hasOwnAgentFields,
  presetFromOwn,
  presetIdFor,
  workerSavePlan,
} from "./factory-presets";
import { useFactoryPipelines, useFactoryWrites } from "./factory-view";
import { usePaseoLanguage } from "./paseo-language";
import { usePipelineStrings } from "./pipeline-strings";
import { PermissionFields, splitProvider } from "./Profiles";
import { profileStrings } from "./profiles-strings";
import {
  delegationApplies,
  delegationLine,
  delegationMode,
  inheritChain,
  withDelegationMode,
  type DelegationMode,
  type OwnAgent,
} from "./stage-agent";

/** Which factory file the orchestrator's Save writes, shown in the editor's header. */
export function FactoryTargetNote({
  orchestrator,
  color,
}: {
  orchestrator: { id: string; name: string };
  color: string;
}) {
  const s = usePipelineStrings();
  const view = useFactoryPipelines().data;
  const id = view?.workers ? factoryWorkerId(orchestrator, view.workers) : null;
  if (view?.source !== "factory" || !view.root || !id) return null;
  return (
    <Text selectable style={{ color, fontSize: 12 }}>
      {s.savesToFactory.replace(
        "{file}",
        `${view.root}/workers/${id}/worker.md`,
      )}
    </Text>
  );
}

/**
 * The worker's agent settings as a draft. `none`: the factory is off, its view failed or no worker
 * matches, and the caller edits the board's own fields.
 */
export function useWorkerAgent(
  orchestrator:
    | {
        id: string;
        name: string;
        provider: string;
        thinkingOptionId: string | null;
      }
    | undefined,
  active: boolean,
) {
  const query = useFactoryPipelines(active);
  const writes = useFactoryWrites();
  const view = active ? query.data : undefined;
  const id =
    orchestrator && view?.source === "factory" && view.workers
      ? factoryWorkerId(orchestrator, view.workers)
      : null;
  const saved: OwnAgent = (id && view?.workerAgents?.[id]?.own) || {};
  const [draft, setDraft] = useState<OwnAgent>(saved);
  const savedKey = JSON.stringify(saved);
  // A fresh view (after any write, or a file change) replaces the draft.
  useEffect(() => setDraft(saved), [savedKey]); // eslint-disable-line react-hooks/exhaustive-deps
  // "Set agent" for several orchestrators writes worker.md too, and the view is cached.
  const boardAgent = `${orchestrator?.provider} ${orchestrator?.thinkingOptionId}`;
  const seen = useRef(boardAgent);
  const { refetch } = query;
  useEffect(() => {
    if (seen.current === boardAgent) return;
    seen.current = boardAgent;
    if (active) void refetch();
  }, [boardAgent, active, refetch]);
  const presets = view?.presets ?? {};
  const chainOf = (own: OwnAgent) =>
    inheritChain({
      presets,
      selfPreset: own.preset,
      below: [{ kind: "default", own: view?.defaults ?? {} }],
      host: view?.hostDelegation,
    });
  const modelOf = (own: OwnAgent) =>
    own.model ?? chainOf(own).model?.value ?? "";
  const status: "none" | "loading" | "ready" = id
    ? "ready"
    : active && query.isPending
      ? "loading"
      : "none";
  return {
    status,
    draft,
    setDraft,
    dirty: !!id && !sameConfig(saved, draft),
    presets,
    chain: chainOf(draft),
    model: modelOf(draft),
    modelOf,
    /**
     * Writes the worker and answers with the agent `orchestrator-save` must carry: the board form
     * may still hold the model from before this write. `boardWrite`: only that save can write it.
     */
    async save() {
      const { patch, nullThinking } = workerSavePlan(saved, draft);
      const fresh =
        id && Object.keys(patch).length
          ? await writes.saveAgentSettings({ kind: "worker", id }, patch)
          : view;
      const agent = id ? fresh?.workerAgents?.[id] : undefined;
      if (!agent) throw new Error("This worker is no longer in the factory");
      return {
        provider: agent.model,
        thinkingOptionId: nullThinking ? null : agent.thinking,
        boardWrite: nullThinking && agent.thinking !== null,
      };
    },
    /** Reads what the save left in the file and drops the draft. */
    async settle() {
      const fresh = (await refetch()).data;
      setDraft((id && fresh?.workerAgents?.[id]?.own) || {});
    },
    /** Writes the preset's file; the worker takes it with the next Save. */
    async savePresetAs(name: string) {
      const preset = presetIdFor(name, Object.keys(presets));
      await writes.savePreset(preset, null, presetFromOwn(name, draft));
      setDraft({ preset });
    },
  };
}

const MODES: DelegationMode[] = ["global", "off", "custom"];

type Permission = { modeId: string; autoAccept: boolean };

/** The content of the Agent card: preset, provider, model, thinking, permission and delegation. */
export function WorkerAgentCard({
  worker,
  permission,
  onPermission,
  onError,
  disabled,
  theme,
}: {
  worker: ReturnType<typeof useWorkerAgent>;
  permission: Permission;
  onPermission(change: Partial<Permission>): void;
  onError(error: unknown): void;
  disabled: boolean;
  theme: PluginSurfaceProps["theme"];
}) {
  const s = usePipelineStrings();
  const text = profileStrings(usePaseoLanguage());
  const { providers } = usePaseo();
  const { draft, setDraft, presets, chain, model } = worker;
  const provider = splitProvider(model).provider;
  const remembered = useRef<FactoryDelegation | undefined>(undefined);
  /** A mode the new provider lacks goes back to the default, as in AgentFields. */
  const change = async (next: Partial<OwnAgent>) => {
    const target = splitProvider(
      worker.modelOf({ ...draft, ...next }),
    ).provider;
    if (target !== provider && permission.modeId) {
      const modes = await providers
        .listModes(target)
        .then((result) => result.modes ?? [])
        .catch(() => []);
      if (!modes.some((mode) => mode.id === permission.modeId))
        onPermission({ modeId: "" });
    }
    setDraft((current) => ({ ...current, ...next }));
  };
  const mode = delegationMode(draft.delegation);
  const muted = { color: theme.colors.foregroundMuted };
  return (
    <View style={styles.block}>
      {Object.keys(presets).length > 0 || draft.preset ? (
        <PresetPicker
          control={{
            value: draft.preset,
            presets,
            onChange: (preset) => void change({ preset }),
            canSave: hasOwnAgentFields(draft),
            onSaveAs: (name) => void worker.savePresetAs(name).catch(onError),
          }}
          theme={theme}
          s={s}
        />
      ) : null}
      <ModelSettingsFields
        value={{ model: draft.model, thinking: draft.thinking }}
        inherited={{ model: chain.model, thinking: chain.thinking }}
        onChange={(next) => void change(next)}
        theme={theme}
        s={s}
      />
      <PermissionFields
        provider={provider}
        value={permission}
        onChange={onPermission}
        disabled={disabled}
        theme={theme}
        s={text}
      />
      <Section title={s.delegation} theme={theme}>
        {!delegationApplies(model) ? (
          <Text style={[styles.line, muted]}>{s.delegationNotForModel}</Text>
        ) : (
          <>
            <CompactSelect<DelegationMode>
              label={s.delegation}
              theme={theme}
              disabled={disabled}
              value={mode}
              options={MODES.map((value) => ({
                value,
                label: s.delegationModes[value],
              }))}
              onValueChange={(next) => {
                if (next === "global") remembered.current = draft.delegation;
                setDraft({
                  ...draft,
                  delegation: withDelegationMode(
                    draft.delegation,
                    next,
                    remembered.current,
                  ),
                });
              }}
            />
            {mode === "custom" ? (
              <DelegationFields
                value={draft.delegation}
                inherited={chain.delegation}
                onChange={(delegation) => setDraft({ ...draft, delegation })}
                // The mode says it is on; shown only while the file leaves it to inherit.
                hideEnabled={draft.delegation?.enabled === true}
                theme={theme}
                s={s}
              />
            ) : (
              <Text style={[styles.line, muted]}>
                {delegationLine(draft.delegation, chain.delegation, s)}
              </Text>
            )}
          </>
        )}
      </Section>
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: 8 },
  line: { fontSize: 12, lineHeight: 16 },
});
