// CUSTOM(recurring-tasks): the recurring templates of the Scheduled view.
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { PluginTheme } from "@getpaseo/plugin";
import { Modal, TextInput } from "@getpaseo/plugin/client/react-native";
import type { Board, RecurringView } from "../shared/model";
import type { Mutation } from "../shared/rpc";
import type { Language } from "./strings";

const text = {
  en: {
    title: "Recurring",
    add: "New recurring task",
    empty: "No recurring tasks yet.",
    next: "Next",
    never: "paused",
    last: "Last run",
    runs: "runs",
    pause: "Pause",
    resume: "Resume",
    runNow: "Run now",
    edit: "Edit",
    remove: "Delete",
    modalNew: "New recurring task",
    modalEdit: "Edit recurring task",
    name: "Title",
    description: "What the agent should do",
    times: "Times (HH:MM, separated by commas)",
    days: "Days",
    project: "Project",
    anyProject: "Any",
    agent: "Agent",
    reasoning: "Reasoning",
    agentDefault: "Agent's own",
    anyAgent: "Any",
    save: "Save",
    cancel: "Cancel",
    invalid: "Check the title, the times and at least one day.",
    needsAgent: "Choose an agent: a run outside the board needs one.",
    includeLabel: "Include system and agent prompt",
    includeHint:
      "Off: the agent gets only the description. On: the Workboard instructions, the agent's profile and its skills come too.",
    hideLabel: "Ignore Workboard process",
    hideHint:
      "On: no task on the board. The agent runs on its own, stays out of the sidebar and is archived when it finishes.",
    badgeMinimal: "minimal prompt",
    badgeHidden: "off the board",
    lastError: "Last run failed",
    failed: "Could not save.",
    weekdays: ["S", "M", "T", "W", "T", "F", "S"],
    everyDay: "every day",
    today: "today",
    tomorrow: "tomorrow",
  },
  zh: {
    title: "周期任务",
    add: "新建周期任务",
    empty: "还没有周期任务。",
    next: "下次",
    never: "已暂停",
    last: "上次运行",
    runs: "次运行",
    pause: "暂停",
    resume: "恢复",
    runNow: "立即运行",
    edit: "编辑",
    remove: "删除",
    modalNew: "新建周期任务",
    modalEdit: "编辑周期任务",
    name: "标题",
    description: "代理要做什么",
    times: "时间（HH:MM，用逗号分隔）",
    days: "星期",
    project: "项目",
    anyProject: "任意",
    agent: "代理",
    reasoning: "推理强度",
    agentDefault: "代理默认",
    anyAgent: "任意",
    save: "保存",
    cancel: "取消",
    invalid: "请检查标题、时间，并至少选择一天。",
    needsAgent: "请选择代理：看板外运行需要代理。",
    includeLabel: "包含系统提示和代理提示",
    includeHint:
      "关闭：代理只收到描述。开启：同时包含 Workboard 指令、代理配置和技能。",
    hideLabel: "忽略 Workboard 流程",
    hideHint:
      "开启：看板上不出现任务。代理独立运行，不显示在侧边栏，完成后自动归档。",
    badgeMinimal: "精简提示",
    badgeHidden: "不在看板",
    lastError: "上次运行失败",
    failed: "无法保存。",
    weekdays: ["日", "一", "二", "三", "四", "五", "六"],
    everyDay: "每天",
    today: "今天",
    tomorrow: "明天",
  },
} as const;
type Copy = (typeof text)[Language];

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
/** Levels both Claude and Codex accept. */
const REASONING = ["low", "medium", "high", "xhigh", "max"];
const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];

function dayLabel(iso: string, t: Copy): string {
  const at = new Date(iso);
  const today = new Date();
  const start = (d: Date) =>
    new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diff = Math.round((start(at) - start(today)) / 86_400_000);
  const time = at.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
  if (diff === 0) return `${t.today} ${time}`;
  if (diff === 1) return `${t.tomorrow} ${time}`;
  return `${at.toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" })} ${time}`;
}

function scheduleLabel(item: RecurringView, t: Copy): string {
  const days =
    item.schedule.days.length === 7
      ? t.everyDay
      : item.schedule.days.map((d) => t.weekdays[d]).join(" ");
  return `${days} · ${item.schedule.times.join(", ")}`;
}

export function RecurringPanel({
  board,
  language,
  theme,
  disabled,
  mutate,
}: {
  board: Board;
  language: Language;
  theme: PluginTheme;
  disabled: boolean;
  mutate(mutation: Mutation, id?: string): Promise<unknown>;
}) {
  const t = text[language];
  const [editing, setEditing] = useState<RecurringView | "new" | null>(null);
  const border = theme.colors.border;
  return (
    <View style={{ gap: 8 }}>
      <View style={styles.header}>
        <Text style={{ color: theme.colors.foreground, fontWeight: "600" }}>
          {t.title} · {board.recurring.length}
        </Text>
        <Pressable
          accessibilityRole="button"
          disabled={disabled}
          onPress={() => setEditing("new")}
          style={[styles.button, { borderColor: border }]}
        >
          <Text style={{ color: theme.colors.foreground }}>+ {t.add}</Text>
        </Pressable>
      </View>
      {board.recurring.length === 0 && (
        <Text style={{ color: theme.colors.foregroundMuted }}>{t.empty}</Text>
      )}
      {board.recurring.map((item) => {
        const agent = board.orchestrators.find(
          (o) => o.id === item.orchestratorId,
        );
        const project = board.projects.find((p) => p.id === item.projectId);
        return (
          <View
            key={item.id}
            style={[
              styles.card,
              {
                borderColor: border,
                backgroundColor: theme.colors.surface1,
                opacity: item.enabled ? 1 : 0.6,
              },
            ]}
          >
            <Text style={{ color: theme.colors.foreground, fontWeight: "600" }}>
              ↻ {item.title}
            </Text>
            <Text style={{ color: theme.colors.foregroundMuted }}>
              {scheduleLabel(item, t)}
              {project ? ` · ${project.name}` : ""}
              {agent
                ? ` · ${agent.name} (${agent.provider}${
                    (item.thinkingOptionId ?? agent.thinkingOptionId)
                      ? ` / ${item.thinkingOptionId ?? agent.thinkingOptionId}`
                      : ""
                  })`
                : ""}
              {!item.includeAgentPrompt ? ` · ${t.badgeMinimal}` : ""}
              {item.hideFromBoard ? ` · ${t.badgeHidden}` : ""}
            </Text>
            {item.lastError && (
              <Text style={{ color: theme.colors.statusDanger }}>
                {t.lastError}: {item.lastError}
              </Text>
            )}
            <Text style={{ color: theme.colors.foregroundMuted }}>
              {t.next}: {item.nextRunAt ? dayLabel(item.nextRunAt, t) : t.never}
              {item.lastTriggerAt && item.runCount > 0
                ? ` · ${t.last}: ${dayLabel(item.lastTriggerAt, t)} (${item.runCount} ${t.runs})`
                : ""}
            </Text>
            <View style={styles.actions}>
              {[
                [
                  item.enabled ? t.pause : t.resume,
                  () =>
                    mutate({
                      action: "recurring-enable",
                      id: item.id,
                      enabled: !item.enabled,
                    }),
                ],
                [
                  t.runNow,
                  () => mutate({ action: "recurring-run", id: item.id }),
                ],
                [t.edit, () => setEditing(item)],
                [
                  t.remove,
                  () => mutate({ action: "recurring-delete", id: item.id }),
                ],
              ].map(([label, run]) => (
                <Pressable
                  key={label as string}
                  accessibilityRole="button"
                  disabled={disabled}
                  onPress={() => void (run as () => unknown)()}
                  style={[styles.button, { borderColor: border }]}
                >
                  <Text style={{ color: theme.colors.foreground }}>
                    {label as string}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        );
      })}
      {editing && (
        <RecurringEditor
          key={editing === "new" ? "new" : editing.id}
          item={editing === "new" ? null : editing}
          board={board}
          t={t}
          theme={theme}
          onClose={() => setEditing(null)}
          onSave={async (mutation) => !!(await mutate(mutation))}
        />
      )}
    </View>
  );
}

function RecurringEditor({
  item,
  board,
  t,
  theme,
  onClose,
  onSave,
}: {
  item: RecurringView | null;
  board: Board;
  t: Copy;
  theme: PluginTheme;
  onClose(): void;
  onSave(mutation: Mutation): Promise<boolean>;
}) {
  const [title, setTitle] = useState(item?.title ?? "");
  const [description, setDescription] = useState(item?.description ?? "");
  const [times, setTimes] = useState(
    item?.schedule.times.join(", ") ?? "09:00",
  );
  const [days, setDays] = useState<number[]>(item?.schedule.days ?? ALL_DAYS);
  const [projectId, setProjectId] = useState<string | null>(
    item?.projectId ?? null,
  );
  const [orchestratorId, setOrchestratorId] = useState<string | null>(
    item?.orchestratorId ?? null,
  );
  const [thinkingOptionId, setThinkingOptionId] = useState<string | null>(
    item?.thinkingOptionId ?? null,
  );
  const [includeAgentPrompt, setIncludeAgentPrompt] = useState(
    item?.includeAgentPrompt ?? false,
  );
  const [hideFromBoard, setHideFromBoard] = useState(
    item?.hideFromBoard ?? false,
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const parsedTimes = times
    .split(/[,\s]+/)
    .map((value) => value.trim())
    .filter(Boolean);
  const valid =
    title.trim().length > 0 &&
    parsedTimes.length > 0 &&
    parsedTimes.every((value) => TIME.test(value)) &&
    days.length > 0;
  const save = async () => {
    if (!valid) return setError(t.invalid);
    if (hideFromBoard && !orchestratorId) return setError(t.needsAgent);
    setPending(true);
    const ok = await onSave({
      action: "recurring-save",
      id: item?.id,
      title: title.trim(),
      description,
      projectId,
      orchestratorId,
      days,
      times: parsedTimes,
      enabled: item?.enabled ?? true,
      includeAgentPrompt,
      hideFromBoard,
      thinkingOptionId,
    });
    setPending(false);
    if (ok) onClose();
    else setError(t.failed);
  };
  const chip = (label: string, selected: boolean, onPress: () => void) => (
    <Pressable
      key={label}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[
        styles.chip,
        {
          borderColor: theme.colors.border,
          backgroundColor: selected ? theme.colors.accent : "transparent",
        },
      ]}
    >
      <Text
        style={{
          color: selected
            ? theme.colors.accentForeground
            : theme.colors.foreground,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
  const field = (label: string, children: React.ReactNode) => (
    <View style={{ gap: 4 }}>
      <Text style={{ color: theme.colors.foregroundMuted }}>{label}</Text>
      {children}
    </View>
  );
  const toggle = (
    label: string,
    hint: string,
    value: boolean,
    onChange: (value: boolean) => void,
  ) => (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      onPress={() => onChange(!value)}
      style={{ flexDirection: "row", gap: 10, alignItems: "flex-start" }}
    >
      <View
        style={[
          styles.box,
          {
            borderColor: theme.colors.border,
            backgroundColor: value ? theme.colors.accent : "transparent",
          },
        ]}
      >
        <Text style={{ color: theme.colors.accentForeground, fontSize: 12 }}>
          {value ? "✓" : ""}
        </Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ color: theme.colors.foreground }}>{label}</Text>
        <Text style={{ color: theme.colors.foregroundMuted }}>{hint}</Text>
      </View>
    </Pressable>
  );
  const input = (
    value: string,
    onChange: (value: string) => void,
    multiline = false,
  ) => (
    <TextInput
      value={value}
      onChangeText={onChange}
      multiline={multiline}
      placeholderTextColor={theme.colors.foregroundMuted}
      style={[
        styles.input,
        {
          color: theme.colors.foreground,
          borderColor: theme.colors.border,
          minHeight: multiline ? 80 : undefined,
        },
      ]}
    />
  );
  return (
    <Modal
      open
      title={item ? t.modalEdit : t.modalNew}
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
    >
      <Modal.Content>
        {field(t.name, input(title, setTitle))}
        {field(t.description, input(description, setDescription, true))}
        {field(t.times, input(times, setTimes))}
        {field(
          t.days,
          <View style={styles.chips}>
            {ALL_DAYS.map((day) =>
              chip(t.weekdays[day], days.includes(day), () =>
                setDays(
                  days.includes(day)
                    ? days.filter((d) => d !== day)
                    : [...days, day],
                ),
              ),
            )}
          </View>,
        )}
        {field(
          t.project,
          <View style={styles.chips}>
            {chip(t.anyProject, projectId === null, () => setProjectId(null))}
            {board.projects.map((project) =>
              chip(project.name, projectId === project.id, () =>
                setProjectId(project.id),
              ),
            )}
          </View>,
        )}
        {field(
          t.agent,
          <View style={styles.chips}>
            {!hideFromBoard &&
              chip(t.anyAgent, orchestratorId === null, () =>
                setOrchestratorId(null),
              )}
            {board.orchestrators.map((o) =>
              chip(
                `${o.name} · ${o.provider.split("/").pop()}`,
                orchestratorId === o.id,
                () => setOrchestratorId(o.id),
              ),
            )}
          </View>,
        )}
        {toggle(
          t.includeLabel,
          t.includeHint,
          includeAgentPrompt,
          setIncludeAgentPrompt,
        )}
        {toggle(t.hideLabel, t.hideHint, hideFromBoard, setHideFromBoard)}
        {error && (
          <Text
            accessibilityRole="alert"
            style={{ color: theme.colors.statusDanger }}
          >
            {error}
          </Text>
        )}
        <View style={styles.actions}>
          <Pressable
            accessibilityRole="button"
            disabled={pending}
            onPress={onClose}
            style={styles.button}
          >
            <Text style={{ color: theme.colors.foreground }}>{t.cancel}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            disabled={pending}
            onPress={() => void save()}
            style={styles.button}
          >
            <Text style={{ color: theme.colors.accent, fontWeight: "600" }}>
              {t.save}
            </Text>
          </Pressable>
        </View>
      </Modal.Content>
    </Modal>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  card: { borderWidth: 1, borderRadius: 8, padding: 12, gap: 4 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8, paddingTop: 4 },
  button: {
    borderRadius: 8,
    minHeight: 32,
    paddingHorizontal: 10,
    justifyContent: "center",
  },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  box: {
    width: 18,
    height: 18,
    borderWidth: 1,
    borderRadius: 4,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 2,
  },
  input: { borderWidth: 1, borderRadius: 8, padding: 8 },
});
