// CUSTOM(factory): the Pipelines tab (docs/factory.md, "Pipeline editor"). With the factory on, a
// wide screen edits the pipeline in a local draft (move and connect nodes, edit the stage panel)
// and Save writes it; otherwise it is read only. The graph is plain Views: orthogonal edges are
// thin rectangles, arrowheads are border triangles. The live overlay counts the project's tasks on
// each node from the polled board.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import { useRpc, type PluginSurfaceProps } from "@getpaseo/plugin/client";
import {
  DEFAULT_MAX_VISITS,
  isBuiltinStage,
  stageTargets,
} from "../shared/factory/pipeline";
import {
  addStage,
  connectStages,
  disconnectStages,
  draftDirty,
  moveNode,
  pipelineIssues,
  removeStage,
  renameStage,
  setGate,
  setStart,
  stageIssues,
  startDraft,
  transitionTargets,
  updateStage,
  type PipelineDraft,
  type PipelineIssue,
  type Point,
  type RenameError,
} from "../shared/factory/pipeline-edit";
import {
  STAGE_ROLES,
  type PipelineFile,
  type PipelineStage,
  type StageRole,
} from "../shared/factory/schema";
import type { Board } from "../shared/model";
import { factoryAutonomySetRpc, factoryPipelineSaveRpc } from "../shared/rpc";
import {
  edgeSegments,
  keepManualLayout,
  LABEL_WIDTH,
  layoutPipeline,
  layoutPositions,
  nodeAt,
  pipelineNodeOrder,
  type GraphEdge,
  type GraphNode,
} from "./pipeline-layout";
import {
  CompactButton,
  CompactInput,
  CompactSelect,
  Field,
  FieldGrid,
  GridItem,
  PanelWidthContext,
  RemoveButton,
  Section,
  SwitchRow,
} from "./compact-fields";
import {
  clampPanelWidth,
  loadPanelWidth,
  PANEL_DEFAULT_WIDTH,
  savePanelWidth,
} from "./panel-width";
import { dragCursor } from "./web";
import {
  CodeDelegationEditor,
  ModelSettingsEditor,
} from "./agent-settings-editor";
import {
  inheritChain,
  stageWorker,
  workerSourceName,
  type BelowLevel,
  type StageAgentView,
} from "./stage-agent";
import {
  hasOwnAgentFields,
  presetFromOwn,
  presetIdFor,
  stalePipelines,
} from "./factory-presets";
import { DefaultsAndPresets } from "./factory-defaults-panel";
import { ProjectDefaultsPanel } from "./project-defaults-panel";
import {
  inheritedProjectAutonomy,
  pipelineSharing,
  pipelineUsers,
  saveDecision,
} from "./project-pipeline";
import {
  FACTORY_VIEW_KEY,
  useFactoryPipelines,
  useFactoryWrites,
  useProjectPipelineWrites,
} from "./factory-view";
import { usePipelineStrings, type PipelineStrings } from "./pipeline-strings";
import { ProjectIcon } from "./ProjectIcon";
import { projectAccentColor, projectLetterFill } from "./colors";
import { projectIconFor, type ProjectIcons } from "./project-icons";
import {
  autonomyOfChoice,
  autonomyChoiceOptions,
  autonomySummary,
  INHERIT_AUTONOMY,
  pipelineForProject,
  pipelineInheritedAutonomy,
  pipelineOverlay,
  stageRunnerLabel,
  type AutonomyChoice,
  type StageOverlay,
} from "./pipeline-view";

type Theme = PluginSurfaceProps["theme"];
type Edit = (draft: PipelineDraft) => PipelineDraft;

type Preset = Exclude<AutonomyChoice, typeof INHERIT_AUTONOMY>;

const ARROW = 6;
const HANDLE = 14;
const DRAG_SLOP = 4;
const ISSUES_SHOWN = 5;
const QUERY_KEY = FACTORY_VIEW_KEY;

export function PipelinesView({
  board,
  projectIcons,
  theme,
  compact,
  onError,
  onOpenCard,
}: {
  board: Board;
  /** The project images the board draws, for the project chips. */
  projectIcons: ProjectIcons;
  theme: Theme;
  compact: boolean;
  onError(error: unknown): void;
  /** Opens the task's ticket in the board's side panel. */
  onOpenCard(cardId: string): void;
}) {
  const s = usePipelineStrings();
  const query = useFactoryPipelines();
  const queryClient = useQueryClient();
  const callSave = useRpc(factoryPipelineSaveRpc);
  const callAutonomy = useRpc(factoryAutonomySetRpc);
  const projectWrites = useProjectPipelineWrites();
  const [showFactory, setShowFactory] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [chosen, setChosen] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, PipelineDraft>>({});
  const [saving, setSaving] = useState(false);
  const [dragging, setDragging] = useState(false);
  const view = query.data;
  const projectId = board.projects.some((p) => p.id === chosen)
    ? chosen
    : (board.projects[0]?.id ?? null);
  const pipelineId =
    view && projectId ? pipelineForProject(view, projectId) : null;
  const pipeline =
    view && pipelineId
      ? (view.pipelines[pipelineId] ?? view.pipelines[view.defaultPipeline])
      : undefined;
  const editing = view?.source === "factory" && !compact;
  useEffect(() => {
    setSelected(null);
    setConfirming(false);
  }, [projectId, pipelineId]);
  const overlay = useMemo(
    () =>
      projectId && pipelineId
        ? pipelineOverlay(
            board.cards,
            board.settings.groups,
            projectId,
            pipelineId,
          )
        : {},
    [board.cards, board.settings.groups, projectId, pipelineId],
  );

  const started = useMemo(
    () => (pipeline ? startDraft(pipeline) : null),
    [pipeline],
  );
  const stored = pipelineId ? drafts[pipelineId] : undefined;
  const draft =
    stored && (draftDirty(stored) || stored.base === pipeline)
      ? stored
      : started;
  const shown = editing && draft ? draft.pipeline : pipeline;
  const issues = useMemo(
    () => (editing && draft ? pipelineIssues(draft.pipeline) : []),
    [editing, draft],
  );
  const dirty = draft ? draftDirty(draft) : false;

  const commit = (next: PipelineDraft) => {
    if (pipelineId) setDrafts((all) => ({ ...all, [pipelineId]: next }));
  };
  const apply = (edit: Edit) => {
    if (!draft) return;
    const next = edit(draft);
    commit({
      ...next,
      pipeline: keepManualLayout(draft.pipeline, next.pipeline),
    });
  };
  const rename = (from: string, to: string): RenameError | null => {
    if (!draft) return null;
    const next = renameStage(draft, from, to);
    if ("error" in next) return next.error;
    commit(next);
    setSelected(to);
    return null;
  };
  const discard = () => {
    if (!pipelineId) return;
    setDrafts(({ [pipelineId]: _dropped, ...rest }) => rest);
    setSelected(null);
  };
  const projectIds = board.projects.map((p) => p.id);
  const nameOf = (id: string) =>
    board.projects.find((p) => p.id === id)?.name ?? id;
  const users =
    view && pipelineId ? pipelineUsers(view, projectIds, pipelineId) : [];
  const save = async (confirmed = false) => {
    if (!draft || !pipelineId || saving) return;
    if (!confirmed && saveDecision(users).action === "confirm") {
      setConfirming(true);
      return;
    }
    setConfirming(false);
    setSaving(true);
    try {
      const fresh = await callSave({
        id: pipelineId,
        base: draft.base,
        pipeline: draft.pipeline,
        renames: draft.renames,
      });
      queryClient.setQueryData(QUERY_KEY, fresh);
      setDrafts(({ [pipelineId]: _saved, ...rest }) => rest);
    } catch (error) {
      onError(error);
    } finally {
      setSaving(false);
    }
  };
  /** Customize for this project only: the draft becomes the project's own pipeline. */
  const customize = async (withDraft: boolean) => {
    if (!pipelineId || !projectId || saving) return;
    setSaving(true);
    try {
      await projectWrites.customize(
        projectId,
        pipelineId,
        withDraft ? draft?.pipeline : undefined,
      );
      if (withDraft) setDrafts(({ [pipelineId]: _dropped, ...rest }) => rest);
      setConfirming(false);
    } catch (error) {
      onError(error);
    } finally {
      setSaving(false);
    }
  };
  const switchTemplate = async (next: string) => {
    if (!projectId) return;
    try {
      await projectWrites.setPipeline(projectId, next || null);
    } catch (error) {
      onError(error);
    }
  };
  const setAutonomy = async (
    target: "pipeline" | "project",
    id: string,
    choice: AutonomyChoice,
  ) => {
    try {
      const fresh = await callAutonomy({
        target,
        id,
        autonomy: autonomyOfChoice(choice),
      });
      queryClient.setQueryData(QUERY_KEY, fresh);
    } catch (error) {
      onError(error);
    }
  };

  const muted = { color: theme.colors.foregroundMuted };
  const stale = view ? stalePipelines(drafts, view.pipelines) : [];
  if (query.isPending)
    return <Text style={[styles.note, muted]}>{s.loading}</Text>;
  if (query.isError || !view)
    return <Text style={[styles.note, muted]}>{s.loadFailed}</Text>;
  if (!projectId || !pipeline || !pipelineId || !shown)
    return <Text style={[styles.note, muted]}>{s.noProjects}</Text>;

  const selectedId =
    selected && (shown.stages[selected] || isBuiltinStage(selected))
      ? selected
      : null;
  const sharing = pipelineSharing(users, projectId);
  const inheritedAutonomy = inheritedProjectAutonomy(
    view,
    projectId,
    sharing.kind === "shared",
  );
  const projectName = nameOf(projectId);
  const factoryMode = view.source === "factory";
  const header = (
    <View style={styles.header}>
      <Text style={[styles.label, muted]}>{s.project}</Text>
      <View style={styles.chips}>
        {board.projects.map((project) => {
          const on = project.id === projectId;
          return (
            <Pressable
              key={project.id}
              accessibilityRole="button"
              onPress={() => {
                setChosen(project.id);
                setSelected(null);
                setShowFactory(false);
              }}
              style={[
                styles.chip,
                styles.projectChip,
                { borderColor: on ? theme.colors.accent : theme.colors.border },
                on && { backgroundColor: theme.colors.surface1 },
              ]}
            >
              <ProjectIcon
                name={project.name}
                color={projectAccentColor(project.accent, project.id, theme)}
                fillColor={projectLetterFill(
                  project.letterFill,
                  project.accent,
                  project.id,
                )}
                size={14}
                icon={projectIconFor(projectIcons, project.id)}
              />
              <Text
                numberOfLines={1}
                style={[
                  styles.small,
                  {
                    color: on
                      ? theme.colors.foreground
                      : theme.colors.foregroundMuted,
                  },
                ]}
              >
                {project.name}
              </Text>
            </Pressable>
          );
        })}
        {editing && factoryMode ? (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: showFactory }}
            onPress={() => {
              setSelected(null);
              setShowFactory(true);
            }}
            style={[
              styles.chip,
              styles.projectChip,
              {
                borderColor: showFactory
                  ? theme.colors.accent
                  : theme.colors.border,
              },
              showFactory && { backgroundColor: theme.colors.surface1 },
            ]}
          >
            <Text style={[styles.small, { color: theme.colors.foreground }]}>
              {s.defaultsAndPresets}
            </Text>
          </Pressable>
        ) : null}
      </View>
      {factoryMode ? (
        <>
          <Text style={[styles.small, { color: theme.colors.foreground }]}>
            {sharing.kind === "shared"
              ? s.pipelineShared
                  .replace("{id}", pipelineId)
                  .replace("{others}", sharing.others.map(nameOf).join(", "))
              : s.pipelineOwn.replace("{id}", pipelineId)}
          </Text>
          {editing ? (
            <View style={styles.row}>
              {sharing.kind === "shared" ? (
                <CompactButton
                  label={s.customizeFor.replace("{project}", projectName)}
                  theme={theme}
                  disabled={saving}
                  onPress={() => void customize(false)}
                />
              ) : null}
              <View style={styles.templateSelect}>
                <CompactSelect<string>
                  label={s.switchTemplate}
                  theme={theme}
                  value={view.projects[projectId] ?? ""}
                  options={[
                    {
                      value: "",
                      label: s.factoryDefaultOption.replace(
                        "{id}",
                        view.defaultPipeline,
                      ),
                    },
                    ...Object.keys(view.pipelines).map((id) => ({
                      value: id,
                      label: id,
                    })),
                  ]}
                  onValueChange={(next) => void switchTemplate(next)}
                />
              </View>
            </View>
          ) : null}
          <AutonomySelect
            label={s.autonomy}
            own={view.projectAutonomy?.[projectId]}
            inherited={inheritedAutonomy.preset}
            options={autonomyChoiceOptions(inheritedAutonomy, s)}
            readOnly={!editing}
            theme={theme}
            s={s}
            onChange={(choice) => setAutonomy("project", projectId, choice)}
          />
          {sharing.kind === "shared" ? (
            <TemplateSettings
              label={s.pipelineAutonomy}
              own={pipeline.autonomy}
              inherited={pipelineInheritedAutonomy(view)}
              readOnly={!editing}
              theme={theme}
              s={s}
              onChange={(choice) => setAutonomy("pipeline", pipelineId, choice)}
            />
          ) : null}
        </>
      ) : null}
      {pipeline.description ? (
        <Text style={{ color: theme.colors.foreground }}>
          {pipeline.description}
        </Text>
      ) : null}
      {view.source === "builtin" ? (
        <Text style={[styles.small, muted]}>{s.builtinNote}</Text>
      ) : null}
      {stale.includes(pipelineId) ? (
        <Text style={[styles.small, { color: theme.colors.statusWarning }]}>
          {s.staleDraft}
        </Text>
      ) : null}
      {editing && draft ? (
        <Toolbar
          dirty={dirty}
          saving={saving}
          issues={issues}
          theme={theme}
          s={s}
          onAdd={() => {
            const added = addStage(draft, "implement");
            commit({
              ...added.draft,
              pipeline: keepManualLayout(draft.pipeline, added.draft.pipeline),
            });
            setSelected(added.id);
          }}
          onSave={() => void save()}
          onDiscard={discard}
        />
      ) : null}
      {confirming && editing ? (
        <View style={styles.details}>
          <Text style={[styles.small, { color: theme.colors.foreground }]}>
            {s.templateConfirm.replace(
              "{projects}",
              users.map(nameOf).join(", "),
            )}
          </Text>
          <View style={styles.row}>
            <CompactButton
              label={s.applyToAll}
              theme={theme}
              onPress={() => void save(true)}
            />
            <CompactButton
              label={s.customizeOnly.replace("{project}", projectName)}
              theme={theme}
              onPress={() => void customize(true)}
            />
            <CompactButton
              label={s.cancel}
              theme={theme}
              onPress={() => setConfirming(false)}
            />
          </View>
        </View>
      ) : null}
    </View>
  );

  if (!editing || !draft)
    return compact ? (
      <ScrollView contentContainerStyle={styles.page}>
        {header}
        {pipelineNodeOrder(pipeline)
          .filter((id) => !isBuiltinStage(id) && pipeline.stages[id])
          .map((id) => (
            <View
              key={id}
              style={[styles.card, { borderColor: theme.colors.border }]}
            >
              <StageDetails
                id={id}
                pipeline={pipeline}
                projectId={projectId}
                board={board}
                theme={theme}
                s={s}
                tasks={overlay[id]}
                onOpenCard={onOpenCard}
              />
            </View>
          ))}
      </ScrollView>
    ) : (
      <WideLayout
        header={header}
        pipeline={pipeline}
        projectId={projectId}
        board={board}
        theme={theme}
        s={s}
        overlay={overlay}
        onOpenCard={onOpenCard}
        selected={selectedId}
        onSelect={setSelected}
        onClear={() => setSelected(null)}
        scrollEnabled
      />
    );

  return (
    <WideLayout
      header={header}
      pipeline={draft.pipeline}
      projectId={projectId}
      board={board}
      theme={theme}
      s={s}
      overlay={overlay}
      onOpenCard={onOpenCard}
      selected={selectedId}
      onSelect={(id) => {
        setShowFactory(false);
        setSelected(id);
      }}
      onClear={() => {
        setShowFactory(false);
        setSelected(null);
      }}
      scrollEnabled={!dragging}
      editor={{
        issues,
        onActive: setDragging,
        onMove: (id, at, placed) => apply((d) => moveNode(d, id, at, placed)),
        onConnect: (from, to) => apply((d) => connectStages(d, from, to)),
        panel: showFactory ? (
          <DefaultsAndPresets
            view={view}
            theme={theme}
            s={s}
            onError={onError}
          />
        ) : !selectedId ? (
          <ProjectDefaultsPanel
            view={view}
            projectId={projectId}
            theme={theme}
            s={s}
            onError={onError}
          />
        ) : (
          <StageEditor
            key={selectedId ?? ""}
            id={selectedId}
            draft={draft}
            issues={issues}
            workers={view.workers ?? {}}
            agents={view}
            projectId={projectId}
            projectName={projectName}
            theme={theme}
            s={s}
            apply={apply}
            rename={rename}
            onDeleted={() => setSelected(null)}
            onError={onError}
          />
        ),
      }}
    />
  );
}

interface EditorProps {
  issues: PipelineIssue[];
  onActive(active: boolean): void;
  onMove(id: string, at: Point, placed: Record<string, Point>): void;
  onConnect(from: string, to: string): void;
  panel: React.ReactNode;
}

function WideLayout({
  header,
  pipeline,
  projectId,
  board,
  theme,
  s,
  overlay,
  onOpenCard,
  selected,
  onSelect,
  onClear,
  scrollEnabled,
  editor,
}: {
  header: React.ReactNode;
  pipeline: PipelineFile;
  projectId: string;
  board: Board;
  theme: Theme;
  s: PipelineStrings;
  overlay: Record<string, StageOverlay>;
  onOpenCard(cardId: string): void;
  selected: string | null;
  onSelect(id: string): void;
  /** A press on the graph's empty background: back to the project's panel. */
  onClear(): void;
  scrollEnabled: boolean;
  editor?: EditorProps;
}) {
  const [layoutWidth, setLayoutWidth] = useState(0);
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const [stored, setStored] = useState(loadPanelWidth);
  const [dragWidth, setDragWidth] = useState<number | null>(null);
  const [hovered, setHovered] = useState(false);
  const startWidth = useRef(stored);
  const lastClick = useRef(0);
  const panelWidth = clampPanelWidth(dragWidth ?? stored, layoutWidth);
  const divider = useDrag({
    start: () => {
      startWidth.current = panelWidth;
    },
    move: (dx) =>
      setDragWidth(clampPanelWidth(startWidth.current - dx, layoutWidth)),
    end: (dx) => {
      const clicked = Math.abs(dx) < 3;
      const now = Date.now();
      const reset = clicked && now - lastClick.current < 350;
      lastClick.current = clicked ? now : 0;
      const next = reset
        ? PANEL_DEFAULT_WIDTH
        : clampPanelWidth(startWidth.current - dx, layoutWidth);
      setDragWidth(null);
      setStored(next);
      savePanelWidth(next);
    },
    cancel: () => setDragWidth(null),
  });
  const lit = hovered || dragWidth !== null;
  return (
    <View
      style={styles.wide}
      onLayout={(event) => setLayoutWidth(event.nativeEvent.layout.width)}
    >
      <View style={styles.graphColumn}>
        <View style={styles.headerPad}>{header}</View>
        <ScrollView
          scrollEnabled={scrollEnabled}
          onLayout={(event) => {
            const { width, height } = event.nativeEvent.layout;
            setViewport((current) =>
              current.width === width && current.height === height
                ? current
                : { width, height },
            );
          }}
        >
          <ScrollView horizontal scrollEnabled={scrollEnabled}>
            <Graph
              pipeline={pipeline}
              projectId={projectId}
              board={board}
              theme={theme}
              s={s}
              overlay={overlay}
              selected={selected}
              onSelect={onSelect}
              onClear={onClear}
              minSize={viewport}
              editor={editor}
            />
          </ScrollView>
        </ScrollView>
      </View>
      <View
        {...divider.panHandlers}
        accessibilityRole="adjustable"
        accessibilityLabel={s.resizePanel}
        onPointerEnter={() => setHovered(true)}
        onPointerLeave={() => setHovered(false)}
        style={[styles.divider, dragCursor(true)]}
      >
        <View
          style={[
            styles.dividerLine,
            {
              backgroundColor: lit ? theme.colors.accent : theme.colors.border,
            },
          ]}
        />
      </View>
      <View style={[styles.panel, { width: panelWidth }]}>
        <PanelWidthContext.Provider value={panelWidth}>
          <ScrollView
            contentContainerStyle={styles.panelContent}
            scrollEnabled={scrollEnabled}
          >
            {editor ? (
              <>
                {editor.panel}
                {selected ? (
                  <View style={styles.details}>
                    <Text
                      style={[
                        styles.sectionTitle,
                        { color: theme.colors.foreground },
                      ]}
                    >
                      {s.tasks}
                    </Text>
                    <StageTasks
                      tasks={overlay[selected]}
                      theme={theme}
                      s={s}
                      onOpenCard={onOpenCard}
                    />
                  </View>
                ) : null}
              </>
            ) : selected ? (
              <StageDetails
                id={selected}
                pipeline={pipeline}
                projectId={projectId}
                board={board}
                theme={theme}
                s={s}
                tasks={overlay[selected]}
                onOpenCard={onOpenCard}
              />
            ) : (
              <Text style={{ color: theme.colors.foregroundMuted }}>
                {s.selectStage}
              </Text>
            )}
          </ScrollView>
        </PanelWidthContext.Provider>
      </View>
    </View>
  );
}

function AutonomySelect({
  label,
  own,
  inherited,
  options,
  readOnly,
  theme,
  s,
  onChange,
}: {
  label: string;
  own: Preset | null | undefined;
  inherited: Preset;
  options: Array<{ value: AutonomyChoice; label: string }>;
  readOnly: boolean;
  theme: Theme;
  s: PipelineStrings;
  onChange(choice: AutonomyChoice): void;
}) {
  const summary = autonomySummary(own ?? inherited, s);
  return (
    <View style={styles.autonomy}>
      {readOnly ? (
        <Text style={[styles.label, { color: theme.colors.foregroundMuted }]}>
          {label}
        </Text>
      ) : (
        <Field label={label} theme={theme}>
          <CompactSelect<AutonomyChoice>
            label={label}
            theme={theme}
            value={own ?? INHERIT_AUTONOMY}
            options={options}
            onValueChange={onChange}
          />
        </Field>
      )}
      <Text style={[styles.small, { color: theme.colors.foregroundMuted }]}>
        {summary}
      </Text>
    </View>
  );
}

/** The shared template's own autonomy, collapsed: it is the project's inherited default. */
function TemplateSettings({
  label,
  own,
  inherited,
  readOnly,
  theme,
  s,
  onChange,
}: {
  label: string;
  own: Preset | null | undefined;
  inherited: Preset;
  readOnly: boolean;
  theme: Theme;
  s: PipelineStrings;
  onChange(choice: AutonomyChoice): void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.autonomy}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={s.templateSettings}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
      >
        <Text style={[styles.small, { color: theme.colors.foregroundMuted }]}>
          {`${open ? "▾" : "▸"} ${s.templateSettings}`}
        </Text>
      </Pressable>
      {open ? (
        <AutonomySelect
          label={label}
          own={own}
          inherited={inherited}
          options={autonomyChoiceOptions(
            {
              preset: inherited,
              source: { kind: "pm" },
            },
            s,
          )}
          readOnly={readOnly}
          theme={theme}
          s={s}
          onChange={onChange}
        />
      ) : null}
    </View>
  );
}

function Toolbar({
  dirty,
  saving,
  issues,
  theme,
  s,
  onAdd,
  onSave,
  onDiscard,
}: {
  dirty: boolean;
  saving: boolean;
  issues: PipelineIssue[];
  theme: Theme;
  s: PipelineStrings;
  onAdd(): void;
  onSave(): void;
  onDiscard(): void;
}) {
  const canSave = dirty && issues.length === 0 && !saving;
  return (
    <View style={styles.toolbar}>
      <View style={styles.row}>
        <ActionButton label={s.addStage} theme={theme} onPress={onAdd} />
        <ActionButton
          label={saving ? s.saving : s.save}
          theme={theme}
          primary
          disabled={!canSave}
          onPress={onSave}
        />
        <ActionButton
          label={s.discard}
          theme={theme}
          disabled={!dirty}
          onPress={onDiscard}
        />
        {dirty ? (
          <Text style={[styles.small, { color: theme.colors.foregroundMuted }]}>
            {s.unsaved}
          </Text>
        ) : null}
      </View>
      {issues.length ? (
        <View style={styles.details}>
          <Text style={[styles.small, { color: theme.colors.statusWarning }]}>
            {s.problems.replace("{count}", String(issues.length))}
          </Text>
          {issues.slice(0, ISSUES_SHOWN).map((issue, index) => (
            <Text
              key={index}
              style={[styles.small, { color: theme.colors.statusWarning }]}
            >
              {`${issue.path.join(".")}: ${issue.message}`}
            </Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function ActionButton({
  label,
  theme,
  onPress,
  disabled,
  primary,
  danger,
}: {
  label: string;
  theme: Theme;
  onPress(): void;
  disabled?: boolean;
  primary?: boolean;
  danger?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.button,
        {
          borderColor: danger ? theme.colors.statusDanger : theme.colors.border,
          backgroundColor: primary
            ? theme.colors.accent
            : theme.colors.surface1,
          opacity: disabled ? 0.45 : 1,
        },
      ]}
    >
      <Text
        style={{
          color: primary
            ? theme.colors.accentForeground
            : danger
              ? theme.colors.statusDanger
              : theme.colors.foreground,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/** One PanResponder whose callbacks always see the latest props. */
function useDrag(handlers: {
  start(): void;
  move(dx: number, dy: number): void;
  end(dx: number, dy: number): void;
  cancel(): void;
}) {
  const latest = useRef(handlers);
  latest.current = handlers;
  return useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => latest.current.start(),
        onPanResponderMove: (_event, g) => latest.current.move(g.dx, g.dy),
        onPanResponderRelease: (_event, g) => latest.current.end(g.dx, g.dy),
        onPanResponderTerminate: () => latest.current.cancel(),
      }),
    [],
  );
}

type Moving = { id: string; dx: number; dy: number };
type Linking = { from: string; point: Point; over: string | null };

function Graph({
  pipeline,
  projectId,
  board,
  theme,
  s,
  overlay,
  selected,
  onSelect,
  onClear,
  minSize,
  editor,
}: {
  pipeline: PipelineFile;
  projectId: string;
  board: Board;
  theme: Theme;
  s: PipelineStrings;
  overlay: Record<string, StageOverlay>;
  selected: string | null;
  onSelect(id: string): void;
  /** A press on the empty background. */
  onClear(): void;
  /** The scroll viewport: the background fills at least this much. */
  minSize: { width: number; height: number };
  editor?: EditorProps;
}) {
  const graph = useMemo(() => layoutPipeline(pipeline), [pipeline]);
  const [moving, setMoving] = useState<Moving | null>(null);
  const [linking, setLinking] = useState<Linking | null>(null);
  const onActive = editor?.onActive;
  useEffect(
    () => onActive?.(moving !== null || linking !== null),
    [onActive, moving, linking],
  );
  const onMove = editor?.onMove;
  const onConnect = editor?.onConnect;
  const drop = useCallback(
    (id: string, dx: number, dy: number) => {
      setMoving(null);
      if (Math.hypot(dx, dy) <= DRAG_SLOP) return onSelect(id);
      const placed = layoutPositions(graph);
      const from = placed[id];
      if (from) onMove?.(id, { x: from.x + dx, y: from.y + dy }, placed);
    },
    [graph, onMove, onSelect],
  );
  const link = useCallback(
    (from: string, dx: number, dy: number, done: boolean) => {
      const node = graph.nodes.find((n) => n.id === from);
      if (!node) return;
      const point = {
        x: node.x + node.width / 2 + dx,
        y: node.y + node.height + dy,
      };
      const over = nodeAt(graph, point)?.id ?? null;
      if (!done) return setLinking({ from, point, over });
      setLinking(null);
      // A tap on the handle lands on its own node's edge: no self loop by accident.
      if (over && Math.hypot(dx, dy) > DRAG_SLOP) onConnect?.(from, over);
    },
    [graph, onConnect],
  );
  return (
    <View
      style={{
        width: Math.max(graph.width, minSize.width),
        height: Math.max(graph.height, minSize.height),
      }}
    >
      {/* Behind the nodes, not around them: a node's press never reaches it, while a press on
          the empty background clears the stage selection and the panel shows the project. */}
      <Pressable
        accessible={false}
        onPress={onClear}
        style={[StyleSheet.absoluteFill, { cursor: "default" } as object]}
      />
      {graph.edges.map((edge) => (
        <Edge key={edge.id} edge={edge} theme={theme} />
      ))}
      {graph.nodes.map((node) => (
        <Node
          key={node.id}
          node={node}
          stage={pipeline.stages[node.id]}
          start={pipeline.start === node.id}
          tasks={overlay[node.id]}
          selected={selected === node.id}
          projectId={projectId}
          board={board}
          theme={theme}
          s={s}
          onSelect={onSelect}
          editor={
            editor
              ? {
                  warn: stageIssues(editor.issues, node.id).length > 0,
                  target: linking?.over === node.id,
                  shift: moving?.id === node.id ? moving : null,
                  onDrag: (dx, dy) => setMoving({ id: node.id, dx, dy }),
                  onDrop: (dx, dy) => drop(node.id, dx, dy),
                  onCancel: () => setMoving(null),
                }
              : undefined
          }
        />
      ))}
      {editor
        ? graph.nodes
            .filter((node) => node.kind === "stage" && pipeline.stages[node.id])
            .map((node) => (
              <ConnectHandle
                key={node.id}
                node={node}
                shift={moving?.id === node.id ? moving : null}
                theme={theme}
                onLink={(dx, dy, done) => link(node.id, dx, dy, done)}
                onCancel={() => setLinking(null)}
              />
            ))
        : null}
      {linking ? (
        <View
          pointerEvents="none"
          style={[
            styles.dot,
            {
              left: linking.point.x - HANDLE / 2,
              top: linking.point.y - HANDLE / 2,
              backgroundColor: theme.colors.accent,
            },
          ]}
        />
      ) : null}
    </View>
  );
}

function ConnectHandle({
  node,
  shift,
  theme,
  onLink,
  onCancel,
}: {
  node: GraphNode;
  shift: Moving | null;
  theme: Theme;
  onLink(dx: number, dy: number, done: boolean): void;
  onCancel(): void;
}) {
  const responder = useDrag({
    start: () => onLink(0, 0, false),
    move: (dx, dy) => onLink(dx, dy, false),
    end: (dx, dy) => onLink(dx, dy, true),
    cancel: onCancel,
  });
  return (
    <View
      {...responder.panHandlers}
      accessibilityRole="button"
      style={[
        styles.handle,
        {
          left: node.x + (shift?.dx ?? 0) + node.width / 2 - HANDLE / 2,
          top: node.y + (shift?.dy ?? 0) + node.height - HANDLE / 2,
          borderColor: theme.colors.accent,
          backgroundColor: theme.colors.surface0,
        },
      ]}
    />
  );
}

function Edge({ edge, theme }: { edge: GraphEdge; theme: Theme }) {
  const color = theme.colors.foregroundMuted;
  const tip = edge.points[edge.points.length - 1];
  const label = edge.label;
  const text = edge.transitions
    .map((t) => t.label)
    .filter(Boolean)
    .join(" / ");
  return (
    <>
      {edgeSegments(edge.points, 1.5).map((segment, index) => (
        <View
          key={index}
          pointerEvents="none"
          style={{
            position: "absolute",
            left: segment.x,
            top: segment.y,
            width: segment.width,
            height: segment.height,
            backgroundColor: color,
          }}
        />
      ))}
      {tip ? (
        <View
          pointerEvents="none"
          style={[
            styles.arrow,
            arrowStyle(edge.arrow, color),
            arrowPosition(edge.arrow, tip),
          ]}
        />
      ) : null}
      {label && text ? (
        <Text
          numberOfLines={2}
          style={[
            styles.edgeLabel,
            {
              left:
                label.align === "start"
                  ? label.at.x
                  : label.align === "end"
                    ? label.at.x - LABEL_WIDTH
                    : label.at.x - LABEL_WIDTH / 2,
              top: label.at.y - 9,
              backgroundColor: theme.colors.surface0,
              color,
              textAlign:
                label.align === "start"
                  ? "left"
                  : label.align === "end"
                    ? "right"
                    : "center",
            },
          ]}
        >
          {text}
        </Text>
      ) : null}
    </>
  );
}

/** A triangle by borders: the colored border is the side the arrow points away from. */
function arrowStyle(direction: GraphEdge["arrow"], color: string) {
  const side = { borderColor: "transparent" };
  switch (direction) {
    case "down":
      return {
        ...side,
        borderLeftWidth: ARROW,
        borderRightWidth: ARROW,
        borderTopWidth: ARROW * 1.5,
        borderTopColor: color,
      };
    case "up":
      return {
        ...side,
        borderLeftWidth: ARROW,
        borderRightWidth: ARROW,
        borderBottomWidth: ARROW * 1.5,
        borderBottomColor: color,
      };
    case "right":
      return {
        ...side,
        borderTopWidth: ARROW,
        borderBottomWidth: ARROW,
        borderLeftWidth: ARROW * 1.5,
        borderLeftColor: color,
      };
    default:
      return {
        ...side,
        borderTopWidth: ARROW,
        borderBottomWidth: ARROW,
        borderRightWidth: ARROW * 1.5,
        borderRightColor: color,
      };
  }
}

/** Puts the arrowhead's tip on the edge's last point. */
function arrowPosition(
  direction: GraphEdge["arrow"],
  tip: { x: number; y: number },
) {
  const long = ARROW * 1.5;
  switch (direction) {
    case "down":
      return { left: tip.x - ARROW, top: tip.y - long };
    case "up":
      return { left: tip.x - ARROW, top: tip.y };
    case "right":
      return { left: tip.x - long, top: tip.y - ARROW };
    default:
      return { left: tip.x, top: tip.y - ARROW };
  }
}

interface NodeEditor {
  warn: boolean;
  target: boolean;
  shift: Moving | null;
  onDrag(dx: number, dy: number): void;
  onDrop(dx: number, dy: number): void;
  onCancel(): void;
}

function Node({
  node,
  stage,
  start,
  tasks,
  selected,
  projectId,
  board,
  theme,
  s,
  onSelect,
  editor,
}: {
  node: GraphNode;
  stage: PipelineStage | undefined;
  start: boolean;
  tasks: StageOverlay | undefined;
  selected: boolean;
  projectId: string;
  board: Board;
  theme: Theme;
  s: PipelineStrings;
  onSelect(id: string): void;
  editor?: NodeEditor;
}) {
  const responder = useDrag({
    start: () => editor?.onDrag(0, 0),
    move: (dx, dy) => editor?.onDrag(dx, dy),
    end: (dx, dy) => editor?.onDrop(dx, dy),
    cancel: () => editor?.onCancel(),
  });
  const terminal = node.kind === "builtin" || !stage;
  const tags = stage
    ? [
        start ? s.start : null,
        stage.gate ? s.gate : null,
        stage.session === "fresh" ? s.fresh : null,
      ].filter((tag): tag is string => tag !== null)
    : [];
  const Body = editor ? View : Pressable;
  const press = editor
    ? responder.panHandlers
    : { onPress: () => onSelect(node.id) };
  const border = editor?.warn
    ? theme.colors.statusWarning
    : selected || editor?.target
      ? theme.colors.accent
      : theme.colors.border;
  return (
    <Body
      {...press}
      accessibilityRole="button"
      style={[
        styles.node,
        {
          left: node.x + (editor?.shift?.dx ?? 0),
          top: node.y + (editor?.shift?.dy ?? 0),
          zIndex: editor?.shift ? 2 : 0,
          width: node.width,
          height: node.height,
          borderRadius: terminal ? node.height / 2 : 10,
          borderColor: border,
          backgroundColor: theme.colors.surface1,
        },
      ]}
    >
      <Text
        numberOfLines={1}
        style={[
          terminal ? styles.terminalText : styles.nodeId,
          {
            color: terminal
              ? theme.colors.foregroundMuted
              : theme.colors.foreground,
          },
        ]}
      >
        {node.id}
      </Text>
      {stage ? (
        <Text
          numberOfLines={1}
          style={[styles.small, { color: theme.colors.foregroundMuted }]}
        >
          {`${stage.role} · ${stageRunnerLabel(stage, projectId, board.orchestrators, s)}`}
        </Text>
      ) : null}
      {tags.length ? (
        <View style={styles.tags}>
          {tags.map((tag) => (
            <Text
              key={tag}
              style={[
                styles.tag,
                {
                  borderColor: theme.colors.border,
                  color: theme.colors.foregroundMuted,
                },
              ]}
            >
              {tag}
            </Text>
          ))}
        </View>
      ) : null}
      <NodeBadges tasks={tasks} theme={theme} s={s} />
    </Body>
  );
}

/** The node's live counts over its top-right corner: tasks in the stage, then tasks waiting. */
function NodeBadges({
  tasks,
  theme,
  s,
}: {
  tasks: StageOverlay | undefined;
  theme: Theme;
  s: PipelineStrings;
}) {
  const running = tasks?.running.length ?? 0;
  const waiting = tasks?.waiting.length ?? 0;
  if (!running && !waiting) return null;
  return (
    <View pointerEvents="none" style={styles.badges}>
      {running ? (
        <Text
          accessibilityLabel={`${s.tasksRunning}: ${running}`}
          numberOfLines={1}
          style={[
            styles.badge,
            {
              backgroundColor: theme.colors.accent,
              borderColor: theme.colors.accent,
              color: theme.colors.accentForeground,
            },
          ]}
        >
          {String(running)}
        </Text>
      ) : null}
      {waiting ? (
        <Text
          accessibilityLabel={`${s.tasksWaiting}: ${waiting}`}
          numberOfLines={1}
          style={[
            styles.badge,
            {
              backgroundColor: theme.colors.surface1,
              borderColor: theme.colors.statusWarning,
              color: theme.colors.statusWarning,
            },
          ]}
        >
          {`${waiting} ${s.waitingBadge}`}
        </Text>
      ) : null}
    </View>
  );
}

/** The stage's tasks, each opening its ticket. */
function StageTasks({
  tasks,
  theme,
  s,
  onOpenCard,
}: {
  tasks: StageOverlay | undefined;
  theme: Theme;
  s: PipelineStrings;
  onOpenCard(cardId: string): void;
}) {
  const muted = { color: theme.colors.foregroundMuted };
  const sections = [
    { key: "running", title: s.tasksRunning, list: tasks?.running ?? [] },
    { key: "waiting", title: s.tasksWaiting, list: tasks?.waiting ?? [] },
  ].filter((section) => section.list.length > 0);
  if (!sections.length) return <Text style={muted}>{s.noTasks}</Text>;
  return (
    <>
      {sections.map((section) => (
        <View key={section.key} style={styles.taskSection}>
          <Text style={muted}>
            {`${section.title} (${section.list.length})`}
          </Text>
          {section.list.map((task) => (
            <Pressable
              key={task.id}
              accessibilityRole="button"
              accessibilityHint={s.openTicket}
              onPress={() => onOpenCard(task.id)}
              style={[styles.taskRow, { borderColor: theme.colors.border }]}
            >
              <Text
                numberOfLines={2}
                style={{ color: theme.colors.foreground }}
              >
                {task.number > 0 ? (
                  <Text style={muted}>{`#${task.number} `}</Text>
                ) : null}
                {task.title}
              </Text>
            </Pressable>
          ))}
        </View>
      ))}
    </>
  );
}

function StageDetails({
  id,
  pipeline,
  projectId,
  board,
  theme,
  s,
  tasks,
  onOpenCard,
}: {
  id: string;
  pipeline: PipelineFile;
  projectId: string;
  board: Board;
  theme: Theme;
  s: PipelineStrings;
  tasks: StageOverlay | undefined;
  onOpenCard(cardId: string): void;
}) {
  const muted = { color: theme.colors.foregroundMuted };
  const text = { color: theme.colors.foreground };
  const stage = pipeline.stages[id];
  const taskList = (
    <>
      <Text style={[styles.sectionTitle, text]}>{s.tasks}</Text>
      <StageTasks tasks={tasks} theme={theme} s={s} onOpenCard={onOpenCard} />
    </>
  );
  if (!stage)
    return (
      <View style={styles.details}>
        <Text style={[styles.nodeId, text]}>{id}</Text>
        <Text style={text}>
          {isBuiltinStage(id) ? s.builtinStages[id] : id}
        </Text>
        {taskList}
      </View>
    );
  const field = (name: string, value: string) => (
    <Text style={text}>
      <Text style={muted}>{`${name}: `}</Text>
      {value}
    </Text>
  );
  const procedure = stage.prompt
    ? null
    : stage.file
      ? `${s.procedureFile}: ${stage.file}`
      : `${s.procedureFile}: roles/${stage.role}.md`;
  return (
    <View style={styles.details}>
      <Text style={[styles.nodeId, text]}>{id}</Text>
      {field(s.role, stage.role)}
      {field(
        s.worker,
        stageRunnerLabel(stage, projectId, board.orchestrators, s),
      )}
      {field(
        s.session,
        stage.session === "fresh" ? s.sessionFresh : s.sessionContinue,
      )}
      {field(s.maxVisits, String(stage.maxVisits ?? DEFAULT_MAX_VISITS))}
      <Text style={muted}>{s.procedure}</Text>
      {stage.prompt ? (
        <ScrollView style={styles.prompt} nestedScrollEnabled>
          <Text style={text}>{`${s.procedurePrompt}: ${stage.prompt}`}</Text>
        </ScrollView>
      ) : (
        <Text style={text}>{procedure}</Text>
      )}
      {stage.gate ? (
        <>
          <Text style={muted}>{s.gateQuestion}</Text>
          <Text style={text}>{stage.gate.question}</Text>
          <Text style={muted}>{s.options}</Text>
          {stage.gate.options.map((option) => (
            <Text key={option.id} style={text}>
              {`${option.label} → ${option.to ?? "?"}`}
            </Text>
          ))}
        </>
      ) : null}
      {stage.to !== undefined ? (
        <>
          <Text style={muted}>{s.transitions}</Text>
          {typeof stage.to === "string" ? (
            <Text style={text}>{`→ ${stage.to}`}</Text>
          ) : (
            stage.to.map((option) => (
              <Text key={`${option.stage}:${option.when}`} style={text}>
                {`${option.stage}: ${option.when}`}
              </Text>
            ))
          )}
        </>
      ) : null}
      {taskList}
    </View>
  );
}

type ApplyEdit = (edit: Edit) => void;
type Gate = NonNullable<PipelineStage["gate"]>;
type Condition = { stage: string; when: string };

const NO_TARGET = "";
const DEFAULT_PROCEDURE = "default";
type Procedure = "default" | "prompt" | "file";
type Mode = "none" | "one" | "many";

function StageEditor({
  id,
  draft,
  issues,
  workers,
  agents,
  projectId,
  projectName,
  theme,
  s,
  apply,
  rename,
  onDeleted,
  onError,
}: {
  id: string | null;
  draft: PipelineDraft;
  issues: PipelineIssue[];
  workers: Record<string, string>;
  agents: StageAgentView;
  projectId: string;
  projectName: string;
  theme: Theme;
  s: PipelineStrings;
  apply: ApplyEdit;
  rename(from: string, to: string): RenameError | null;
  onDeleted(): void;
  onError(error: unknown): void;
}) {
  const pipeline = draft.pipeline;
  const stage = id ? pipeline.stages[id] : undefined;
  const [idText, setIdText] = useState(id ?? "");
  const [idError, setIdError] = useState<RenameError | null>(null);
  const [confirming, setConfirming] = useState(false);
  const muted = { color: theme.colors.foregroundMuted };
  const text = { color: theme.colors.foreground };
  if (!id) return <Text style={muted}>{s.selectStage}</Text>;
  if (!stage)
    return (
      <View style={styles.details}>
        <Text style={[styles.nodeId, text]}>{id}</Text>
        <Text style={text}>
          {isBuiltinStage(id) ? s.builtinStages[id] : id}
        </Text>
      </View>
    );
  const patch = (change: Partial<Record<keyof PipelineStage, unknown>>) =>
    apply((d) => updateStage(d, id, change as Partial<PipelineStage>));
  const submitId = () => {
    const error = idText === id ? null : rename(id, idText);
    setIdError(error);
    if (error) setIdText(id);
  };
  const targets = transitionTargets(pipeline);
  const current = stageTargets(stage);
  const idMessage = idError
    ? { invalid: s.idInvalid, builtin: s.idBuiltin, taken: s.idTaken }[idError]
    : null;
  const own = stageIssues(issues, id);
  return (
    <View style={styles.editor}>
      <View style={styles.headerRow}>
        <Field label={s.stageId} theme={theme} style={styles.idField}>
          <CompactInput
            theme={theme}
            accessibilityLabel={s.stageId}
            value={idText}
            onChangeText={setIdText}
            onBlur={submitId}
            onSubmitEditing={submitId}
            autoCapitalize="none"
            autoCorrect={false}
          />
        </Field>
        {pipeline.start === id ? (
          <Text
            style={[
              styles.tag,
              styles.startTagInline,
              { borderColor: theme.colors.border },
              muted,
            ]}
          >
            {s.start}
          </Text>
        ) : (
          <CompactButton
            label={s.setStart}
            theme={theme}
            onPress={() => apply((d) => setStart(d, id))}
          />
        )}
        <Field label={s.maxVisits} theme={theme} style={styles.visitsField}>
          <CompactInput
            theme={theme}
            accessibilityLabel={s.maxVisits}
            value={stage.maxVisits === undefined ? "" : String(stage.maxVisits)}
            placeholder={String(DEFAULT_MAX_VISITS)}
            keyboardType="number-pad"
            onChangeText={(value) => {
              if (value.trim() === "") return patch({ maxVisits: undefined });
              const number = parseInt(value, 10);
              if (!Number.isNaN(number)) patch({ maxVisits: number });
            }}
          />
        </Field>
      </View>
      {idMessage ? (
        <Text style={[styles.small, { color: theme.colors.statusWarning }]}>
          {idMessage}
        </Text>
      ) : null}
      <FieldGrid>
        <GridItem>
          <Field label={s.role} theme={theme}>
            <CompactSelect<StageRole>
              label={s.role}
              theme={theme}
              value={stage.role}
              options={STAGE_ROLES.map((role) => ({
                value: role,
                label: role,
              }))}
              onValueChange={(role) => patch({ role })}
            />
          </Field>
        </GridItem>
        <GridItem>
          <WorkerSelect
            stage={stage}
            workers={workers}
            s={s}
            theme={theme}
            patch={patch}
          />
        </GridItem>
        <GridItem>
          <Field label={s.session} theme={theme} hint={s.sessionHint}>
            <CompactSelect<"continue" | "fresh">
              label={s.session}
              theme={theme}
              value={stage.session === "fresh" ? "fresh" : "continue"}
              options={[
                { value: "continue", label: s.sessionContinue },
                { value: "fresh", label: s.sessionFresh },
              ]}
              onValueChange={(session) =>
                patch({ session: session === "fresh" ? "fresh" : undefined })
              }
            />
          </Field>
        </GridItem>
      </FieldGrid>
      {stage.role === "pm" ? (
        <Text style={[styles.small, muted]}>{s.pmStageAgent}</Text>
      ) : (
        <>
          <StageAgentSettings
            stage={stage}
            workers={workers}
            agents={agents}
            projectId={projectId}
            projectName={projectName}
            theme={theme}
            s={s}
            patch={patch}
            onError={onError}
          />
        </>
      )}
      <ProcedureEditor stage={stage} theme={theme} s={s} patch={patch} />
      <Section title={s.gate} theme={theme}>
        <SwitchRow
          label={s.gateOn}
          value={stage.gate !== undefined}
          onValueChange={(on) => apply((d) => setGate(d, id, on))}
          theme={theme}
        />
        {stage.gate ? (
          <GateEditor
            gate={stage.gate}
            targets={targets}
            theme={theme}
            s={s}
            onChange={(gate) => patch({ gate })}
          />
        ) : (
          <TransitionsEditor
            stage={stage}
            targets={targets}
            theme={theme}
            s={s}
            patch={patch}
          />
        )}
      </Section>
      <Section title={s.targets} theme={theme}>
        <View style={styles.chips}>
          {current.map((target, index) => (
            <View
              key={`${target}:${index}`}
              style={[
                styles.chip,
                styles.row,
                { borderColor: theme.colors.border },
              ]}
            >
              <Text style={[styles.small, text]}>{target}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${s.remove} ${target}`}
                onPress={() => apply((d) => disconnectStages(d, id, target))}
              >
                <Text style={muted}>×</Text>
              </Pressable>
            </View>
          ))}
        </View>
        <Field label={s.connectTo} theme={theme}>
          <CompactSelect<string>
            label={s.connectTo}
            theme={theme}
            value={NO_TARGET}
            options={[
              { value: NO_TARGET, label: "—" },
              ...targets
                .filter((target) => !current.includes(target))
                .map((target) => ({ value: target, label: target })),
            ]}
            onValueChange={(target) =>
              target !== NO_TARGET && apply((d) => connectStages(d, id, target))
            }
          />
        </Field>
      </Section>
      <CompactButton
        label={confirming ? s.confirmDelete : s.deleteStage}
        theme={theme}
        danger
        onPress={() => {
          if (!confirming) return setConfirming(true);
          apply((d) => removeStage(d, id));
          onDeleted();
        }}
      />
      {own.map((issue, index) => (
        <Text
          key={index}
          style={[styles.small, { color: theme.colors.statusWarning }]}
        >
          {`${issue.path.slice(2).join(".") || issue.path.join(".")}: ${issue.message}`}
        </Text>
      ))}
    </View>
  );
}

type Patch = (change: Partial<Record<keyof PipelineStage, unknown>>) => void;

function WorkerSelect({
  stage,
  workers,
  s,
  theme,
  patch,
}: {
  stage: PipelineStage;
  workers: Record<string, string>;
  s: PipelineStrings;
  theme: Theme;
  patch: Patch;
}) {
  const pinned = stage.worker;
  const entries = Object.entries(workers);
  if (pinned && !(pinned in workers)) entries.push([pinned, pinned]);
  return (
    <Field label={s.worker} theme={theme} hint={s.workerHint}>
      <CompactSelect<string>
        label={s.worker}
        theme={theme}
        value={pinned ?? ""}
        options={[
          { value: "", label: s.workerAuto },
          ...entries.map(([value, label]) => ({ value, label })),
        ]}
        onValueChange={(worker) => patch({ worker: worker || undefined })}
      />
    </Field>
  );
}

/** The stage's model and delegation, over what its worker, the defaults and the host give. */
function StageAgentSettings({
  stage,
  workers,
  agents,
  projectId,
  projectName,
  theme,
  s,
  patch,
  onError,
}: {
  stage: PipelineStage;
  workers: Record<string, string>;
  agents: StageAgentView;
  projectId: string;
  projectName: string;
  theme: Theme;
  s: PipelineStrings;
  patch: Patch;
  onError(error: unknown): void;
}) {
  const writes = useFactoryWrites();
  const found = stageWorker(agents, stage, projectId);
  const name = found
    ? workerSourceName(
        found.id,
        workers[found.id] ?? found.id,
        projectName,
        agents.projectWorkers,
      )
    : "";
  const presets = agents.presets ?? {};
  const below: BelowLevel[] = [
    ...(found
      ? [
          {
            kind: "worker" as const,
            name,
            own: found.agent.own ?? {
              model: found.agent.model,
              thinking: found.agent.thinking,
              delegation: found.agent.delegation,
            },
          },
        ]
      : []),
    { kind: "default" as const, own: agents.defaults ?? {} },
  ];
  const chain = inheritChain({
    presets,
    selfPreset: stage.preset,
    below,
    host: agents.hostDelegation,
  });
  const own = {
    model: stage.model,
    thinking: stage.thinking,
    delegation: stage.delegation,
  };
  return (
    <>
      <ModelSettingsEditor
        title={s.agent}
        value={{ model: stage.model, thinking: stage.thinking }}
        inherited={{ model: chain.model, thinking: chain.thinking }}
        onChange={(next) => patch(next)}
        preset={{
          value: stage.preset,
          presets,
          onChange: (preset) => patch({ preset }),
          canSave: hasOwnAgentFields(own),
          onSaveAs: (presetName) => {
            const id = presetIdFor(presetName, Object.keys(presets));
            writes
              .savePreset(id, null, presetFromOwn(presetName, own))
              .then(() =>
                patch({
                  preset: id,
                  model: undefined,
                  thinking: undefined,
                  delegation: undefined,
                }),
              )
              .catch(onError);
          },
        }}
        theme={theme}
        s={s}
      />
      <CodeDelegationEditor
        value={stage.delegation}
        inherited={chain.delegation}
        onChange={(delegation) => patch({ delegation })}
        model={stage.model ?? chain.model?.value}
        theme={theme}
        s={s}
      />
    </>
  );
}

function ProcedureEditor({
  stage,
  theme,
  s,
  patch,
}: {
  stage: PipelineStage;
  theme: Theme;
  s: PipelineStrings;
  patch: Patch;
}) {
  const mode: Procedure =
    stage.prompt !== undefined
      ? "prompt"
      : stage.file !== undefined
        ? "file"
        : DEFAULT_PROCEDURE;
  const value = stage.prompt ?? stage.file ?? "";
  return (
    <Section title={s.procedure} theme={theme}>
      <CompactSelect<Procedure>
        label={s.procedure}
        theme={theme}
        value={mode}
        options={[
          {
            value: DEFAULT_PROCEDURE,
            label: `${s.procedureDefault} (roles/${stage.role}.md)`,
          },
          { value: "prompt", label: s.procedurePrompt },
          { value: "file", label: s.procedureFile },
        ]}
        onValueChange={(next) =>
          patch({
            prompt: next === "prompt" ? value : undefined,
            file: next === "file" ? value : undefined,
          })
        }
      />
      {mode === "prompt" ? (
        <CompactInput
          theme={theme}
          accessibilityLabel={s.procedurePrompt}
          value={stage.prompt ?? ""}
          onChangeText={(prompt) => patch({ prompt })}
          multiline
        />
      ) : mode === "file" ? (
        <CompactInput
          theme={theme}
          accessibilityLabel={s.procedureFile}
          value={stage.file ?? ""}
          onChangeText={(file) => patch({ file })}
          autoCapitalize="none"
          autoCorrect={false}
        />
      ) : null}
    </Section>
  );
}

function GateEditor({
  gate,
  targets,
  theme,
  s,
  onChange,
}: {
  gate: Gate;
  targets: string[];
  theme: Theme;
  s: PipelineStrings;
  onChange(gate: Gate): void;
}) {
  const setOption = (index: number, change: Partial<Gate["options"][number]>) =>
    onChange({
      ...gate,
      options: gate.options.map((option, i) =>
        i === index ? { ...option, ...change } : option,
      ),
    });
  const addOption = () => {
    const taken = new Set(gate.options.map((option) => option.id));
    let id = "option";
    for (let n = 2; taken.has(id); n++) id = `option-${n}`;
    onChange({ ...gate, options: [...gate.options, { id, label: "" }] });
  };
  return (
    <View style={styles.editor}>
      <Field label={s.gateQuestion} theme={theme}>
        <CompactInput
          theme={theme}
          accessibilityLabel={s.gateQuestion}
          value={gate.question}
          onChangeText={(question) => onChange({ ...gate, question })}
          grow
        />
      </Field>
      <Text
        style={[styles.fieldLabel, { color: theme.colors.foregroundMuted }]}
      >
        {s.options}
      </Text>
      {gate.options.map((option, index) => (
        <View key={index} style={styles.conditionRow}>
          <CompactInput
            theme={theme}
            accessibilityLabel={s.optionId}
            placeholder={s.optionId}
            value={option.id}
            onChangeText={(value) => setOption(index, { id: value })}
            autoCapitalize="none"
            autoCorrect={false}
            style={styles.optionId}
          />
          <CompactInput
            theme={theme}
            accessibilityLabel={s.optionLabel}
            placeholder={s.optionLabel}
            value={option.label}
            onChangeText={(label) => setOption(index, { label })}
            style={styles.grow}
          />
          <View style={styles.narrowSelect}>
            <CompactSelect<string>
              label={s.optionTo}
              theme={theme}
              value={option.to ?? NO_TARGET}
              options={[
                { value: NO_TARGET, label: "—" },
                ...targets.map((target) => ({ value: target, label: target })),
              ]}
              onValueChange={(to) => setOption(index, { to: to || undefined })}
            />
          </View>
          <RemoveButton
            label={s.remove}
            theme={theme}
            onPress={() =>
              onChange({
                ...gate,
                options: gate.options.filter((_, i) => i !== index),
              })
            }
          />
        </View>
      ))}
      <CompactButton label={s.addOption} theme={theme} onPress={addOption} />
    </View>
  );
}

function TransitionsEditor({
  stage,
  targets,
  theme,
  s,
  patch,
}: {
  stage: PipelineStage;
  targets: string[];
  theme: Theme;
  s: PipelineStrings;
  patch: Patch;
}) {
  const to = stage.to;
  const mode: Mode =
    to === undefined ? "none" : typeof to === "string" ? "one" : "many";
  const options = (list: readonly string[]) => [
    ...list.map((target) => ({ value: target, label: target })),
  ];
  const conditions: Condition[] = Array.isArray(to) ? to : [];
  const setCondition = (index: number, change: Partial<Condition>) =>
    patch({
      to: conditions.map((c, i) => (i === index ? { ...c, ...change } : c)),
    });
  const switchMode = (next: Mode) => {
    if (next === mode) return;
    if (next === "none") return patch({ to: undefined });
    // From none, the first target, so the new mode shows its editor.
    const first = Array.isArray(to)
      ? to[0]?.stage
      : (to ?? targets[0] ?? "end");
    if (next === "one") return patch({ to: first });
    patch({ to: first ? [{ stage: first, when: "" }] : undefined });
  };
  return (
    <View style={styles.editor}>
      <FieldGrid>
        <GridItem>
          <Field label={s.transitions} theme={theme}>
            <CompactSelect<Mode>
              label={s.transitions}
              theme={theme}
              value={mode}
              options={[
                { value: "none", label: s.transitionsNone },
                { value: "one", label: s.transitionsOne },
                { value: "many", label: s.transitionsMany },
              ]}
              onValueChange={switchMode}
            />
          </Field>
        </GridItem>
        {typeof to === "string" ? (
          <GridItem>
            <Field label={s.nextStage} theme={theme}>
              <CompactSelect<string>
                label={s.nextStage}
                theme={theme}
                value={to}
                options={options(
                  targets.includes(to) ? targets : [...targets, to],
                )}
                onValueChange={(target) => patch({ to: target })}
              />
            </Field>
          </GridItem>
        ) : null}
      </FieldGrid>
      {conditions.map((condition, index) => (
        <View key={index} style={styles.conditionRow}>
          <View style={styles.narrowSelect}>
            <CompactSelect<string>
              label={s.nextStage}
              theme={theme}
              value={condition.stage}
              options={options(
                targets.includes(condition.stage)
                  ? targets
                  : [...targets, condition.stage],
              )}
              onValueChange={(stageId) =>
                setCondition(index, { stage: stageId })
              }
            />
          </View>
          <CompactInput
            theme={theme}
            accessibilityLabel={s.when}
            placeholder={s.when}
            value={condition.when}
            onChangeText={(when) => setCondition(index, { when })}
            grow
            style={styles.grow}
          />
          <RemoveButton
            label={s.remove}
            theme={theme}
            onPress={() => {
              const kept = conditions.filter((_, i) => i !== index);
              patch({ to: kept.length ? kept : undefined });
            }}
          />
        </View>
      ))}
      {mode === "many" ? (
        <CompactButton
          label={s.addCondition}
          theme={theme}
          onPress={() =>
            patch({
              to: [...conditions, { stage: targets[0] ?? "end", when: "" }],
            })
          }
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    alignSelf: "flex-start",
  },
  input: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  multiline: { minHeight: 80, textAlignVertical: "top" },
  toolbar: { gap: 6 },
  row: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  autonomy: { gap: 4 },
  startTag: { alignSelf: "flex-start", paddingVertical: 2 },
  handle: {
    position: "absolute",
    width: HANDLE,
    height: HANDLE,
    borderRadius: HANDLE / 2,
    borderWidth: 2,
    zIndex: 3,
  },
  dot: {
    position: "absolute",
    width: HANDLE,
    height: HANDLE,
    borderRadius: HANDLE / 2,
    zIndex: 4,
  },
  page: { padding: 16, gap: 10, maxWidth: 1200 },
  note: { padding: 24, textAlign: "center" },
  header: { gap: 6 },
  headerPad: { paddingHorizontal: 16, paddingTop: 16 },
  label: { fontSize: 12 },
  title: { fontSize: 18, fontWeight: "600" },
  small: { fontSize: 12, lineHeight: 16 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  projectChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  wide: { flex: 1, flexDirection: "row" },
  graphColumn: { flex: 1 },
  panel: {},
  templateSelect: { minWidth: 200, flexShrink: 1 },
  divider: { width: 7, alignItems: "center" },
  dividerLine: { width: 1, flex: 1 },
  editor: { gap: 8 },
  headerRow: { flexDirection: "row", alignItems: "flex-end", gap: 8 },
  idField: { flex: 1 },
  visitsField: { width: 72 },
  startTagInline: { paddingVertical: 4, marginBottom: 6 },
  delegation: { gap: 8, borderTopWidth: 0 },
  delegationHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 28,
  },
  sectionTitleInline: { fontSize: 12, fontWeight: "600" },
  summary: { flex: 1 },
  fieldLabel: { fontSize: 11 },
  conditionRow: { flexDirection: "row", alignItems: "flex-start", gap: 6 },
  optionId: { width: 90 },
  narrowSelect: { width: 110 },
  grow: { flex: 1 },
  panelContent: { padding: 16 },
  card: { borderWidth: 1, borderRadius: 10, padding: 12 },
  details: { gap: 6 },
  prompt: { maxHeight: 220 },
  node: {
    position: "absolute",
    borderWidth: 1,
    paddingHorizontal: 10,
    justifyContent: "center",
    gap: 2,
  },
  nodeId: { fontSize: 14, fontWeight: "700" },
  terminalText: { fontSize: 13, textAlign: "center" },
  tags: { flexDirection: "row", gap: 4 },
  tag: {
    fontSize: 10,
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 4,
  },
  arrow: { position: "absolute", width: 0, height: 0 },
  badges: {
    position: "absolute",
    top: -9,
    right: -6,
    flexDirection: "row",
    gap: 4,
  },
  badge: {
    fontSize: 11,
    fontWeight: "700",
    borderWidth: 1,
    borderRadius: 9,
    minWidth: 18,
    height: 18,
    lineHeight: 16,
    paddingHorizontal: 5,
    textAlign: "center",
    overflow: "hidden",
  },
  sectionTitle: { fontSize: 13, fontWeight: "600", marginTop: 8 },
  taskSection: { gap: 4 },
  taskRow: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  edgeLabel: { position: "absolute", width: LABEL_WIDTH, fontSize: 11 },
});
