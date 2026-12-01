// CUSTOM(factory): Stage model and Code delegation for a level that lives in a file of its own,
// `defaults.worker` or a worker. The preset picker writes at once (each choice is a commit); the
// model, thinking and delegation are a draft with Save and Discard, like the pipeline editor, so a
// text field does not make a commit per keystroke. A preset change saves the draft with it.
import { useEffect, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import type { PluginSurfaceProps } from "@getpaseo/plugin/client";
import { sameConfig } from "../shared/factory/edits";
import type { FactoryPipelinesView } from "../shared/rpc";
import {
  CodeDelegationEditor,
  ModelSettingsEditor,
} from "./agent-settings-editor";
import { CompactButton } from "./compact-fields";
import {
  agentSettingsPatch,
  hasOwnAgentFields,
  presetFromOwn,
  presetIdFor,
} from "./factory-presets";
import { useFactoryWrites, type AgentTarget } from "./factory-view";
import type { PipelineStrings } from "./pipeline-strings";
import { inheritChain, type BelowLevel, type OwnAgent } from "./stage-agent";

type Theme = PluginSurfaceProps["theme"];

export function AgentLevelEditor({
  target,
  saved,
  below,
  view,
  onError,
  theme,
  s,
}: {
  target: AgentTarget;
  /** What the level's file sets today. */
  saved: OwnAgent;
  /** The levels under it, nearest first. */
  below: BelowLevel[];
  view: Pick<FactoryPipelinesView, "presets" | "hostDelegation">;
  onError(error: unknown): void;
  theme: Theme;
  s: PipelineStrings;
}) {
  const writes = useFactoryWrites();
  const [draft, setDraft] = useState<OwnAgent>(saved);
  const [busy, setBusy] = useState(false);
  const savedKey = JSON.stringify(saved);
  // A fresh view (after any write, or a file change) replaces the draft.
  useEffect(() => setDraft(saved), [savedKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const presets = view.presets ?? {};
  const dirty = !sameConfig(saved, draft);
  const chain = useMemo(
    () =>
      inheritChain({
        presets,
        selfPreset: draft.preset,
        below,
        host: view.hostDelegation,
      }),
    [presets, draft.preset, below, view.hostDelegation],
  );
  const run = async (work: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    try {
      await work();
    } catch (error) {
      onError(error);
    } finally {
      setBusy(false);
    }
  };
  const save = (next: OwnAgent) =>
    run(() =>
      writes.saveAgentSettings(target, agentSettingsPatch(saved, next)),
    );
  return (
    <View style={styles.block}>
      <ModelSettingsEditor
        title={s.agent}
        value={{ model: draft.model, thinking: draft.thinking }}
        inherited={{ model: chain.model, thinking: chain.thinking }}
        onChange={(next) => setDraft({ ...draft, ...next })}
        noDefaultThinking
        preset={{
          value: draft.preset,
          presets,
          onChange: (preset) => save({ ...draft, preset }),
          canSave: hasOwnAgentFields(draft),
          onSaveAs: (name) =>
            run(async () => {
              const id = presetIdFor(name, Object.keys(presets));
              await writes.savePreset(id, null, presetFromOwn(name, draft));
              await writes.saveAgentSettings(
                target,
                agentSettingsPatch(saved, { preset: id }),
              );
            }),
        }}
        theme={theme}
        s={s}
      />
      <CodeDelegationEditor
        value={draft.delegation}
        inherited={chain.delegation}
        onChange={(delegation) => setDraft({ ...draft, delegation })}
        model={draft.model ?? chain.model?.value}
        theme={theme}
        s={s}
      />
      {dirty ? (
        <View style={styles.row}>
          <CompactButton
            label={s.save}
            theme={theme}
            disabled={busy}
            onPress={() => void save(draft)}
          />
          <CompactButton
            label={s.discard}
            theme={theme}
            disabled={busy}
            onPress={() => setDraft(saved)}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: 8 },
  row: { flexDirection: "row", gap: 8 },
});
