// CUSTOM(factory): what the Pipelines side panel shows with no stage selected: the factory's
// defaults (`defaults.worker`) and the presets, with who uses each and "Apply to...".
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { PluginSurfaceProps } from "@getpaseo/plugin/client";
import { sameConfig } from "../shared/factory/edits";
import type { Preset, PresetTarget } from "../shared/factory/presets";
import type { FactoryPipelinesView } from "../shared/rpc";
import { AgentLevelEditor } from "./agent-level-editor";
import {
  CodeDelegationEditor,
  ModelSettingsEditor,
} from "./agent-settings-editor";
import {
  CompactButton,
  CompactInput,
  Field,
  Section,
  SwitchRow,
} from "./compact-fields";
import {
  applyChecklist,
  presetIdFor,
  presetOfView,
  presetSummary,
  targetsToApply,
  usedByText,
} from "./factory-presets";
import { useFactoryWrites } from "./factory-view";
import type { PipelineStrings } from "./pipeline-strings";
import { inheritChain } from "./stage-agent";

type Theme = PluginSurfaceProps["theme"];
type Props = {
  view: FactoryPipelinesView;
  theme: Theme;
  s: PipelineStrings;
  onError(error: unknown): void;
};

export function DefaultsAndPresets({ view, theme, s, onError }: Props) {
  return (
    <View style={styles.block}>
      <Section title={s.defaultsTitle} theme={theme}>
        <AgentLevelEditor
          target={{ kind: "defaults" }}
          saved={view.defaults ?? {}}
          below={[]}
          view={view}
          onError={onError}
          theme={theme}
          s={s}
        />
      </Section>
      <PresetsPanel view={view} theme={theme} s={s} onError={onError} />
    </View>
  );
}

const NEW = "__new";

function PresetsPanel({ view, theme, s, onError }: Props) {
  const [open, setOpen] = useState<string | null>(null);
  const presets = view.presets ?? {};
  const muted = { color: theme.colors.foregroundMuted };
  return (
    <Section title={s.presetsTitle} theme={theme}>
      <CompactButton
        label={s.newPreset}
        theme={theme}
        onPress={() => setOpen(NEW)}
      />
      {open === NEW ? (
        <PresetEditor
          key={NEW}
          id={null}
          view={view}
          theme={theme}
          s={s}
          onError={onError}
          onDone={() => setOpen(null)}
        />
      ) : null}
      {Object.keys(presets).length === 0 && open !== NEW ? (
        <Text style={[styles.small, muted]}>{s.noPresets}</Text>
      ) : null}
      {Object.entries(presets).map(([id, preset]) => (
        <View
          key={id}
          style={[styles.item, { borderColor: theme.colors.border }]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={preset.name}
            accessibilityState={{ expanded: open === id }}
            onPress={() => setOpen(open === id ? null : id)}
            style={styles.itemHeader}
          >
            <Text
              numberOfLines={1}
              style={[styles.itemName, { color: theme.colors.foreground }]}
            >
              {preset.name}
            </Text>
            <Text
              numberOfLines={1}
              style={[styles.small, styles.summary, muted]}
            >
              {presetSummary(preset, s)}
            </Text>
            <Text style={[styles.small, muted]}>
              {s.usedByN.replace("{n}", String(preset.usedBy.length))}
            </Text>
          </Pressable>
          {open === id ? (
            <PresetEditor
              key={`${id}:${JSON.stringify(preset)}`}
              id={id}
              view={view}
              theme={theme}
              s={s}
              onError={onError}
              onDone={() => setOpen(null)}
            />
          ) : null}
        </View>
      ))}
    </Section>
  );
}

function PresetEditor({
  id,
  view,
  theme,
  s,
  onError,
  onDone,
}: Props & { id: string | null; onDone(): void }) {
  const writes = useFactoryWrites();
  const loaded = id ? view.presets?.[id] : undefined;
  const base: Preset | null = loaded ? presetOfView(loaded) : null;
  const [draft, setDraft] = useState<Preset>(base ?? { name: "" });
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [applying, setApplying] = useState(false);
  const muted = { color: theme.colors.foregroundMuted };
  const usedBy = loaded?.usedBy ?? [];
  const dirty = !sameConfig(base ?? { name: "" }, draft);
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
  const inherited = inheritChain({
    presets: {},
    below: [],
    host: view.hostDelegation,
    unset: true,
  });
  const set = (change: Partial<Preset>) => {
    const next: Record<string, unknown> = { ...draft, ...change };
    for (const key of Object.keys(change))
      if ((change as Record<string, unknown>)[key] === undefined)
        delete next[key];
    setDraft(next as Preset);
  };
  return (
    <View style={styles.editor}>
      <Field label={s.fieldName} theme={theme}>
        <CompactInput
          theme={theme}
          accessibilityLabel={s.fieldName}
          value={draft.name}
          onChangeText={(name) => set({ name })}
        />
      </Field>
      <Field label={s.presetDescription} theme={theme}>
        <CompactInput
          theme={theme}
          accessibilityLabel={s.presetDescription}
          value={draft.description ?? ""}
          onChangeText={(description) =>
            set({ description: description || undefined })
          }
          grow
        />
      </Field>
      <ModelSettingsEditor
        title={s.agent}
        value={{ model: draft.model, thinking: draft.thinking }}
        inherited={{}}
        onChange={(next) => set(next)}
        theme={theme}
        s={s}
      />
      <CodeDelegationEditor
        value={draft.delegation}
        inherited={inherited.delegation}
        onChange={(delegation) => set({ delegation })}
        model={draft.model}
        theme={theme}
        s={s}
      />
      <View style={styles.row}>
        <CompactButton
          label={s.save}
          theme={theme}
          disabled={busy || !draft.name.trim() || (!dirty && !!id)}
          onPress={() =>
            void run(async () => {
              const slug =
                id ?? presetIdFor(draft.name, Object.keys(view.presets ?? {}));
              await writes.savePreset(slug, base, {
                ...draft,
                name: draft.name.trim(),
              });
              onDone();
            })
          }
        />
        {id ? (
          <CompactButton
            label={confirming ? s.confirmDelete : s.deletePreset}
            theme={theme}
            danger
            disabled={busy || usedBy.length > 0}
            onPress={() => {
              if (!confirming) return setConfirming(true);
              void run(async () => {
                await writes.deletePreset(id);
                onDone();
              });
            }}
          />
        ) : null}
        <CompactButton label={s.cancel} theme={theme} onPress={onDone} />
      </View>
      {id && usedBy.length > 0 ? (
        <Text style={[styles.small, muted]}>
          {s.deleteBlocked.replace("{users}", usedByText(usedBy))}
        </Text>
      ) : null}
      {id ? (
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={s.applyTo}
            accessibilityState={{ expanded: applying }}
            onPress={() => setApplying(!applying)}
          >
            <Text style={[styles.itemName, { color: theme.colors.foreground }]}>
              {`${applying ? "▾" : "▸"} ${s.applyTo}`}
            </Text>
          </Pressable>
          {applying ? (
            <ApplyTo
              id={id}
              view={view}
              usedBy={usedBy}
              theme={theme}
              s={s}
              busy={busy}
              onApply={(targets, clear) =>
                run(() => writes.applyPreset(id, targets, clear))
              }
            />
          ) : null}
        </>
      ) : null}
    </View>
  );
}

function ApplyTo({
  id,
  view,
  usedBy,
  theme,
  s,
  busy,
  onApply,
}: {
  id: string;
  view: FactoryPipelinesView;
  usedBy: PresetTarget[];
  theme: Theme;
  s: PipelineStrings;
  busy: boolean;
  onApply(targets: PresetTarget[], clearOverrides: boolean): void;
}) {
  const groups = applyChecklist(view, s.defaultsTitle, s.workersTitle);
  const rows = groups.flatMap((group) => group.rows);
  const usedKey = usedBy.map((target) => JSON.stringify(target)).join("|");
  const initial = () =>
    new Set(
      rows
        .filter((row) => usedBy.some((t) => sameConfig(t, row.target)))
        .map((row) => row.key),
    );
  const [checked, setChecked] = useState<Set<string>>(initial);
  const [clear, setClear] = useState(false);
  // The users change when an apply lands: the checks follow them.
  useEffect(() => setChecked(initial()), [id, usedKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const muted = { color: theme.colors.foregroundMuted };
  const toApply = targetsToApply(checked, rows, usedBy, clear);
  return (
    <View style={styles.block}>
      {groups.map((group) => (
        <View key={group.title} style={styles.group}>
          <Text style={[styles.small, muted]}>{group.title}</Text>
          {group.rows.map((row) => (
            <Pressable
              key={row.key}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: checked.has(row.key) }}
              accessibilityLabel={`${group.title}: ${row.label}`}
              onPress={() => {
                const next = new Set(checked);
                if (next.has(row.key)) next.delete(row.key);
                else next.add(row.key);
                setChecked(next);
              }}
              style={styles.check}
            >
              <Text style={[styles.small, { color: theme.colors.foreground }]}>
                {`${checked.has(row.key) ? "☑" : "☐"}  ${row.label}`}
              </Text>
            </Pressable>
          ))}
        </View>
      ))}
      <SwitchRow
        label={s.clearOverrides}
        value={clear}
        onValueChange={setClear}
        theme={theme}
      />
      <CompactButton
        label={s.apply}
        theme={theme}
        disabled={busy || toApply.length === 0}
        onPress={() => onApply(toApply, clear)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: 8 },
  editor: { gap: 8, paddingTop: 8 },
  row: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  small: { fontSize: 12, lineHeight: 16 },
  item: { borderWidth: 1, borderRadius: 6, padding: 8 },
  itemHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 24,
  },
  itemName: { fontSize: 12, fontWeight: "600" },
  summary: { flex: 1 },
  group: { gap: 2 },
  check: { paddingVertical: 3 },
});
