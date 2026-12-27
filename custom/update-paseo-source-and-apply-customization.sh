#!/usr/bin/env bash
# Pull upstream Paseo, replay our customizations (the commits on the `custom` branch) on top,
# verify them, and rebuild the desktop app. See custom/README.md.
set -euo pipefail

usage() {
  cat <<'EOF'
Usage: custom/update-paseo-source-and-apply-customization.sh [options]

  --ref <ref>     Upstream ref to merge (default: origin/main). Use a tag such as
                  v0.11.0 to stay on a release instead of main.
  --continue      Finish an update that stopped on a merge conflict, after you resolved
                  and staged the conflicted files.
  --no-verify     Skip typecheck and the customization tests.
  --no-build      Skip npm install, verification, and the desktop build (merge only).
  --install       After building, install the app into a new folder under
                  PASEO_BUILDS_DIR and point the Paseo launchers at it. Running
                  apps and daemons keep using their old folder, so nothing has to
                  be closed first. Reopen the Paseo window to get the new app.
  --install-only  Install the last build without fetching, rebasing, or building.
  -h, --help      Show this help.

Environment:
  CUSTOM_BRANCH       Branch holding the customizations (default: custom)
  CUSTOM_BACKUP_REMOTE  Remote that receives the updated branch after each update (default: fork)
  PASEO_BUILDS_DIR    Where installed builds live (default: ~/Applications/Paseo-builds)
  PASEO_LAUNCHERS     Space-separated .desktop files to repoint
                      (default: ~/.local/share/applications/paseo*.desktop)
  PASEO_HOMES         Space-separated daemon homes that get the fork's plugins
                      (default: "~/.paseo ~/.paseo-telus")
EOF
}

SCRIPT_PATH="$(realpath "${BASH_SOURCE[0]}")"
SCRIPT_DIR="$(dirname "$SCRIPT_PATH")"
if [[ -n "${CUSTOM_UPDATE_ROOT:-}" ]]; then
  ROOT="$CUSTOM_UPDATE_ROOT"
elif [[ "$(basename "$SCRIPT_DIR")" == ".git" ]]; then
  ROOT="$(dirname "$SCRIPT_DIR")"
else
  ROOT="$(git -C "$SCRIPT_DIR" rev-parse --show-toplevel)"
fi
cd "$ROOT"
GIT_DIR_ABS="$(git rev-parse --absolute-git-dir)"
STATE_FILE="$GIT_DIR_ABS/custom-update-state"
LOG_FILE="$ROOT/custom/UPDATE-LOG.md"

# This script is itself a customization, so an update stopped partway can remove it from the
# working tree. Run from a copy in .git so --continue always has a script to run.
RUNNER="$GIT_DIR_ABS/custom-update.sh"
if [[ "$SCRIPT_PATH" != "$RUNNER" ]]; then
  cp "$SCRIPT_PATH" "$RUNNER"
  chmod +x "$RUNNER"
  CUSTOM_UPDATE_ROOT="$ROOT" exec "$RUNNER" "$@"
fi

REF="origin/main"
CONTINUE=false
VERIFY=true
BUILD=true
INSTALL=false
INSTALL_ONLY=false
while [[ $# -gt 0 ]]; do
  case "$1" in
    --ref) REF="${2:?--ref needs a value}"; shift 2 ;;
    --continue) CONTINUE=true; shift ;;
    --no-verify) VERIFY=false; shift ;;
    --no-build) BUILD=false; shift ;;
    --install) INSTALL=true; shift ;;
    --install-only) INSTALL_ONLY=true; shift ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown option: $1" >&2; usage >&2; exit 2 ;;
  esac
done

BRANCH="${CUSTOM_BRANCH:-custom}"
BACKUP_REMOTE="${CUSTOM_BACKUP_REMOTE:-fork}"
BUILDS_DIR="${PASEO_BUILDS_DIR:-$HOME/Applications/Paseo-builds}"
LAUNCHERS="${PASEO_LAUNCHERS:-$(ls "$HOME"/.local/share/applications/paseo*.desktop 2>/dev/null || true)}"
RELEASE_DIR="$ROOT/packages/desktop/release/linux-unpacked"
HOMES="${PASEO_HOMES:-$HOME/.paseo $HOME/.paseo-telus}"

step() { printf '\n\033[1;34m==> %s\033[0m\n' "$*"; }
warn() { printf '\033[1;33mwarning:\033[0m %s\n' "$*" >&2; }
die() { printf '\033[1;31merror:\033[0m %s\n' "$*" >&2; exit 1; }

rebase_in_progress() {
  [[ -d "$(git rev-parse --git-path rebase-merge)" || -d "$(git rev-parse --git-path rebase-apply)" ]]
}

merge_in_progress() {
  git rev-parse -q --verify MERGE_HEAD >/dev/null
}

conflict_help() {
  local backup_tag
  backup_tag="$(sed -n 's/^backup=//p' "$STATE_FILE" 2>/dev/null)"
  cat >&2 <<EOF

The merge stopped on conflicts between upstream and the customizations.

  1. List the conflicted files:                    git diff --name-only --diff-filter=U
     Find the customizations in each one:          rg "CUSTOM\(" <file>
     and read their entries (Re-apply notes) in:   custom/CHANGES.md
  2. Resolve each file keeping upstream's change and the customization's intent,
     then stage it:                                git add <files>
  3. Resume:                                       $RUNNER --continue

To give up and go back to where you were:          git merge --abort
(The pre-update state is also saved as tag $backup_tag.)
EOF
}

# Copies the build into its own folder and repoints the launchers. Never touches a folder an
# app or daemon is running from: a running daemon keeps its old files, and the next app launch
# reuses it as long as the version matches.
install_build() {
  [[ -x "$RELEASE_DIR/Paseo" ]] || die "No build at $RELEASE_DIR. Run without --install-only first."
  local target
  target="$BUILDS_DIR/$(date +%Y%m%d-%H%M%S)-$(git rev-parse --short HEAD)"
  step "Installing into $target"
  mkdir -p "$BUILDS_DIR"
  cp -a "$RELEASE_DIR" "$target"
  # A full build leaves package-type=rpm in linux-unpacked (the last package electron-builder
  # made), and the auto-updater would pkexec zypper to replace this build with upstream's RPM on
  # quit. Without the file it falls back to the AppImage updater, which stays off outside an
  # AppImage. The script's own dir-only build writes no package-type; this covers a full build.
  rm -f "$target/resources/package-type"

  local launcher
  for launcher in $LAUNCHERS; do
    [[ -f "$launcher" ]] || continue
    cp "$launcher" "$launcher.bak"
    # Replace the quoted path to the Paseo binary on Exec lines only.
    sed -E -i "/^Exec=/ s#\"[^\"]*/Paseo\"#\"$target/Paseo\"#" "$launcher"
    echo "  $launcher -> $(grep -o '"[^"]*/Paseo"' "$launcher" | head -1)"
  done
  command -v update-desktop-database >/dev/null &&
    update-desktop-database "$HOME/.local/share/applications" 2>/dev/null || true

  step "Removing old builds that nothing runs from"
  local old
  while IFS= read -r old; do
    [[ -n "$old" && "$old" != "$target" ]] || continue
    if pgrep -f "$old/" >/dev/null; then
      echo "  keeping $old (in use)"
    else
      rm -rf "$old" && echo "  removed $old"
    fi
  done < <(ls -1dt "$BUILDS_DIR"/*/ 2>/dev/null | sed 's#/$##' | tail -n +3)

  echo
  echo "Installed. Close and reopen the Paseo window(s) to use it. Launchers were backed up as"
  echo "<file>.desktop.bak; restore one to roll back."
  if [[ -d "$HOME/Applications/Paseo" ]] && ! pgrep -f "$HOME/Applications/Paseo/" >/dev/null; then
    echo "The original ~/Applications/Paseo is no longer used; you can delete it."
  fi
}

if $INSTALL_ONLY; then
  install_build
  exit 0
fi

# ---------------------------------------------------------------------------
# 1. Merge upstream
# ---------------------------------------------------------------------------
# A merge resolves each conflicting file once, against the sum of the customizations. Rebasing
# replayed ~200 customization commits one by one and stopped on the same files over and over.
if $CONTINUE; then
  [[ -f "$STATE_FILE" ]] || die "No interrupted update to continue."
  # shellcheck disable=SC1090
  source "$STATE_FILE"
  if merge_in_progress; then
    [[ -z "$(git diff --name-only --diff-filter=U)" ]] || {
      conflict_help
      exit 1
    }
    step "Committing the merge"
    git commit -q --no-verify --no-edit
  fi
else
  rebase_in_progress && die "A rebase is in progress (from an older version of this script). Finish it or run: git rebase --abort"
  merge_in_progress && die "A merge is already in progress. Resolve it and run with --continue, or run: git merge --abort"
  current="$(git branch --show-current)"
  [[ "$current" == "$BRANCH" ]] || die "Check out the '$BRANCH' branch first (currently on '${current:-detached HEAD}')."

  # npm rewrites optional-dependency metadata in the lockfile on install; that diff is noise.
  if [[ -n "$(git status --porcelain --untracked-files=no -- package-lock.json)" ]]; then
    warn "Discarding local npm noise in package-lock.json"
    git checkout -- package-lock.json
  fi
  if [[ -n "$(git status --porcelain)" ]]; then
    git status --short >&2
    die "Working tree has uncommitted changes. Commit them to '$BRANCH' (see custom/README.md) or stash them first."
  fi

  backup="custom-backup/$(date +%Y%m%d-%H%M%S)"
  step "Saving current state as tag $backup"
  git tag "$backup"

  step "Fetching upstream"
  git fetch origin --tags --prune
  git rev-parse --verify --quiet "$REF^{commit}" >/dev/null || die "Unknown ref: $REF"

  old_base="$(git merge-base HEAD "$REF")"
  printf 'backup=%s\nold_base=%s\nref=%s\n' "$backup" "$old_base" "$REF" > "$STATE_FILE"

  step "Merging $REF ($(git rev-parse --short "$REF")) into $BRANCH"
  # rerere remembers how you resolved a conflict and re-applies it on the next update.
  git config rerere.enabled true
  git config rerere.autoUpdate true
  if ! git merge --no-ff --no-verify -m "custom: merge upstream $REF" "$REF"; then
    conflict_help
    exit 1
  fi
fi

# shellcheck disable=SC1090
source "$STATE_FILE"
new_base="$(git rev-parse "$ref^{commit}")"

# ---------------------------------------------------------------------------
# 2. Record the update
# ---------------------------------------------------------------------------
if [[ "$old_base" != "$new_base" ]]; then
  step "Recording update in custom/UPDATE-LOG.md"
  [[ -f "$LOG_FILE" ]] ||
    printf '# Update log\n\nWritten by update-paseo-source-and-apply-customization.sh. Newest last.\n' >"$LOG_FILE"
  {
    printf '\n## %s\n\n' "$(date '+%Y-%m-%d %H:%M')"
    printf -- '- Upstream: `%s` → `%s` (%s, %s)\n' \
      "$(git rev-parse --short "$old_base")" "$(git rev-parse --short "$new_base")" \
      "$ref" "$(git describe --tags --abbrev=0 "$new_base" 2>/dev/null || echo 'no tag')"
    printf -- '- Upstream commits pulled: %s\n' "$(git rev-list --count "$old_base..$new_base")"
    printf -- '- Backup tag: `%s`\n' "$backup"
    printf -- '- Customization commits on top: %s\n' \
      "$(git rev-list --count --no-merges "$new_base..HEAD" -- . ':!custom/UPDATE-LOG.md')"
  } >> "$LOG_FILE"
  git add "$LOG_FILE"
  git commit -q --no-verify -m "custom: record update to $(git rev-parse --short "$new_base")"
else
  step "Already on $ref; nothing new upstream"
fi
rm -f "$STATE_FILE"

# Back up the branch to your fork. A merge only adds commits; the lease still guards against
# overwriting a fork state this checkout hasn't seen (older updates rebased and force-pushed).
if git remote get-url "$BACKUP_REMOTE" >/dev/null 2>&1; then
  step "Backing up $BRANCH to $BACKUP_REMOTE"
  git push --force-with-lease "$BACKUP_REMOTE" "$BRANCH" ||
    warn "Push to $BACKUP_REMOTE failed; run: git push --force-with-lease $BACKUP_REMOTE $BRANCH"
else
  warn "No '$BACKUP_REMOTE' remote; customizations exist only on this machine. See custom/README.md."
fi

if ! $BUILD; then
  step "Done (build skipped)"
  exit 0
fi

# ---------------------------------------------------------------------------
# 3. Install, verify, build
# ---------------------------------------------------------------------------
step "Installing dependencies"
npm install
git checkout -- package-lock.json 2>/dev/null || true

if $VERIFY; then
  step "Typechecking"
  # The app and CLI read @getpaseo/client from dist (cli-dictation adds an export there).
  npm run build:client
  npm run typecheck
  step "Running customization tests"
  # Opus 5.6 and Sonnet 5.6 in the Claude model list.
  (cd packages/server && npx vitest run src/server/agent/providers/claude/models.test.ts --bail=1)
  (cd custom/plugins/power-workboard && npx vitest run tests/recurring-tasks.test.ts --bail=1)
  (cd custom/plugins/power-workboard && npx vitest run tests/package-gate-cleanup.test.ts --bail=1)
  (cd packages/app && npx vitest run src/command-center/agent-control-contributions.test.ts src/composer/agent-controls/mode.test.ts --bail=1)
  (cd packages/app && npx vitest run src/hooks/use-settings/storage.test.ts --bail=1)
  # CUSTOM(background-chat): the hold starts when hidden and ends on idle, max, chat gone or setting off.
  (cd packages/app && npx vitest run src/background-chat/controller.test.ts --bail=1)
  (cd packages/app && npx vitest run src/command-center/tabs.test.ts --bail=1)
  (cd packages/app && npx vitest run src/components/ui/control-geometry.test.ts --bail=1)
  (cd packages/app && npx vitest run src/model-picker/project.test.ts src/model-picker/draft-project-handoff.test.ts src/composer/draft/create-flow.test.ts --bail=1)
  (cd packages/app && npx vitest run src/styles/theme.test.ts --bail=1)
  npm run test:e2e:renderer --workspace=@getpaseo/desktop -- e2e/task-navigation.spec.ts --grep 'Desk header actions hide' --workers=1
  (cd packages/app && npx vitest run src/composer/input/state.test.ts --bail=1)
  # Dictation writes live text to the composer and replays a stream that died while recording.
  (cd packages/app && npx vitest run src/dictation/dictation-stream-sender.test.ts --bail=1)
  # Ruby syntax highlighting.
  (cd packages/highlight && npx vitest run src/__tests__/parsers.test.ts src/__tests__/highlighter.test.ts --bail=1)
  (cd packages/desktop && npx vitest run src/features/opener.test.ts --bail=1)
  (cd packages/app && npx vitest run src/keyboard/shortcut-help-search.test.ts src/keyboard/shortcut-override-store.test.ts --bail=1)
  npm run test:e2e:renderer --workspace=@getpaseo/desktop -- e2e/keyboard-shortcut-unassign.spec.ts --grep 'sidebar shortcut settings|shortcut settings search|additional shortcuts' --workers=1
  (cd packages/app && npx vitest run src/voice/sidebar/session.test.ts src/voice/voice-runtime.test.ts src/voice/use-voice-hold-key.test.ts --bail=1)
  (cd packages/app && npx vitest run src/content-width-boost/store.test.ts --bail=1)
  # Plugin sync: installs custom/plugins.json on each daemon home.
  node --test custom/scripts/sync-plugins.test.mjs
  # The chat's scroll arrows fade after 3 s without scrolling; scrolling up shows a top arrow.
  (cd packages/app && npx vitest run src/agent-stream/scroll-arrows.test.ts --bail=1)
  # ZeroSub accounts show in Usage and each gets its own sidebar line.
  npx vitest run plugins/claude-usage-source/server/stores.test.ts plugins/codex-usage-source/server/stores.test.ts --bail=1
  (cd packages/app && npx vitest run src/usage/pinned.test.ts --bail=1)
  # A new agent picks its ZeroSub account before the first message.
  npx vitest run custom/plugins/zerosub/shared/draft.test.ts --bail=1
  # Subagent rows start with "Claude subagent" or "Paseo subagent".
  (cd packages/app && npx vitest run src/subagents/track-presentation.test.ts src/task-navigation/provider-subagent-rows.test.ts --bail=1)
  # A subagent row opens its tab in the current Desk, or in the workspace panes without Desks.
  (cd packages/app && npx vitest run src/subagents/open-tab.test.ts src/subagents/track.browser.test.tsx --bail=1)
  (cd packages/app && npx vitest run src/keyboard/voice-escape.test.ts src/composer/submission/writer.test.ts --bail=1)
  (cd packages/server && npx vitest run src/server/agent/providers/codex-app-server-agent.test.ts --bail=1)
  (cd packages/app && npx vitest run src/composer/project-icon-model.test.ts --bail=1)
  (cd packages/app && npx vitest run src/composer/empty-shortcuts.test.ts --bail=1)
  (cd packages/app && npx vitest run src/composer/empty-voice-trigger.test.ts --bail=1)
  # Bruno's Customizations > Save and Load: the configuration file.
  (cd packages/app && npx vitest run src/bruno-config/config-file.test.ts --bail=1)
  # Ctrl+Tab walks the visited tabs.
  (cd packages/app && npx vitest run src/hooks/use-settings/storage.test.ts src/plugins/buttons/model.test.ts --bail=1)
  (cd packages/app && npx vitest run src/workspace-tabs/recent-tabs-model.test.ts src/keyboard/route-shortcut.test.ts --bail=1)
  (cd packages/app && npx vitest run src/desktop/browser/resident-webviews.browser.test.ts --bail=1)
  (cd packages/app && npx vitest run src/client-slash-commands/clear-keeps-agent.test.ts src/client-slash-commands/index.test.ts --bail=1)
  (cd packages/app && npx vitest run src/git-sync/model.test.ts --bail=1)
  # A New Agent tab's flame and critic carry over to the session it creates.
  (cd packages/app && npx vitest run src/composer/draft/composer-extras.test.ts --bail=1)
  # Settings sidebar filter and reopening the last Settings page.
  (cd packages/app && npx vitest run src/screens/settings/settings-search.test.ts src/navigation/settings-presentation/model.test.ts --bail=1)
  # A steered message shows pending until Claude starts it, with an X to cancel.
  (cd packages/app && npx vitest run src/agent-stream/steer-pending.test.ts --bail=1)
  (cd packages/server && npx vitest run src/server/agent/providers/claude/agent.steer-pending.test.ts --bail=1)
  (cd packages/server && npx vitest run src/server/agent/agent-manager.test.ts -t "pending steers" --bail=1)
  (cd packages/protocol && npx vitest run src/messages.test.ts -t "cancel steer" --bail=1)
  # A message's second thinking block shows once in the timeline, not twice.
  (cd packages/server && npx vitest run src/server/agent/providers/claude/agent.redesign.test.ts -t "thinking block once" --bail=1)
  # Delegation: CLAUDE.md / AGENTS.md trimming for Paseo-created subagents.
  (cd packages/server && npx vitest run src/server/agent/providers/claude/claude-md-excludes.test.ts src/server/agent/providers/claude/claude-agents-env.test.ts src/server/agent/providers/codex-agents-md.test.ts --bail=1)
  # Delegation: instructions for Paseo subagents folded into the launch config's appended prompt.
  (cd packages/server && npx vitest run src/server/agent/subagent-append-prompt.test.ts --bail=1)
  # An agent's tab keeps working while a subagent runs.
  (cd packages/app && npx vitest run src/subagents/running.test.ts --bail=1)
  # A single-select question answers on the option click (or Enter), without Submit.
  (cd packages/app && npx vitest run src/components/question-form-card-core.test.ts src/components/question-form-card.browser.test.tsx --bail=1)
  # Background tools chip (shells and monitors left running) and the working tab.
  (cd packages/app && npx vitest run src/background-tools/presentation.test.ts --bail=1)
  # Search palette: "Expand search into archived".
  (cd packages/app && npx vitest run src/command-center/expand-archived.test.ts --bail=1)
  (cd packages/server && npx vitest run src/server/agent/providers/claude/agent.background-subagent.test.ts --bail=1)
  (cd packages/server && npx vitest run src/server/agent/providers/claude/agent.background-stop.test.ts --bail=1)
  # A tool row keeps its loading shimmer while the background shell it started runs.
  (cd packages/app && npx vitest run src/tool-calls/presentation.test.ts -t "resolveToolCallActivity" --bail=1)
  (cd packages/protocol && npx vitest run src/messages.test.ts -t "background task stop" --bail=1)
  # The Tasks sidebar lists provider subagents under their agent.
  (cd packages/app && npx vitest run src/task-navigation/provider-subagent-rows.test.ts --bail=1)
  # Token ledger fork: MLflow trace links, turn jumps, Claude cache writes.
  (cd custom/plugins/token-ledger && { [ -d node_modules ] || npm ci --no-audit --no-fund; } && npx tsc --noEmit && npm test)
  # turn-footer-wrap: "Worked for" stays on one line; the usage row wraps in the room left.
  (cd packages/app && npx vitest run src/agent-stream/turn-footer.browser.test.tsx --bail=1)
  # Chat Polish fork: a command that only exited nonzero is not counted as failed (command-outcome).
  (cd custom/plugins/paseo-chat-polish && { [ -d node_modules ] || npm ci --no-audit --no-fund; } && npx tsc --noEmit && npm test)
  (cd packages/app && npx vitest run src/turn-jump/model.test.ts src/plugins/host-navigation.test.ts --bail=1)
  (cd packages/server && npx vitest run src/server/agent/agent-projections.test.ts --bail=1)
  # agent-profiles: Claude providerOptions plugins, skills and autoMemoryDirectory.
  (cd packages/server && npx vitest run src/server/agent/provider-options.test.ts --bail=1)
  npx vitest run custom/plugins/shell-command custom/plugins/workspace-tasks custom/plugins/beautiful-chat custom/plugins/tldr custom/plugins/btw custom/plugins/critic custom/plugins/jev-router custom/plugins/delegation custom/plugins/later custom/plugins/assistant-manager --bail=1
  # App tests run with the app's setup: expo modules in their import graph need __DEV__.
  (cd packages/app && npx vitest run src/critic/model.test.ts src/critic/form-model.test.ts src/jev-router/model.test.ts src/jev-router/cycle.test.ts src/jev-router/form-model.test.ts src/jev-router/new-draft-default.test.ts src/jev-router/flash-signal.test.ts src/jev-router/skip-next.test.ts src/jev-router/triple-esc.test.ts src/jev-router/replace-agent-tab.test.ts src/delegation/form-model.test.ts src/delegation/report-model.test.ts src/plugins/client-slash-commands/model.test.ts src/plugins/buttons/model.test.ts src/shell-command-composer/model.test.ts src/file-explorer/folder-links.test.ts src/pi-models/document.test.ts --bail=1)
  (cd packages/server && npx vitest run src/server/agent-status-summary.test.ts src/server/lean-claude.test.ts --bail=1)
  (cd packages/server && npx vitest run src/server/worktree-merge-status.test.ts --bail=1)
  # The status summary survives daemon restarts; New Agent tab names; pinned tabs.
  (cd packages/server && npx vitest run src/server/agent/agent-storage.test.ts -t "keeps the status summary|persists context usage" --bail=1)
  (cd packages/app && npx vitest run src/panels/agent-panel-descriptor.test.tsx src/tab-pins/model.test.ts --bail=1)
  (cd packages/app && npx vitest run src/draft-worktree/model.test.ts src/composer/worktree-pill-model.test.ts src/composer/commit-wip-pill-model.test.ts --bail=1)
  (cd packages/app && npx vitest run src/projects/remove-project-section.test.tsx --bail=1)
  (cd packages/server && npx vitest run src/server/paseo-worktree-service.test.ts -t "keeps a branch name the caller typed|worktrees folder beside the project" src/utils/project-worktrees-root.test.ts --bail=1)
  (cd packages/server && npx vitest run src/server/plugins/custom-shell-command-plugin.e2e.test.ts src/server/plugins/custom-workspace-tasks-plugin.e2e.test.ts src/server/plugins/custom-warp-plugin.e2e.test.ts src/server/plugins/custom-btw-plugin.e2e.test.ts src/server/plugins/custom-critic-plugin.e2e.test.ts src/server/plugins/custom-jev-router-plugin.e2e.test.ts src/server/plugins/custom-delegation-plugin.e2e.test.ts src/server/plugins/custom-pi-models-plugin.e2e.test.ts --bail=1)
  (cd packages/server && npx vitest run src/server/creation/creation.e2e.test.ts --bail=1)
  # btw: images reach the side question (fork route), the composer's effort picks the route,
  # and /btw takes the composer's pasted images.
  (cd packages/server && npx vitest run src/server/agent/providers/claude/agent.side-question.test.ts --bail=1)
  (cd packages/client && npx vitest run src/daemon-client.test.ts -t "side questions negotiate" --bail=1)
  (cd packages/app && npx vitest run src/plugins/client-slash-commands/model.test.ts src/plugins/client-slash-commands/pasted-images.test.ts --bail=1)
  # Worktree setup hardlinks the main checkout's node_modules when the lockfiles match.
  bash custom/scripts/worktree-deps.test.sh
  # Restart resume: snapshot running agents and continue them after the daemon is back.
  bash custom/scripts/restart-resume.test.sh
  (cd custom/plugins/power-workboard && { [ -d node_modules ] || npm ci --no-audit --no-fund; } && npx tsc --noEmit && npx vitest run --bail=1)
  # Automatic agents get full permission: one resolution per provider, OpenCode auto_accept,
  # the daemon's central approval and the board's Needs you fallback.
  (cd packages/server && npx vitest run src/server/agent/unattended-mode.test.ts src/server/agent/providers/opencode-agent.full-access.test.ts --bail=1)
  (cd packages/server && npx vitest run src/server/agent/create-agent/create.test.ts -t "unattended" --bail=1)
  (cd packages/server && npx vitest run src/server/agent/agent-manager.test.ts -t "unattended|never auto-approves a question|chooser-shaped" --bail=1)
  (cd packages/server && npx vitest run src/server/agent/provider-snapshot-manager.test.ts --bail=1)
  (cd packages/server && npx vitest run src/server/agent/mcp-server.test.ts -t "unattended" --bail=1)
  (cd packages/server && npx vitest run src/server/agent/providers/acp-agent.test.ts -t "chooser" --bail=1)
  # Telus sync: allowlists, credential/exclusion lists, backup, rollback and backup retention.
  (cd custom/plugins/telus-sync && { [ -d node_modules ] || npm ci --no-audit --no-fund; } && npx tsc --noEmit && npx vitest run --bail=1)
  # Timeline transformers get the chat's agent; a row that replaced a reply keeps the copy button.
  (cd packages/app && npx vitest run src/plugins/timeline/model.test.ts src/plugins/timeline/projection.test.ts src/agent-stream/render-strategy.test.ts src/agent-stream/layout.test.ts src/agent-stream/turn-boundary.test.ts src/agent-stream/spacing.test.ts --bail=1)
  # Backgrounds plugin (vendored from upstream) with the local image picker.
  (cd custom/plugins/paseo-background && { [ -d node_modules ] || npm ci --no-audit --no-fund --ignore-scripts; } && npx tsc --noEmit && npm test)
  (cd packages/app && npx vitest run src/workspace-tabs/bottom-panel.test.ts --bail=1)
  # Dictation tuning settings.
  (cd packages/server && npx vitest run src/server/speech/dictation-tuning.test.ts src/server/dictation/dictation-stream-manager.test.ts --bail=1)
  (cd packages/app && npx vitest run src/screens/settings/voice/dictation-tuning-model.test.ts --bail=1)
  (cd packages/server && npx vitest run src/server/speech/voice-turn-silence.test.ts src/server/speech/providers/local/sherpa/silero-vad-session.test.ts --bail=1)
  (cd packages/app && npx vitest run src/screens/settings/voice/voice-turn-silence-model.test.ts --bail=1)
  # Claude speech-to-text provider.
  (cd packages/server && npx vitest run src/server/speech/providers/claude src/server/daemon-config-store.test.ts --bail=1)
  (cd packages/app && npx vitest run src/screens/settings/voice/claude-stt-model.test.ts src/screens/settings/voice/claude-tts-model.test.ts --bail=1)
  # (the server line above already runs providers/claude, which includes tts.test.ts)
  # Dictation waits for the microphone to deliver audio.
  (cd packages/app && npx vitest run src/hooks/dictation-mic-live.test.ts --bail=1)
  (cd packages/app && npx vitest run src/agent-stream/chat-images/model.test.ts src/agent-stream/chat-links/model.test.ts src/desk-docs/model.test.ts src/desk-docs/store.test.ts src/desk-docs/launch.test.ts --bail=1)
  (cd packages/app && npx vitest run src/hooks/use-settings/storage.test.ts -t "chat link list" --bail=1)
  (cd packages/app && npx vitest run --project browser src/components/ui/hover-card.browser.test.tsx --bail=1)
  (cd packages/app && npx vitest run src/file-panels/html-preview-assets.test.ts src/file-panels/html-preview-navigation.test.ts src/file-panels/html-preview-url.test.ts --bail=1)
  (cd packages/desktop && npx vitest run src/features/html-preview-protocol.test.ts --bail=1)
  (cd packages/app && npx vitest run src/model-picker/model.test.ts src/model-picker/project.test.ts src/model-picker/focus-routing.test.tsx src/composer/focused-composer.test.ts src/keyboard/keyboard-shortcuts.test.ts src/keyboard/route-shortcut.test.ts src/keyboard/internal/sources/electron-browser.test.ts --bail=1)
  (cd packages/app && npx vitest run src/screens/workspace/workspace-tab-menu.test.ts src/screens/workspace/tab-file-path.test.ts --bail=1)
  (cd packages/app && npx vitest run src/components/sidebar/done-task-archive.test.ts --bail=1)
  (cd packages/app && npx vitest run src/active-workspace-cycle/model.test.ts --bail=1)
  (cd packages/app && npx vitest run src/sidebar-workspace-limit/model.test.ts --bail=1)
  (cd packages/app && npx vitest run src/header-shortcuts/fit.test.ts --bail=1)
  (cd packages/server && npx vitest run src/server/session.create-agent-title.test.ts --bail=1)
  # Switching a Claude agent's model does not relaunch Claude Code.
  (cd packages/server && npx vitest run src/server/agent/providers/claude/agent.test.ts -t "switches the model" --bail=1)
  # Hovering an image thumbnail shows it magnified.
  (cd packages/app && npx vitest run src/attachments/attachment-thumbnail-zoom-size.test.ts --bail=1)
  # Chat file links resolve against the session's files and get a hover card of actions.
  (cd packages/app && npx vitest run src/assistant-file-links/session-paths.test.ts src/assistant-file-links/hover-actions-model.test.ts src/assistant-file-links/use-file-link.test.tsx src/components/shell-output-files.test.ts --bail=1)
  # Ctrl+Tab stays in a page in the bottom panel.
  (cd packages/app && npx vitest run src/workspace-tabs/bottom-panel-browser.test.ts --bail=1)
  # A new bottom panel opens Warp.
  (cd packages/app && npx vitest run src/workspace-tabs/bottom-panel-default.test.ts --bail=1)
  # Ctrl+J crosses ahead of the page in browser tabs.
  (cd packages/app && npx vitest run src/keyboard/internal/sources/electron-browser.test.ts --bail=1)
  (cd packages/desktop && npx vitest run src/features/browser-keyboard/policy.test.ts --bail=1)
  # Warp tabs without the browser toolbar.
  (cd packages/app && npx vitest run src/desktop/browser/store/state.test.ts src/plugins/host-navigation.test.ts --bail=1)
  (cd packages/desktop && npx vitest run src/features/browser-keyboard/index.test.ts --bail=1)
  # Tasks/Desks persistence, cross-project references, workspace fallback, closing tabs of
  # terminals that are gone, and opening every task in its own tab while preview tabs are off.
  (cd packages/app && npx vitest run src/task-navigation/model.test.ts src/task-navigation/store.test.ts src/workspace-tabs/open-supporting-view.test.ts --bail=1)
  # Desk chips for plugin surfaces and the Project Manager settings page.
  (cd packages/app && npx vitest run src/task-navigation/desk-workboard.test.ts src/task-navigation/desk-workboard-navigation.test.ts src/screens/settings/bruno-customizations/projects-assistant-model.test.ts --bail=1)
  # Ctrl+Z reopens the Desk tab you just closed.
  (cd packages/app && npx vitest run src/task-navigation/reopen-closed-tab.test.ts --bail=1)
  # A Desk tab closes when its agent gets archived while the app watches.
  (cd packages/app && npx vitest run src/task-navigation/desk-archive-close.test.ts src/task-navigation/idle-open-tab-labels.test.ts src/task-navigation/agent-successor.test.ts --bail=1)
  (cd packages/app && npx vitest run src/assistant-sidebar/model.test.ts src/assistant-sidebar/desk.test.ts src/assistant-sidebar/mirror.test.ts src/assistant-sidebar/sweep.test.ts src/assistant-sidebar/launch.test.ts src/assistant-sidebar/open.test.ts src/assistant-sidebar/panel.test.tsx src/assistant-sidebar/use-assistant-tab-sweep.test.ts src/assistant-sidebar/use-assistant-tab-follow.test.ts src/assistant-sidebar/session-agent-maps.test.ts src/assistant-sidebar/draft-carry.test.ts src/utils/navigate-to-agent/index.test.ts src/client-slash-commands/execute.test.ts src/workspace-tabs/agent-visibility.test.ts src/plugins/host-navigation.test.ts src/workspace-tabs/launcher/internal/catalog.test.ts --bail=1)
  # Shift+Tab in Tasks mode steps through the Workboard chip, the Desks and the Project Manager.
  (cd packages/app && npx vitest run src/task-navigation/header-cycle.test.ts --bail=1)
  # Right sidebar lock across views (explorer-lock); the Project Manager button is in open.test.ts.
  (cd packages/app && npx vitest run src/explorer-lock/model.test.ts src/explorer-lock/store.test.ts --bail=1)
  # Idle runtime cleanup period (host setting, applied live).
  (cd packages/server && npx vitest run src/server/agent/idle-runtime-cleanup/idle-runtime-cleanup.test.ts src/server/daemon-config-store.test.ts --bail=1)
  # Auto-archive of closed sessions (host setting).
  (cd packages/server && npx vitest run src/server/agent/auto-archive-closed/auto-archive-closed.test.ts --bail=1)
  # Auto-archive skips pinned sessions: the app reports pins as agent labels.
  (cd packages/server && npx vitest run src/server/agent/agent-manager.test.ts -t "pin label" --bail=1)
  (cd packages/app && npx vitest run src/task-navigation/pinned-task-labels.test.ts --bail=1)
  # Phone tab list of opened tasks (its browser check is in e2e/task-navigation.spec.ts).
  (cd packages/app && npx vitest run src/task-navigation/phone-open-tasks.test.ts --bail=1)
  (cd packages/app && npx vitest run src/agent-stream/stream-touch-detach.test.ts src/agent-stream/bottom-anchor-controller.test.ts --bail=1)
  # Search in files (Ctrl+Shift+F); its browser check is in e2e/task-navigation.spec.ts.
  (cd packages/server && npx vitest run src/utils/workspace-content-search.test.ts --bail=1)
  (cd packages/app && npx vitest run src/keyboard/route-shortcut.test.ts src/keyboard/keyboard-shortcuts.test.ts --bail=1)
  npm run test:e2e:renderer --workspace=@getpaseo/desktop -- e2e/task-navigation.spec.ts --workers=1
  (cd packages/app && npx vitest run src/screens/new-workspace/bottom-terminal.test.ts --bail=1)
  (cd packages/app && npx vitest run --project browser src/file-panels/html-preview-assets.browser.test.ts src/file-panels/html-preview-keys.browser.test.ts --bail=1)
  (cd packages/server && npx vitest run src/server/file-explorer/service.test.ts src/server/file-explorer/service.posix.test.ts --bail=1)
  (cd packages/server && npx vitest run src/server/speech/providers/local/local-speech-gpu.test.ts src/server/speech/providers/local/model-files.test.ts src/server/speech/speech-config-resolver.test.ts src/server/speech/speech-settings-service.test.ts src/server/daemon-config-store.test.ts src/server/voice-config.test.ts src/server/speech/providers/local/sherpa/silero-vad-session.test.ts src/server/speech/providers/local/sherpa/sherpa-parakeet-stt.test.ts src/server/session/voice/voice-session.test.ts src/server/session/voice/voice-turn-controller.test.ts --bail=1)
  (cd packages/app && npx vitest run src/screens/settings/voice src/voice src/i18n/resources.test.ts --bail=1)
  (cd packages/server && npx vitest run src/server/agent/tts-manager.test.ts src/server/agent/pcm-chunker.test.ts src/server/agent/mcp-server.test.ts --bail=1)
  # Claude TTS chunks play gapless on web/Electron.
  (cd packages/app && npx vitest run src/audio/pcm-schedule.test.ts --bail=1)
  (cd packages/app && npx vitest run src/chat-esc-focus/model.test.ts src/composer/esc-focus-target.test.tsx --bail=1)
  # Big idle Claude sessions get a keep-alive ping before their prompt cache expires.
  (cd packages/app && npx vitest run src/cache-warmup/model.test.ts --bail=1)
  (cd packages/server && npx vitest run src/server/agent/agent-manager.test.ts -t "keep-alive ping" --bail=1)
  # A turn that ends waiting on a build is not finished.
  (cd packages/server && npx vitest run src/server/agent/waiting-turn.test.ts --bail=1)
  (cd packages/server && npx vitest run src/server/agent/agent-manager.test.ts -t "a turn that ends waiting" --bail=1)
  # A critic reviews each answer before the user reads it; the daemon holds "finished" for it.
  (cd packages/server && npx vitest run src/server/agent/agent-manager.test.ts -t "the critic holds the finished notification" --bail=1)
  # Backspace in an empty composer removes the last attached image.
  (cd packages/app && npx vitest run src/composer/backspace-attachment.test.ts --bail=1)
  # History searches become tabs.
  (cd packages/app && npx vitest run src/workspace-tabs/identity.test.ts --bail=1)
  # A comment on response text lands in the composer.
  (cd packages/app && npx vitest run src/chat-comments/model.test.ts --bail=1)
  # Commit only the files checked in the Changes tree.
  (cd packages/app && npx vitest run src/git/commit-selection/model.test.ts --bail=1)
  (cd packages/server && npx vitest run src/utils/checkout-git.test.ts -t "commitChanges with paths" --bail=1)
  # Workspace diff stat counts uncommitted work only.
  (cd packages/server && npx vitest run src/utils/checkout-git.test.ts -t "shortstat|git status shows|repository without commits" src/utils/checkout-git-ref-derived.test.ts --bail=1)
  (cd packages/app && npx playwright test --project=browser e2e/browser/changes-commit-selection.spec.ts)
  # Changes file clicks reuse the open diff tab unless "Open in different tabs" is checked.
  (cd packages/app && npx vitest run src/git/diff-tabs/model.test.ts --bail=1)
  (cd packages/app && npx playwright test --project=browser e2e/browser/changes-diff-tab.spec.ts)
  # Changes opens on Uncommitted even on a clean checkout.
  (cd packages/app && npx vitest run src/git/working-diff-comparison/state.test.ts src/git/checkout-status-cache.test.ts --bail=1)
  (cd packages/app && npx playwright test --project=browser e2e/browser/changes-pane.spec.ts -g "Uncommitted for a clean checkout|keeps a manual comparison|empty Changes comparison")
  # Changes clicks open the diff in the main content, with the comparison menu.
  (cd packages/app && npx playwright test --project=browser e2e/browser/changes-pane.spec.ts -g "keeps review navigation and controls")
  (cd packages/app && npx vitest run src/chat-code-run/model.test.ts --bail=1)
  (cd packages/desktop && npx vitest run src/features/media-pause.test.ts --bail=1)
  (cd packages/server && npx vitest run src/server/history-content-index.test.ts src/server/agent-history-search.test.ts src/server/history-ai-search.test.ts --bail=1)
  # GitHub account per host (config dir precedence, daemon config readback).
  (cd packages/server && npx vitest run src/server/github-account.test.ts src/server/daemon-config-store.test.ts --bail=1)
  # History Archived sub-tab: request params per view, and the server's archivedOnly filter.
  (cd packages/app && npx vitest run src/hooks/use-agent-history.test.ts --bail=1)
  (cd packages/server && npx vitest run src/server/session.workspaces.test.ts -t "fetch_agent_history_request" --bail=1)
  (cd packages/protocol && npx vitest run src/search/history-query.test.ts --bail=1)
  (cd packages/cli && npx vitest run src/commands/speech/shared.test.ts --bail=1)
  # CUSTOM(assistant-quick): `paseo plugin rpc`
  (cd packages/cli && npx vitest run src/commands/plugin/index.test.ts src/cli-surface.test.ts --bail=1)
  # CUSTOM(status-bar): addStatusBarItem registration, item grouping and ordering.
  (cd packages/app && npx vitest run src/plugins/evaluate.test.ts src/plugins/status-bar/model.test.ts --bail=1)
  (cd packages/client && npx vitest run src/wake-dictation.test.ts --bail=1)
  # The + menu's Agent flyout (its browser check is in e2e/task-navigation.spec.ts).
  (cd packages/app && npx vitest run src/new-agent-projects/model.test.ts --bail=1)
  # The Explorer toggle sits in the top-right pane's tab row (its e2e check is in
  # e2e/task-navigation.spec.ts).
  (cd packages/app && npx vitest run src/components/split-container-top-right.test.ts --bail=1)
  # No "finished" notification while a Monitor or background subagent will wake the agent.
  (cd packages/server && npx vitest run src/server/agent/providers/claude/wake-tasks.test.ts --bail=1)
  (cd packages/server && npx vitest run src/server/agent/agent-manager.test.ts -t "waiting on a Monitor" --bail=1)
  # thread_started / usage_updated are not activity (no sidebar "now" on resume).
  (cd packages/server && npx vitest run src/server/agent/agent-manager.test.ts -t "do not bump updatedAt" --bail=1)
  # Reading an idle agent leaves no provider process running.
  (cd packages/server && npx vitest run src/server/agent/agent-loading.test.ts --bail=1)
  # One Claude process per session, and an exited Codex app-server does not block idle cleanup.
  (cd packages/server && npx vitest run src/server/agent/providers/claude/agent.test.ts -t "share one Claude process" --bail=1)
  (cd packages/server && npx vitest run src/server/agent/providers/codex-app-server-agent.test.ts -t "runtime safety" --bail=1)
  # The bottom panel's ⌄⌄ button is checked in e2e/task-navigation.spec.ts.
  # Compact, Newspaper and Cards reading modes.
  (cd packages/app && npx vitest run src/agent-stream/reading-modes/model.test.ts src/agent-stream/reading-modes/column-flow.test.ts --bail=1)
  # Desk tabs in free rows (dragging into the second row is checked in e2e/task-navigation.spec.ts).
  (cd packages/app && npx vitest run src/tab-lanes/model.test.ts --bail=1)
  # The Flexible tab movement desktop setting (flexible-tabs).
  (cd packages/desktop && npx vitest run src/settings/desktop-settings.test.ts --bail=1)
  # Skills/MCPs popover: what the agent's session file says is loaded (skills-loaded).
  (cd custom/plugins/skills && { [ -d node_modules ] || npm ci --no-audit --no-fund; } && npx tsc --noEmit && npm test)
  # Embed mode: one agent's conversation in an iframe, frame-ancestors and the embed ticket (agent-embed).
  (cd packages/server && npx vitest run src/server/embed-allowed-origins.test.ts src/server/embed-credential.test.ts src/server/web-ui.test.ts src/server/auth.test.ts src/server/config-web-ui.test.ts --bail=1)
  (cd packages/app && npx vitest run src/embed src/composer/voice-controls.test.ts src/utils/navigate-to-agent/embed-guard.test.ts --bail=1)
  # Backgrounds plugin settings as a tab in Settings > Appearance, its sidebar link hidden (appearance-plugin-tabs).
  (cd packages/app && npx vitest run src/plugins/relocated-settings.test.ts --bail=1)
  # Do Not Disturb: state file, notification gate, `paseo dnd`, toast gate and shortcut (do-not-disturb).
  (cd packages/protocol && npx vitest run src/do-not-disturb.test.ts --bail=1)
  (cd packages/desktop && npx vitest run src/features/do-not-disturb.test.ts --bail=1)
  (cd packages/cli && npx vitest run src/commands/dnd.test.ts --bail=1)
  (cd packages/app && npx vitest run src/do-not-disturb src/keyboard/route-shortcut.test.ts src/keyboard/keyboard-shortcuts.test.ts --bail=1)
  # Board agents: never a tab, no notification, no badge, and their own sidebar tabs (hidden-board-agents, sidebar-agent-tabs).
  (cd packages/protocol && npx vitest run src/board-agents.test.ts --bail=1)
  (cd packages/app && npx vitest run src/board-agents src/workspace-tabs/agent-visibility.test.ts src/task-navigation/use-archived-tasks.test.ts --bail=1)
  # Sidebar footer cleanup, Add project in Settings > Projects, Project Manager pill row.
  (cd packages/app && npx vitest run src/composer/project-manager-pills.test.ts src/components/add-project-landing.test.ts src/screens/projects-screen.test.tsx --bail=1)
  # Composer project picker: every project (also one added without a workspace), by name.
  (cd packages/app && npx vitest run src/composer/project-picker-order.test.ts --bail=1)
  (cd packages/server && npx vitest run src/server/websocket-server.notifications.test.ts --bail=1)
fi

step "Building the desktop app"
# Only the unpacked app: install_build copies linux-unpacked and nothing else. The packages
# electron-builder.yml also lists (AppImage, deb, rpm, tar.gz) cost minutes, and rpm fails
# outright on machines without rpmbuild (Ubuntu).
# Record the source the build comes from, so build-paseo-if-needed-and-kill-daemons.sh can tell
# whether the installed build is behind (custom/bin/paseo-build.sh).
build_source="$("$ROOT/custom/bin/paseo-build.sh" snapshot)"
npm run build:desktop -- --linux dir
[[ -x "$RELEASE_DIR/Paseo" ]] || die "Build finished but $RELEASE_DIR/Paseo is missing."
"$ROOT/custom/bin/paseo-build.sh" stamp "$RELEASE_DIR" "$build_source"

if $INSTALL; then
  install_build
else
  echo "Built: $RELEASE_DIR"
  echo "Install it with: custom/update-paseo-source-and-apply-customization.sh --install-only"
fi

# ---------------------------------------------------------------------------
# 4. Check plugin registration
# ---------------------------------------------------------------------------
step "Installing the fork's plugins on each daemon"
# custom/plugins.json lists them; the script skips plugins a home already has or the user removed.
for home in $HOMES; do
  [[ -f "$home/config.json" ]] || continue
  node custom/scripts/sync-plugins.mjs --home "$home" || warn "$home: syncing plugins failed."
done

# Backgrounds (paseo-background) is vendored here with a local image picker. Only homes that
# already have the plugin switch to this copy. "plugin remove" would delete the saved settings
# (plugin-settings/paseo-background), so the source is switched in config.json instead, which
# needs the daemon stopped (a running daemon rewrites config.json from memory).
background_dir="$ROOT/custom/plugins/paseo-background"
for home in $HOMES; do
  config="$home/config.json"
  [[ -f "$config" ]] || continue
  state="$(node -e '
    const c = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
    const p = c.plugins?.["paseo-background"];
    console.log(!p ? "absent" : p.source === "directory" && p.path === process.argv[2] ? "ok" : "other");
  ' "$config" "$background_dir")"
  case "$state" in
    ok) echo "  $home: paseo-background uses the custom copy" ;;
    absent) ;;
    other)
      if npx tsx packages/cli/src/index.js plugin ls --home "$home" >/dev/null 2>&1; then
        warn "$home: paseo-background still uses the upstream copy. Stop the daemon and run this script again to switch (see custom/CHANGES.md, paseo-background-local-image)."
      else
        node -e '
          const fs = require("fs");
          const c = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
          c.plugins["paseo-background"] = { ...c.plugins["paseo-background"], source: "directory", path: process.argv[2] };
          fs.writeFileSync(process.argv[1], JSON.stringify(c, null, 2) + "\n");
        ' "$config" "$background_dir" && echo "  $home: paseo-background switched to the custom copy; settings kept"
      fi
      ;;
  esac
done

# The CUDA libraries must match the sherpa-onnx-node version the app bundles.
cuda_dir="${PASEO_CUDA_ROOT:-$HOME/.local/share/paseo-cuda}/lib"
if [[ -f "$cuda_dir/SHERPA_VERSION" ]]; then
  bundled="$(node -p "require('$ROOT/node_modules/sherpa-onnx-linux-x64/package.json').version")"
  if [[ "$(cat "$cuda_dir/SHERPA_VERSION")" != "$bundled" ]]; then
    warn "Local speech GPU libraries are for sherpa-onnx $(cat "$cuda_dir/SHERPA_VERSION"); the app now bundles $bundled. Run custom/local-speech-gpu/setup.sh."
  fi
fi

step "Done"
