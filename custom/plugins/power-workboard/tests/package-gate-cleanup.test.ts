import { afterEach, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { matchProjectSiblingWorktree } from "../../../../packages/server/src/utils/project-worktrees-root";
import {
  defaultGateDirectory,
  gateDirectoryForRepoRoot,
  gateWorktreePath,
  markGateOwner,
  sweepGateWorktrees,
} from "../server/package-gate";
import { fixture } from "./fixtures";
import { Workboard } from "../server/workboard";

const previousHome = process.env.PASEO_HOME;
const tempDirs: string[] = [];
afterEach(() => {
  if (previousHome === undefined) delete process.env.PASEO_HOME;
  else process.env.PASEO_HOME = previousHome;
  for (const dir of tempDirs.splice(0))
    rmSync(dir, { recursive: true, force: true });
});

it("does not sweep another daemon's gate from a shared worktree folder", async () => {
  const { parent, directory } = repo();
  const target = await gateWorktreePath(directory, "pkg_other");
  await markGateOwner(target, true);
  add(directory, target);
  process.env.PASEO_HOME = join(parent, "other-home");
  await sweepGateWorktrees(
    [{ id: "p", directory, isGit: true }],
    [],
    new Set(),
  );
  expect(existsSync(target)).toBe(true);
});
function git(cwd: string, ...args: string[]) {
  return execFileSync("git", ["-C", cwd, ...args], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}
function repo() {
  const parent = mkdtempSync(join(tmpdir(), "gate-cleanup-"));
  tempDirs.push(parent);
  process.env.PASEO_HOME = join(parent, "home");
  const directory = join(parent, "project");
  mkdirSync(directory);
  git(directory, "init", "-q");
  git(
    directory,
    "-c",
    "user.name=Test",
    "-c",
    "user.email=test@example.com",
    "commit",
    "--allow-empty",
    "-qm",
    "init",
  );
  return { parent, directory };
}
function add(directory: string, worktree: string) {
  mkdirSync(dirname(worktree), { recursive: true });
  git(directory, "worktree", "add", "--detach", worktree, "HEAD");
}

it("resolves the main repository and avoids the daemon workspace naming pattern", async () => {
  const { parent, directory } = repo();
  const result = await gateWorktreePath(directory, "pkg_123");
  expect(result).toBe(
    join(parent, "worktrees", "workboard-package-gate-pkg_123"),
  );
  expect(matchProjectSiblingWorktree(result, directory)).toBeNull();
  expect(matchProjectSiblingWorktree(result)).toBeNull();
  add(directory, result);
  expect(await gateWorktreePath(result, "pkg_456", "-merge")).toBe(
    join(parent, "worktrees", "workboard-package-gate-pkg_456-merge"),
  );
  expect(gateDirectoryForRepoRoot("/repo")).toBeNull();
  mkdirSync(join(parent, "workboard", ".git"), { recursive: true });
  expect(await gateWorktreePath(directory, "pkg_123")).toBe(
    join(defaultGateDirectory(), "pkg_123"),
  );
});

it("sweeps closed, missing and legacy gates but keeps open and running gates", async () => {
  const { directory } = repo();
  const projects = [{ id: "p", directory, isGit: true }];
  const packages = [
    { id: "pkg_closed", projectId: "p", status: "closed" },
    { id: "pkg_open", projectId: "p", status: "open" },
    { id: "pkg_running", projectId: "p", status: "closed" },
    { id: "pkg_legacy", projectId: "p", status: "open" },
  ];
  const paths = await Promise.all(
    ["pkg_closed", "pkg_missing", "pkg_open", "pkg_running"].map((id) =>
      gateWorktreePath(directory, id),
    ),
  );
  const legacy = join(defaultGateDirectory(), "pkg_legacy");
  for (const target of [...paths, legacy]) add(directory, target);
  await sweepGateWorktrees(projects, packages, new Set(["pkg_running"]));
  expect(paths.map(existsSync)).toEqual([false, false, true, true]);
  expect(existsSync(legacy)).toBe(false);
});

it("closes a package without racing its gate and removes it after the run", async () => {
  const { directory } = repo();
  const f = fixture({ defaultOrchestratorSeeded: true });
  f.inventory.projects.push({
    id: "p",
    name: "Project",
    directory,
    isGit: true,
  });
  let finish!: () => void;
  let started!: () => void;
  const hasStarted = new Promise<void>((resolve) => {
    started = resolve;
  });
  const gate = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const board = new Workboard(f.host, f.store, () => Date.now(), 60000, {
    packageGate: async ({ pkg, trigger }) => {
      started();
      await gate;
      const now = new Date().toISOString();
      return {
        id: "r",
        packageId: pkg.id,
        trigger,
        status: "passed",
        startedAt: now,
        finishedAt: now,
        durationMs: 0,
        commit: null,
        output: "",
        suspectTaskId: null,
        suspectCommit: null,
      };
    },
  });
  await board.start();
  try {
    const view = await board.mutate({
      action: "package-create",
      name: "Test",
      projectId: "p",
      taskIds: [],
    });
    const id = view.packages[0]!.id;
    const worktree = await gateWorktreePath(directory, id);
    add(directory, worktree);
    await board.mutate({
      action: "package-close",
      packageId: id,
      runGate: true,
    });
    await hasStarted;
    expect(existsSync(worktree)).toBe(true);
    finish();
    await expect
      .poll(() => existsSync(worktree), { timeout: 5000 })
      .toBe(false);
  } finally {
    finish();
    board.dispose();
  }
});

it("keeps an open gate at the fallback location and removes it on close", async () => {
  const { parent, directory } = repo();
  mkdirSync(join(parent, "workboard", ".git"), { recursive: true });
  const target = await gateWorktreePath(directory, "pkg_fallback");
  add(directory, target);
  const projects = [{ id: "p", directory, isGit: true }];
  await sweepGateWorktrees(
    projects,
    [{ id: "pkg_fallback", projectId: "p", status: "open" }],
    new Set(),
  );
  expect(existsSync(target)).toBe(true);
  await sweepGateWorktrees(
    projects,
    [{ id: "pkg_fallback", projectId: "p", status: "closed" }],
    new Set(),
  );
  expect(existsSync(target)).toBe(false);
});

it("removes a closed package's gate immediately when no run is active", async () => {
  const { directory } = repo();
  const f = fixture({ defaultOrchestratorSeeded: true });
  f.inventory.projects.push({
    id: "p",
    name: "Project",
    directory,
    isGit: true,
  });
  await f.board.start();
  try {
    const view = await f.board.mutate({
      action: "package-create",
      name: "Test",
      projectId: "p",
      taskIds: [],
    });
    const id = view.packages[0]!.id;
    const worktree = await gateWorktreePath(directory, id);
    const merge = await gateWorktreePath(directory, id, "-merge");
    add(directory, worktree);
    add(directory, merge);
    await f.board.mutate({
      action: "package-close",
      packageId: id,
      runGate: false,
    });
    expect(existsSync(worktree)).toBe(false);
    expect(existsSync(merge)).toBe(false);
  } finally {
    f.board.dispose();
  }
});

it("removes a stale unregistered gate directory", async () => {
  const { directory } = repo();
  const stale = await gateWorktreePath(directory, "pkg_stale");
  mkdirSync(stale, { recursive: true });
  await sweepGateWorktrees(
    [{ id: "p", directory, isGit: true }],
    [],
    new Set(),
  );
  expect(existsSync(stale)).toBe(false);
});
