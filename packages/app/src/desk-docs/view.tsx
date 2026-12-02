import { createContext, useContext } from "react";
import { useAppSettings } from "@/hooks/use-settings";
// CUSTOM(desk-docs): the Docs tab. See custom/CHANGES.md.
import { memo, useCallback, useMemo, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { useFetchQuery } from "@/data/query";
import * as Clipboard from "expo-clipboard";
import { ChevronDown, Folder, FolderOpen, Plus } from "lucide-react-native";
import { MaterialFileIcon } from "@/components/material-file-icon";
import { ToolbarButton } from "@/components/ui/pane-content-toolbar";
import { PressHighlight } from "@/components/ui/press-highlight";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  TreeChevron,
  WORKSPACE_TREE_ICON_SIZE,
  treeRowPaddingLeft,
} from "@/components/tree-primitives";
import { CONTROL_HEIGHTS } from "@/components/ui/control-geometry";
import { useToast } from "@/contexts/toast-context";
import { pickDirectory } from "@/desktop/pick-directory";
import { useIsLocalDaemon } from "@/hooks/use-is-local-daemon";
import { useWorkspaceProjectTabIcon } from "@/panels/agent-project-tab-icon";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import {
  buildProjectDocsTree,
  defaultFolderExpanded,
  fileNameOf,
  folderKey,
  isFolderExpanded,
  joinPath,
  parentPathOf,
  projectFilterLabel,
  sortDocs,
  sortTreeEntries,
  visibleProjects,
  type DocEntry,
  type DocRoot,
  type DocsSort,
  type DocTreeFolder,
  type DocTreeNode,
} from "./model";
import { openDocument } from "./open";
import { pickOwnerWorkspace, useDocsProjects, type DocsProject } from "./projects";
import { useDeskDocsStore } from "./store";

const SORT_LABELS: Record<DocsSort, string> = { recent: "Most recent", name: "A to Z" };

const ThemedChevronDown = withUnistyles(ChevronDown, (theme) => ({
  color: theme.colors.foregroundMuted,
}));
const ThemedPlus = withUnistyles(Plus, (theme) => ({ color: theme.colors.foregroundMuted }));
const ThemedFolder = withUnistyles(Folder, (theme) => ({ color: theme.colors.foregroundMuted }));
const ThemedFolderOpen = withUnistyles(FolderOpen, (theme) => ({
  color: theme.colors.foregroundMuted,
}));
const newId = () => `root-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

// CUSTOM(compact-sidebar)
const CompactDocsRows = createContext(false);

export function DeskDocsView() {
  const {
    settings: { compactSidebarRows },
  } = useAppSettings();
  return (
    <CompactDocsRows.Provider value={compactSidebarRows}>
      <DeskDocsContent />
    </CompactDocsRows.Provider>
  );
}

function DeskDocsContent() {
  const projects = useDocsProjects();
  const docs = useDeskDocsStore((s) => s.docs);
  const roots = useDeskDocsStore((s) => s.roots);
  const sort = useDeskDocsStore((s) => s.sort);
  const hiddenProjects = useDeskDocsStore((s) => s.hiddenProjects);
  const ordered = useMemo(() => {
    const hasContent = (project: DocsProject) =>
      docs.some((doc) => doc.projectRef === project.ref) ||
      roots.some((root) => root.projectRef === project.ref);
    return [...projects].sort(
      (a, b) =>
        Number(hasContent(b)) - Number(hasContent(a)) ||
        a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
    );
  }, [projects, docs, roots]);
  const visible = useMemo(
    () => visibleProjects(ordered, hiddenProjects),
    [ordered, hiddenProjects],
  );
  let list;
  if (ordered.length === 0) {
    list = <Text style={styles.empty}>No projects yet.</Text>;
  } else if (visible.length === 0) {
    list = <Text style={styles.empty}>No projects selected.</Text>;
  } else {
    list = visible.map((project) => (
      <ProjectSection key={project.ref} project={project} docs={docs} roots={roots} sort={sort} />
    ));
  }
  return (
    <View style={styles.root} testID="desk-docs">
      <View style={styles.toolbar}>
        <ProjectFilter projects={ordered} hidden={hiddenProjects} />
        <SortMenu sort={sort} />
      </View>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
        {list}
      </ScrollView>
    </View>
  );
}

function ProjectFilter({ projects, hidden }: { projects: DocsProject[]; hidden: string[] }) {
  const visibleCount = useMemo(() => {
    const hiddenSet = new Set(hidden);
    return projects.reduce((count, project) => count + (hiddenSet.has(project.ref) ? 0 : 1), 0);
  }, [projects, hidden]);
  const label = projectFilterLabel(projects.length, visibleCount);
  const showAll = useCallback(() => useDeskDocsStore.getState().showAllProjects(), []);
  const hideAll = useCallback(
    () => useDeskDocsStore.getState().hideAllProjects(projects.map((project) => project.ref)),
    [projects],
  );
  return (
    <View style={styles.filterGroup}>
      <DropdownMenu>
        <DropdownMenuTrigger
          testID="desk-docs-project-filter"
          accessibilityRole="button"
          accessibilityLabel={`Projects: ${label}`}
          disabled={projects.length === 0}
          style={styles.filterTrigger}
        >
          <Text style={styles.filterLabel} numberOfLines={1}>
            {label}
          </Text>
          <ThemedChevronDown size={12} />
        </DropdownMenuTrigger>
        <DropdownMenuContent
          side="bottom"
          align="start"
          width={220}
          testID="desk-docs-project-filter-menu"
        >
          {projects.map((project) => (
            <ProjectFilterItem
              key={project.ref}
              project={project}
              hidden={hidden.includes(project.ref)}
            />
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <PressHighlight
        testID="desk-docs-project-filter-all"
        accessibilityRole="button"
        accessibilityLabel="Show all projects"
        disabled={projects.length === 0}
        style={styles.filterButton}
        onPress={showAll}
      >
        <Text style={styles.filterButtonLabel}>All</Text>
      </PressHighlight>
      <PressHighlight
        testID="desk-docs-project-filter-none"
        accessibilityRole="button"
        accessibilityLabel="Hide all projects"
        disabled={projects.length === 0}
        style={styles.filterButton}
        onPress={hideAll}
      >
        <Text style={styles.filterButtonLabel}>None</Text>
      </PressHighlight>
    </View>
  );
}

function ProjectFilterItem({ project, hidden }: { project: DocsProject; hidden: boolean }) {
  const toggle = useCallback(
    () => useDeskDocsStore.getState().toggleProjectVisibility(project.ref),
    [project.ref],
  );
  return (
    <DropdownMenuItem
      testID={`desk-docs-project-filter-${project.ref}`}
      selected={!hidden}
      showSelectedCheck
      closeOnSelect={false}
      onSelect={toggle}
    >
      {project.name}
    </DropdownMenuItem>
  );
}

function SortMenu({ sort }: { sort: DocsSort }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        testID="desk-docs-sort"
        accessibilityRole="button"
        accessibilityLabel={`Sort: ${SORT_LABELS[sort]}`}
        style={styles.sortTrigger}
      >
        <Text style={styles.sortLabel}>{SORT_LABELS[sort]}</Text>
        <ThemedChevronDown size={12} />
      </DropdownMenuTrigger>
      <DropdownMenuContent side="bottom" align="end" width={180} testID="desk-docs-sort-menu">
        {(Object.keys(SORT_LABELS) as DocsSort[]).map((value) => (
          <SortItem key={value} value={value} selected={value === sort} />
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function SortItem({ value, selected }: { value: DocsSort; selected: boolean }) {
  const choose = useCallback(() => useDeskDocsStore.getState().setSort(value), [value]);
  return (
    <DropdownMenuItem testID={`desk-docs-sort-${value}`} selected={selected} onSelect={choose}>
      {SORT_LABELS[value]}
    </DropdownMenuItem>
  );
}

const ProjectSection = memo(function ProjectSection({
  project,
  docs,
  roots,
  sort,
}: {
  project: DocsProject;
  docs: DocEntry[];
  roots: DocRoot[];
  sort: DocsSort;
}) {
  const compactRows = useContext(CompactDocsRows);
  const toast = useToast();
  const collapsed = useDeskDocsStore((s) => s.collapsedProjects.includes(project.ref));
  const isLocal = useIsLocalDaemon(project.serverId);
  const Icon = useWorkspaceProjectTabIcon(project.serverId, project.workspaces[0]?.id ?? null);
  const projectDocs = useMemo(
    () =>
      sortDocs(
        docs.filter((doc) => doc.projectRef === project.ref),
        sort,
      ),
    [docs, project.ref, sort],
  );
  const projectRoots = useMemo(
    () => roots.filter((root) => root.projectRef === project.ref),
    [roots, project.ref],
  );
  const tree = useMemo(
    () =>
      buildProjectDocsTree(
        projectDocs,
        project.workspaces.map((workspace) => workspace.directory),
        sort,
      ),
    [projectDocs, project.workspaces, sort],
  );
  const foldersExpanded = defaultFolderExpanded(projectDocs.length);
  const toggle = useCallback(
    () => useDeskDocsStore.getState().toggleProject(project.ref),
    [project.ref],
  );
  const addFolder = useCallback(async () => {
    if (!isLocal) {
      toast.error("Adding a folder needs a project on this computer's daemon");
      return;
    }
    try {
      const path = await pickDirectory();
      if (path) {
        useDeskDocsStore
          .getState()
          .addRoot({ id: newId(), serverId: project.serverId, projectRef: project.ref, path });
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not open the folder picker");
    }
  }, [isLocal, project.ref, project.serverId, toast]);
  const count = projectDocs.length + projectRoots.length;
  return (
    <View style={styles.section} testID={`desk-docs-project-${project.ref}`}>
      <View style={[styles.sectionHeader, compactRows && styles.compactSectionHeader]}>
        <PressHighlight
          onPress={toggle}
          accessibilityRole="button"
          accessibilityLabel={project.name}
          style={styles.sectionTitle}
        >
          <TreeChevron expanded={!collapsed} />
          {Icon ? <Icon size={16} color="currentColor" /> : null}
          <Text style={styles.sectionName} numberOfLines={1}>
            {project.name}
          </Text>
          {count > 0 ? <Text style={styles.sectionCount}>{count}</Text> : null}
        </PressHighlight>
        <ToolbarButton
          label="Add folder"
          onPress={addFolder}
          style={styles.addButton}
          testID={`desk-docs-add-${project.ref}`}
        >
          <ThemedPlus size={14} />
        </ToolbarButton>
      </View>
      {collapsed ? null : (
        <View>
          {projectRoots.map((root) => (
            <RootTree key={root.id} root={root} project={project} sort={sort} />
          ))}
          {tree.project ? (
            <DocsTreeNodes
              nodes={tree.project.nodes}
              project={project}
              depth={1}
              defaultExpanded={foldersExpanded}
            />
          ) : null}
          {tree.external.map((group) => (
            <DocFolderRow
              key={group.root}
              name={group.label ?? group.root}
              path={group.root}
              count={group.count}
              nodes={group.nodes}
              project={project}
              depth={1}
              defaultExpanded={foldersExpanded}
            />
          ))}
        </View>
      )}
    </View>
  );
});

function openPath(project: DocsProject, path: string, preferredWorkspaceId?: string) {
  const owner = pickOwnerWorkspace(project, path, preferredWorkspaceId);
  if (!owner) return;
  openDocument({ serverId: project.serverId, workspaceId: owner.id, path });
}

const DocRow = memo(function DocRow({
  doc,
  project,
  depth,
}: {
  doc: DocEntry;
  project: DocsProject;
  depth: number;
}) {
  const compactRows = useContext(CompactDocsRows);
  const toast = useToast();
  const [hovered, setHovered] = useState(false);
  const open = useCallback(
    () => openPath(project, doc.path, doc.workspaceId),
    [project, doc.path, doc.workspaceId],
  );
  const copy = useCallback(async () => {
    await Clipboard.setStringAsync(doc.path);
    toast.show("Path copied");
  }, [doc.path, toast]);
  const remove = useCallback(() => useDeskDocsStore.getState().removeDoc(doc.id), [doc.id]);
  const hoverIn = useCallback(() => setHovered(true), []);
  const hoverOut = useCallback(() => setHovered(false), []);
  const rowStyle = useMemo(
    () => [
      styles.row,
      compactRows && styles.compactRow,
      { paddingLeft: treeRowPaddingLeft(depth) + WORKSPACE_TREE_ICON_SIZE },
      hovered && styles.rowHovered,
    ],
    [compactRows, depth, hovered],
  );
  return (
    <ContextMenu>
      <ContextMenuTrigger
        onPress={open}
        onHoverIn={hoverIn}
        onHoverOut={hoverOut}
        style={rowStyle}
        accessibilityLabel={doc.path}
        testID={`desk-docs-doc-${doc.id}`}
      >
        <View style={styles.rowIcon}>
          <MaterialFileIcon fileName={doc.name} size={WORKSPACE_TREE_ICON_SIZE} />
        </View>
        <Text style={styles.rowName} numberOfLines={1}>
          {doc.name}
        </Text>
      </ContextMenuTrigger>
      <ContextMenuContent align="start">
        <ContextMenuItem onSelect={open}>Open</ContextMenuItem>
        <ContextMenuItem onSelect={copy}>Copy full path</ContextMenuItem>
        <ContextMenuItem destructive onSelect={remove}>
          Remove from Docs
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
});

function DocsTreeNodes({
  nodes,
  project,
  depth,
  defaultExpanded,
}: {
  nodes: readonly DocTreeNode[];
  project: DocsProject;
  depth: number;
  defaultExpanded: boolean;
}) {
  return (
    <View>
      {nodes.map((node) =>
        node.kind === "folder" ? (
          <DocFolder
            key={node.path}
            node={node}
            project={project}
            depth={depth}
            defaultExpanded={defaultExpanded}
          />
        ) : (
          <DocRow key={node.path} doc={node.doc} project={project} depth={depth} />
        ),
      )}
    </View>
  );
}

const DocFolder = memo(function DocFolder({
  node,
  project,
  depth,
  defaultExpanded,
}: {
  node: DocTreeFolder;
  project: DocsProject;
  depth: number;
  defaultExpanded: boolean;
}) {
  return (
    <DocFolderRow
      name={node.name}
      path={node.path}
      count={node.count}
      nodes={node.children}
      project={project}
      depth={depth}
      defaultExpanded={defaultExpanded}
    />
  );
});

const DocFolderRow = memo(function DocFolderRow({
  name,
  path,
  count,
  nodes,
  project,
  depth,
  defaultExpanded,
}: {
  name: string;
  path: string;
  count: number;
  nodes: readonly DocTreeNode[];
  project: DocsProject;
  depth: number;
  defaultExpanded: boolean;
}) {
  const compactRows = useContext(CompactDocsRows);
  const key = folderKey(project.ref, path);
  const overrides = useDeskDocsStore((s) => s.folderOverrides);
  const expanded = isFolderExpanded(overrides, key, defaultExpanded);
  const toggle = useCallback(() => {
    useDeskDocsStore.getState().setFolderExpanded(key, !expanded);
  }, [key, expanded]);
  const rowStyle = useMemo(
    () => [
      styles.row,
      compactRows && styles.compactRow,
      { paddingLeft: treeRowPaddingLeft(depth) },
    ],
    [compactRows, depth],
  );
  return (
    <View>
      <PressHighlight
        onPress={toggle}
        style={rowStyle}
        accessibilityLabel={path}
        testID={`desk-docs-folder-${path}`}
      >
        <TreeChevron expanded={expanded} />
        {expanded ? <ThemedFolderOpen size={14} /> : <ThemedFolder size={14} />}
        <Text style={styles.rowName} numberOfLines={1}>
          {name}
        </Text>
        <Text style={styles.rowCount}>{count}</Text>
      </PressHighlight>
      {expanded ? (
        <DocsTreeNodes
          nodes={nodes}
          project={project}
          depth={depth + 1}
          defaultExpanded={defaultExpanded}
        />
      ) : null}
    </View>
  );
});

function RootTree({
  root,
  project,
  sort,
}: {
  root: DocRoot;
  project: DocsProject;
  sort: DocsSort;
}) {
  const compactRows = useContext(CompactDocsRows);
  const key = folderKey(project.ref, root.path);
  const overrides = useDeskDocsStore((s) => s.folderOverrides);
  const expanded = isFolderExpanded(overrides, key, false);
  const toggle = useCallback(() => {
    useDeskDocsStore.getState().setFolderExpanded(key, !expanded);
  }, [key, expanded]);
  const remove = useCallback(() => useDeskDocsStore.getState().removeRoot(root.id), [root.id]);
  const cwd = project.workspaces[0]?.directory ?? root.path;
  return (
    <View>
      <ContextMenu>
        <ContextMenuTrigger
          onPress={toggle}
          style={[styles.row, compactRows && styles.compactRow]}
          accessibilityLabel={root.path}
          testID={`desk-docs-root-${root.id}`}
        >
          <TreeChevron expanded={expanded} />
          <Text style={styles.rowName} numberOfLines={1}>
            {fileNameOf(root.path)}
          </Text>
          <Text style={styles.rowDetail} numberOfLines={1}>
            {parentPathOf(root.path)}
          </Text>
        </ContextMenuTrigger>
        <ContextMenuContent align="start">
          <ContextMenuItem destructive onSelect={remove}>
            Remove folder from Docs
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>
      {expanded ? (
        <DirectoryChildren
          serverId={root.serverId}
          cwd={cwd}
          path={root.path}
          depth={1}
          sort={sort}
          project={project}
        />
      ) : null}
    </View>
  );
}

interface ListedEntry {
  name: string;
  path: string;
  kind: "file" | "directory";
  modifiedAt: number;
}

function DirectoryChildren({
  serverId,
  cwd,
  path,
  depth,
  sort,
  project,
}: {
  serverId: string;
  cwd: string;
  path: string;
  depth: number;
  sort: DocsSort;
  project: DocsProject;
}) {
  const client = useHostRuntimeClient(serverId);
  const query = useFetchQuery({
    queryKey: ["desk-docs-directory", serverId, path],
    enabled: client !== null,
    dataShape: "list",
    staleTimeMs: 10_000,
    queryFn: async () => {
      const listing = await client!.listDirectory(cwd, path);
      return listing.entries.map<ListedEntry>((entry) => ({
        name: entry.name,
        path: joinPath(cwd, entry.path),
        kind: entry.kind,
        modifiedAt: Date.parse(entry.modifiedAt) || 0,
      }));
    },
  });
  const entries = useMemo(() => sortTreeEntries(query.data ?? [], sort), [query.data, sort]);
  if (query.isError) {
    return (
      <Text style={[styles.note, { paddingLeft: treeRowPaddingLeft(depth) }]}>
        Could not read this folder.
      </Text>
    );
  }
  if (query.isPending) {
    return <Text style={[styles.note, { paddingLeft: treeRowPaddingLeft(depth) }]}>Loading…</Text>;
  }
  if (entries.length === 0) {
    return <Text style={[styles.note, { paddingLeft: treeRowPaddingLeft(depth) }]}>Empty</Text>;
  }
  return (
    <View>
      {entries.map((entry) =>
        entry.kind === "directory" ? (
          <DirectoryNode
            key={entry.path}
            entry={entry}
            serverId={serverId}
            cwd={cwd}
            depth={depth}
            sort={sort}
            project={project}
          />
        ) : (
          <FileNode key={entry.path} entry={entry} depth={depth} project={project} />
        ),
      )}
    </View>
  );
}

function DirectoryNode({
  entry,
  serverId,
  cwd,
  depth,
  sort,
  project,
}: {
  entry: ListedEntry;
  serverId: string;
  cwd: string;
  depth: number;
  sort: DocsSort;
  project: DocsProject;
}) {
  const compactRows = useContext(CompactDocsRows);
  const key = folderKey(project.ref, entry.path);
  const overrides = useDeskDocsStore((s) => s.folderOverrides);
  const expanded = isFolderExpanded(overrides, key, false);
  const toggle = useCallback(() => {
    useDeskDocsStore.getState().setFolderExpanded(key, !expanded);
  }, [key, expanded]);
  const rowStyle = useMemo(
    () => [
      styles.row,
      compactRows && styles.compactRow,
      { paddingLeft: treeRowPaddingLeft(depth) },
    ],
    [compactRows, depth],
  );
  return (
    <View>
      <PressHighlight
        onPress={toggle}
        style={rowStyle}
        accessibilityLabel={entry.path}
        testID={`desk-docs-folder-${entry.path}`}
      >
        <TreeChevron expanded={expanded} />
        {expanded ? <ThemedFolderOpen size={14} /> : <ThemedFolder size={14} />}
        <Text style={styles.rowName} numberOfLines={1}>
          {entry.name}
        </Text>
      </PressHighlight>
      {expanded ? (
        <DirectoryChildren
          serverId={serverId}
          cwd={cwd}
          path={entry.path}
          depth={depth + 1}
          sort={sort}
          project={project}
        />
      ) : null}
    </View>
  );
}

function FileNode({
  entry,
  depth,
  project,
}: {
  entry: ListedEntry;
  depth: number;
  project: DocsProject;
}) {
  const compactRows = useContext(CompactDocsRows);
  const open = useCallback(() => openPath(project, entry.path), [project, entry.path]);
  const rowStyle = useMemo(
    () => [
      styles.row,
      compactRows && styles.compactRow,
      { paddingLeft: treeRowPaddingLeft(depth) + WORKSPACE_TREE_ICON_SIZE },
    ],
    [compactRows, depth],
  );
  return (
    <PressHighlight
      onPress={open}
      style={rowStyle}
      accessibilityLabel={entry.path}
      testID={`desk-docs-file-${entry.path}`}
    >
      <MaterialFileIcon fileName={entry.name} size={WORKSPACE_TREE_ICON_SIZE} />
      <Text style={styles.rowName} numberOfLines={1}>
        {entry.name}
      </Text>
    </PressHighlight>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: { flex: 1, minHeight: 0, backgroundColor: theme.colors.surface0 },
  toolbar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
    height: 36,
    borderBottomWidth: theme.borderWidth[1],
    borderBottomColor: theme.colors.border,
  },
  filterGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
    flexShrink: 1,
    minWidth: 0,
  },
  filterTrigger: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
    height: CONTROL_HEIGHTS.sm,
    paddingHorizontal: theme.spacing[2],
    borderRadius: theme.borderRadius.md,
    flexShrink: 1,
    minWidth: 0,
  },
  filterLabel: { flexShrink: 1, color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  filterButton: {
    height: CONTROL_HEIGHTS.sm,
    justifyContent: "center",
    paddingHorizontal: theme.spacing[2],
    borderRadius: theme.borderRadius.md,
  },
  filterButtonLabel: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  sortTrigger: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
    height: CONTROL_HEIGHTS.sm,
    paddingHorizontal: theme.spacing[2],
    borderRadius: theme.borderRadius.md,
  },
  sortLabel: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  scroll: { flex: 1 },
  scrollContent: { paddingVertical: theme.spacing[2] },
  empty: { color: theme.colors.foregroundMuted, padding: theme.spacing[4] },
  section: { marginBottom: theme.spacing[2] },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingLeft: theme.spacing[3],
    paddingRight: theme.spacing[3],
    height: 32,
  },
  compactSectionHeader: { height: 27 },
  sectionTitle: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    height: "100%",
  },
  sectionName: {
    flexShrink: 1,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  sectionCount: { color: theme.colors.foregroundExtraMuted, fontSize: theme.fontSize.sm },
  // A discreet outline, so the + reads as a button without competing with the project name.
  addButton: {
    width: 22,
    height: 22,
    borderRadius: theme.borderRadius.base,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    height: 28,
    paddingLeft: treeRowPaddingLeft(1),
    paddingRight: theme.spacing[3],
  },
  compactRow: { height: 22 },
  rowHovered: { backgroundColor: theme.colors.surfaceSidebarHover },
  rowIcon: { width: WORKSPACE_TREE_ICON_SIZE, height: WORKSPACE_TREE_ICON_SIZE },
  rowName: {
    flexShrink: 1,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
  },
  rowDetail: {
    flex: 1,
    minWidth: 0,
    color: theme.colors.foregroundExtraMuted,
    fontSize: theme.fontSize.sm,
  },
  rowCount: {
    marginLeft: "auto",
    paddingLeft: theme.spacing[2],
    color: theme.colors.foregroundExtraMuted,
    fontSize: theme.fontSize.sm,
  },
  note: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm, paddingVertical: 4 },
}));
