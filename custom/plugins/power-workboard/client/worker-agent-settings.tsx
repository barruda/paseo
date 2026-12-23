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
  workerId,
  color,
}: {
  /** The worker `useWorkerAgent` writes. */
  workerId: string | null;
  color: string;
}) {
  const s = usePipelineStrings();
  const view = useFactoryPipelines().data;
  if (view?.source !== "factory" || !view.root || !workerId) return null;
  return (
    <Text selectable style={{ color, fontSize: 12 }}>
      {s.savesToFactory.replace(
        "{file}",
        `${view.root}/workers/${workerId}/worker.md`,
      )}
    </Text>
  );
}

const AGENT_FIELDS = ["preset", "model", "thinking", "delegation"] as const;
const WORKER_GONE = "This worker is no longer in the factory";

/** Equal in one field; an explicit null thinking is not the same as an unset one. */
const sameField = (a: OwnAgent, b: OwnAgent, key: keyof OwnAgent) =>
  sameConfig({ value: a[key] }, { value: b[key] });

/** `edits` without the ones the file already says. */
const withoutSaved = (edits: OwnAgent, saved: OwnAgent): OwnAgent =>
  Object.fromEntries(
    Object.entries(edits).filter(
      ([key]) => !sameField(edits, saved, key as keyof OwnAgent),
    ),
  );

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
  const workers = view?.source === "factory" ? view.workers : undefined;
  const name = orchestrator?.name;
  // The worker is found by name once, then kept while it exists: a rename reaches the board before
  // the view, where the new name may be another worker's. For the same reason a view cached before
  // this tab opened is not searched: `lost` reads it again.
  const fresh = query.isFetchedAfterMount && !query.isError;
  const known = useRef<string | null>(null);
  if (workers && !(known.current && Object.hasOwn(workers, known.current)))
    known.current =
      fresh && orchestrator ? factoryWorkerId(orchestrator, workers) : null;
  const id = workers ? known.current : null;
  const saved: OwnAgent = (id && view?.workerAgents?.[id]?.own) || {};
  // Only the fields edited here, over what the file has: a fresh view fills in the others, and an
  // edit goes only once its own value is written. A key set to undefined goes back to inherit.
  // `savedNow` is set before useState, which runs the queued updaters that read it.
  const savedNow = useRef(saved);
  savedNow.current = saved;
  const [edits, setEdits] = useState<OwnAgent>({});
  const draft: OwnAgent = { ...saved, ...edits };
  const writing = useRef(false);
  /** What the running save left in the file, which a render may not show yet. */
  const wrote = useRef<OwnAgent | null>(null);
  /**
   * Edits the fields of `next` that differ from the draft this render shows. A late answer (the
   * models of a provider just picked) never replaces a field changed since.
   */
  const edit = (next: OwnAgent) =>
    setEdits((current) => {
      const now: OwnAgent = { ...savedNow.current, ...current };
      const changed = AGENT_FIELDS.filter(
        (key) =>
          key in next &&
          !sameField(next, draft, key) &&
          sameField(now, draft, key),
      );
      const result = { ...current };
      for (const key of changed) Object.assign(result, { [key]: next[key] });
      // While a save runs, going back to the old value is an edit over what it writes.
      return writing.current ? result : withoutSaved(result, savedNow.current);
    });
  /** Drops the edits `written` holds for `keys`; what was chosen after them stays. */
  const written = (sent: OwnAgent, keys: ReadonlyArray<keyof OwnAgent>) =>
    setEdits((current) => {
      const result = { ...current };
      for (const key of keys)
        if (key in result && sameField(result, sent, key)) delete result[key];
      return result;
    });
  // "Set agent" for several orchestrators writes worker.md too, and the view is cached: read it
  // again when the board runs another agent than the view says.
  const agent = id ? view?.workerAgents?.[id] : undefined;
  const boardAgent = `${orchestrator?.provider} ${orchestrator?.thinkingOptionId}`;
  const viewAgent = agent ? `${agent.model} ${agent.thinking}` : null;
  const { refetch } = query;
  useEffect(() => {
    if (viewAgent !== null && viewAgent !== boardAgent) void refetch();
  }, [boardAgent, viewAgent, refetch]);
  const lost = active && !!workers && !id;
  useEffect(() => {
    if (lost) void refetch();
  }, [lost, name, refetch]);
  // Reads of a new provider's modes still running: the permission may change with the answer.
  const [checks, setChecks] = useState(0);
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
    : active &&
        (query.isPending ||
          (lost && (query.isFetching || !query.isFetchedAfterMount)))
      ? "loading"
      : "none";
  return {
    id,
    status,
    draft,
    edit,
    checking: checks > 0,
    async check<T>(work: Promise<T>): Promise<T> {
      setChecks((count) => count + 1);
      try {
        return await work;
      } finally {
        setChecks((count) => count - 1);
      }
    },
    dirty: !!id && !sameConfig(saved, draft),
    presets,
    chain: chainOf(draft),
    model: modelOf(draft),
    modelOf,
    /**
     * Writes the worker and answers with the agent `orchestrator-save` must carry. Neither the
     * cached view nor the board form can be trusted for it, so the file is read first: a stale one
     * would put an old model back. `boardWrite`: only that save can write the thinking.
     */
    async save() {
      if (!id) throw new Error(WORKER_GONE);
      writing.current = true;
      wrote.current = null;
      const read = (await refetch({ throwOnError: true })).data;
      const { patch, nullThinking } = workerSavePlan(
        read?.workerAgents?.[id]?.own ?? {},
        { ...read?.workerAgents?.[id]?.own, ...edits },
      );
      const keys = AGENT_FIELDS.filter((key) => key in patch);
      const fresh = keys.length
        ? await writes.saveAgentSettings({ kind: "worker", id }, patch)
        : read;
      const now = fresh?.workerAgents?.[id];
      if (!now) throw new Error(WORKER_GONE);
      // An explicit default thinking stays pending until `settle`: the board's save may fail.
      written(edits, keys);
      wrote.current = now.own;
      return {
        provider: now.model,
        thinkingOptionId: nullThinking ? null : now.thinking,
        boardWrite: nullThinking && now.thinking !== null,
      };
    },
    /** After the whole save: reads the file and drops the thinking the board's save wrote. */
    async settle() {
      if (edits.thinking !== null) return;
      const read = await refetch();
      if (read.isError) return;
      written(edits, ["thinking"]);
      wrote.current = (id && read.data?.workerAgents?.[id]?.own) || {};
    },
    /** The save ended, well or not. */
    release() {
      writing.current = false;
      const own = wrote.current ?? savedNow.current;
      setEdits((current) => withoutSaved(current, own));
    },
    /** Writes the preset's file; the worker takes it with the next Save. */
    async savePresetAs(name: string) {
      const preset = presetIdFor(name, Object.keys(presets));
      await writes.savePreset(preset, null, presetFromOwn(name, draft));
      edit({
        preset,
        model: undefined,
        thinking: undefined,
        delegation: undefined,
      });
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
  const { draft, presets, chain, model } = worker;
  const provider = splitProvider(model).provider;
  const remembered = useRef<FactoryDelegation | undefined>(undefined);
  const latest = useRef({ provider, modeId: permission.modeId });
  latest.current = { provider, modeId: permission.modeId };
  /** A mode the new provider lacks goes back to the default, as in AgentFields. */
  const change = async (next: OwnAgent) => {
    worker.edit(next);
    const target = splitProvider(
      worker.modelOf({ ...draft, ...next }),
    ).provider;
    const { modeId } = permission;
    if (target === provider || !modeId) return;
    const modes = await worker.check(
      providers
        .listModes(target)
        .then((result) => result.modes ?? [])
        .catch(() => []),
    );
    // Another provider or mode was chosen while it loaded: this answer is old.
    if (latest.current.provider !== target || latest.current.modeId !== modeId)
      return;
    if (!modes.some((mode) => mode.id === modeId)) onPermission({ modeId: "" });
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
        freeThinking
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
                worker.edit({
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
                onChange={(delegation) => worker.edit({ delegation })}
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
