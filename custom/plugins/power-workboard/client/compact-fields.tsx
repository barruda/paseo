// CUSTOM(factory): the dense field kit of the pipeline editor's stage panel: a muted label over a
// 28 px control, a grid that is two columns once the panel is wide enough, and an inline dropdown
// instead of the settings rows' 65 px cards.
import {
  createContext,
  useContext,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import {
  Pressable,
  StyleSheet,
  Switch,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import type { PluginSurfaceProps } from "@getpaseo/plugin/client";
import { Icon, TextInput } from "@getpaseo/plugin/client/react-native";
import { PANEL_DEFAULT_WIDTH, PANEL_TWO_COLUMNS_AT } from "./panel-width";

type Theme = PluginSurfaceProps["theme"];

/** The panel's current width, for the grid's column count. */
export const PanelWidthContext = createContext(PANEL_DEFAULT_WIDTH);

const HEIGHT = 28;
/** A growing input stops here and scrolls. */
const GROW_MAX = 200;
const GAP = 8;

/** A muted label (11 px) over its control. */
export function Field({
  label,
  theme,
  children,
  style,
  hint,
}: {
  label: string;
  theme: Theme;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** One muted line under the control. */
  hint?: string;
}) {
  return (
    <View style={[styles.field, style]}>
      <Text
        numberOfLines={1}
        style={[styles.fieldLabel, { color: theme.colors.foregroundMuted }]}
      >
        {label}
      </Text>
      {children}
      {hint ? (
        <Text
          style={[styles.fieldHint, { color: theme.colors.foregroundMuted }]}
        >
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

/** Two columns from `PANEL_TWO_COLUMNS_AT` wide, else one; `GridItem span` takes the whole row. */
export function FieldGrid({ children }: { children: ReactNode }) {
  const two = useContext(PanelWidthContext) >= PANEL_TWO_COLUMNS_AT;
  return (
    <GridContext.Provider value={two}>
      <View style={styles.grid}>{children}</View>
    </GridContext.Provider>
  );
}
const GridContext = createContext(false);

export function GridItem({
  children,
  span,
}: {
  children: ReactNode;
  span?: boolean;
}) {
  const two = useContext(GridContext);
  return (
    <View
      style={[
        styles.cell,
        { flexBasis: two && !span ? "48%" : "100%" },
        // One column of two takes the free half; the 8 px gap is in the row.
      ]}
    >
      {children}
    </View>
  );
}

/** A bordered 28 px pill: the select's closed state, and the model picker's button. */
export function Pill({
  label,
  accessibilityLabel,
  onPress,
  disabled,
  open,
  theme,
}: {
  label: string;
  accessibilityLabel: string;
  onPress(): void;
  disabled?: boolean;
  open?: boolean;
  theme: Theme;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ expanded: open, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.pill,
        {
          borderColor: theme.colors.border,
          backgroundColor: theme.colors.surface1,
          opacity: disabled ? 0.5 : 1,
        },
      ]}
    >
      <Text
        numberOfLines={1}
        style={[styles.pillText, { color: theme.colors.foreground }]}
      >
        {label}
      </Text>
      <Icon
        name={open ? "ChevronUp" : "ChevronDown"}
        size={14}
        color={theme.colors.foregroundMuted}
      />
    </Pressable>
  );
}

/** The full label of the chosen option and a chevron; the options open inline below it. */
export function CompactSelect<T extends string>({
  label,
  value,
  options,
  onValueChange,
  disabled,
  theme,
}: {
  label: string;
  value: T;
  options: ReadonlyArray<{ value: T; label: string }>;
  onValueChange(value: T): void;
  disabled?: boolean;
  theme: Theme;
}) {
  const [open, setOpen] = useState(false);
  const chosen = options.find((option) => option.value === value);
  return (
    <View style={styles.select}>
      <Pill
        label={chosen?.label ?? value}
        accessibilityLabel={`${label}: ${chosen?.label ?? value}`}
        onPress={() => setOpen(!open)}
        disabled={disabled}
        open={open}
        theme={theme}
      />
      {open ? (
        <View
          style={[
            styles.list,
            {
              borderColor: theme.colors.border,
              backgroundColor: theme.colors.surface1,
            },
          ]}
        >
          {options.map((option) => (
            <Pressable
              key={option.value}
              accessibilityRole="menuitem"
              accessibilityState={{ selected: option.value === value }}
              onPress={() => {
                setOpen(false);
                if (option.value !== value) onValueChange(option.value);
              }}
              style={styles.option}
            >
              <Text
                style={[
                  styles.pillText,
                  {
                    color:
                      option.value === value
                        ? theme.colors.foreground
                        : theme.colors.foregroundMuted,
                    fontWeight: option.value === value ? "600" : "400",
                  },
                ]}
              >
                {option.label}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** A text input as tall as the pill; `grow` lets a multi-line one follow its content. */
export function CompactInput({
  theme,
  grow,
  style,
  ...props
}: ComponentProps<typeof TextInput> & { theme: Theme; grow?: boolean }) {
  const [height, setHeight] = useState(HEIGHT);
  return (
    <TextInput
      placeholderTextColor={theme.colors.foregroundMuted}
      {...props}
      multiline={grow || props.multiline}
      onContentSizeChange={
        grow
          ? (event) => {
              // On web the content size is the textarea's scrollHeight, which already includes
              // the padding and is at least the current height: adding to it grew the field on
              // every event, an endless update loop (React #185). Take it as is, capped.
              const next = Math.min(
                GROW_MAX,
                Math.max(
                  HEIGHT,
                  Math.ceil(event.nativeEvent.contentSize.height),
                ),
              );
              setHeight((current) =>
                Math.abs(current - next) < 1 ? current : next,
              );
            }
          : undefined
      }
      style={[
        styles.input,
        {
          color: theme.colors.foreground,
          borderColor: theme.colors.border,
          backgroundColor: theme.colors.surface1,
        },
        grow ? { height } : null,
        props.multiline && !grow ? styles.multiline : null,
        style,
      ]}
    />
  );
}

/** A small bordered text button. */
export function CompactButton({
  label,
  onPress,
  theme,
  danger,
  disabled,
}: {
  label: string;
  onPress(): void;
  theme: Theme;
  danger?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.button,
        { opacity: disabled ? 0.45 : 1 },
        {
          borderColor: danger ? theme.colors.statusDanger : theme.colors.border,
        },
      ]}
    >
      <Text
        style={[
          styles.pillText,
          {
            color: danger ? theme.colors.statusDanger : theme.colors.foreground,
          },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/** A small × that removes its row. */
export function RemoveButton({
  label,
  onPress,
  theme,
}: {
  label: string;
  onPress(): void;
  theme: Theme;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={styles.remove}
    >
      <Icon name="X" size={14} color={theme.colors.foregroundMuted} />
    </Pressable>
  );
}

/** A label and a switch on one line. */
export function SwitchRow({
  label,
  value,
  onValueChange,
  theme,
}: {
  label: string;
  value: boolean;
  onValueChange(value: boolean): void;
  theme: Theme;
}) {
  return (
    <View style={styles.switchRow}>
      <Text style={[styles.pillText, { color: theme.colors.foreground }]}>
        {label}
      </Text>
      <Switch
        accessibilityLabel={label}
        value={value}
        onValueChange={onValueChange}
        trackColor={{ true: theme.colors.accent, false: theme.colors.border }}
      />
    </View>
  );
}

/** A section title with a thin divider above it and no card. */
export function Section({
  title,
  theme,
  children,
}: {
  title: string;
  theme: Theme;
  children?: ReactNode;
}) {
  return (
    <View style={[styles.section, { borderTopColor: theme.colors.border }]}>
      <Text style={[styles.sectionTitle, { color: theme.colors.foreground }]}>
        {title}
      </Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 2, minWidth: 0 },
  fieldLabel: { fontSize: 11 },
  fieldHint: { fontSize: 10 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: GAP },
  cell: { flexGrow: 1, minWidth: 0 },
  pill: {
    height: HEIGHT,
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  pillText: { fontSize: 12, flexShrink: 1 },
  select: { gap: 2 },
  list: { borderWidth: 1, borderRadius: 6, paddingVertical: 2 },
  option: { paddingHorizontal: 8, paddingVertical: 5 },
  input: {
    height: HEIGHT,
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 0,
    fontSize: 12,
  },
  multiline: { height: 72, paddingVertical: 6, textAlignVertical: "top" },
  button: {
    height: HEIGHT,
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 10,
    alignSelf: "flex-start",
    justifyContent: "center",
  },
  remove: {
    width: HEIGHT,
    height: HEIGHT,
    alignItems: "center",
    justifyContent: "center",
  },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: HEIGHT,
  },
  section: { borderTopWidth: 1, paddingTop: 8, marginTop: 4, gap: 8 },
  sectionTitle: { fontSize: 12, fontWeight: "600" },
});
