// CUSTOM(factory): the "Stage model" and "Code delegation" editors. They take the values being
// edited, what each field inherits (with where it comes from) and an onChange, so the same editors
// serve a pipeline stage today and `defaults.worker`, a worker or a preset next.
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { PluginSurfaceProps } from "@getpaseo/plugin/client";
import type { FactoryDelegation } from "../shared/factory/delegation";
import {
  CompactButton,
  CompactInput,
  CompactSelect,
  Field,
  FieldGrid,
  GridItem,
  Section,
} from "./compact-fields";
import type { PipelineStrings } from "./pipeline-strings";
import { usePaseoLanguage } from "./paseo-language";
import { StageAgentFields, splitProvider } from "./Profiles";
import { profileStrings } from "./profiles-strings";
import {
  DELEGATION_FIELDS,
  delegationApplies,
  delegationSummary,
  inheritLabel,
  visibleDelegationFields,
  withDelegationField,
  type InheritedDelegation,
  type InheritedValue,
} from "./stage-agent";

type Theme = PluginSurfaceProps["theme"];

/** The model settings being edited; undefined fields inherit. `thinking` null is the default. */
export type ModelSettingsValue = {
  model?: string;
  thinking?: string | null;
};
export type ModelSettingsInherited = {
  model?: InheritedValue<string>;
  thinking?: InheritedValue<string | null>;
};

/** The preset a level takes, and "Save as preset...". */
export type PresetControl = {
  value: string | undefined;
  presets: Record<string, { name: string }>;
  onChange(id: string | undefined): void;
  /** False while the level sets nothing of its own: there is nothing to save. */
  canSave: boolean;
  /** Called with the name typed; the caller derives the id and moves the level onto the preset. */
  onSaveAs(name: string): void;
};

const NO_PRESET = "__none";

export function PresetPicker({
  control,
  theme,
  s,
}: {
  control: PresetControl;
  theme: Theme;
  s: PipelineStrings;
}) {
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const submit = () => {
    if (!name.trim()) return;
    control.onSaveAs(name.trim());
    setNaming(false);
    setName("");
  };
  const known = Object.entries(control.presets).map(([id, preset]) => ({
    value: id,
    label: preset.name,
  }));
  const current = control.value;
  return (
    <View style={styles.block}>
      <View style={styles.presetRow}>
        <View style={styles.grow}>
          <Field label={s.preset} theme={theme}>
            <CompactSelect<string>
              label={s.preset}
              theme={theme}
              value={current ?? NO_PRESET}
              options={[
                { value: NO_PRESET, label: s.presetNone },
                ...known,
                ...(current && !(current in control.presets)
                  ? [{ value: current, label: current }]
                  : []),
              ]}
              onValueChange={(id) =>
                control.onChange(id === NO_PRESET ? undefined : id)
              }
            />
          </Field>
        </View>
        {!naming ? (
          <CompactButton
            label={s.saveAsPreset}
            theme={theme}
            disabled={!control.canSave}
            onPress={() => setNaming(true)}
          />
        ) : null}
      </View>
      {naming ? (
        <View style={styles.presetRow}>
          <View style={styles.grow}>
            <CompactInput
              theme={theme}
              accessibilityLabel={s.presetName}
              placeholder={s.presetName}
              value={name}
              onChangeText={setName}
              onSubmitEditing={submit}
              autoFocus
            />
          </View>
          <CompactButton label={s.create} theme={theme} onPress={submit} />
          <CompactButton
            label={s.cancel}
            theme={theme}
            onPress={() => {
              setNaming(false);
              setName("");
            }}
          />
        </View>
      ) : null}
    </View>
  );
}

export function ModelSettingsEditor({
  value,
  inherited,
  onChange,
  title,
  theme,
  s,
  preset,
  noDefaultThinking,
}: {
  value: ModelSettingsValue;
  inherited: ModelSettingsInherited;
  onChange(next: ModelSettingsValue): void;
  title: string;
  theme: Theme;
  s: PipelineStrings;
  preset?: PresetControl;
  noDefaultThinking?: boolean;
}) {
  return (
    <Section title={title} theme={theme}>
      {preset ? <PresetPicker control={preset} theme={theme} s={s} /> : null}
      <ModelSettingsFields
        value={value}
        inherited={inherited}
        onChange={onChange}
        noDefaultThinking={noDefaultThinking}
        theme={theme}
        s={s}
      />
    </Section>
  );
}

/** Provider, Model and Thinking with their Inherit choices, without a section around them. */
export function ModelSettingsFields({
  value,
  inherited,
  onChange,
  theme,
  s,
  noDefaultThinking,
  freeThinking,
}: {
  value: ModelSettingsValue;
  inherited: ModelSettingsInherited;
  onChange(next: ModelSettingsValue): void;
  theme: Theme;
  s: PipelineStrings;
  noDefaultThinking?: boolean;
  freeThinking?: boolean;
}) {
  const text = profileStrings(usePaseoLanguage());
  const inheritedProvider = inherited.model
    ? splitProvider(inherited.model.value).provider
    : undefined;
  return (
    <StageAgentFields
      noDefaultThinking={noDefaultThinking}
      freeThinking={freeThinking}
      model={value.model}
      thinking={value.thinking}
      inheritedModel={inherited.model?.value}
      inheritProviderLabel={
        inherited.model
          ? inheritLabel(
              s.inheritValueFrom,
              inheritedProvider ?? "",
              inherited.model.source,
              s,
            )
          : s.inherit.replace(" ({preset})", "")
      }
      inheritThinkingLabel={
        inherited.thinking
          ? inheritLabel(
              s.inheritValueFrom,
              inherited.thinking.value ?? text.providerDefault,
              inherited.thinking.source,
              s,
            )
          : s.inherit.replace(" ({preset})", "")
      }
      onChange={(next) => onChange(next)}
      theme={theme}
      s={text}
    />
  );
}

const INHERIT = "__inherit";

const formatValue = (s: PipelineStrings, value: unknown): string => {
  if (typeof value === "boolean") return value ? s.on : s.off;
  const text = String(value ?? "");
  return text.length > 40 ? `${text.slice(0, 40)}...` : text || "—";
};

type DelegationProps = {
  value: FactoryDelegation | undefined;
  inherited: InheritedDelegation;
  onChange(next: FactoryDelegation | undefined): void;
  theme: Theme;
  s: PipelineStrings;
};

const effectiveDelegation = (
  value: FactoryDelegation | undefined,
  inherited: InheritedDelegation,
) =>
  ({
    ...Object.fromEntries(
      Object.entries(inherited).map(([key, entry]) => [key, entry.value]),
    ),
    ...value,
  }) as FactoryDelegation;

/**
 * Code delegation: Delegate and Implementer, the fields of the effective implementer type, When
 * and Review, and Advanced. `value` is this level's own partial; `inherited` what each field would
 * take instead; `model` the effective model, for the "does not apply" hint.
 */
export function CodeDelegationEditor({
  model,
  ...props
}: DelegationProps & { model: string | undefined }) {
  const { value, inherited, theme, s } = props;
  const [open, setOpen] = useState(false);
  const muted = { color: theme.colors.foregroundMuted };
  const explicit =
    Object.keys(value ?? {}).length > 0 ||
    Object.values(inherited).some((entry) => entry.source.kind !== "host");
  const parts = delegationSummary(effectiveDelegation(value, inherited), s);
  const summary = `${explicit ? "" : `${s.inheritHostShort} · `}${parts.join(" · ")}`;

  return (
    <View style={styles.block}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={s.delegation}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        style={styles.header}
      >
        <Text style={[styles.title, { color: theme.colors.foreground }]}>
          {`${open ? "▾" : "▸"} ${s.delegation}`}
        </Text>
        <Text numberOfLines={1} style={[styles.summary, muted]}>
          {summary}
        </Text>
      </Pressable>
      {open ? (
        <>
          {delegationApplies(model) ? null : (
            <Text style={[styles.hint, { color: theme.colors.statusWarning }]}>
              {s.delegationNotApplied}
            </Text>
          )}
          <DelegationFields {...props} />
        </>
      ) : null}
    </View>
  );
}

/** The delegation fields themselves. `hideEnabled` leaves out Delegate, for a caller that has its
 * own control for it. */
export function DelegationFields({
  value,
  inherited,
  onChange,
  theme,
  s,
  hideEnabled,
}: DelegationProps & { hideEnabled?: boolean }) {
  const [advanced, setAdvanced] = useState(false);
  const muted = { color: theme.colors.foregroundMuted };
  const set = (
    key: keyof FactoryDelegation,
    next: FactoryDelegation[keyof FactoryDelegation],
  ) => onChange(withDelegationField(value, key, next));
  const visible = visibleDelegationFields(
    effectiveDelegation(value, inherited),
  );
  const top = visible.top.filter((key) => !hideEnabled || key !== "enabled");
  const enumLabel = (key: keyof FactoryDelegation, option: string) =>
    key === "implementerRunner"
      ? s.delegationRunners[option as "claude" | "paseo"]
      : option;
  const inheritText = (key: keyof FactoryDelegation) => {
    const entry = inherited[key];
    return inheritLabel(
      s.inheritValueFrom,
      key === "implementerRunner"
        ? enumLabel(key, String(entry.value))
        : formatValue(s, entry.value),
      entry.source,
      s,
    );
  };
  const cell = (key: keyof FactoryDelegation) => {
    const field = DELEGATION_FIELDS.find((entry) => entry.key === key)!;
    const label = s.delegationFields[key];
    const own = value?.[key];
    if (field.kind === "text") {
      const long = field.max > 1000;
      return (
        <GridItem key={key} span={long}>
          <Field label={label} theme={theme}>
            <CompactInput
              theme={theme}
              accessibilityLabel={label}
              value={typeof own === "string" ? own : ""}
              onChangeText={(next) => set(key, next || undefined)}
              placeholder={inheritText(key)}
              maxLength={field.max}
              grow={long}
              autoCapitalize="none"
              autoCorrect={false}
            />
          </Field>
        </GridItem>
      );
    }
    const options =
      field.kind === "boolean"
        ? [
            { value: "true", label: s.on },
            { value: "false", label: s.off },
          ]
        : field.options.map((option) => ({
            value: option,
            label: enumLabel(key, option),
          }));
    const inheritedOption = { value: INHERIT, label: inheritText(key) };
    return (
      <GridItem key={key}>
        <Field label={label} theme={theme}>
          <CompactSelect<string>
            label={label}
            theme={theme}
            value={own === undefined ? INHERIT : String(own)}
            options={[inheritedOption, ...options]}
            onValueChange={(next) =>
              set(
                key,
                next === INHERIT
                  ? undefined
                  : field.kind === "boolean"
                    ? next === "true"
                    : (next as never),
              )
            }
          />
        </Field>
      </GridItem>
    );
  };

  return (
    <View style={styles.block}>
      <FieldGrid>{top.map(cell)}</FieldGrid>
      {visible.implementer.length ? (
        <FieldGrid>{visible.implementer.map(cell)}</FieldGrid>
      ) : null}
      {visible.when.length ? (
        <FieldGrid>{visible.when.map(cell)}</FieldGrid>
      ) : null}
      {visible.advanced.length ? (
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={s.delegationAdvanced}
            accessibilityState={{ expanded: advanced }}
            onPress={() => setAdvanced(!advanced)}
            style={styles.header}
          >
            <Text style={[styles.hint, muted]}>
              {`${advanced ? "▾" : "▸"} ${s.delegationAdvanced}`}
            </Text>
          </Pressable>
          {advanced ? (
            <FieldGrid>{visible.advanced.map(cell)}</FieldGrid>
          ) : null}
        </>
      ) : null}
      <Text style={[styles.hint, muted]}>{s.delegationGlobalWhere}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: 8 },
  header: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 28 },
  title: { fontSize: 12, fontWeight: "600" },
  summary: { flex: 1, fontSize: 12 },
  hint: { fontSize: 12, lineHeight: 16 },
  presetRow: { flexDirection: "row", alignItems: "flex-end", gap: 8 },
  grow: { flex: 1 },
});
