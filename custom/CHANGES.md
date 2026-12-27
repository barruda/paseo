# Customization history

One entry per customization, newest last. Each entry matches one `custom:` commit on the `custom`
branch. When an update conflicts, find the failing commit here. **Core files touched** lists what
can conflict with upstream. **Re-apply** says how to redo the change if the surrounding code moved.

Find every patched spot in core code with `rg "CUSTOM\("`.

---

## desktop-name: per-launcher dock identity on Linux

- **Added:** 2026-10-07 (based on upstream 0.11.0-beta.2, `b5b43edd6`)
- **Commit:** `custom: PASEO_DESKTOP_NAME for side-by-side Linux desktop installs`
- **Why:** Separate launchers (`paseo-personal.desktop`, `paseo-telus.desktop`) run separate
  daemons with their own `PASEO_HOME`. Without this, all windows group under one dock icon. On
  Wayland, the desktop name is the window's `app_id`.
- **What:** `PASEO_DESKTOP_NAME=<name>` sets `app.setDesktopName("<name>.desktop")` and the
  `--class` switch. Unset, it keeps upstream's `Paseo`.
- **Core files touched:** `packages/desktop/src/main.ts`, the Linux block that calls
  `app.setDesktopName`.
- **Re-apply:** Find `app.setDesktopName("Paseo.desktop")` and replace the hardcoded `Paseo` (in
  both the desktop name and the `class` switch) with the env-derived name.
- **Verify:** Launch from `~/.local/share/applications/paseo-telus.desktop` and check that the
  window gets its own dock entry.

## shell-command: run `!<command>` from the chat

- **Added:** 2026-10-07 (based on upstream 0.11.0-beta.2, `b5b43edd6`)
- **Commit:** `custom: run shell commands from the chat with !<command>`
- **Why:** To run a quick command (`git status`, `npm test`) from the phone or desktop chat without
  opening a terminal tab and without sending it to the agent.
- **What:** Type `!git status` (or `/sh git status`) in an agent's composer. The daemon runs it with
  `$SHELL -lc` in the agent's directory. The output streams into a chat card tagged **Terminal**,
  expanded by default, with exit code, duration, Copy, Stop, and Run again. The agent never receives
  the command or its output: it's a plugin timeline row, not a message.
  - Input: while the command runs, the card has an input line. Enter sends the line (an empty line
    sends Enter), and **^C** / **^D** send Ctrl-C and end of input. The output follows the tail.
  - On Linux the command runs in a pseudo-terminal through util-linux `script` (160x40), so
    prompts (`read`, `sudo`, y/n questions) work and typed input is echoed. Without `script`, it
    falls back to plain pipes: ^C sends SIGINT and ^D closes stdin.
  - Colors are off and pagers are `cat`. Full-screen programs (vim, htop) don't render; use a
    Terminal tab.
  - The card keeps the last 48 KiB of output (the plugin row limit is 64 KiB).
  - Commands are killed after 30 minutes, and when the plugin stops.
  - Cards live in daemon memory. A daemon restart drops them from the chat history.
- **Files:**
  - `custom/plugins/shell-command/`: the plugin (slash command `sh`, RPCs `run`, `stop` and
    `input`, timeline renderer; history and completion RPCs belong to
    [shell-command-composer](#shell-command-composer-history-and-tab-completion-for-command)). No
    conflict risk.
  - `packages/server/src/server/plugins/custom-shell-command-plugin.e2e.test.ts`: e2e test against a
    real daemon. New file; breaks only if upstream changes the test utilities.
- **Core files touched:** `packages/app/src/plugins/client-slash-commands/model.ts`, the `!` →
  `sh` routing in `resolvePluginClientSlashCommand`, plus a test in `model.test.ts`.
- **Re-apply:** Wherever the composer resolves a plugin slash command from the submitted text,
  treat text starting with `!` as the plugin command named `sh`, with the rest as `args`.
- **Where `!` works:** Only in apps built from this checkout (the desktop app). The official mobile
  app and app.paseo.sh don't have the `!` routing. They load plugin client code from the daemon, so
  `/sh <command>` and the cards should work there (not yet verified on mobile).
- **Setup:** One-time plugin install per daemon. See [README.md](README.md#one-time-setup-plugins).
- **Verify:** `npx vitest run custom/plugins/shell-command packages/app/src/plugins/client-slash-commands/model.test.ts`
  and `(cd packages/server && npx vitest run src/server/plugins/custom-shell-command-plugin.e2e.test.ts)`.
  The update script runs both.

## explorer-outside-workspace: open files outside the workspace

- **Added:** 2026-10-07 (based on upstream 0.11.0-beta.2, `b5b43edd6`)
- **Commit:** `custom: let the file explorer open files outside the workspace`
- **Why:** The Files sidebar refused symlinks that point out of the workspace (they were hidden
  from listings) and absolute paths elsewhere on the host, failing with "Access outside of
  workspace is not allowed".
- **What:** The daemon's file explorer no longer checks that a path stays inside the workspace.
  Symlinked files and folders that leave the workspace are listed and open normally, and absolute
  paths anywhere on the host can be listed, read, edited, renamed, and deleted. Paths outside the
  workspace come back absolute in responses instead of as `../..` paths. Deleting the workspace
  root itself is still refused.
  - Security: anyone who can reach the daemon (paired devices, the relay) can now read and write
    any file the daemon's user can, through the explorer.
- **Core files touched:** `packages/server/src/server/file-explorer/service.ts` (`resolveScopedPath`,
  `normalizeRelativePath`, the listing's skip filter), plus the outside-path tests in
  `service.test.ts` and `service.posix.test.ts`.
- **Re-apply:** In `resolveScopedPath`, drop both workspace containment checks (before and after
  `realpath`). In `listDirectoryEntries`, stop skipping entries that failed that check. In
  `normalizeRelativePath`, return the absolute target when it is outside the root. Flip the tests
  that expected "Access outside of workspace is not allowed" to expect the read to succeed.
- **Verify:** `(cd packages/server && npx vitest run src/server/file-explorer/service.test.ts src/server/file-explorer/service.posix.test.ts)`.
  The update script runs it. In the app, open a symlinked folder that points out of the workspace
  in the Files sidebar, and open a file link with an absolute path in another directory.

## explorer-folder-links: folder links in chat open in the Files sidebar

- **Added:** 2026-10-07 (based on upstream 0.11.0-beta.2, `b5b43edd6`)
- **Commit:** `custom: open folder links from chat in the Files sidebar`
- **Why:** Clicking a folder path in an agent message tried to open it as a file. Upstream only
  treats paths ending in `/` as folders, and then only opens the sidebar without showing the
  folder.
- **What:**
  - A link is a folder when it ends in `/`, or when it has no extension and the daemon can list it.
    Names with a dot (`notes.md`, `.bashrc`) open as files without a daemon round trip.
  - A folder inside the workspace: the sidebar opens, expands each parent, selects the folder, and
    scrolls to it.
  - A folder outside the workspace: the sidebar browses that folder instead, with a bar showing
    its path and a **Workspace** button to go back. Files opened from it use absolute paths. Needs
    [explorer-outside-workspace](#explorer-outside-workspace-open-files-outside-the-workspace).
  - The temporary root is in memory only; reloading the app returns to the workspace.
- **Files:** `packages/app/src/file-explorer/folder-links.ts` (store and path logic, tested in
  `folder-links.test.ts`) and `folder-links-pane.tsx` (hooks and the bar). New files; no conflict
  risk.
- **Core files touched:**
  - `packages/app/src/components/file-explorer-pane.tsx`: the exported `FileExplorerPane` became
    a wrapper that swaps in the temporary root; the original component is `FileExplorerTreePane`,
    which calls `useFolderLinkReveal` after `listRows`.
  - `packages/app/src/agent-stream/view.tsx`: `handleInlinePathPress` sends folders to
    `useFolderLinkStore` instead of `requestDirectoryListing`.
- **Re-apply:** In the explorer pane, wrap the exported component so it renders the tree with
  `workspaceId={null}` and `workspaceRoot={externalRoot}` when `useFolderLinkRoot` returns a root,
  converting callback paths to absolute; call `useFolderLinkReveal` with the tree's list rows and
  ref. In the chat's inline path handler, call `requestFolder(explorerStateKey, absolutePath)` and
  open the Files sidebar for folder links, probing extensionless paths with
  `client.listDirectory` first.
- **Verify:** `npx vitest run packages/app/src/file-explorer/folder-links.test.ts` (the update
  script runs it). In the app, ask an agent to print `` `/home/bruno/` `` and a workspace subfolder
  in backticks, then click each.

## workspace-tasks: a task list per workspace that agents work through

- **Added:** 2026-10-07 (based on upstream 0.11.0-beta.2, `b5b43edd6`)
- **Commit:** `custom: workspace task list with /next and auto-next`
- **Why:** To queue up work for a workspace and tell an agent "next task" instead of retyping
  prompts. Upstream's Tasks track only mirrors the agent's own todo list, and the Queue track is
  per agent, client-side, and lost on reload.
- **What:**
  - A **Task list** panel (Command Center: "Open task list", or `/tasks`; it can also sit in the
    Explorer sidebar). Add, edit (tap the text), reorder, check off, delete, clear done.
  - `/task <text>` in an agent's chat adds a task to that workspace.
  - `/next` marks the agent's in-progress task done and sends it the first pending task as a
    prompt. If the agent is busy, the task goes out when its turn ends.
  - `/autonext` toggles auto-next for that agent: each completed turn finishes the current task
    and sends the next. A failed or interrupted turn doesn't advance. It turns itself off when the
    list runs out. One auto-next agent per workspace.
  - Each command posts a one-line note in the chat. Notes live in daemon memory like the Terminal
    cards; the tasks don't.
  - Storage: `$PASEO_HOME/plugin-data/workspace-tasks/tasks.json`, keyed by workspace id. The
    plugin refuses to start from an empty list over a file it can't parse.
- **Files:** `custom/plugins/workspace-tasks/` (no conflict risk) and
  `packages/server/src/server/plugins/custom-workspace-tasks-plugin.e2e.test.ts` (breaks only if
  upstream changes the test utilities).
- **Core files touched:** none.
- **Re-apply:** Nothing to redo in core. If the plugin SDK changes, the plugin uses
  `addWorkspacePanel`, `addSlashCommand`, `addCommandCenterItem`, `addTimelineRenderer`,
  `server.on("agent.turn_ended")`, `paseo.agents.ref(id).send/refresh/timeline.append`.
- **Setup:** One-time plugin install per daemon. See [README.md](README.md#one-time-setup-plugins).
- **Verify:** `npx vitest run custom/plugins/workspace-tasks` and
  `(cd packages/server && npx vitest run src/server/plugins/custom-workspace-tasks-plugin.e2e.test.ts)`.
  The update script runs both. In the app, run `/task try it`, then `/next`.

## bottom-panel: Ctrl+J toggles a bottom panel

- **Added:** 2026-10-08 (based on upstream 0.11.0-beta.2, `b5b43edd6`)
- **Commit:** `custom: Ctrl+J toggles a bottom panel`
- **Why:** VS Code's panel toggle. Upstream has no bottom panel, only left and right sidebars and
  splits you create and close by hand.
- **What:**
  - `Ctrl+J` (`Cmd+J` on macOS) in a workspace. The first press splits a full-width pane under the
    whole workspace and opens a terminal in it. Later presses hide and show that pane. It also
    works while a terminal has focus, so the terminal can hide its own panel.
  - Hiding uses the layout's `hidden` pane flag, the same one the Explorer uses: tabs stay mounted
    and terminals keep running. The pane's id is the literal `bottom-panel`, so the layout's own
    persistence remembers it and no extra store is needed.
  - Closing the panel's last tab removes the pane; the next press creates a new one. Hiding is
    refused when the panel is the only ordinary pane left.
  - Desktop and wide web only. Compact layouts ignore the shortcut.
  - Rebindable in Settings → Keyboard shortcuts ("Toggle bottom panel", Layout section).
  - A **Toggle bottom panel** icon in the left sidebar footer, the last icon, right of Settings
    (see [sidebar-footer-cleanup](#sidebar-footer-cleanup-add-project-settings-pm-composer-pills-a-leaner-sidebar-footer-add-project-in-settings-and-a-leaner-project-manager-pill-row)).
    It dispatches the same keyboard action, so it does nothing outside a workspace.
- **Files:** `packages/app/src/workspace-tabs/bottom-panel.ts` (toggle logic) and
  `bottom-panel.test.ts`. New files; no conflict risk.
- **Core files touched** (each marked `CUSTOM(bottom-panel)`):
  - `packages/app/src/stores/workspace-layout-actions.ts`: `splitWorkspaceRootBottomInLayout`,
    added before `moveTabToPaneInLayout`.
  - `packages/app/src/keyboard/actions.ts`, `keyboard-action-dispatcher.ts`: the
    `workspace.bottom-panel.toggle` action id.
  - `packages/app/src/keyboard/route-shortcut.ts`: a `PASSTHROUGH_DISPATCH` entry.
  - `packages/app/src/keyboard/keyboard-shortcuts.ts`: two bindings before "Toggle both
    sidebars", and `toggle-bottom-panel` in `SHORTCUT_HELP_ROW_ORDER.layout`.
  - `packages/app/src/screens/workspace/workspace-screen.tsx`: `handleBottomPanelToggle` and its
    `useKeyboardActionHandler` registration after the sidebar one.
  - `packages/app/src/components/left-sidebar.tsx`: `BottomPanelToggleButton` (before
    `IconTooltipContent`) and its use in `SidebarFooter` after the Settings button.
- **Re-apply:** Copy `splitWorkspaceRootRightInLayout` as `splitWorkspaceRootBottomInLayout`
  with `direction: "vertical"` and a caller-supplied pane id. Add the action id to both
  `KeyboardActionId` unions and the dispatcher's `KeyboardActionDefinition`, route it as a
  workspace-scoped passthrough, and bind `Cmd+J`/`Ctrl+J` with `commandCenter: false` and no
  `terminal: false`. In the workspace screen, register a handler that calls `toggleBottomPanel`
  and, when it returns `created`, calls `createTerminal` with
  `{ kind: "replace", tabId: launcherTabId }`. For the footer icon, render a `FooterIconButton`
  with lucide's `PanelBottom` that calls
  `useKeyboardActionDispatcher().dispatch({ id: "workspace.bottom-panel.toggle", scope: "workspace" })`.
- **Verify:** `(cd packages/app && npx vitest run src/workspace-tabs/bottom-panel.test.ts)` (the update
  script runs it). In the app, press `Ctrl+J` three times: terminal appears, hides, comes back
  with the same terminal.

## html-preview-assets: HTML previews show the images next to them

- **Added:** 2026-10-08 (based on upstream 0.11.0-beta.2, `b5b43edd6`)
- **Commit:** `custom: HTML preview loads images from the file's folder`
- **Why:** Agents write image galleries as `index.html` plus `images/*.png`. Upstream's preview
  is a self-contained srcdoc frame whose CSP allows only `data:` and `blob:` images, so every
  relative `<img src>` came up broken.
- **What:**
  - On web and desktop, a bridge script injected after the CSP watches `<img src>` (static markup
    and script-set) and posts each relative URL to the parent. The parent reads the file through
    the daemon (`client.readFile`) and posts the bytes back; the bridge swaps in a `blob:` URL.
  - Only image files (`png jpg jpeg gif webp avif svg bmp ico`) in the HTML file's folder or below,
    up to 32 MB each. URLs with a scheme, root-relative paths, and paths that climb above the
    folder are refused before any read. The frame's sandbox and CSP are unchanged.
  - Not covered: CSS `url()`, `srcset`, `<video>`, images never attached to the document, and
    links to images (`<a href>`; popups stay blocked). Native keeps the self-contained preview.
- **Files:** `packages/app/src/file-panels/html-preview-assets.ts` (path rules, loader, bridge),
  `html-preview-assets.test.ts`, `html-preview-assets.browser.test.ts`. New files; no conflict
  risk. (Moved from `file-pane/` with upstream 0.14, which moved the preview to `file-panels/`.)
- **Core files touched** (each marked `CUSTOM(html-preview-assets)`):
  - `packages/app/src/file-panels/html-preview-csp.ts`: `withPreviewCsp` takes a second
    `headMarkup` argument inserted after the policy meta.
  - `packages/app/src/file-panels/html-preview.web.tsx`: iframe ref, injects the bridge, answers
    asset requests from its own frame. `html-preview.tsx` (native) accepts and ignores `loadAsset`.
  - `packages/app/src/file-panels/builtin.tsx`: `HtmlPreview` builds the loader from the host's
    `client` and `resolveFilePreviewReadTarget({ path: params.path, workspaceRoot })` and passes
    it to `FileHtmlPreview` as `loadAsset`.
  - `SECURITY.md`: the HTML preview section says which files the preview can read.
- **Re-apply:** Wherever the web preview builds its srcdoc, append `PREVIEW_ASSET_BRIDGE_SCRIPT`
  right after the CSP meta, listen for `message` events whose `source` is the frame's
  `contentWindow`, and answer `parsePreviewAssetRequest` hits with `respondToPreviewAssetRequest`
  using a loader from `createPreviewAssetLoader({ client, cwd, htmlPath })` for the previewed file.
  Since 0.14 that file is the built-in HTML panel's Preview (`HtmlPreview` in
  `file-panels/builtin.tsx`), which gets `params`, `workspaceId` and `host` as props.
- **Verify:** `(cd packages/app && npx vitest run src/file-panels/html-preview-assets.test.ts)` and
  `(cd packages/app && npx vitest run --project browser src/file-panels/html-preview-assets.browser.test.ts)`
  (needs `npx playwright install --only-shell chromium` once). The update script runs both. In the
  app, open `~/uprojects/DreamMMO/docs/art/guided-lighting-2026-10-08/gallery/index.html` and check
  that the comparison and cards show the captures.

## no-auto-update: installed builds never update themselves to upstream

- **Added:** 2026-10-08 (based on upstream 0.11.0-beta.2, `b5b43edd6`)
- **Commit:** `custom: keep the auto-updater off in installed builds`
- **Why:** Closing Paseo sometimes asked for the root password to run `zypper` on
  `Paseo-<upstream version>-x86_64.rpm`. The custom build reports an older version than upstream's
  latest release, so the updater downloaded the official package and tried to install it on quit.
  It picked the RPM path because electron-builder writes `resources/package-type` into
  `linux-unpacked` for each package it makes, and `rpm` comes last. Accepting would replace the
  custom build with upstream.
- **What:** The install step deletes `resources/package-type` from each new build folder.
  `electron-updater` then falls back to its AppImage updater, which is inactive when `APPIMAGE` is
  unset, so no check, download, or install happens.
  - The script builds only the unpacked app (`npm run build:desktop -- --linux dir`), which writes
    no `package-type` at all and skips the rpm step that fails on Ubuntu without `rpmbuild`. The
    delete still covers a full `npm run build:desktop`.
- **Files:** `custom/update-paseo-source-and-apply-customization.sh` (`install_build` and the
  build step). No core files touched.
- **Re-apply:** If upstream's updater stops reading `package-type`, disable updates another way in
  the installed copy, for example by deleting `resources/app-update.yml` (this logs an update error
  instead of staying silent).
- **Verify:** `ls ~/Applications/Paseo-builds/<newest>/resources/package-type` fails, and
  `~/.cache/@getpaseodesktop-updater/pending/` stays empty after the app has run a while.

## warp: Warp terminal tabs

- **Added:** 2026-10-08 (based on upstream 0.11.0-beta.2, `b5b43edd6`)
- **Commit:** `custom: Warp terminal tabs`
- **Why:** Warp's terminal UX (blocks, input editor) inside Paseo. Warp is a native GPU app that
  can't be embedded, but its open-source client also compiles to the web, and its `remote_tty`
  build feature drives a shell over a plain WebSocket. Paseo runs that build in a browser tab.
  The whole setup (architecture, shell, keyboard, building, debugging) is in
  [docs/custom-warp-web-embedded.md](../docs/custom-warp-web-embedded.md).
- **What:**
  - **Warp** in the "+" new-tab menu (and Command Center: "Open Warp") opens a Warp session in a
    workspace browser tab, in the workspace's folder. The Warp panel stays as a launcher with a
    "New Warp session" button. Browser tabs exist only in Electron; elsewhere the panel shows a
    link.
  - The Warp side lives outside this repo, in `~/projetos/warp-web-custom` (override with
    `PASEO_WARP_WEB_DIR`): a Warp checkout with a one-function patch
    (`app/src/terminal/remote_tty/event_loop.rs` reads the PTY URL from
    `window.PASEO_WARP_PTY_URL` instead of the hard-coded `ws://127.0.0.1:3030/create`), its web
    build, and `paseo-bridge/server.mjs`. The bridge serves the build and the `/create` PTY
    WebSocket with node-pty.
  - The plugin's server side starts the bridge with system `node` when the plugin loads (the
    plugin process runs on Electron's Node, which can't load the bridge's node-pty) and stops it
    with the plugin. Restored Warp tabs load the saved URL directly, so a bridge that started on
    first open left them blank after every reboot.
    It listens on 127.0.0.1 and requires a token; the port and token are kept in
    `$PASEO_HOME/plugin-data/warp/bridge.json` so restored Warp tabs keep working after a restart.
  - No Warp login: a patch (`app/src/root_view.rs`) makes `remote_tty` builds start straight in
    the terminal when nobody is signed in, the same loginless state as desktop's "Skip for now".
    Without it the web client tries to import the app.warp.dev session, fails on the local origin,
    and shows the login screen on every new tab. A second patch (`app/src/wasm_nux_dialog.rs`)
    hides the "Download Warp Desktop?" dialog in `remote_tty` builds. Don't use Warp's
    `skip_login` feature instead: it signs in a fake test user and fails every authenticated
    request on purpose.
  - Limits: zsh only (Warp's remote_tty bootstrap is zsh-only), no Warp account or Warp AI
    (app.warp.dev blocks the local origin with CORS).
- **Files:** `custom/plugins/warp/` and
  `packages/server/src/server/plugins/custom-warp-plugin.e2e.test.ts`.
- **Core files touched:** none.
- **Re-apply:** Nothing to redo in core. If the plugin SDK changes, the plugin uses
  `addWorkspacePanel`, `addCommandCenterItem`, `navigation.openBrowser`, and one RPC.
  To rebuild Warp after pulling it:
  `cd ~/projetos/warp-web-custom && CARGO_BUILD_JOBS=8 script/wasm/bundle --debug --channel oss --features remote_tty`
  (needs Rust from `rust-toolchain.toml`, the `wasm32-unknown-unknown` target, `wasm-bindgen-cli`
  at the version in `Cargo.lock`, and `wasm-split` on PATH). `--debug` builds the `dev-wasm`
  bundle in minutes; a release bundle under `release-wasm` wins over it once it has
  `wasm/warp_bg.wasm`, so delete a half-finished one. Re-apply the
  patches if upstream Warp moved the code; they're the commits on the `paseo` branch there.
- **Setup:** One-time plugin install per daemon. See [README.md](README.md#one-time-setup-plugins).
  Then `npm install` in `~/projetos/warp-web-custom/paseo-bridge`.
- **Verify:** `(cd packages/server && npx vitest run src/server/plugins/custom-warp-plugin.e2e.test.ts)`
  (skipped when the bridge isn't installed). The update script runs it. In the app, pick Warp from
  the "+" menu; a Warp prompt in the workspace folder appears with no login screen.

## chat-images: an image strip beside the chat

- **Added:** 2026-10-08 (based on upstream 0.11.0-beta.2, `b5b43edd6`)
- **Commit:** `custom: image strip beside the chat`
- **Why:** Agents that post screenshots and renders spread them across a long chat. Finding one
  meant scrolling back through the transcript.
- **What:**
  - A column of thumbnails on the right edge of the chat, one per image the agent put in a
    message (`![alt](path)`, the same images the chat renders), oldest at the top. It shows only
    when the chat has images.
  - Hover a thumbnail for a larger preview. Click it to scroll the chat to that image.
  - The thumbnails of the message you are reading are fully opaque, and the strip scrolls to keep
    them in view.
  - The strip sits in the gutter beside the transcript: 64 px thumbnails when the gutter fits them,
    40 px when it is narrower, hidden when even those don't fit (with the default 820 px content
    width that is a chat pane under about 900 px). Desktop and web only.
  - It lists the loaded part of the history. Older pages appear once you scroll up and load them.
  - Not covered: images a tool returned (the chat doesn't render those either), image paths
    written as plain text or `` `code` ``, and images you attached to your own messages.
- **Files:** `packages/app/src/agent-stream/chat-images/` (`model.ts` parses the images, `rail.web.tsx`
  is the strip, `rail.tsx` is the native no-op, `model.test.ts`). New files; no conflict risk.
- **Core files touched** (each marked `CUSTOM(chat-images)`):
  - `packages/app/src/agent-stream/view.tsx`: `chatImages` and `chatImagesReadingPosition` before
    `useImperativeHandle`, a publish in `handleReadingPositionChange`, and `<ChatImagesRail>` after
    `<ChatOutlineRail>`.
  - None in the renderer since upstream 0.14: chat Markdown is react-native-enriched-markdown,
    which draws each image as a plain `<img>` inside the Markdown stack (the view carrying
    `data-paseo-markdown-image-sources`). `CHAT_IMAGE_SELECTOR` in `model.ts` finds them there.
    Thumbnails load through upstream's `useMarkdownSource` (`components/markdown/images.ts`),
    sharing its cache with the transcript.
- **Re-apply:** In the agent stream view, collect images with
  `collectChatImages([...tail items, ...head items])`, keep a `createActivePromptPublisher()` fed
  with the timeline seq of the row at the top of the viewport (wherever the chat outline gets its
  reading position), and render `ChatImagesRail` next to the outline rail with the viewport ref,
  visible message ids, and the reveal function that also opens collapsed turns. Find the n-th
  rendered image of a message by querying the Markdown stack's `<img>`s inside the message's
  `data-message-id` rows; if the renderer stops drawing a plain `<img>`, tag its image instead.
- **Verify:** `(cd packages/app && npx vitest run src/agent-stream/chat-images/model.test.ts)` (the
  update script runs it). In the app, ask an agent to reply with a few `![x](path.png)` images,
  then hover and click the thumbnails on the right.

## model-picker: Ctrl+M picks the model and effort from the keyboard

- **Added:** 2026-10-08 (based on upstream 0.11.0-beta.2, `b5b43edd6`). Changed 2026-11-21:
  Ctrl+M and ←/→ act on the composer holding the caret.
- **Commit:** `custom: Shift+Tab model and effort picker`, then
  `custom: Ctrl+M and ←/→ act on the composer that holds the caret`
- **Why:** Changing model or effort meant reaching for the composer's dropdowns, or opening the
  command center and typing "model". The model dropdown also searches one provider at a time.
- **What:**
  - Ctrl+M (on every platform, since Cmd+M minimizes on macOS) in an agent's message input (or a
    new-agent draft) opens a centered picker shaped like the
    command center. A chip with the shortcut sits at the end of the composer controls (desktop
    layout), after the model, effort, and mode controls.
  - With an empty search, the list is: **Current** (the composer's model), **Favorites** (in the
    order you added them), then every model under its provider. Typing searches the models of every
    provider in one ranked list, favorites first.
  - **Ctrl+D** (⌘D on macOS) or the star on a row favorites or unfavorites the highlighted model.
    Favorites are stored in the app's local storage (`custom-model-picker-favorites`), so each
    install and each launcher profile keeps its own. A running agent's picker only shows favorites
    from its own provider.
  - ↑/↓ move through models, ←/→ pick the effort, Enter applies both and closes, Esc closes. Click
    works too.
  - The effort bar shows the highlighted model's levels: the live effort for the current model, the
    model's default for others. An effort picked with ←/→ carries to other models that offer it.
  - Switching model and effort together sets the model first, then the effort once the composer
    reports the new model (given up after 15 s).
  - A running agent lists only its own provider's models: upstream can't move a running agent to
    another provider. Drafts list every enabled provider.
  - Shift+Tab used to cycle the agent mode. It now cycles recently active workspaces
    ([active-workspace-cycle](#active-workspace-cycle-shifttab-cycles-recently-active-workspaces)),
    and mode cycling is unbound; assign it a key in Settings → Shortcuts ("Cycle agent mode") to
    get it back.
  - Clicking the composer's model chip (desktop layout) opens this picker instead of the model
    dropdown: `CombinedModelSelector` takes `onTriggerPress`, and `AgentControls` /
    `DraftAgentControls` pass an opener (`useModelPickerSource` returns one).
  - **The target is the composer with the caret** (2026-11-21). Several composers count as active
    at once: the focused pane's chat and the Project Manager tab in the right sidebar both get
    `isPaneFocused`, and so would any other `AgentConversationPanel` mounted in a panel. Each
    registered its Ctrl+M handler and the ←/→ cycling handlers
    ([task-shortcuts](#task-shortcuts-keyboard-navigation-and-draft-selection-in-tasks-mode),
    [jev-router-modes](#jev-router-modes-model-focused-or-effort-focused-and-a-locked--)) at the same
    priority, so the dispatcher ran the newest one, usually the central tab's, even with the
    caret in the sidebar. The focus check (`isFocusedComposerCaretAtEnd`) read the focused
    textarea, not the handler's own, so → at the end of the PM's text changed the central agent's
    effort. Now `composer/focused-composer.ts` names the composer that owns the keyboard (on web,
    the `data-composer-id` of the focused element's message input root; otherwise the composer
    whose input took focus last), and those handlers run only for it. Any composer built on
    `Composer` gets this without per-place code. With the picker open, its keys work as before.
- **Files:** `packages/app/src/model-picker/` (`model.ts` list/effort/favorite logic with
  `model.test.ts`, `store.ts`, `favorites-store.ts`, `use-model-picker-source.ts`,
  `model-picker.tsx`, `focus-routing.test.tsx`), `packages/app/src/composer/focused-composer.ts`
  (+ test). New files; no conflict risk.
- **Core files touched** (each marked `CUSTOM(model-picker)`):
  - `packages/app/src/keyboard/actions.ts`, `keyboard-action-dispatcher.ts`, `route-shortcut.ts`:
    the `model-picker` message-input kind and its `message-input.model-picker` action.
  - `packages/app/src/keyboard/keyboard-shortcuts.ts`: the mode-cycle binding's combo is `""`, a new
    `message-input-model-picker-ctrl-m` binding, and its help row in the agent-input order.
    Tests in `keyboard-shortcuts.test.ts` and `route-shortcut.test.ts`.
  - `packages/app/src/provider-selection/provider-selection.ts`: model rows carry
    `thinkingOptions` and `defaultThinkingOptionId`.
  - `packages/app/src/composer/agent-controls/index.tsx`: `AgentControlCommandCenterRegistration`
    (running agents) and `DraftAgentControls` (the New Workspace screen and draft tabs) call
    `useModelPickerSource`. Upstream registers the New Workspace composer with nothing, so the
    draft side builds its own controls object from its props, resolving an untouched draft's empty
    model to the provider's default.
  - `packages/app/src/app/_layout.tsx`: `<ModelPicker />` next to `<CommandCenter />`.
  - Focus targeting (marked `CUSTOM(model-picker-focus)`): `composer/keyboard-scope.tsx` carries a
    `composerId`; `composer/index.tsx` makes one per `Composer` (or takes `keyboardTargetId`),
    marks it on input focus and releases it on unmount; `composer/input/input.tsx` puts it on the
    message input root as `dataSet`; `composer/agent-controls/index.tsx`, `use-model-picker-source.ts`,
    `jev-router/use-locked-cycle-keys.ts` and `composer/draft/workspace-tab.tsx` (which passes
    `draft-tab:<tabId>`) gate their handlers with `isActive: () => isComposerKeyboardTarget(id)`.
    chat-esc-focus reads the same ids through `composerIdHoldingCaret()` to route Esc and Esc Esc
    (see that entry).
- **Re-apply:** Add a message-input keyboard kind that dispatches `message-input.model-picker`,
  bind Ctrl+M to it in the message-input focus scope, and set the mode-cycle binding's combo to
  `""` (keep its id so saved overrides survive). Copy each model's thinking options onto the
  provider selector rows. Call `useModelPickerSource` from the running agent's command-center
  registration (same source id, enabled flag, and controls) and from the draft agent controls (an
  `AgentControlCommandCenterSource` built from its props, enabled while it is the active composer).
  Mount `<ModelPicker />` in the root layout. Give every composer an id in its keyboard scope,
  record it when its text input focuses (and on the input root for web), and pass
  `isActive: () => isComposerKeyboardTarget(id)` to every handler that changes that composer's
  model or effort from the keyboard (Ctrl+M, ←/→, the jev lock, the draft tab's arrows).
- **Verify:** `(cd packages/app && npx vitest run src/model-picker/model.test.ts src/model-picker/focus-routing.test.tsx src/composer/focused-composer.test.ts src/keyboard/keyboard-shortcuts.test.ts src/keyboard/route-shortcut.test.ts)`
  (the update script runs it). In the app, focus a message input (New Workspace screen and a running
  agent), press Ctrl+M, type part of a model name, press → and Enter, and check the composer's
  model and effort controls. With the Project Manager open in the right sidebar, click its
  composer, press Ctrl+M, → and Enter: the PM's effort changes and the central tab's does not;
  then the other way round. With the caret inside the PM composer's text (not at its end), ←/→
  only move the caret, and no agent's model or effort changes.

## copy-full-file-path: "Copy full file path" in the file tab menu

- **Added:** 2026-10-09 (based on upstream 0.11.0-beta.2, `b5b43edd6`). Changed 2026-10-20: `~`
  paths expand to the host's home.
- **Commit:** `custom: Copy full file path in the file tab menu`, then
  `custom: Copy full file path expands ~ to the host home`
- **Why:** Upstream's "Copy file path" copies the tab's path as stored, which is relative to the
  workspace for files opened from the explorer. Pasting a path into another tool or terminal needs
  the absolute one.
- **What:** File tabs get a first menu entry, **Copy full file path**, that copies the path
  resolved against the workspace root (`/home/bruno/uprojects/teste.html`). A path that is already
  absolute is copied as is. "Copy file path" is unchanged. Same menu on desktop and mobile. The
  label is English only.
  - Tabs opened from chat links to files outside the workspace store `~/…` paths. Those expand to
    the daemon host's home (`/home/bruno/telus/reports/x.html`), not to the workspace. The app
    learns the home by listing `~` from the workspace, which explorer-outside-workspace answers
    with the absolute path, and caches it per host. Open in browser / default app
    (open-file-externally) resolves the same way.
- **Core files touched** (each marked `CUSTOM(copy-full-file-path)`):
  - `packages/app/src/screens/workspace/workspace-tab-menu.ts`: the entry, and an optional
    `copyFullFilePath` label.
  - `packages/app/src/screens/workspace/workspace-screen.tsx`: `handleCopyFilePath` takes
    `mode?: "full"` and resolves the path with `buildAbsoluteExplorerPath`.
  - The `onCopyFilePath` prop type gains `mode?: "full"` in
    `compact-workspace-header/tab-switcher.tsx` (two places), `workspace-desktop-tabs-row.tsx`
    (two places), and `components/split-container.tsx`. The props
    pass the handler through unchanged, so the second argument reaches it.
  - `workspace-tab-menu.test.ts`: expects the new entry first.
  - `screens/workspace/workspace-tab-menu-actions.ts` (`copyTabFilePath`, `createTabFileOpener`,
    shared by the workspace screen and Desks): resolve through `tab-file-path.ts` (new file, with
    a test) and take an optional `serverId`, which `workspace-screen.tsx` and
    `task-navigation/desk-screen.tsx` pass.
- **Re-apply:** In the file-tab branch of `buildWorkspaceTabMenuEntries`, push an entry before
  "Copy file path" that calls `onCopyFilePath(path, "full")`. In the workspace screen's copy
  handler, when the mode is `"full"` and the path is relative, join it to `workspaceDirectory`;
  when it starts with `~`, get the home from `client.listDirectory(workspaceDirectory, "~")`
  (its `path`) and join to that.
  Widen every `onCopyFilePath` prop type the handler passes through. If upstream wraps the prop in
  a lambda somewhere on the way, forward the second argument there too.
- **Verify:** `(cd packages/app && npx vitest run src/screens/workspace/workspace-tab-menu.test.ts src/screens/workspace/tab-file-path.test.ts)`
  (the update script runs it). In the app, right-click a file tab, pick **Copy full file path**,
  and paste. Do the same on a tab opened from a `~/…` link outside the workspace: the paste starts
  with `/home/`.

## html-preview-keys: app shortcuts work inside the HTML preview

- **Added:** 2026-10-09 (based on upstream 0.11.0-beta.2, `b5b43edd6`)
- **Commit:** `custom: app shortcuts work while an HTML preview has focus`
- **Why:** After clicking into an HTML file preview, Ctrl+Tab and every other app shortcut did
  nothing. The preview is a sandboxed `srcdoc` iframe, and key events inside an iframe never reach
  the app window where the shortcut listener runs. Browser tabs don't have this problem: their
  guest preload already forwards shortcuts.
- **What:** A bridge script in the frame posts every Ctrl, Cmd, or Alt combo the page didn't cancel
  to the parent, which replays it as a `keydown` on the `<iframe>` element. The page gets first
  refusal (a combo it `preventDefault`s stays in the page). The frame doesn't cancel what it
  forwards, so the page's own default still runs too (Ctrl+C keeps copying). Plain keys and
  modifier-only presses are not forwarded. Web and desktop; native keeps upstream's preview.
  The page can post the message itself, so a hostile preview can fire app shortcuts; `SECURITY.md`
  says so.
- **Files:** `packages/app/src/file-panels/html-preview-keys.ts` (bridge script, message parser,
  replay) and `html-preview-keys.browser.test.ts`. New files; no conflict risk. (Moved from
  `file-pane/` with upstream 0.14.)
- **Core files touched** (each marked `CUSTOM(html-preview-keys)`):
  - `packages/app/src/file-panels/html-preview.web.tsx`: prepends `PREVIEW_KEY_BRIDGE_SCRIPT` to the
    head markup passed to `withPreviewCsp`, and a `message` listener that replays parsed keys.
  - `SECURITY.md`: the HTML preview section says the page can trigger app shortcuts.
- **Re-apply:** Wherever the web preview builds its srcdoc, add `PREVIEW_KEY_BRIDGE_SCRIPT` after
  the CSP meta (it needs inline script, which the preview CSP allows). Listen for `message` events
  whose `source` is the frame's `contentWindow` and call `replayPreviewKey(frame, key)` for each
  `parsePreviewKey` hit. The replay only has to reach a window-level `keydown` capture listener.
- **Verify:** `(cd packages/app && npx vitest run --project browser src/file-panels/html-preview-keys.browser.test.ts)`
  (the update script runs it). In the app, open an `.html` file, click inside the preview, and press
  your next-tab shortcut.

## beautiful-chat: chat cards remember open or closed per kind

- **Added:** 2026-10-10 (based on upstream 0.11.2; plugin vendored from
  [ABorakati/beautiful-chat](https://github.com/ABorakati/beautiful-chat) `42b61d8`)
- **Commit:** `custom: beautiful-chat cards remember open or closed per kind`
- **Why:** Upstream beautiful-chat decides a card's open state once, when it mounts: tool calls open
  while running, thinking opens while streaming. In a live chat every card mounts while running, so
  every shell, edit, and thinking card stayed open. Its settings have no option for it.
- **What:** Each kind of card (the tool name, such as `bash`, `edit`, `read`, or `thinking` for both
  reasoning and thinking tool calls) starts the way you last left a card of that kind. Every kind
  starts closed until you toggle one. The choice is saved in the app's `localStorage`, so each
  Paseo window profile (personal, Telus) keeps its own. Cards already on screen don't change when you
  toggle another; the next card that mounts uses the new state. Failed tools no longer force open.
- **What (messages):** The "enhanced user bubble" and "assistant markdown" preferences default to off
  (`CUSTOM(beautiful-chat-native-messages)` in `client/preferences.ts`), so Paseo draws user and
  assistant messages itself. Only Paseo's own bubbles carry the rewind menu on user messages and the
  fork menu on assistant replies, and the plugin SDK exposes neither. Both can be turned back on in
  Settings → Chat presentation, at the cost of those menus. A choice saved there wins over the
  default.
- **Files:** `custom/plugins/beautiful-chat/`, a copy of upstream without `docs/`, `images/`, and
  `.showcase/`. The change is `client/expand-memory.ts` (new, marked
  `CUSTOM(beautiful-chat-collapse)`), `client/expand-memory.test.ts`, and the open-state lines in
  `client/components/tool-callouts.tsx`, `client/components/reasoning-trace.tsx`, and
  `client/live-renderers.tsx`. Upstream's own code fails this repo's lint and format rules and is
  left as upstream wrote it.
- **Core files touched:** `.oxlintrc.json` and `.oxfmtrc.json`: `ignorePatterns` skip
  `custom/plugins/beautiful-chat/**` except `client/expand-memory*.ts`, so checks skip the
  vendored code and still check ours. JSON has no comments, so no `CUSTOM(` marker.
  On conflict, re-add the two patterns to whatever list upstream has.
- **Re-apply:** To take a newer upstream, copy its files over the plugin folder (keep
  `expand-memory.ts` and its test), then redo the three edits: in `ToolCallout` replace
  `useState(defaultExpanded)` with `useRememberedExpanded(data.tool)` and toggle with the returned
  function; in `ReasoningTrace` do the same with `useRememberedExpanded("thinking")`; in
  `live-renderers.tsx` stop passing `defaultExpanded` to both. Set `enhancedUserBubble` and
  `assistantMarkdown` to `false` in `DEFAULT_PREFERENCES`. Then
  `plugin reload beautiful-chat` on each daemon (the daemon reruns `npm ci` from
  `paseo-plugin.json`).
- **Setup:** One-time plugin install per daemon. See [README.md](README.md#one-time-setup-plugins).
  Remove the registry copy first: `paseo plugin remove beautiful-chat --home <home>`.
- **Verify:** `npx vitest run custom/plugins/beautiful-chat` (the update script runs it). In the app,
  close a thinking card, then send a prompt: new thinking cards in any chat start closed.

## done-task-archive: one-click archive for done tasks in the sidebar

- **Added:** 2026-10-11 (based on upstream `7f9b65d46`)
- **Commit:** `custom: archive button under the kebab for done tasks`
- **Why:** Workspaces whose Workboard task is done pile up in the sidebar. Archiving each through
  the kebab menu takes two clicks and a precise aim.
- **What:** A sidebar workspace row with the `task:done` or `pwb:done` label (Power Workboard's
  Done) shows an archive icon under its kebab, wherever the kebab shows (hover on desktop, always
  on touch). Pressing it runs the row's normal archive action, with the same worktree warning. A
  renamed Done label isn't picked up; the labels are constants in `done-task-archive.ts`.
- **Files:** `packages/app/src/components/sidebar/done-task-archive.ts` and its test.
- **Core files touched:** `packages/app/src/components/sidebar/sidebar-workspace-menu.tsx`, marked
  `CUSTOM(done-task-archive)`. Upstream's `SidebarWorkspaceMenu` is renamed
  `UpstreamSidebarWorkspaceMenu`, and a new `SidebarWorkspaceMenu` wraps it and adds the button.
  Also a `Pressable` import, the `isDoneTaskWorkspace` import, and an `archiveButton` style.
- **Re-apply:** Wherever upstream renders the sidebar row kebab (all three row renderers share
  `SidebarWorkspaceMenu`), render after it a `Pressable` with the `Archive` icon that calls
  `onArchive` when `isDoneTaskWorkspace(workspaceLabels)`. Give it a 26px box (`hitSlop` does
  nothing on web, and a smaller target is easy to slip off), with negative margins that center it
  under the dots without widening the overlay. The kebab sits in an absolutely positioned
  overlay at the top right of the title row, so the button drops onto the meta line.
- **Verify:** `(cd packages/app && npx vitest run src/components/sidebar/done-task-archive.test.ts)`
  (the update script runs it). In the app, hover a workspace labeled `task:done`: the archive icon
  sits under the three dots and archives the workspace.

## sidebar-new-workspace-in-list: New workspace sits in the Workspaces area

- **Added:** 2026-10-11 (based on upstream `7f9b65d46`)
- **Commit:** `custom: New workspace row under the Workspaces title`
- **Why:** The New workspace row sat in the top block with History and Search, away from the list
  it adds to. Its shortcut only showed on hover.
- **What:** The row moved from the top block to right under the "Workspaces" title, above the
  projects. Its shortcut (Ctrl+N by default) always shows on the right. Hiding "New workspace" in
  Settings → Sidebar still hides it; its position in that list no longer does anything. Like the
  title, the row is absent when the sidebar has no projects at all.
- **Core files touched** (each marked `CUSTOM(sidebar-new-workspace-in-list)`):
  - `packages/app/src/components/sidebar/sidebar-nav-rows.tsx`: `SidebarNavRows` skips the
    `new-workspace` item; new `SidebarWorkspacesNewWorkspaceRow`; `SidebarNewWorkspaceRow` takes a
    `variant` and passes the shortcut as `trailing`.
  - `packages/app/src/components/left-sidebar.tsx`: `WorkspacesSectionHeader` renders the old
    header (now `WorkspacesSectionTitleRow`) and the row; the mobile sidebar builds its header
    element with `closeSidebar`.
- **Re-apply:** Filter the `new-workspace` builtin out of the header nav rows. Render the New
  workspace row (variant `inline`, so the list's padding is the only inset) inside the element the
  sidebar passes as the workspace list's `listHeaderComponent`, under the title, only when that nav
  item is visible. Pass `<Shortcut chord={shortcutKeys} />` as the row's `trailing` so it shows
  without hover.
- **Verify:** No unit test; it is layout only. In the app, the row sits under "Workspaces" with
  Ctrl+N showing, and pressing it opens New Workspace for the active workspace's project.

## model-picker-project: Ctrl+M picks the project of a new conversation

- **Added:** 2026-10-11 (based on upstream `7f9b65d46`)
- **Commit:** `custom: Shift+Tab picker lists the project first in new conversations`
- **Why:** Starting a conversation from the keyboard meant Ctrl+M for the model, then Ctrl+P
  or the mouse for the project.
- **What:** Extends [model-picker](#model-picker-ctrlm-picks-the-model-and-effort-from-the-keyboard).
  - In a composer with no messages yet (the New Workspace screen, or an empty agent tab), the
    picker's first row is **Project** with the current project's name, highlighted when the picker
    opens. ↓ moves to the models as before; while Project is highlighted the effort bar shows the
    current model's effort.
  - Enter (or a click) on Project lists the projects with a search field, current one first. Enter
    picks one, Esc goes back to the models.
  - New Workspace screen: the project changes in place and the picker returns to the models with
    the current model highlighted, so a second Enter applies the model and effort.
  - Empty agent tab: the tab belongs to its workspace, so another project opens New Workspace for
    that project and closes the picker. What you typed stays in the tab's draft.
  - Running agents keep the picker as it was.
  - Effort doesn't depend on the Project row: ←/→ (or a click on an effort) while Project is
    highlighted moves the highlight to the current model, so Enter applies the new effort instead
    of opening the projects.
- **Files:** `packages/app/src/model-picker/project.ts` (list, label, pick plan) with
  `project.test.ts`, and `use-draft-tab-project-source.ts`. New files; no conflict risk. Changes
  in the model-picker files marked `CUSTOM(model-picker-project)`: the Project row,
  `resolveModelPickerHighlight`, and `resolveHighlightAfterEffortChange` in `model.ts` (tested in
  `model.test.ts`), `chooseEffort` in `model-picker.tsx`, the store's `project`,
  the `project` input of `useModelPickerSource`, and the project mode in `model-picker.tsx`.
- **Core files touched** (each marked `CUSTOM(model-picker-project)`):
  - `packages/app/src/composer/agent-controls/index.tsx`: `DraftAgentControlsProps` takes
    `modelPickerProject` and passes it to `useModelPickerSource`.
  - `packages/app/src/screens/new-workspace-screen.tsx`: `modelPickerProject` built from the
    project picker's options, selected id, and `handleSelectProjectOption`, added to
    `agentControlsWithDisabled`.
  - `packages/app/src/composer/draft/workspace-tab.tsx`: `useDraftTabProjectSource` added to
    `composerAgentControls`.
- **Re-apply:** Give the draft agent controls an optional `modelPickerProject`
  (`ModelPickerProjectSource`) and hand it to `useModelPickerSource`. On the New Workspace screen,
  fill it from the project combobox state; in the draft tab, use `useDraftTabProjectSource`.
- **Verify:** `(cd packages/app && npx vitest run src/model-picker/model.test.ts src/model-picker/project.test.ts)`
  (the update script runs it). In the app, open New Workspace, press Ctrl+M, Enter, type part of
  a project name, Enter: the project changes and the picker shows the models. Then press Ctrl+M,
  →, Enter: the composer's effort changes and the picker closes.

## active-workspace-cycle: Shift+Tab cycles recently active workspaces

- **Added:** 2026-10-11 (based on upstream `7f9b65d46`)
- **Commit:** `custom: Shift+Tab cycles workspaces active in the last 45 minutes`
- **Why:** Hopping between the few workspaces with agents at work. Ctrl+1..9 number the whole
  sidebar, and numbering by activity instead (tried and dropped the same day) moved the numbers
  around too much.
- **What:**
  - Shift+Tab in a message input goes to the next workspace, in sidebar order, that had activity in
    the last 45 minutes, wrapping at the end. From a workspace that isn't in that set, it goes to
    the first one. When no other workspace had activity in that window, a toast says so.
  - Activity is the newest `lastActivityAt` of any of the workspace's agents (subagents count,
    archived ones don't). A workspace whose agent is running counts too, so a long quiet tool call
    doesn't drop it.
  - Sidebar order is what the sidebar shows: pinned chats, then each project's workspaces (or the
    status groups in status mode), collapsed projects included, filtered-out workspaces excluded.
  - After switching, the new workspace's message input gets focus, so pressing again keeps cycling.
  - Only in a message input, like the old Shift+Tab. Holding the keys doesn't repeat. Rebindable in
    Settings → Shortcuts ("Next workspace active in the last 45 minutes").
- **Files:** `packages/app/src/active-workspace-cycle/` (`model.ts` the set and the next target,
  `cycle-handler.tsx` the action handler, `model.test.ts`). New files; no conflict risk.
- **Core files touched** (each marked `CUSTOM(active-workspace-cycle)`):
  - `packages/app/src/keyboard/actions.ts`, `keyboard-action-dispatcher.ts`, `route-shortcut.ts`:
    the `active-workspace-cycle` message-input kind and its `message-input.active-workspace-cycle`
    action. Tests in `route-shortcut.test.ts`.
  - `packages/app/src/keyboard/keyboard-shortcuts.ts`: the
    `message-input-active-workspace-cycle-shift-tab` binding and its help row in the agent-input
    order. Tests in `keyboard-shortcuts.test.ts`.
  - `packages/app/src/composer/agent-controls/index.tsx`: `ModelPickerShortcutChip`
    (`model-picker/shortcut-chip.tsx`) at the end of `ControlledAgentControls` when not compact,
    marked `CUSTOM(model-picker)`.
  - `packages/app/src/app/_layout.tsx`: `<ActiveWorkspaceCycleHandler>` next to
    `<WorkspaceShortcutTargetsSubscriber>`, inside the `SidebarModelProvider`.
- **Re-apply:** Add a message-input keyboard kind that dispatches
  `message-input.active-workspace-cycle` and bind Shift+Tab to it in the message-input focus scope
  with `repeat: false`. Mount the handler wherever the sidebar model is available; it reads the
  order from `useSidebarModel()` and the activity from `useSessionStore.getState()` at key press.
- **Verify:** `(cd packages/app && npx vitest run src/active-workspace-cycle/model.test.ts src/keyboard/keyboard-shortcuts.test.ts src/keyboard/route-shortcut.test.ts)`
  (the update script runs it). In the app, send prompts in two workspaces, then press Shift+Tab in a
  message input a few times: it alternates between them.

## header-shortcuts: everyday shortcuts in the workspace header

- **Added:** 2026-10-11 (based on upstream `7f9b65d46`)
- **Commit:** `custom: everyday shortcuts in the workspace header`
- **Why:** The customized shortcuts (Ctrl+M, Shift+Tab) and the common ones are easy to forget,
  and Settings → Shortcuts is a long list.
- **What:**
  - A row of key badges with a label of two words at most, in the workspace header, 30 px left of
    the header buttons (editor, Commit, Explorer toggle): New workspace, Model, Next active, New
    tab, Search, Bottom panel. Edit the list in `HEADER_SHORTCUTS` in `strip.tsx`.
  - Each badge shows the current binding, overrides included. A shortcut with no binding is left
    out.
  - When the header is narrow, shortcuts drop from the end of the list, keeping 380 px for the
    title. Item widths are estimated from their text, not measured.
  - Desktop layout only.
- **Files:** `packages/app/src/header-shortcuts/` (`strip.tsx` the list and row, `fit.ts` how many
  fit, `layout.tsx` the width measuring, `fit.test.ts`). New files; no conflict risk.
- **Core files touched** (marked `CUSTOM(header-shortcuts)`):
  `packages/app/src/screens/workspace/workspace-screen.tsx`: the `headerRight` `View` became
  `HeaderShortcutsRightRow` (which renders the strip, then the buttons in a `View` with the same
  style), and `ScreenHeader` gets `onRowLayout` from `useHeaderShortcutsRowLayout`.
- **Re-apply:** Wrap the workspace header's right-side buttons in `HeaderShortcutsRightRow` with
  the workspace's persistence key, and pass `useHeaderShortcutsRowLayout(persistenceKey)` as the
  `ScreenHeader`'s `onRowLayout`. The strip fits into the row's width, not the sum of its children:
  measuring the children made the strip's own width feed back into the count and flicker when the
  window was narrow.
- **Verify:** `(cd packages/app && npx vitest run src/header-shortcuts/fit.test.ts)` (the update
  script runs it). In the app, the shortcuts sit left of the Commit button; narrowing the window
  drops them from the right end of the list first.

## workspace-rename-f2: F2 renames the focused agent

- **Added:** 2026-10-11 (based on upstream `7f9b65d46`)
- **Commit:** `custom: F2 renames the active workspace from anywhere`, then
  `custom: F2 renames the focused agent instead of the workspace`
- **Why:** Renaming meant a tab or sidebar menu. The agent session is what gets renamed most;
  the workspace rename stays one step away in the command center.
- **What:** F2 renames the focused tab's agent session from anywhere: message input, terminal,
  file views, and Desks in Tasks mode. Only the command center keeps F2 to itself. Holding the key
  doesn't repeat. Listed under Tabs and panes in Settings → Shortcuts ("Rename current agent"),
  where it can be rebound.
- **Core files touched** (each marked `CUSTOM(workspace-rename-f2)`):
  - `packages/app/src/keyboard/actions.ts`: `workspace.tab.rename-current` added to
    `KeyboardActionId`.
  - `packages/app/src/keyboard/route-shortcut.ts`: maps it to the dispatcher's existing
    `workspace.tab.rename-current` action (scope `workspace`). Test in `route-shortcut.test.ts`.
  - `packages/app/src/keyboard/keyboard-shortcuts.ts`: the `workspace-rename-f2` binding and its
    `rename-current-agent` help row. Tests in `keyboard-shortcuts.test.ts`.
  - `packages/app/src/task-navigation/desk-screen.tsx` handles the action for the Desk's focused
    tab (it lands with the Desk chips commit).
- **Re-apply:** Upstream already has the dispatcher action `workspace.tab.rename-current` (used by
  the command center), and the workspace screen handles it for the focused tab. Add the action to
  the shortcut action ids, route it to the dispatcher action, and bind F2 with `repeat: false` and
  `when: { commandCenter: false }` (no `terminal: false`, so it works in a terminal too). Desks
  replace the workspace screen, so DeskScreen's tab action handler must take it too.
- **Verify:** `(cd packages/app && npx vitest run src/keyboard/keyboard-shortcuts.test.ts src/keyboard/route-shortcut.test.ts)`
  (the update script runs it). In the app, press F2 with focus in a message input, then in a
  terminal: the rename dialog opens for the focused agent.

## recent-workspaces: Recent workspaces section in the sidebar

- **Added:** 2026-10-11 (based on upstream `7f9b65d46`)
- **Commit:** `custom: Recent workspaces section in the sidebar`
- **Why:** See at a glance which workspaces Shift+Tab cycles through, and click into them without
  hunting through the projects.
- **What:**
  - A collapsible "Recent" section inside the Workspaces area, right under New workspace (below
    Pinned). Its header shows the Shift+Tab shortcut on the right, lined up with New workspace's
    Ctrl+N. It lists the same workspaces, in the same order, as
    [active-workspace-cycle](#active-workspace-cycle-shifttab-cycles-recently-active-workspaces):
    activity in the last 45 minutes, or an agent running. Absent when none qualify. Rechecks
    every 30 seconds so stale workspaces drop out.
  - Rows are the project-mode workspace rows (status on the left, menu, context menu), with the
    project's icon on the right where other rows show the time or the diff.
  - Shift+Tab highlights only the Recent copy while it is visible. Normal navigation restores
    ordinary selection highlighting; hiding/collapsing Recent or aging out restores the project
    highlight. A faint inset dashed divider separates Recent from the projects.
  - The rows stay in their projects too. Ctrl+1..9 skip the section: its rows have no number and
    the numbering is unchanged.
  - Works in project mode and in the status/label grouping modes. Collapsing is not remembered
    across restarts.
- **Files:** `packages/app/src/recent-workspaces/` (`section.tsx` the section and header,
  `trailing.tsx` the context that swaps the trailing slot for the project icon, `highlight.ts`
  transient cycle target and visible-row highlight policy), and
  `packages/app/src/active-workspace-cycle/use-recently-active-workspaces.ts` (the sidebar order,
  shared with the Shift+Tab handler, and the live recent set). New files; no conflict risk.
- **Core files touched** (each marked `CUSTOM(recent-workspaces)`):
  - `packages/app/src/components/sidebar-workspace-list.tsx`: `SidebarWorkspaceList` builds the
    section with `MemoWorkspaceRowItem` rows (`shortcutNumber={null}`) and passes it to
    `ProjectModeList` (rendered right after `listHeaderComponent`) and `SidebarGroupedModeList`.
    `WorkspaceRowRightGroup` shows `RecentWorkspaceProjectIcon` in the trailing slot inside the
    section. `WorkspaceRowWithMenu` gives a section row its own archive handler id, since the
    dispatcher keys handlers by id and the same workspace also has a row in its project.
  - `packages/app/src/components/sidebar/sidebar-status-list.tsx`: `leadingSection` prop, rendered
    right after `listHeaderComponent`; its inner row applies the Recent highlight policy.
  - `packages/app/src/stores/navigation-active-workspace-store/index.ts`: records the transient
    Recent target for cycle navigation and clears it for ordinary navigation.
- **Re-apply:** Render `<RecentWorkspacesSection renderRow={...} projectIconByProjectViewKey={...}>`
  right after each list mode's `listHeaderComponent` (the Workspaces title and New workspace), with `renderRow` returning the project-mode
  workspace row with no shortcut number. In the row's trailing slot, when
  `useRecentWorkspaceProjectIcons()` is non-null, always render the slot and show
  `RecentWorkspaceProjectIcon` instead of the time/diff. Suffix the row's archive keyboard handler
  id inside the section. Pass `sidebarHighlight: "recent"` from the cycle handler; clear the
  highlight target on other workspace navigation. Apply the highlight policy only to the visual
  row renderers so archive actions retain the actual active selection. The section publishes its
  visible workspaces and clears them when collapsed or unmounted; keep the dashed divider inside
  the section so it disappears when Recent is hidden or empty.
- **Verify:** `(cd packages/app && npx vitest run src/active-workspace-cycle/model.test.ts)` covers
  the recent set (the update script runs it). In the app, send a prompt in two workspaces: both
  appear under "Recent" (below New workspace, Shift+Tab chip on the right) with their project icons on the right, Ctrl+1 still goes to
  the first workspace under the projects, and Shift+Tab alternates between the two with only the
  Recent copy highlighted. The same suite checks highlight fallback and host identity.

## sidebar-workspace-limit: each project shows its few newest workspaces

- **Added:** 2026-10-11 (based on upstream `7f9b65d46`)
- **Commit:** `custom: sidebar shows each project's newest workspaces`
- **Why:** Projects with many old workspaces push everything else out of the sidebar. The Recent
  section can also be noise, so it gets an off switch.
- **What:**
  - In project mode, a project shows a workspace only if it is younger than X hours (default 12)
    and among the project's N most recent (default 3). Both rules apply: five workspaces from the
    last 12 hours still show three. Age is the row's timestamp (`statusEnteredAt`). Pinned
    workspaces and the open workspace are never hidden and don't count toward N; a workspace
    with no timestamp is never hidden for its age.
  - A trimmed project ends with "> Show N more" (N is how many it hides) / "Show less", which
    shows every row (it replaces upstream's
    20-row Show more there). Expanded projects reset on restart. The label and chevron render
    at half size and 50% opacity, keeping the full click target so the control recedes when scanning.
  - Ctrl+1..9 number only the rows the sidebar shows.
  - Display preferences gains "Show Recent" (toggles the
    [Recent](#recent-workspaces-recent-workspaces-section-in-the-sidebar) section) and "Per
    project", a page with the count (3, 5, 10, All) and the age (6h, 12h, 24h, 3d, Any age).
    Stored in app storage (`custom-sidebar-workspace-limit`), not synced settings.
  - Status grouping mode is not limited.
- **Files:** `packages/app/src/sidebar-workspace-limit/` (`model.ts` the rule, `store.ts` the
  preferences, `use-sidebar-workspace-limit.ts` the live result with a minute tick, `context.ts`,
  `use-project-workspaces.ts` the per-project rows and toggle, `menu.tsx` the menu rows and page).
  New files; no conflict risk.
- **Core files touched** (each marked `CUSTOM(sidebar-workspace-limit)`):
  - `packages/app/src/components/sidebar/sidebar-model.tsx`: runs `useSidebarWorkspaceLimit`,
    passes `hiddenWorkspaceKeys` to the projection, and provides `SidebarWorkspaceLimitContext`.
  - `packages/app/src/components/sidebar/sidebar-projection.ts`: optional `hiddenWorkspaceKeys`
    input; project-mode shortcut sections skip those workspaces.
  - `packages/app/src/components/sidebar-workspace-list.tsx`: `ProjectBlock` feeds its rows
    through `useLimitedProjectWorkspaces` before `useLimitedSidebarGroup`, and its Show more row
    uses the limit's toggle when the limit trims the project.
  - `packages/app/src/components/sidebar/sidebar-group-toggle-row.tsx`: optional `hiddenCount`;
    set, the collapsed row shows a right chevron and "Show N more".
  - `packages/app/src/components/sidebar/display-preferences/menu.tsx`: the "Per project" page and
    `<SidebarWorkspaceLimitRootItems />` after the Show row.
  - `packages/app/src/recent-workspaces/section.tsx` (a custom file): returns null when Show
    Recent is off.
- **Re-apply:** In the sidebar model provider, compute the hidden keys from the filtered projects
  and entries (project mode only), filter project-mode shortcut sections by them, and provide the
  result through `SidebarWorkspaceLimitContext`. In the project block, filter `project.workspaces`
  by the hidden keys before the 20-row limiter and swap its toggle for the limit's when the
  project is limited. Add the menu rows and page. In the toggle row, when `hiddenCount` is
  supplied, halve the density font size and scale the chevron by 0.5; apply 0.5 opacity to both
  without shrinking the Pressable.
- **Verify:** `(cd packages/app && npx vitest run src/sidebar-workspace-limit/model.test.ts)` (the
  update script runs it). In the app, a project with many workspaces shows its three newest from
  the last 12 hours plus Show more; Ctrl+1..9 badges are consecutive; changing "Per project" or
  turning off "Show Recent" updates the sidebar at once. Check that Show more/less has half-size,
  faded text and chevrons while the full row remains clickable.

## new-workspace-terminal: Ctrl+J on the New Workspace screen

- **Added:** 2026-10-11 (based on upstream `7f9b65d46`)
- **Commit:** `custom: Ctrl+J opens a project terminal on the New Workspace screen`
- **Why:** [bottom-panel](#bottom-panel-ctrlj-toggles-a-bottom-panel) only works inside a
  workspace. On New Workspace you sometimes want a shell in the project first (pull, check a
  branch) without creating anything.
- **What:**
  - Ctrl+J (Cmd+J on macOS) on the New Workspace screen shows a panel under the form with a
    terminal in the selected project's folder and focuses it. Ctrl+J again hides it and returns
    the keyboard to the composer. Each visit to the screen starts with the panel hidden.
  - The daemon only runs a terminal inside a workspace, so the panel borrows the most recently
    active workspace whose folder is the project's folder (its main checkout). The terminal is
    a normal terminal of that workspace and shows up as a tab there too.
  - One terminal per folder, reused across visits while the daemon runs it (the memory is in
    the app, so it resets on restart). Typing `exit` hides the panel; the next Ctrl+J starts a
    new terminal. Changing the project shows that project's terminal.
  - No workspace in the folder (a project made only of worktrees): the panel says so.
  - Desktop and wide web only, same binding as the bottom panel.
- **Files:** `packages/app/src/screens/new-workspace/bottom-terminal.ts` (workspace pick, step
  logic, terminal memory) with `bottom-terminal.test.ts`, and `bottom-terminal-panel.tsx` (the
  panel and its Ctrl+J handler). New files; no conflict risk.
- **Core files touched** (marked `CUSTOM(new-workspace-terminal)`):
  - `packages/app/src/screens/new-workspace-screen.tsx`: renders
    `<NewWorkspaceBottomTerminal serverId={selectedServerId} cwd={selectedSourceDirectory} />`
    after the `content` view, inside `FileDropZone`.
- **Re-apply:** Render the panel at the bottom of the New Workspace screen's root column with the
  selected host and the project's source directory. It registers its own handler for
  `workspace.bottom-panel.toggle`, active only while the screen is on top.
- **Verify:** `(cd packages/app && npx vitest run src/screens/new-workspace/bottom-terminal.test.ts)`
  (the update script runs it). In the app, open New Workspace, press Ctrl+J three times: a
  terminal in the project's folder appears, hides, and comes back with the same shell.

## empty-composer-shortcuts: project cycling and message rewind

- **Added:** 2026-10-13
- **Commit:** pending
- **Why:** Choose a project and reach rewind actions directly from an empty composer.
- **What:** Left cycles projects backwards with wraparound on New Workspace. In an ongoing
  chat, Up selects the latest sent message and scrolls it into view; more Up presses walk to
  older sent messages and Down walks back. A quiet accent ring marks the selected message. Enter
  opens its existing rewind menu. Esc, Down past the latest, or closing that menu clears the
  selection, jumps the transcript to the bottom, and focuses the composer. Escape or typing clears selection. Modified keys and autocomplete retain priority.
  Web and desktop placeholders show the appropriate hints, translated in every supported locale.
- **Core files touched:** `screens/new-workspace-screen.tsx`, `composer/index.tsx`,
  `composer/input/input.tsx`, `agent-stream/view.tsx`, `components/message.tsx`,
  `components/rewind/rewind-menu.tsx`, `components/ui/menu/menu-overlay.tsx`, and `i18n/resources/*.ts` under `packages/app/src/`.
- **Re-apply:** Forward an optional key callback through Composer after autocomplete. New
  Workspace uses the existing project selection callback. Running chat composers select from
  stream tail/head through `composer/empty-shortcuts.ts`; the transcript observes that selection
  to scroll, highlight the message (`bubbleKeyboardSelected`; web needs `outlineStyle` or the ring
  is invisible), and open RewindMenu on Enter. Scroll on a change of message only, not when
  the menu opens. In `components/ui/menu/menu-overlay.tsx`, the focus-first-item effect retries
  each frame until the item takes focus: Reanimated's web entering animation keeps the surface
  `visibility: hidden` for a few frames, and without the retry a menu opened from the keyboard
  loses focus and its arrow keys. Leaving the selection bumps `bottomRequest`, which
  the transcript answers with its scroll-to-bottom. Keep IME and modified keys out
  of the shortcut path. Add translated placeholder hints and the focused test to the update script.
- **Verify:** `cd packages/app && npx vitest run src/composer/empty-shortcuts.test.ts --bail=1`.
  In desktop, cycle past the first project with an empty prompt; type text and verify Left edits
  normally. In an ongoing chat, press Up a few times and Down back, then Enter; arrow keys move
  through the rewind options and Esc returns to the composer. Verify rewind options appear without
  executing a rewind; dismiss with Escape and verify typing resumes normally.

## composer-project-icon: identify the project beside context usage

- **Added:** 2026-10-13
- **Commit:** pending
- **Why:** Recognize the current project directly in the chat composer.
- **What:** The ongoing chat toolbar shows the project's icon immediately before the context
  meter, with its name in a tooltip. It uses the sidebar's project identity, image cache, and
  colored-initial fallback. Worktrees use their parent project's icon; host-local project IDs
  are matched together with the host. Uploaded and discovered icon revisions remain live.
- **Core files touched:** `packages/app/src/composer/index.tsx` (marked
  `CUSTOM(composer-project-icon)`). New implementation files live alongside it in
  `project-icon.tsx`, `project-icon-model.ts`, and `project-icon-model.test.ts`.
- **Re-apply:** Render `ComposerProjectIcon` beside `ContextWindowMeter` in a horizontal group
  in `beforeVoiceContent`. Pass the composer host, agent, workspace, and meter glyph size.
  Resolve the workspace's project ID through session state and the canonical host project list;
  reuse `useProjectIcons` and `ProjectIconView` instead of looking up the worktree directory.
- **Verify:** `cd packages/app && npx vitest run src/composer/project-icon-model.test.ts --bail=1`
  (included in the update script). Open chats in two projects and a worktree: the icon follows
  the project, hovering reveals its name, and context usage still opens normally. Check a
  project with an uploaded icon and one using the colored initial.

## composer-branch-hint: current branch before the composer's project icon

- **Added:** 2026-11-02
- **Commit:** see `git log --grep "branch name beside"`
- **Why:** See which branch an agent works on without opening the workspace header or sidebar.
- **What:** Before the composer's project icon (see
  [composer-project-icon](#composer-project-icon-identify-the-project-beside-context-usage)), a
  small muted text shows the workspace's current git branch, truncated at 160 px. Hidden for a
  non-git folder or a detached HEAD. The favorites star in the project menu became a compact
  `ToolbarButton` (the `no-raw-pressable` lint rule blocked commits on this file).
- **Core files touched:** none beyond the composer-project-icon files: `composer/project-icon.tsx`
  and `composer/project-icon-model.ts` (marked `CUSTOM(composer-branch-hint)`).
- **Re-apply:** In `ComposerProjectIcon`, read `gitRuntime.currentBranch` of the resolved
  workspace from the session store, pass it through `normalizeBranchHint`, and render it as a
  one-line `Text` before the icon (both the tooltip and the menu variants), in a fragment so it
  sits in the same `projectContextIndicators` row.
- **Verify:** `cd packages/app && npx vitest run src/composer/project-icon-model.test.ts --bail=1`
  (already in the update script). Open a chat in a worktree: the branch shows before the icon and
  changes after `git switch`.

## empty-composer-voice: double Enter or double-click starts voice mode

- **Added:** 2026-10-13
- **Commit:** pending
- **Why:** Start voice mode without reaching for the mic button.
- **What:** In a chat composer with no text and no attachments, pressing Enter twice within
  400 ms, or double-clicking the input, starts realtime voice mode for that agent. A single
  Enter on an empty composer does nothing, as before. Modified keys, autocomplete, and the
  rewind selection (Up then Enter) keep priority. Web and desktop only; native has no hardware
  Enter or double-click.
- **Core files touched:** `packages/app/src/composer/index.tsx` (marked
  `CUSTOM(empty-composer-voice)`). The timing logic is in `composer/empty-voice-trigger.ts`
  with `empty-voice-trigger.test.ts`.
- **Re-apply:** In the composer's key handler, after autocomplete and the rewind handler,
  intercept a plain Enter when the text is empty and feed it to a `createDoubleTrigger`; on the
  second hit call the same handler as the voice-mode button. Gate it on the voice button's
  conditions (voice shown, agent present, connected, not already in voice mode, no command
  draft, no attachments). Add a web-only `dblclick` listener on the input's native element with
  the same gate.
- **Verify:** `cd packages/app && npx vitest run src/composer/empty-voice-trigger.test.ts --bail=1`
  (included in the update script). In desktop, open a chat with an empty composer: press Enter
  twice quickly and voice mode starts; double-click the empty input and voice mode starts. Type
  text and verify Enter sends and double-click selects a word.

## voice-exit: leave voice mode without stopping the agent

- **Added:** 2026-10-13
- **Commit:** pending
- **Why:** Leaving voice mode stopped the agent, and entering it while the agent worked was
  refused. Both reloaded the agent to swap the voice instructions, and a reload cancels the run.
- **What:**
  - The voice overlay has an X beside the stop button: it leaves voice mode and the agent keeps
    working. Esc only leaves voice mode: it exits before shortcut resolution and resets the
    shortcut chord, so it never counts toward Esc Esc (interrupt), and a repeated Esc while voice
    mode is still closing is swallowed. Only the stop button leaves and interrupts. (Until
    2026-11-13 a second Esc interrupted the agent; the user found that it stopped work by accident.)
  - The voice-mode button shows while the agent works, and entering voice mode doesn't
    interrupt it.
  - Daemon: while the agent runs, the system prompt change waits and applies once the run ends,
    polled every second, one pending change per agent across sessions. Going back into voice
    mode before a deferred exit applied cancels it with no reload.
  - The speak tool, called after the user left voice mode, tells the agent to reply in text.
- **Core files touched:** server `session/voice/voice-session.ts` (`pendingPromptUpdates`,
  `updateSystemPromptWhenIdle`, enable/disable paths), `agent/tools/paseo-tools.ts` (speak error
  text; `agent/mcp-server.test.ts` expects it). App `components/realtime-voice-overlay.tsx`
  (`onExit`), `composer/input/input.tsx` (`handleRealtimeVoiceExit`, no "interrupt first"
  toast), `composer/index.tsx` (`exitVoiceMode` in the `agent.interrupt` dispatch, voice button
  no longer gated on `!isAgentRunning`), `hooks/use-keyboard-shortcuts.ts`,
  `keyboard/keyboard-action-dispatcher.ts`, `keyboard/voice-escape.ts`. String `settings.voiceSettings.voiceMode.exit`.
- **Re-apply:** In the voice session, before calling `reloadAgentSession` for a voice prompt
  change, check `host.hasActiveAgentRun`; if running, keep the change pending and apply it when
  the run ends. Add the overlay X calling `voice.stopVoice()` only, and make the composer's
  `agent.interrupt` handler leave voice mode first when it is on for that agent. Dispatch the
  dedicated voice-exit action before resolving Esc shortcuts; when it handled the key, reset the
  chord state and stop there. `exitVoiceMode` returns true (swallows) while the exit is pending.
- **Verify:** `npx vitest run src/server/session/voice/voice-session.test.ts --bail=1` (server),
  in the update script. In the app, ask for a long task in voice mode, press Esc: voice mode
  ends, the agent keeps going; pressing Esc again right away doesn't interrupt it.

## voice-new-agent: voice mode from New agent and New workspace

- **Added:** 2026-10-13
- **Commit:** pending
- **Why:** Those screens have no agent yet, so only dictation showed.
- **What:** The composer takes `onStartVoice`; with no agent it shows the voice-mode button and
  calls it. The New agent tab creates the agent from what is typed (or nothing, so it starts
  idle) and starts voice mode when creation succeeds. Empty starts do not add a pending message;
  voice-start errors appear as a toast. Codex persistence records whether a turn has started:
  untouched threads are recreated on reload because Codex has not saved a resumable rollout yet.
  New workspace creates the workspace with
  its agent the same way and hands `startVoice` to the draft tab through the pending submission.
- **Core files touched:** app `composer/index.tsx` (`onStartVoice`), `composer/draft/workspace-tab.tsx`,
  `screens/new-workspace-screen.tsx` (`useNewWorkspaceVoiceStart`, `startVoice` on the chat
  path), `stores/workspace-draft-submission-store.ts` (`startVoice`),
  `composer/submission/writer.ts`; server `agent/providers/codex-app-server-agent.ts`.
- **Re-apply:** Find where each screen creates its first agent and the success callback that
  receives the agent snapshot; call `voice.startVoice(serverId, agent.id)` there when the
  creation came from the voice button. Allow an empty first message for that creation, without
  registering a message acknowledgement. Preserve `hasStartedTurn` in Codex handle metadata:
  try resume first, and recreate only an explicitly false handle rejected with "no rollout found".
  This preserves history when a saved handle predates its first accepted turn.
- **Verify:** `src/keyboard/voice-escape.test.ts`, `src/composer/submission/writer.test.ts` (app),
  `src/server/agent/providers/codex-app-server-agent.test.ts` (server), in the update script.
  In the app, open New agent, press the voice button: an agent appears and voice
  mode starts. Same from New workspace.

## local-speech-gpu: local speech recognition and synthesis on the GPU

- **Added:** 2026-10-13
- **Commit:** a040c449d
- **Why:** Voice mode on the CPU costs ~1.9 s of Kokoro synthesis per sentence and re-decodes
  the whole utterance on 2 CPU threads every 350 ms. On an RTX 4070 Ti SUPER the same work
  takes ~100 ms (TTS) and ~15 ms (STT) with almost no CPU. RAM does not drop: ONNX Runtime
  keeps a host copy of the weights, and the worker sits around 2 GB plus ~1-3.5 GB of VRAM.
- **What:** With GPU selected (Settings > Bruno's Customizations > Voice, stored as
  `providers.local.executionProvider: "cuda"`), the worker client forks the local speech
  worker with sherpa-onnx's CUDA build ahead of the CPU-only npm package on
  `LD_LIBRARY_PATH` and runs Parakeet and Kokoro on the `cuda` provider. The build lives in
  `~/.local/share/paseo-cuda/lib` (`PASEO_LOCAL_SPEECH_CUDA_DIR` or
  `providers.local.cudaLibDir` override it); when it is missing or doesn't match the bundled
  sherpa-onnx version, the worker stays on the CPU and Settings says why. Silero VAD stays on
  the CPU: per-window GPU launches cost ~8x more CPU than running it there. Adds the
  `parakeet-tdt-0.6b-v2-fp16` model (int8 kernels have no CUDA implementation, so int8 models
  stay on the CPU under CUDA). On CUDA the worker picks `encoder.fp16-cuda.onnx` when present:
  `custom/local-speech-gpu/patch-parakeet-encoder-for-cuda.py` fixes two fp16 bugs that only
  show on CUDA (its docstring has the details). Under CUDA the worker turns SIGTERM into
  SIGKILL, because Node's SIGTERM teardown deadlocks once the CUDA runtime is loaded and
  leaves a hung worker holding VRAM.
- **Setup:** `custom/local-speech-gpu/setup.sh [paseo-home ...]` installs the CUDA 12 runtime
  and cuDNN 9 as pip wheels under `~/.local/share/paseo-cuda` (no sudo, no driver changes),
  downloads the matching sherpa-onnx CUDA build, downloads the fp16 model, and patches the
  encoder. Then turn on "Use the GPU" in Settings. Rerun `setup.sh` when upstream bumps
  `sherpa-onnx-node`; the update script warns when the versions differ.
- **Core files touched:** in `packages/server/src/server/speech/providers/local/`:
  `worker-process.ts` (provider, SIGTERM), `worker-client.ts` (fork env, spawn log),
  `runtime.ts` (CPU fallback), `sherpa/model-catalog.ts` (fp16 entry),
  `sherpa/sherpa-offline-recognizer.ts` and `sherpa/sherpa-tts.ts` (provider option instead
  of hardcoded `"cpu"`). Logic lives in `local-speech-gpu.ts` and `model-files.ts`, with tests.
- **Re-apply:** Give the recognizer and TTS configs a `provider` field passed to sherpa's
  model config. The worker reads its provider from the env the client sets
  (`applyLocalSpeechWorkerEnv`, called right after `applySherpaLoaderEnv` when forking),
  passes it to both, and adds the SIGTERM handler under CUDA. `runtime.ts` resolves the
  requested provider against `checkCudaAvailability` before creating the worker client.
- **Verify:** `cd packages/server && npx vitest run src/server/speech/providers/local/local-speech-gpu.test.ts src/server/speech/providers/local/model-files.test.ts --bail=1`
  (included in the update script). Turn on "Use the GPU", use voice mode once, and the
  Status section shows "Running on GPU" with VRAM in use.

## voice-settings: Settings > Voice and dictation

- **Added:** 2026-10-13
- **Commit:** pending
- **Why:** Speech settings lived only in `config.json` and env vars, needed a daemon restart,
  and nothing showed whether the voice worker was running or what it cost.
- **What:** A host settings page with:
  - Turn on: the Dictation and Voice mode switches from upstream's Voice page (patched as
    `features.dictation.enabled` / `features.voiceMode.enabled`). This page replaces upstream's
    on the same slug, and since 0.14 voice mode is off by default, so without them the status
    said "Turn it on in Settings > Voice" with no way to do it.
  - Status, refreshed every 2 s: engine state, worker PID and uptime, RAM, VRAM and CPU of the
    worker, the GPU's memory and load (`nvidia-smi`), loaded models, dictation and voice
    readiness, model downloads.
  - Engine: CPU/GPU switch (see local-speech-gpu).
  - Models: dictation, voice-mode listening and voice-mode speaking pickers over the catalog
    (now with Parakeet v3, 25 languages, and Kokoro v1.0 multi-language, 54 voices including
    Brazilian Portuguese) plus folders the user registers ("Add a model folder"; Electron with
    the local daemon gets a folder picker, other clients type a host path). A missing catalog
    model downloads in the background when picked. Folders are detected as NeMo transducer
    (Parakeet) or Kokoro by their files.
  - Voice: speaker (names and languages from the catalog), speed, and a preview played through
    the app's audio engine.
  - Voice mode instructions: edit or restore the built-in text the agent gets when voice mode
    turns on (`features.voiceMode.instructions`).
  - Thinking tone, per device: Off/Low/Medium/High, a sound picked from a file (web and
    desktop; decoded to the tone's PCM16 16 kHz format and capped at 10 s) and the silence
    between plays (default 10 s).
  - Microphone, per device on web and desktop: the browser's echo cancellation, noise
    suppression and automatic gain for voice mode's capture. Changing one reopens the mic in a
    running session. Bluetooth speakers with a mic, speakerphones and headsets cancel echo
    themselves (the LG XG5S mutes its mic while it plays). The browser's echo canceller on top
    of that removed the user's voice while the agent talked, so barge-in never fired even
    though the raw mic had over a second of clear speech.
  - Faster barge-in: while a spoken reply plays, Silero confirms speech after 300 ms instead
    of 800 ms, so one "stop" interrupts. The voice session flags the detector around
    `generateAndWaitForPlayback` (`setAssistantSpeaking`, forwarded to the worker as
    `session.assistant_speaking`). The turn controller also amplifies what the detector hears
    4x during a reply (not what STT hears), because a speakerphone ducks its mic while it plays.
  - Logs: recent speech lines from the daemon log (JSON or the dev daemon's pretty format).
    Changes apply live: the settings ride on the daemon config patch (`MutableDaemonConfig.speech`),
    and a `speech` field-change handler in `bootstrap.ts` re-resolves the speech config and calls
    `speechService.reconfigure()`, which swaps in a new worker client. Settings an env var
    controls show as locked. Multi-language Kokoro needs an espeak-ng `lang` (or a lexicon) or
    the native code aborts the process; the worker derives it from the voice name's first letter.
- **Core files touched:** protocol: `messages.ts` (import, `speech` on the mutable config and
  patch, three RPCs in the unions, `speechSettings` feature flag); schemas in
  `speech-settings.ts`. Server: `persisted-config.ts`, `daemon-config-store.ts`,
  `bootstrap.ts`, `session.ts` (handler, cases in `dispatchMiscMessage`), `websocket-server.ts`,
  `voice-config.ts`, `session/voice/voice-session.ts`, `authorization/operation-permissions.ts`,
  `speech/speech-runtime.ts` (`reconfigure`, `getLocalStatus`, `previewVoice`),
  `speech/speech-config-resolver.ts`, `speech/providers/local/{config,runtime,worker-*}.ts`,
  `sherpa/sherpa-tts.ts`, `sherpa/silero-vad-session.ts`, `speech/turn-detection-provider.ts`,
  `session/voice/voice-turn-controller.ts`; new `speech/speech-settings-service.ts`,
  `speech/providers/local/model-files.ts`. Client: `daemon-client.ts` (three methods). App:
  `settings-screen.tsx`, `utils/host-routes.ts`, `voice/voice-runtime.ts`,
  `contexts/voice-context.tsx`, each locale file (import + two keys); new
  `audio/audio-engine.web.ts` (capture constraints from the store, reopen on change); new
  `screens/settings/voice/`, `voice/thinking-tone-settings.ts`, `voice/microphone-settings.ts`,
  `i18n/resources/custom-voice-settings.ts`.
- **Re-apply:** Re-add the `speech` field and the three `speech.local.*` RPCs to the protocol
  unions and permission maps. In the config store, map `speech` to `features.dictation`,
  `features.voiceMode` and `providers.local` (reloadable paths and the persisted merge). Keep
  `SpeechService.reconfigure` validating before it mutates, because the store's rollback calls
  the field handler again with the old value. Register the host page slug `voice` with its
  sidebar item and render case.
- **Verify:** Server: `npx vitest run src/server/speech src/server/daemon-config-store.test.ts src/server/voice-config.test.ts src/server/speech/providers/local/sherpa/silero-vad-session.test.ts --bail=1`.
  App: `npx vitest run src/screens/settings/voice src/voice/thinking-tone-settings.test.ts src/i18n --bail=1`.
  Both are in the update script. In the app, open Settings > Bruno's Customizations > Voice: the
  status fills in; switch a model and the status shows the download or the new model loaded
  after the next use; Preview plays the selected voice.

## dictation-tuning: Settings > Voice and dictation > Dictation tuning

- **Added:** 2026-11-07
- **Commit:** `custom: dictation tuning settings in Voice and dictation`
- **Why:** The local dictation model (Parakeet) is offline: Paseo re-transcribes the whole open
  segment every 350 ms and closes a segment every 15 s, so the text keeps rewriting itself. Those
  numbers lived in env vars or were hardcoded, and nothing explained them.
- **What:** A Dictation tuning section under Models with the effective values and an info tip
  on each row:
  - Close segment after (`autoCommitSeconds`, default 15 s, Off = one segment).
  - Transcribe again every (`decodeIntervalMs`, default 350 ms; was hardcoded).
  - Silence threshold (`silencePeakThreshold`, PCM16 peak, default 300).
  - Transcription prompt (OpenAI only; empty = built-in).
  - Support: the daemon reports which fields the dictation provider reads
    (`status.dictationTuning`). Local models ignore the prompt; OpenAI sends no partial text,
    so it ignores the interval. Unsupported rows are dimmed and locked with "<model> doesn't
    use this setting". A row an env var sets is locked like the other host settings
    (`PASEO_DICTATION_AUTO_COMMIT_SECONDS`, `PASEO_DICTATION_DECODE_INTERVAL_MS`,
    `PASEO_DICTATION_SILENCE_PEAK_THRESHOLD`, `PASEO_DICTATION_TRANSCRIPTION_PROMPT`).
  - Values persist in `features.dictation.tuning` and apply from the next dictation, without a
    restart. Only en and pt-BR are translated; the other locales reuse the English strings.
- **Core files touched:** protocol: `speech-settings.ts` (four optional fields on the mutable
  speech config, optional `dictationTuning` on the status). Server: `persisted-config.ts`
  (`features.dictation.tuning`), `speech/speech-config-resolver.ts`, `bootstrap.ts`
  (`PaseoSpeechConfig.dictationTuning`, effective values in `buildMutableSpeechConfig`),
  `daemon-config-store.ts` (`mergeDictationTuningPatch`), `speech/speech-runtime.ts`
  (`resolveDictationTuning`), `websocket-server.ts`, `session.ts`, `session/voice/voice-session.ts`
  (pass the resolver), `dictation/dictation-stream-manager.ts` (reads it at each start; the
  module-level env reads are gone), `speech/speech-provider.ts` (`decodeIntervalMs` on
  `createSession`), `speech/providers/local/worker-{protocol,client,process}.ts` (forward it to
  `SherpaParakeetRealtimeTranscriptionSession`), `speech/speech-settings-service.ts`; new
  `speech/dictation-tuning.ts`. App: `voice-settings-page.tsx` (one line),
  `i18n/resources/custom-voice-settings.ts`; new `screens/settings/voice/dictation-tuning-*.ts(x)`.
- **Re-apply:** Keep `speech/dictation-tuning.ts` as the one place for defaults, env names and
  the support matrix. Thread a `tuning` resolver from the speech service to
  `DictationStreamManager` next to the dictation STT resolver, and read it in `handleStart`, not
  in the constructor, so Settings changes reach the next dictation. The decode interval rides
  on `createSession` and the worker's `session.create` message. Render
  `<DictationTuningSection>` after `ModelsSection`.
- **Verify:** `cd packages/server && npx vitest run src/server/speech/dictation-tuning.test.ts src/server/dictation/dictation-stream-manager.test.ts src/server/daemon-config-store.test.ts --bail=1`
  and `cd packages/app && npx vitest run src/screens/settings/voice/dictation-tuning-model.test.ts --bail=1`
  (both in the update script). Needs a daemon restart. In Settings > host > Voice and
  dictation, Dictation tuning shows 15 s, 350 ms and 300 with Parakeet, and the prompt row dimmed.
  Set "Transcribe again every" to 1000 ms and dictate: the text updates about once a second.

## voice-speak-eager: the first spoken reply skips tool search

- **Added:** 2026-10-13
- **Commit:** pending
- **Why:** Claude Code defers MCP tools behind tool search, so the first reply after entering
  voice mode always ran `ToolSearch select:mcp__paseo__speak` before `speak`: one extra model
  round trip, 1.5-2 s in the user's transcripts. Entering voice mode reloads the agent, so it
  happened every time. Loading the whole Paseo server eagerly (`alwaysLoad` on the server)
  would put ~60 tool schemas in every agent's context instead.
- **What:** `speak` is listed with `_meta: { "anthropic/alwaysLoad": true }`, which Claude Code
  reads per tool. Only agents in voice mode get `speak`, so other agents are unchanged. Other
  providers ignore `_meta`. A conversation that started before voice mode keeps `speak` in its
  deferred-tools list, but Claude Code also sends the full definition with it
  (`surfacedNames`/`surfacedDefinitions` on the `deferred_tools_delta` attachment in the session
  JSONL), so the model calls it without ToolSearch. Without the flag only the name was sent.
- **Core files touched:** server `agent/tools/types.ts` (`alwaysLoad` on `PaseoToolConfig`),
  `agent/tools/paseo-tools.ts` (`registerTool` copies it; `speak` sets it),
  `agent/mcp-server.ts` (maps it to `_meta`).
- **Re-apply:** Where the MCP server registers each catalog tool, pass
  `_meta: { "anthropic/alwaysLoad": true }` for `speak`.
- **Verify:** `cd packages/server && npx vitest run src/server/agent/mcp-server.test.ts -t "speak MCP tool" --bail=1`
  (in the update script). In voice mode, the first reply's tool calls start with Speak, with
  no Toolsearch row before it.

## voice-speak-turn-end: one spoken reply per question, no text summary

- **Added:** 2026-11-13
- **Commit:** pending
- **Why:** In voice mode Claude sometimes called `speak` twice in a row: the second call recapped
  the question it had just asked, instead of stopping to listen. After an interruption it also
  ended the turn with a Markdown summary in the chat, which nobody reads in voice mode. In the
  transcripts the first `speak` returned `{"ok":true}` with no hint that the user had heard it,
  and the model had to end its turn somehow while the instructions forbade text replies.
- **What:** `speak` returns a text result telling the model the user heard it and that it should
  end the turn without another `speak` or a text summary (`SPEAK_DELIVERED_RESULT`). The
  built-in voice instructions gain two sentences with the same rule. Custom instructions saved
  in Settings > Voice replace the built-in ones, so they need the rule too: the user's
  `~/.paseo` and `~/.paseo-telus` configs got a "Turn ending rules" section by hand.
- **Core files touched:** server `agent/tools/paseo-tools.ts` (`SPEAK_DELIVERED_RESULT`, speak
  result), `voice-config.ts` (`VOICE_AGENT_SYSTEM_INSTRUCTION`), test in
  `agent/mcp-server.test.ts`.
- **Re-apply:** Make the `speak` tool handler return a text content block with the hand-off
  sentence instead of empty content, and append the two turn-ending sentences to the default
  voice instructions.
- **Verify:** `cd packages/server && npx vitest run src/server/agent/mcp-server.test.ts -t "speak MCP tool" --bail=1`
  (in the update script). In voice mode, ask the agent something that ends in a question: one
  Spoke row, then the turn ends; the transcript shows the speak result as the hand-off sentence.

## voice-reply-mute: the ear button silences the agent's voice

- **Added:** 2026-10-13
- **Commit:** pending
- **Why:** To stop listening to a long spoken reply without leaving voice mode or interrupting
  the agent.
- **What:** The voice overlay has an ear button after the mic. Pressing it cuts the sentence
  playing and silences every reply after it; the agent keeps working and its speak calls
  return as usual (the app confirms the skipped audio without playing it), so the text still
  shows in the chat. Pressing it again turns the voice back on from the agent's next message:
  the rest of a message that was muted stays silent. The mic and the thinking tone are not
  affected. Each voice session starts unmuted.
  The daemon tags each `audio_output` with `utteranceId`, one per `speak` call (`groupId` is
  one sentence of it), so the app can tell where the next message starts.
- **Core files touched:** protocol `messages.ts` (optional `utteranceId` on `audio_output`).
  Server `agent/tts-manager.ts` (one `utteranceId` per `generateAndWaitForPlayback`). App
  `voice/voice-runtime.ts` (`isReplyMuted`, `toggleReplyMute`, `mutedUtteranceIds`, quiet
  play error when muted), `contexts/voice-context.tsx`, `composer/input/input.tsx`,
  `components/realtime-voice-overlay.tsx` (`Ear`/`EarOff`). Strings
  `settings.voiceSettings.voiceMode.muteReplies` and `unmuteReplies`.
- **Re-apply:** In the runtime, a new playback group gets `shouldPlay = false` when replies are
  muted or its `utteranceId` was muted; muting also flips `shouldPlay` on the queued groups and
  calls `engine.stop()` if one was playing (the queue loop then confirms the chunk). Add the
  ear button to the overlay beside the mic button.
- **Verify:** `cd packages/app && npx vitest run src/voice/voice-runtime.test.ts --bail=1` and
  `cd packages/server && npx vitest run src/server/agent/tts-manager.test.ts --bail=1` (both in
  the update script). In voice mode, ask for a long answer, press the ear: the voice stops, the
  chat keeps filling. Press it again while it still answers: silence until its next message.

## wake-dictation: copy hands-free dictation from the desktop sidebar

- **Added:** 2026-10-15
- **Commit:** `custom: wake dictation sidebar proof of concept`
- **Why:** Try a wake phrase and clipboard flow while the desktop window is open, before adding a
  background process or a dedicated keyword model.
- **What:** The desktop sidebar gets a Wake dictation control above Workspaces. Gray means off,
  yellow waits for "wake up", and green captures speech. After a spoken "done" at the end of a
  phrase, the assembled transcript is copied and the control returns to yellow. The listener
  uses energy-bounded utterances and the existing dictation STT service, so only speech segments
  are uploaded. It stops when Paseo closes, the local host disconnects, or voice mode starts.
- **Core files touched:** app `components/left-sidebar.tsx` (desktop row); new
  `always-listening/sidebar-toggle` files. The base toggle renders nothing outside Electron. The
  wake phrase and "done" logic, `WakeDictationController`, lives in
  `packages/client/src/wake-dictation.ts` (export `@getpaseo/client/wake-dictation`) since
  cli-dictation moved it there to share it with `paseo speech wake`. "done" ends the dictation
  anywhere in an utterance ("four, done, five" copies up to "four"), unless the word before it
  makes it part of a sentence ("I'm done", "get it done"; `SENTENCE_BEFORE_DONE`). Parakeet's
  punctuation around a spoken "done" varies (`4, done, 5`, `4, done 5`, `1234 done 5678`), so the
  rule ignores punctuation.
- **Re-apply:** Place `WakeDictationSidebarToggle` below the desktop `SidebarNavRows` and before
  the workspace list. Its Electron implementation captures PCM with the existing dictation audio
  source, sends each energy-bounded utterance through `DictationStreamSender`, detects "wake up"
  and final "done" in transcription text, and copies with `copyToClipboard`. Keep the base
  component empty for browser and native builds.
- **Verify:** `cd packages/client && npx vitest run src/wake-dictation.test.ts --bail=1`
  (in the update script). In desktop Paseo, switch it on: yellow appears. Say "wake up" and
  pause: it turns green. Dictate, then say "done" and pause: the text goes to the clipboard and
  the control returns to yellow. Switch it off and confirm microphone capture ends.

## sidebar-voice: an independent voice session above Workspaces

- **Added:** 2026-10-15
- **Commit:** `custom: add independent sidebar voice session`
- **Why:** Voice needs a permanent entry below Accounts, with its own conversation that continues
  while you browse other workspaces and tabs.
- **What:** Voice appears after the sidebar navigation rows on desktop and mobile. Start creates
  or resumes a labeled assistant in a background workspace under `~/.paseo-voice`, using the
  saved provider/model preference on first creation. The row shows status, microphone and reply
  mute controls, exit, interrupt, and a link to its conversation. Navigation and sidebar unmounts
  do not stop it. Esc exits it (never interrupts), even when a different chat or terminal has
  focus; a repeated Esc while it is still stopping is swallowed. Startup errors remain in the row
  with Retry. Microphone capture is never started automatically on app launch.
- **Core files touched:** `packages/app/src/app/_layout.tsx`,
  `components/sidebar/sidebar-nav-rows.tsx`, `keyboard/keyboard-shortcuts.ts`;
  implementation and lifecycle tests in `voice/sidebar/`, browser coverage in
  `e2e/browser/sidebar-workspace.spec.ts`.
- **Re-apply:** Mount `SidebarVoiceProvider` inside the global `VoiceProvider`, above route content.
  Add `SidebarVoiceRow` after the navigation items in their shared sidebar group. Keep the agent
  lookup label `custom.sidebar-voice=true` and background-workspace ownership separate from the
  selected workspace. Register Escape handling (`voice-exit` and `agent.interrupt`) above composer
  priority, calling only `session.exit()`.
- **Verify:** `cd packages/app && npx vitest run src/voice/sidebar/session.test.ts --bail=1`
  (included in the update script). Targeted browser check:
  `npx playwright test e2e/browser/sidebar-workspace.spec.ts --project=browser --grep 'sidebar voice has' --workers=1`.
  In desktop, start Voice, switch workspace and tab, and check that listening continues and
  Esc leaves Voice without interrupting the assistant or the selected chat.

## sidebar-shortcut-settings: direct access and forgiving shortcut search

- **Added:** 2026-10-15
- **Commit:** `custom: add shortcut search and sidebar access`
- **Why:** Frequent shortcut edits need direct access and forgiving lookup from the workspace.
- **What:** A keyboard icon between Help and Settings opens Settings → Shortcuts. It follows
  the existing shortcut editor availability rule (desktop only). A search field above the bindings
  filters by name, section, notes, and current keys. It ignores case and accents, accepts partial
  words and words in any order, treats `*` as a gap, and tolerates missing letters and small typos.
  Clear restores every row; editing and Reset all remain available while filtering.
- **Core files touched:** `packages/app/src/components/left-sidebar.tsx`,
  `screens/settings/keyboard-shortcuts-section.tsx`, and `keyboard/shortcut-help-search.ts` (app).
  Tests extend `shortcut-help-search.test.ts` and desktop `e2e/keyboard-shortcut-unassign.spec.ts`.
- **Re-apply:** Add a `FooterIconButton` with the Keyboard icon immediately after `SidebarHelpMenu`.
  Use the existing shortcuts label, Electron gate, and `buildSettingsSectionRoute("shortcuts")`.
  Add the shared SearchField above shortcut settings; filter effective bindings with the shared
  help filter in loose mode, using the protocol text matcher per term. Keep default help-dialog
  matching unchanged and Reset all outside the filtered sections.
- **Verify:** `npm run test:e2e:renderer --workspace=@getpaseo/desktop -- e2e/keyboard-shortcut-unassign.spec.ts --grep 'sidebar shortcut settings|shortcut settings search' --workers=1`
  and `cd packages/app && npx vitest run src/keyboard/shortcut-help-search.test.ts --bail=1`
  (both included in the update script). Check placement, navigation, filtering, clearing, and row actions.

## open-file-externally: open file tabs in the system browser or default app

- **Added:** 2026-10-15
- **Commit:** `custom: open file tabs in the system browser or default app`
- **Why:** Open local HTML reports and other files directly from their tab menu.
- **What:** Adds “Open in browser” and “Open with default app” after “Copy file path”.
  Paths resolve against the workspace directory. Actions appear only for the local desktop host.
  Browser mode selects the HTTPS handler (Linux desktop entry, macOS/Windows application);
  default mode uses Electron's OS file association, equivalent to a terminal opener command.
- **Core files touched:** `packages/app/src/screens/workspace/workspace-tab-menu.ts`,
  `workspace-screen.tsx`, `workspace-desktop-tabs-row.tsx`, `explorer-sidebar.tsx`,
  `compact-workspace-header/tab-switcher.tsx`, `packages/app/src/components/split-container.tsx`,
  `packages/app/src/desktop/host.ts`, `packages/desktop/src/preload.ts`,
  `packages/desktop/src/main.ts`; tests in `workspace-tab-menu.test.ts` and desktop `features/opener.test.ts`.
  New desktop module: `packages/desktop/src/features/file-opener.ts`.
- **Re-apply:** Add an optional file-opening callback alongside the copy-path callback through
  the split container and both tab menus. Resolve paths and catch launch errors in the workspace.
  Expose separate file-opening preload/IPC plumbing; preserve the existing HTTP(S)-only URL opener.
  Route browser launches to the registered HTTPS application and default launches to `shell.openPath`.
- **Verify:** App `src/screens/workspace/workspace-tab-menu.test.ts` and desktop
  `src/features/opener.test.ts`. Right-click a local HTML tab, check both entries after the copy
  actions, and verify each opens the original file with relative assets intact.

## compact-desktop-enter: Enter sends in narrow desktop windows

- **Added:** 2026-10-15
- **Commit:** `custom: preserve Enter to send in compact desktop windows`
- **Why:** Resizing Electron below the compact breakpoint made Enter insert a newline.
- **What:** Electron keeps Enter to send at every width. Shift+Enter and mobile behavior stay unchanged.
- **Core files touched:** `packages/app/src/composer/input/input.tsx`, `state.ts`, and `state.test.ts`.
- **Re-apply:** Resolve the composer's submit-on-Enter policy from both platform and layout:
  enable it on web when Electron is running or the layout is wide. Keep the existing Shift+Enter guard.
- **Verify:** `npx vitest run packages/app/src/composer/input/state.test.ts --bail=1`.
  Resize a desktop chat below the compact breakpoint: Enter sends, Shift+Enter inserts a newline.

## task-navigation: switch between workspace and task sidebars

- **Added:** 2026-10-15 (upstream 0.11.2)
- **Commit:** `custom: add optional task navigation alongside workspace sidebar`
- **Why:** Navigating several projects by workspace groups obscures which conversations have
  finished or need input. Keep the workspace layout available while refining a task-first view.
- **What:** A **Tasks** switch immediately after the header shortcut hints selects a global task
  sidebar. The choice persists locally and defaults off. Search and project/status filters span
  visible workspaces and hosts. **Your attention** separates blocked/failed tasks from unread
  finished responses; **In progress** and **Idle** show the rest. A row's second line shows the
  project, plus the host when it is remote, and not the workspace name: a workspace keeps the title
  of its first prompt, so every task in it repeated the same text. Managed children stay under
  their parent across workspaces. Selecting a task uses existing agent navigation and attention
  clearing. The **desks** customization below extends this mode with independent tab sets and
  replaces the original single-project filter and Browse workspaces footer.
- **Files:** `packages/app/src/task-navigation/` owns the projection, view, switch, and independent
  persisted preference. Its collection subscription excludes timelines and streamed text.
- **Core files touched:** `packages/app/src/components/left-sidebar.tsx` wraps each existing list
  with the mode boundary; `packages/app/src/components/sidebar/sidebar-model.tsx` exposes the
  workspace collection before project/label facets; `packages/app/src/header-shortcuts/layout.tsx`
  inserts the switch inside the measured button group so shortcut fitting reserves its width.
- **Re-apply:** Keep the original workspace list as the mode boundary's children, for both compact
  and wide sidebars. Add `TaskNavigationToggle` as the first measured header button after the
  shortcut strip. Reuse the host-scoped workspace collection before project/label facets and the app
  navigation owner; do not add routing, attention-clearing, or panel lifecycle logic to the view.
- **Verify:** Run `npx vitest run src/task-navigation/model.test.ts src/task-navigation/store.test.ts --bail=1` from `packages/app`.
  Run `npm run test:e2e:renderer --workspace=@getpaseo/desktop -- e2e/task-navigation.spec.ts --workers=1` from the repo root.
  The browser check covers cross-workspace selection, unread-to-idle behavior, search, reload
  persistence, and the original workspace sidebar fallback.

## desks: personal tab sets across projects in Tasks mode

- **Added:** 2026-10-16 (upstream 0.11.2)
- **Commit:** `custom: add cross-project Desks to task navigation`, then
  `custom: Desks reuse the workspace split layout and tab row`, then
  `custom: Desks as header chips with rename and delete`
- **Why:** Checking an agent should not replace the surrounding tabs. Group work by personal
  purpose while preserving the original workspace model as a toggleable fallback. Desks render the
  workspace's own split layout and tab row, so every tab customization (Copy full file path, Open
  in browser, the tab menu, splits) works in both modes without a second implementation.
- **What:** Tasks mode hosts saved **Desks**. The header shows a **+** for New Desk, then one chip per Desk
  ([desk-header](#desk-header-new-desk--before-the-desks-a-soft-green-selected-desk-no-project-name)). Clicking a chip switches to it;
  right-clicking offers Rename and Delete (confirmed, never the last Desk). Deleting drops only the
  tab references; agents and workspaces stay. Editor and Git header actions follow the
  focused tab's source workspace. A Desk is a workspace-style split layout whose tabs each
  remember their source host and workspace: the standard tab row, tab context menu, drag to
  reorder or split, Split right/down, maximize, middle-click close and the + launcher all work as
  in a workspace. Clicking a task opens it in the preview tab (italic label); middle-click or Keep
  tab retains it. Closing a tab drops its reference without archiving a session and asks before
  discarding unsaved changes. Links a Desk browser opens in a new tab land beside it. Activity and
  recent-open ordering preserve existing sibling positions until timestamps differ by at least one
  minute; attention groups still update immediately. Shift+Tab cycles Desks; tab navigation and
  closing use the focused pane's tabs. Search and checked project selection share a sidebar row,
  with Select all/none. Sorting offers attention, last activity, recently opened, and title. New
  workspace and Browse workspaces rows are removed from the Tasks sidebar. The top-bar Tasks
  switch restores the original layout.
- **Files:** `packages/app/src/task-navigation/` owns Desk persistence (`desks-store.ts`: a
  `WorkspaceLayout` plus `owners` per tab, migrated from the earlier flat tab list), the screen,
  task projection, and the navigation bridge. Desk state is local to this app installation and
  separate from workspace layouts. `screens/workspace/workspace-tab-menu-actions.ts` holds the tab
  menu actions both screens call.
- **Core files touched:** The host workspace route chooses DeskScreen in Tasks mode.
  `workspace-layout-storage.ts` exports the target and layout schemas. `workspace-tab-owner.ts`
  (new) is a context resolving a tab's workspace; `workspace-desktop-tabs-row.tsx`,
  `split-container.tsx` and `workspace-panel-host.tsx` read it for presentation, drag checks and
  modified-tab retention, and the tab chip gets an italic preview label and a `data-desk-tab`
  attribute. `panel-instance-attributes.ts` accepts that resolver. `workspace-tab-menu.ts` passes
  the tab id to the file actions. `workspace-screen.tsx` calls the shared tab menu actions.
  `desktop/browser/new-tab-requests` hands `openUrl` its request. The navigation store and explicit
  tab preparation bridge existing launchers into Desks; supporting Changes/PR opens honor Desks.
  Header shortcut hints label Desk cycling. Bottom terminals are supported by
  [desk-bottom-panel](#desk-bottom-panel-bottom-terminals-in-tasks-mode).
- **Re-apply:** Keep the original WorkspaceDeck branch intact. Insert DeskScreen only at the host
  workspace content boundary, after route/open-intent handling. Render `SplitContainer` with the
  Desk's layout under a `WorkspaceTabOwnerProvider`; every place the split container, tab row or
  panel host resolves a tab's presentation, host or panel attributes must use the owner, falling
  back to the screen's server/workspace when there is no provider. Change Desk layouts only through
  the pure functions in `workspace-layout-actions.ts`, never `useWorkspaceLayoutStore` (its tab ids
  are per-target and collide across workspaces). Keep workspace-screen tab menu handlers as thin
  calls into `workspace-tab-menu-actions.ts`. Never move sessions or replace their workspace
  layouts to implement a Desk. Keep panel-state updates attached to their Desk even while a
  different Desk is selected. Preserve the existing Tasks toggle and `custom-desks` storage keys.
  Keep prior sibling order across task updates; only cross a neighbor when its timestamp is at
  least 60 seconds older (or its attention priority is lower).
- **Verify:** Run the task-navigation model/store suites, `workspace-tab-menu.test.ts`, and the
  desktop task-navigation browser test already registered in the update script. The browser test
  covers previews, retained tabs, the tab context menu, splitting and closing a split, composer
  drafts, Desk creation/restoration, cycling, agent/terminal creation, project filters, sort
  persistence, and switching back to the workspace layout. Run typecheck/lint, build desktop, then
  install into a new build folder. Do not restart the user's daemons.

## sidebar-show-more: collapse secondary header navigation

- **Added:** 2026-10-16
- **Commit:** `custom: collapse secondary sidebar navigation`
- **Why:** Plugin links crowd out the daily controls and workspace/task list.
- **What:** On desktop, History, Search, Voice, and Wake dictation stay at the top, in that order.
  Show more reveals visible Schedules and plugin links; Show less collapses them. On the phone
  (`collapseAll`), the first row is Show more with the close button beside it, and everything else
  sits behind it: History, Search, Voice, Wake dictation, pinned plugins, then the secondary items.
  Picking any item collapses the menu again. The exception is an active voice session: its row,
  with its controls, stays right under the toggle even when collapsed. Secondary visibility
  preferences and ordering remain intact. Expansion resets when the sidebar remounts.
- **Core files touched:** `components/sidebar/sidebar-nav-rows.tsx` owns the disclosure and the
  `collapseAll` mode; `components/left-sidebar.tsx` passes `collapseAll` from the phone call site
  only; `voice/sidebar/row.tsx` adds `onAction` and `useSidebarVoiceActive()`.
- **Re-apply:** Keep the desktop render path as it was. In `collapseAll` mode, render the toggle
  first, wrap `onBeforeNavigate` so it calls `setExpanded(false)` first, and give Search an optional
  `onBeforeNavigate`. Pass Search and Voice a callback that only collapses: the command center
  opens over the sidebar, and Voice keeps the sidebar open. When `useSidebarVoiceActive()`
  is true and the menu is collapsed, render `SidebarVoiceRow` under the toggle (never twice).
- **Verify:** The "Phone sidebar" case in `e2e/task-navigation.spec.ts` checks that the menu is
  hidden until Show more is pressed and hides again after a second press. The desktop test at the
  top of that file checks the desktop controls and Schedules expansion/collapse.

## task-shortcuts: keyboard navigation and draft selection in Tasks mode

- **Added:** 2026-10-16
- **Commit:** `custom: add task mode shortcuts and draft project cycling`
- **Why:** Task navigation needs shortcuts matching its visible order, and new conversations need
  quick project/model selection without leaving the Desk.
- **What:** Hold Ctrl for numbered task badges; Ctrl+1–9 selects visible rows including expanded
  children in sidebar order. Shift+Tab cycles Desks, including from terminals and embedded browsers.
  In an empty draft, Up moves to the previous project on the current host that already has a
  workspace and Down to the next one (both wrap), and Left cycles available favorite models in favorites order (no favorites means no change). Right cycles the effort level forward with wraparound. Left and Right also work in an ongoing chat's empty composer and outside Tasks mode: `AgentControlCommandCenterRegistration` handles `task.draft.model`/`task.draft.effort` when the composer passes `isInputEmpty` (`composer/index.tsx` → `AgentControls`); the bindings no longer require `tasksMode`. The New Workspace screen keeps Left for its project cycle, since nothing handles the model action there. Drafts show the project icon beside their controls. Settings →
  Shortcuts has a **When in tasks mode** section with all six configurable bindings, including Ctrl+N to open New Desk. Tasks mode
  hides the New workspace header hint; workspace-mode bindings remain separate.
- **Core files touched:** The keyboard binding/context/dispatcher/routing modules, global keyboard
  hook, browser shortcut policy, header shortcut strip, task sidebar/Desk store/screen, draft project source, and composer.
- **Re-apply:** Keep mode checks in the central matcher, including modifier-hold badge derivation.
  Dispatch task indices to the sidebar's filtered, flattened rows, never workspace targets. Keep
  draft selection gated on the focused empty prompt and submission state. A project switch changes
  only the draft tab's source workspace; its ID and Desk remain unchanged. Reuse project icon lookup.
- **Verify:** Existing `composer/empty-shortcuts.test.ts`, `keyboard/keyboard-shortcuts.test.ts`,
  `keyboard/route-shortcut.test.ts`, `desktop/browser/shortcuts.test.ts`, `task-navigation/store.test.ts`, and desktop
  `e2e/task-navigation.spec.ts` are already in the customization update script. Browser coverage
  checks project/model arrows, typed-text protection, draft icons, numbered badges, task selection,
  Desk cycling, and the header hint.

## html-preview-links: open linked local HTML reports

- **Added:** 2026-10-16
- **Commit:** `custom: open relative HTML links from file previews`
- **Why:** “Open prototype” in a local report resolved against the app’s srcdoc base URL,
  so the linked interactive page never opened.
- **What:** Web/desktop previews forward relative `.html`/`.htm` link clicks to the file pane.
  Resolve against the source file’s folder and open another isolated preview. Inline scripts,
  modules, and blob workers keep the existing policy; external script dependencies still require
  the Browser panel with an HTTP server.
- **Note:** Desktop now uses `html-preview-url`; these bridges serve plain web only.
- **Core files touched:** `file-panels/html-preview-navigation.ts`, `html-preview-assets.ts`,
  `html-preview.web.tsx`, `html-preview.tsx`, `builtin.tsx` (`HtmlPreview` passes
  `onOpenHtmlLink`, built from `usePaneContext().openFileInWorkspace` and
  `resolvePreviewHtmlLink(params.path, url)`), and `SECURITY.md`. Before upstream 0.14 the
  callback came from `panels/file-panel.tsx` through `file-pane/pane.tsx`; neither is touched now.
- **Re-apply:** Inject the link bridge into web previews with an open callback, accept messages
  only from that iframe, resolve relative HTML paths with the shared bounded path resolver, and
  use the pane’s `openFileInWorkspace` action. Keep image MIME filtering in the image loader.
- **Verify:** The preview navigation/asset unit suites and asset browser suite are in the update
  script. Click “Open prototype” in the diagram-libraries report, then switch All/Ops/Names and
  toggle the theme in the opened prototype.

## html-preview-anchors: in-page anchors in HTML previews

- **Added:** 2026-11-15
- **Commit:** `custom: scroll to in-page anchors in HTML previews`
- **Why:** A srcdoc document resolves `#section` against the app's URL, so clicking a TOC entry
  navigated the frame to the Paseo app and it went blank. Links to the file itself with a fragment
  were forwarded to the parent, which opened the same file in a new pane and lost the anchor.
- **What:** Web/desktop previews inject an anchor script before the link script. It handles `#x`
  and `<this file>#x` clicks by scrolling to the id/name (or top), and leaves other links alone.
  Native already handles `#` and is unchanged.
- **Note:** Desktop now uses `html-preview-url`; this script serves plain web only.
- **Core files touched:** `file-panels/html-preview-navigation.ts` (`previewAnchorScript`),
  `html-preview.web.tsx` (`fileName` prop, injection), `html-preview.tsx` (prop type only),
  `builtin.tsx` (`HtmlPreview` passes the basename of `params.path`).
- **Re-apply:** Inject `previewAnchorScript(fileName)` ahead of `PREVIEW_HTML_LINK_SCRIPT` so its
  `preventDefault` makes the link script skip self-links, and pass the file's basename down.
- **Verify:** `html-preview-assets.browser.test.ts` suite, then open a docs page with a TOC in a
  narrow pane and click a TOC entry.

## html-preview-url: real URL for HTML previews on desktop

- **Added:** 2026-11-15
- **Commit:** `custom: serve HTML previews from a real URL on desktop`
- **Why:** The srcdoc preview has no URL, so links, anchors, CSS, scripts and images each needed a
  hand-written bridge, and a link to another page opened a new pane.
- **What:** On desktop the file pane iframe loads `paseo-preview://<token>/<path>`. The main
  process asks the renderer that opened the session for each file; the renderer reads it through
  its daemon client (remote hosts work) and answers over IPC. The page behaves like a browser
  page: relative links navigate the frame in place, anchors scroll, relative CSS/JS/images/fonts
  load, back/forward works. The policy is a response header plus `sandbox allow-scripts`; no meta
  policy. Workspace files resolve from the workspace root, files outside it from their own
  folder. Editing the file reloads the frame to it. Plain web and native keep their
  implementations.
- **Files:** `packages/desktop/src/features/html-preview-protocol.ts` (+ test),
  `packages/app/src/file-panels/html-preview-url.ts` (+ test), `html-preview.electron.tsx`.
  New files; no conflict risk.
- **Core files touched** (each marked `CUSTOM(html-preview-url)`):
  - `packages/desktop/src/main.ts`: scheme privileges and `registerHtmlPreviewProtocol` in
    `bootstrap()`.
  - `packages/desktop/src/preload.ts`: `htmlPreview` bridge.
  - `packages/app/src/desktop/host.ts`: `DesktopHtmlPreviewBridge`.
  - `packages/app/src/file-panels/html-preview-csp.ts`: `withPreviewPrologue`.
  - `html-preview.web.tsx`, `html-preview.tsx`: accept `source` (type only).
  - `builtin.tsx`: `HtmlPreview` computes `source` with `resolveHtmlPreviewSource`.
  - `SECURITY.md`: HTML file preview section.
- **Re-apply:** Add the scheme to the single `registerSchemesAsPrivileged` call, register the
  protocol in `bootstrap()`, expose `htmlPreview` in the preload, and keep the `.electron.tsx`
  preview next to the web one.
- **Verify:** `(cd packages/app && npx vitest run src/file-panels/html-preview-url.test.ts)` and
  `(cd packages/desktop && npx vitest run src/features/html-preview-protocol.test.ts)`. On desktop
  open a docs page, click a nav link (same pane navigates), click a TOC link (scrolls), press
  Alt+Left (goes back).

## desk-bottom-panel: bottom terminals in Tasks mode

- **Added:** 2026-10-16
- **Commit:** `custom: enable bottom terminal toggle in Tasks mode`
- **Why:** DeskScreen replaced the workspace screen but never registered its bottom-panel action,
  leaving both the sidebar button and Ctrl+J without a handler.
- **What:** The Desk gets the same bottom panel as a workspace: a `bottom-panel` pane of the Desk
  layout, with its own tab bar, split full-width under everything. The first toggle opens a
  terminal of the focused task's workspace in it; later toggles hide and show the pane, and its
  tabs (terminals of any workspace) keep running while hidden. Closing its last tab removes the
  pane. The header can show the shortcut hint.
- **Core files touched:** `task-navigation/desks-store.ts` (`toggleBottomPanel`),
  `task-navigation/new-tab-menu.tsx` (the Ctrl+J handler, next to the Desk launch shortcuts, so it
  can create the terminal), `workspace-tabs/bottom-panel.ts` (exports
  `releaseFocusFromBottomPanel`), and `header-shortcuts/strip.tsx`.
- **Re-apply:** Add a Desk store action that runs `toggleBottomPanelInLayout` on the active Desk
  layout (no explorer sidebar pane) and applies it with the given owner as fallback, so the new
  launcher tab belongs to the focused task's workspace. In `DeskLauncherProvider`, handle
  `workspace.bottom-panel.toggle`: skip on compact layouts, release focus when it hides, and on
  `created` call `createTerminal` with `{ kind: "replace", tabId: launcherTabId }`.
- **Verify:** `(cd packages/app && npx vitest run src/task-navigation/store.test.ts)` and the
  desktop `e2e/task-navigation.spec.ts`, which checks the footer button and Ctrl+J, the terminal
  tab in the pane, source workspace ownership, reuse without duplicate terminals, and that
  closing the last tab removes the pane. Both are registered in the update script.

## browser-no-toolbar: Warp opens as one app-like tab

- **Added:** 2026-10-18
- **Commits:** `custom: Warp tabs hide the browser toolbar and take focus`,
  `custom: Warp opens in one tab and keeps Ctrl+R and Ctrl+L`
- **Why:** Warp is the whole UI of its tab, so the URL bar and browser buttons were noise, and
  "+ → Warp" left two tabs: the plugin's launcher and the browser tab it opened. In the bottom
  panel, Ctrl+J showed the Warp tab again without giving it the keyboard, unlike a terminal. The
  browser's reserved Ctrl+R (reload) and Ctrl+L (focus URL) took history search and clear screen
  away from the shell.
- **What:** `navigation.openBrowser` takes three more options. `toolbar: false` hides the toolbar
  row, focuses the page whenever its pane becomes the focused one (Ctrl+J showing the bottom
  panel, clicking the tab), and gives Ctrl/Cmd+R, Ctrl/Cmd+Shift+R and Ctrl/Cmd+L to the page.
  `icon` is a Lucide icon name shown on the tab in place of the favicon. `replacePanel: true`,
  from a workspace panel, retargets the panel's own tab to the browser. The Warp plugin uses all
  three, so "+ → Warp" leaves one "Warp" tab with the terminal icon. The bridge page's title is
  plain "Warp". Warp tabs opened before this keep their old look; open new ones.
- **Core files touched** (marked `CUSTOM(browser-no-toolbar)`):
  - `packages/plugin/src/client/contracts.ts`: the three `openBrowser` options.
  - `packages/app/src/plugins/host-navigation-model.ts` and `host-navigation.ts`: pass them on,
    and the optional `replaceCurrentTab` owner hook; `plugins/workspace-panels/panel.tsx` hands it
    the pane's `retargetCurrentTab`.
  - `packages/app/src/desktop/browser/store/state.ts` and `store/index.ts`: optional
    `hideToolbar` and `tabIcon` on `BrowserRecord`, its strict persistence schema,
    `createBrowserRecord` and `createWorkspaceBrowser`.
  - `packages/app/src/desktop/browser/panel.tsx`: the tab icon; `plugins/icons.ts` exports
    `findPluginIcon`.
  - `packages/app/src/desktop/browser/pane/index.electron.tsx`: the toolbar row's style switches
    to `chromeRowHidden` (`display: none`), and an effect focuses the webview while the pane is
    interactive.
  - Reserved keys: `desktop/browser/resident-webviews.ts` sends `pageOwnsReservedKeys` with the
    attached-browser registration (`desktop/host.ts`, `packages/desktop/src/preload.ts`), the
    main process parses it (`packages/desktop/src/main.ts`, `readAttachedBrowserInput`) and
    `features/browser-keyboard/index.ts` skips `classifyBrowserReservedShortcut` for that guest.
    It also sets `setIgnoreMenuShortcuts(true)` for those keys: the app menu's Reload has the
    same accelerator and would otherwise reload the whole Paseo window.
- **Re-apply:** Add the fields end to end as above. Keep the toolbar JSX in place and only swap
  its style, so upstream edits to the toolbar still apply. The persisted schema is a
  `strictObject`: without the fields there, a saved record with them fails validation and every
  browser tab is dropped on load. After changing `contracts.ts`, run
  `npm run build --workspace=@getpaseo/plugin` before typechecking the app. The bridge title
  lives in `~/projetos/warp-web-custom/paseo-bridge/server.mjs`.
- **Verify:** `(cd packages/app && npx vitest run src/desktop/browser/store/state.test.ts src/plugins/host-navigation.test.ts)`
  and `(cd packages/desktop && npx vitest run src/features/browser-keyboard/index.test.ts)`. In
  the app, "+ → Warp" gives one Warp tab with no URL bar; Ctrl+R searches the shell history. Put
  it in the bottom panel, press Ctrl+J twice and type.

## bottom-panel-tab-keys: Ctrl+Tab, Ctrl+W and Ctrl+T stay in a page in the bottom panel

- **Added:** 2026-10-18, Ctrl+W and Ctrl+T added 2026-10-19
- **Commit:** `custom: Ctrl+Tab stays in Warp in the bottom panel`, then `custom: Ctrl+W stays in Warp in the bottom panel`,
  then `custom: Ctrl+T stays in Warp in the bottom panel`
- **Why:** Warp cycles its sessions with Ctrl+Tab and Ctrl+Shift+Tab, closes one with Ctrl+W and
  opens one with Ctrl+Shift+T, but leaves these keys unprevented for the browser. The guest preload
  forwarded them, so Paseo switched, closed or opened its own tabs on the same press.
- **What:** A Ctrl+Tab, Ctrl+Shift+Tab, Ctrl+W, Ctrl+T or Ctrl+Shift+T forwarded from a browser tab
  that sits in a bottom
  panel (workspace or Desk) is dropped on the Paseo side. Everywhere else, including a Warp tab in a
  normal pane, Paseo keeps its shortcut. Ctrl+W is only the non-mac binding; macOS Cmd+W is not
  covered.
- **Files:** `packages/app/src/workspace-tabs/bottom-panel-browser.ts` and its test. No conflict
  risk.
- **Core files touched:** `packages/app/src/hooks/use-keyboard-shortcuts.ts`,
  `handleBrowserShortcutInput`, marked `CUSTOM(bottom-panel-tab-keys)`.
- **Re-apply:** In the handler for `browser-shortcut-input`, return before resolving the shortcut
  when `(isTabCycleKey(input) || isCloseSessionKey(input) || isNewSessionKey(input)) &&
isBrowserInBottomPanel(input.browserId)`.
- **Verify:** `(cd packages/app && npx vitest run src/workspace-tabs/bottom-panel-browser.test.ts)`.
  In the app, open two Warp sessions in the bottom panel's Warp and press Ctrl+Tab: Warp switches,
  the Paseo tab stays. Press Ctrl+W: Warp closes its session, the bottom panel stays open. Press Ctrl+Shift+T: Warp opens
  a session, and no Paseo tab opens.

## browser-shortcut-preempt: Ctrl+J hides the bottom panel from inside Warp

- **Added:** 2026-10-18
- **Commit:** `custom: Ctrl+J crosses ahead of the page in browser tabs`
- **Why:** App shortcuts reach Paseo from a browser tab only when the page leaves the key alone.
  Warp uses Ctrl+J (newline) and calls `preventDefault`, so Ctrl+J never left a Warp tab. Ctrl+T
  worked because Warp doesn't use it.
- **What:** The browser keyboard policy marks the bottom panel toggle as `preempt`. The guest
  preload's capture listener runs before the page's, so for a preempting key it forwards the
  shortcut at once and stops the event; the page never sees it. Every other shortcut still gives
  the page first refusal. A browser pane's focus listener also no longer focuses a pane that is
  hidden, so a guest that keeps focus can't show the panel again.
- **Core files touched** (marked `CUSTOM(browser-shortcut-preempt)`, the pane guard
  `CUSTOM(browser-no-toolbar)`):
  - `packages/app/src/desktop/browser/shortcuts.ts`: `preempt` on the prefix, `PREEMPTING_ACTIONS`,
    and `prefixKey`.
  - `packages/desktop/src/features/browser-keyboard/policy.ts`: parses `preempt`.
  - `packages/desktop/src/features/browser-keyboard/guest-preload.ts`: `findPolicyPrefix` returns
    the prefix, and a preempting one is sent from the capture phase.
  - `packages/app/src/desktop/browser/pane/index.electron.tsx`: `handleWebviewFocus` returns
    early while the pane isn't presented.
  - `packages/desktop/capture-harness/main.js`: a page that claims Ctrl+J, and the check.
- **Re-apply:** Add the optional `preempt: true` field to the prefix on both sides, set it when a
  single-step binding's action is the bottom panel toggle, and in the preload forward it from the
  capture listener with `preventDefault` and `stopImmediatePropagation`.
- **Verify:** `(cd packages/app && npx vitest run src/desktop/browser/shortcuts.test.ts)`,
  `(cd packages/desktop && npx vitest run src/features/browser-keyboard/policy.test.ts)`, and the
  real-Electron check:
  `ELECTRON_DISABLE_SANDBOX=1 PASEO_CAPTURE_HARNESS_GROUP=automation npm run capture-harness --workspace=@getpaseo/desktop`
  (the sandbox variable only because the repo's `chrome-sandbox` isn't setuid root here).

## ctrl-t-terminal: Ctrl+T opens a tab from inside a terminal

- **Added:** 2026-10-18
- **Commit:** `custom: Ctrl+T opens a new tab from inside a terminal`
- **Why:** In the bottom panel the terminal has focus most of the time, and upstream's Linux and
  Windows Ctrl+T binding skips terminals, so Ctrl+T never opened a tab there.
- **What:** Ctrl+T opens a new tab in the focused pane, also when a terminal has focus. The shell
  no longer gets Ctrl+T (readline's transpose-chars). Rebind it in Settings → Keyboard shortcuts
  ("New tab") to get it back. macOS uses Cmd+T and was not affected.
- **Core files touched:** `packages/app/src/keyboard/keyboard-shortcuts.ts`: the
  `workspace-tab-new-ctrl-t-non-mac` binding, marked `CUSTOM(ctrl-t-terminal)`.
- **Re-apply:** Drop `terminal: false` from that binding's `when`.
- **Verify:** `(cd packages/app && npx vitest run src/keyboard/keyboard-shortcuts.test.ts)` and
  the desktop `e2e/task-navigation.spec.ts`, which presses Ctrl+T inside the bottom panel's
  terminal.

## chat-esc-focus: Esc after selecting chat text returns to the composer

- **Added:** 2026-10-16
- **Commit:** `custom: return to the composer with Esc after selecting chat text`
  (Esc Esc sparing the Project Manager: `custom: the Project Manager composer stops stealing the caret; Esc Esc spares it; the right sidebar lock keeps the width`, shared with pm-focus and explorer-lock)
- **Why:** After selecting text in the chat with the mouse, or after scrolling up to read,
  typing again needed a click back into the composer.
- **What:** On web and desktop, Esc with a non-empty text selection inside an agent's chat timeline
  clears the selection and focuses that agent's composer. It does nothing when focus is in an
  input, a menu, or a dialog, when the key has a modifier, or when a shortcut already handled Esc
  with `preventDefault`. Esc's other jobs still run on the same press: if Interrupt agent is bound
  to Esc and the agent is running, that Esc also interrupts it. Native has no mouse selection and
  renders the plain surface.
  Esc reaches the composer on the first press since 2026-11-03, through two fixes outside this
  module. The user binds Focus message input to `Escape` and Interrupt agent to `Escape Escape`
  (Settings > Shortcuts). The shortcut resolver used to let the chord win the prefix: the first
  Esc was swallowed waiting for the second, so Esc only reached the composer through this
  module's selection rule. Now a single combo fires at once when every chord sharing its first
  key only repeats that key, and the chord stays armed: Esc focuses the composer, Esc Esc also
  interrupts. Other chords (`Ctrl+W S`) still win their prefix. A click ends a pending chord, so
  Esc, click, Esc is two single presses and does not interrupt the agent. And a hover card opened
  only by the pointer (file links in the chat, the composer's status line, the context meter)
  closes on Esc without taking the key; before, it swallowed the first Esc.
  Enter also focuses the composer when focus sits in the chat (not on a button or link inside it)
  or nowhere, and scrolling the chat back to the bottom does the same unless chat text is
  selected. With several chats on screen (Desk panes), only the chat last clicked or scrolled
  reacts when nothing is focused.
  Since 2026-11-21, Focus message input lands in the central composer (the focused pane's agent
  tab or draft, a Desk pane, an embedded agent screen), never in a side panel's: the Project
  Manager tab and any agent dragged into Explorer. The Explorer dock is always "pane focused", so
  its composer competed with the central one. With the caret in it, its focus handler had the
  higher priority (200 vs 100) and Esc left the caret there; with nothing focused, the newest
  registration won. Composers under `SecondaryComposerProvider` now take the focus action at
  priority 50, so they get it only when no primary composer is active (a side panel alone on
  screen still gets the caret). The same goes for Esc after selecting text, Enter and scrolling to
  the bottom in a side panel's chat: they dispatch Focus message input instead of focusing their
  own composer. Esc Esc interrupts the agent whose composer held the caret when the sequence
  started: the first Esc records that composer when it moves the caret away, and for the chord
  window (`CHORD_TIMEOUT_MS`) the side panel's interrupt handler runs first (priority 300). A side
  panel only interrupts from its own caret or that origin, so Esc Esc in the central chat no
  longer falls through to a running Project Manager when the central agent is idle. Primary
  composers keep their old priorities, so embedded composers behave as before.
  Since 2026-11-21 (later the same day), Esc Esc never stops the Project Manager: its tab's
  `SecondaryComposerProvider` passes `interruptsOnEsc={false}`. From its composer, Esc and Esc Esc
  both move the caret to the central composer; the second Esc still reaches the Project Manager's
  interrupt handler (its caret or origin, priority 300), which swallows it without interrupting,
  so the central composer that just took the caret does not stop its own agent either. The Stop
  button is the way to stop the Project Manager. An agent dragged into Explorer keeps the
  interrupt, and Esc Esc in the central composer still stops the central agent.
- **Files:** `packages/app/src/chat-esc-focus/`: `model.ts` (pure Esc rules), `registry.ts`
  (composers register their focus function per server and agent), `surface.web.tsx` (window
  keydown listener, bubble phase), `surface.tsx` (native passthrough), `types.ts`. No conflict risk.
  `packages/app/src/composer/esc-focus-target.tsx` (`SecondaryComposerProvider`, the focus and
  interrupt priorities, the Esc origin, `useComposerEscRouting`) and its test.
- **Core files touched:** `agent-stream/view.tsx` renders `ChatEscFocusSurface` in place of
  `AssistantSelectionCopySurface` (it wraps that surface, so JSX depth stays the same);
  `components/ui/hover-card.tsx` (`keyPressed`) closes a card without focus inside on Esc and
  returns `false`; `keyboard/keyboard-shortcuts.ts` (`resolveInitialChordStep`,
  `isRepeatedKeyChord`) fires the single combo before a repeated-key chord;
  `hooks/use-keyboard-shortcuts.ts` resets a pending chord on `pointerdown`;
  `composer/index.tsx` calls `useRegisterChatComposerFocus(serverId, agentId,
focusMessageInputForKeyboardAction)`; `agent-stream/view.tsx` passes its `isNearBottom` state
  to the surface. Side panels: `composer/index.tsx` (`ComposerKeyboardRegistration`) drops
  `agent.interrupt` and `message-input.focus` from its handler and calls `useComposerEscRouting`;
  `composer/focused-composer.ts` exports `composerIdHoldingCaret`;
  `keyboard/keyboard-action-dispatcher-context.tsx` adds `useOptionalKeyboardActionDispatcher`;
  `screens/workspace/explorer-sidebar.tsx` wraps the dock's `WorkspacePanelHost` in
  `SecondaryComposerProvider` (as does the custom `assistant-sidebar/panel.tsx`, with
  `interruptsOnEsc={false}`).
- **Re-apply:** Wrap the chat timeline's selection-copy surface in a DOM element the Esc listener
  can test the selection against, and keep `enabled={!readOnly}`. In the composer, register the
  same focus function the `message-input.focus` keyboard action uses, keyed by server and agent.
  Leave the `agent.interrupt` binding untouched. In the hover card, an Esc with focus outside the
  card closes it and returns `false`. In `resolveInitialChordStep`, when a single combo matches
  and every advancing chord candidate repeats one combo, return the single match with the chord
  armed and `preventDefault: false`. In `useKeyboardShortcuts`, a capture `pointerdown` listener
  resets a pending chord. For side panels, register the composer's `message-input.focus` and
  `agent.interrupt` in their own handlers: a composer under the Explorer dock takes focus at a
  priority below every primary composer, and interrupt at one above them, active only while its
  input holds the caret or it was the caret holder the last focus action moved away from (within
  the chord timeout). Its chat's Esc/Enter/scroll dispatch `message-input.focus`. The Project
  Manager tab's provider sets `interruptsOnEsc={false}`: its interrupt handler stays registered
  and active the same way but returns `true` without interrupting.
- **Verify:** `(cd packages/app && npx vitest run src/chat-esc-focus/model.test.ts
src/composer/esc-focus-target.test.tsx src/keyboard/keyboard-shortcuts.test.ts)` and `(cd packages/app && npx vitest run --project
browser src/components/ui/hover-card.browser.test.tsx)` (the update script runs them). With
  `Escape` bound to Focus message input, click a sidebar row and press Esc once: the caret is in
  the composer; click the chat and press Esc again within a second: the caret returns and the
  agent keeps running. In the app, select a word in an agent reply, press Esc: the selection clears
  and the caret is in that agent's composer. Click the chat background and press Enter: the
  caret is back in the composer. Scroll up, then scroll back down: the caret returns.
  With the Project Manager open in the Explorer sidebar, click its composer and press Esc: the
  caret is in the central tab's composer. Click the sidebar's chat text, select a word, press Esc:
  same. With the Project Manager running, click its composer and press Esc: the caret is in the
  central composer and the Project Manager keeps running; click it again and press Esc Esc: same,
  and the central agent keeps running too. Its Stop button stops it. Esc Esc in the central
  composer of a running agent stops that agent.

## chat-code-run: Run button on suggested shell commands

- **Added:** 2026-10-16
- **Commit:** `custom: run suggested shell commands from chat code blocks`
- **Why:** Agents often suggest a command (`! gh auth login -h github.com -p https -w`). Running it
  meant copying it into the composer by hand.
- **What:** In an agent's chat, code blocks get a Run (play) button left of Copy. It shows for
  `bash`, `sh`, `shell`, `zsh`, `console`, and `shellsession` blocks of up to 12 command lines, and
  for unlabeled blocks of one line. A leading `$ ` or `!` prompt marker is stripped; in a
  transcript with `$ ` prompts, only the prompted lines run. Clicking it runs the command exactly
  as typing `!<command>` in that agent's composer does: the shell-command plugin's `sh` command,
  with output in a Terminal card. The button is hidden when the agent's host lacks the
  shell-command plugin, in read-only subagent views, and in markdown outside a chat.
- **Files:** `packages/app/src/chat-code-run/`: `model.ts` (which blocks are runnable, prompt
  stripping), `context.tsx` (`ChatCodeRunProvider` resolves `!<command>` against the agent's plugin
  slash commands and runs it), `run-button.tsx`. No conflict risk.
- **Core files touched:** `components/highlighted-code-block.tsx` renders `CodeBlockRunButton`
  before the top `CopyButton`; `panels/agent-panel.tsx` wraps `AgentStreamView` in
  `AgentStreamSection` with `ChatCodeRunProvider`.
- **Re-apply:** Provide the agent's server, workspace, and agent ids above the chat stream of the
  agent panel. In the provider, use `usePluginClientSlashCommands` and
  `resolvePluginClientSlashCommand({ text: "!" + command })`, then
  `executePluginClientSlashCommand`, the same calls the composer's submit path uses. Place the
  button absolutely, one icon slot left of the code block's top Copy button, with the same
  hover visibility.
- **Verify:** `(cd packages/app && npx vitest run src/chat-code-run/model.test.ts)` (the update
  script runs it). In the app, ask an agent for a ```bash block with `! echo hi`, hover the block,
click Run: a Terminal card with `hi` appears and the agent receives nothing.

## desk-pane-actions: pane toolbar buttons, Desk tab moves and launch shortcuts in Tasks mode

- **Added:** 2026-10-16
- **Commit:** `custom: Desk pane toolbar, tab moves and launch shortcuts`
- **Why:** Splitting a pane took three clicks through the "…" menu, archiving a session from a
  Desk meant leaving it, tabs could not change Desk, and Ctrl+T / Ctrl+Shift+T did nothing in
  Tasks mode because the workspace screen that handles them is not mounted there.
- **What:**
  - The pane toolbar shows **Split right** and **Split down** as direct buttons (the "…" menu is
    gone) in both modes. When the pane's focused tab is an agent, an **Archive session** button
    follows. In a workspace the archived agent's tab drops out on reconciliation; in a Desk the tab
    reference closes too.
  - A Desk tab's context menu ends with **Move to ›** listing the other Desks. The tab leaves the
    current Desk and opens kept (not preview) in the target, which stays unselected.
  - In Tasks mode Ctrl+Shift+T opens a terminal, Ctrl+T the new-tab launcher, and the agent/browser
    launch actions open drafts/browsers, all in the Desk's focused pane with the scope workspace.
    The handler takes both action families: the command center sends `workspace.agent.new` /
    `workspace.browser.new`, the "New agent" / "New browser" shortcuts send
    `workspace.tab.target.agent` / `workspace.tab.target.browser`.
- **Core files touched:** `screens/workspace/workspace-desktop-tabs-row.tsx` (direct split buttons,
  `PaneArchiveAgentButton`, `usePaneArchiveAgentTab`, reserved width, Move to submenu),
  `screens/workspace/workspace-tab-owner.ts` (`WorkspaceTabMoveProvider` context). Desk side:
  `task-navigation/desks-store.ts` (`moveTabToDesk`), `desk-screen.tsx` (provides the move menu and
  the launch-shortcut `enabled` flag), `new-tab-menu.tsx` (launch shortcut handler).
- **Re-apply:** Replace the split dropdown in `WorkspacePaneToolbarActions` with two
  `ToolbarButton`s using the same test IDs and shortcut hints, and double the split actions'
  reserved width. Add the archive button only for `host === "main"` agent tabs; archive through
  `useArchiveAgent`, and close the tab only when a Desk owner resolver is present (closing a
  workspace agent tab would archive it a second time). The Move to submenu reads an optional
  context that only DeskScreen provides, so the workspace tab menu is unchanged. Register the
  launch actions inside `DeskLauncherProvider`, gated on the Desk screen being focused.
- **Verify:** `store.test.ts` covers `moveTabToDesk`. The second test in desktop
  `e2e/task-navigation.spec.ts` checks the split buttons, the archive button, Ctrl+Shift+T and
  moving a tab between Desks. Both are already registered in the update script.

## task-sidebar-actions: idle limit, row menu and archived sessions in the Tasks sidebar

- **Added:** 2026-10-16
- **Commit:** `custom: Tasks sidebar idle limit, row menu and archived list`, then
  `custom: Tasks sidebar idle group opens on 30 minutes and pages by 5`
- **Why:** Old idle sessions buried the rest of the Tasks sidebar, task rows had none of the
  workspace row's everyday actions, and archived sessions could only be found in History.
- **What:**
  - Idle limit: in every sort (only **Attention first** until
    [task-idle-divider](#task-idle-divider-expand--collapse-on-the-line-under-the-pinned-tasks)),
    the idle tasks open on the 5 newest that changed in the last 30 minutes. The toggle row at the
    end of the Idle group (of the list, in the other sorts) (the workspace sidebar's toggle, with a label
    override) pages: **Show next 5** reveals the next five whatever their age, then **Show N more**
    reveals the rest, and **Show less** folds back to the opening limit. The crew holding the
    selected task is never hidden and does not count. Searching or choosing the Idle filter shows
    every idle task. Ctrl+1..9 number only visible rows.
  - Row menu: right-clicking a task opens the workspace row's context menu for its workspace:
    Copy path, Copy branch name (git), **Rename session**, Mark as read/unread, Labels, Open in file
    manager and **Archive session**. Rename and archive act on the agent. Mark as unread appears only
    on the workspace's newest finished root agent, because that is the one the daemon marks.
    Pin is the session pin from [task-pins](#task-pins-pinned-sessions-under-the-tasks-filters).
  - Archived: an **Archived** filter loads archived sessions from agent history (all hosts, paged,
    with Load more) plus sessions archived in this app session. Search and project selection apply.
    Clicking one opens it in the Desk, where the archived callout offers Unarchive. The count shows
    once loaded. Sessions whose workspace is archived or hidden are not listed.
- **Files:** `task-navigation/task-row-menu.tsx` (actions and rename modal),
  `task-navigation/use-archived-tasks.ts`, `limitIdleTasks` and `markableUnreadTaskKeys` in
  `task-navigation/model.ts`, rows in `task-navigation/sidebar.tsx`.
- **Core files touched:** `components/sidebar/sidebar-workspace-menu.tsx` gains an optional
  `renameLabel`; `components/sidebar/sidebar-group-toggle-row.tsx` gains an optional `label`.
- **Re-apply:** Wrap the task row's open button in `SidebarWorkspaceContextMenu` with the row's
  workspace entry, passing the middle-click ref as `triggerRef`. Keep one sidebar-level actions
  object and rename modal so rows stay memoized. Apply `limitIdleTasks` only to the attention
  sort's idle group, before flattening. Fetch history only while the Archived filter is selected.
- **Verify:** `model.test.ts` covers the idle limit and markable-unread rule. The second test in
  desktop `e2e/task-navigation.spec.ts` covers the row menu, Rename session, and the Archived
  filter after archiving. Both are already registered in the update script.

## history-content-search: History search finds sessions by what was said

- **Added:** 2026-10-16
- **Commit:** `custom: History search matches session messages`
- **Why:** Upstream History search matches only workspace, title, branch and project names, on
  purpose: the daemon doesn't keep every transcript loaded, so searching them would give partial
  results. A small full-text index makes message search complete.
- **What:**
  - The daemon keeps `$PASEO_HOME/history-search.db`, a SQLite FTS5 index on Node's built-in
    `node:sqlite` (no new dependency). It holds only user prompts and agent replies, not tool
    calls or output. About 5 MB for 200 sessions.
  - New turns are indexed from the timeline 2 s after each turn ends. 30 s after daemon start, a
    one-time backfill reads each stored session not indexed yet from its Claude transcript or
    Codex rollout (live and archived). Messages are keyed by content hash, so re-indexing never
    duplicates them. Other providers are indexed only from their live turns.
  - History search keeps the name match and also returns sessions with a message containing every
    query word (prefixes, case and accents ignored). Those rows show the best matching excerpt
    under the title with a user or bot icon and the words highlighted.
  - The query takes operators, for names and messages alike: `"at once"` (adjacent whole words),
    `relay OR tunnel` (also `|`, binds tighter than the implicit AND), and `-word` / `-"phrase"`
    (drops the session if its names or any of its messages mention it). Lowercase `or` is a word.
    Required terms must all land in one message; names still match on their own, with typo
    tolerance for unquoted terms only. A collapsed "Search syntax" toggle under the search field
    lists them (English only).
  - If the database fails to open, the daemon logs a warning and search stays name-only.
- **Files:** `packages/server/src/server/history-content-index.ts` (schema, search, snippet
  ranges), `history-content-indexer.ts` (turn-end indexing, backfill, transcript parsers),
  `packages/protocol/src/search/history-query.ts` (query operators, shared by daemon and app),
  app `components/history-search-syntax.tsx` (the syntax toggle).
- **Core files touched:** `server/bootstrap.ts` opens and closes the indexer;
  `server/session.ts` `collectFetchAgentsEntries` ORs content matches into the History search;
  `server/agent-history-search.ts` matches names against the parsed query (`matchAgentHistoryNames`);
  `protocol/src/messages.ts` adds optional `contentMatch` to directory entries;
  app `hooks/use-agent-history.ts`, `hooks/use-aggregated-agents.ts` and
  `components/agent-list.tsx` carry and render it, and highlight `historyQueryHighlightText` so
  operators and excluded words are not marked; `screens/sessions-screen.tsx` renders
  `<HistorySearchSyntax isVisible={isSearchSupported} />` under the filter row.
- **Re-apply:** Call `openHistoryContentIndexer` in bootstrap after agent storage initializes and
  its stop function at shutdown. Where History filters by search, `parseHistoryQuery(search)` once
  per request and run `getActiveHistoryContentIndex()?.search(query)`. Drop an entry when
  `matchAgentHistoryNames` says `excluded` or its id is in `excludedAgentIds`; otherwise keep it
  when names match or it has a content match, attaching `contentMatch`. Keep `contentMatch`
  optional on the wire. In the app, map `entry.contentMatch` onto the row's agent and render it in
  `SessionRow`.
- **Verify:** `history-content-index.test.ts`, `agent-history-search.test.ts` (server) and
  `search/history-query.test.ts` (protocol) are registered in the update script. By hand: search
  History for a word only said in a conversation, then for `"at once"` and `"at once" -qa`.

## task-state-settle: Tasks sidebar states hold for a second before changing

- **Added:** 2026-10-16
- **Commit:** `custom: Tasks sidebar settles task states for a second`
- **Why:** An agent's turn opens and closes many times a second during tool calls, so its row
  jumped between "In progress" and the Idle or review groups and its signal flickered.
- **What:** Each task's shown state changes only after the new live state has held for 1 s
  (`SETTLE_TASK_STATE_MS`). A flip that reverts within the second never shows. A task seen for the
  first time, and a change to Needs you or Failed, show at once. Sections, counts, filters, the
  row signal and label all read the shown state.
- **Files:** `settleTaskStates` in `task-navigation/model.ts` and the timer hook
  `task-navigation/use-settled-task-states.ts`; `sidebar.tsx` passes the shown states to
  `buildTaskTree` through its optional `states`. New code; no core files touched.
- **Re-apply:** Call `useSettledTaskStates(agents)` in `TaskNavigationSidebar` and pass the result
  as `states` to `buildTaskTree`.
- **Verify:** `model.test.ts` covers settling and is already registered in the update script.

## media-pause: voice mode and dictation pause playing media

- **Added:** 2026-10-16
- **Commit:** `custom: pause playing media during voice mode and dictation`
- **Why:** Music playing while you talk gets picked up by the mic and drowns out the reply.
- **What:** On Linux desktop, when voice mode starts (composer or sidebar voice) or dictation
  starts recording, every MPRIS player reporting `Playing` is paused. When the last of them ends,
  the players Paseo paused are resumed 2.5 s later (a Bluetooth headset needs that long to leave
  its low-quality Handsfree mode; resuming sooner plays the first moment through it), unless they are no longer `Paused` (you stopped or
  restarted one meanwhile). Wake dictation (always-listening) does not pause media, since its mic
  stays open. A reloaded or closed window releases its hold. Players are reached with `gdbus`
  (part of GLib, so no new dependency). Other platforms do nothing.
  Turning the volume down through PipeWire instead of pausing was tried on 2026-10-22 and rolled
  back at the user's request: the original pause and resume is what they want.
- **Files:** `packages/desktop/src/features/media-pause.ts` (MPRIS bus, pause/resume holders,
  IPC), `packages/app/src/media-pause/index.ts` (`usePauseMediaWhile`).
- **Core files touched:** desktop `main.ts` calls `registerMediaPauseHandlers`; `preload.ts`
  exposes `media.setCaptureActive`; app `desktop/host.ts` types it; `contexts/voice-context.tsx`
  holds the pause while the runtime's `isVoiceMode` is true; `hooks/use-dictation.ts` holds it
  while `status === "recording"`.
- **Re-apply:** Re-add the IPC registration next to the file opener in `main.ts`, the preload
  `media` bridge, and the two `usePauseMediaWhile` calls. The sidebar voice session runs on the
  same voice runtime, so the voice-context call covers it.
- **Verify:** `packages/desktop/src/features/media-pause.test.ts` is registered in the update
  script. By hand: play music, start dictation, it pauses; stop, it resumes.

## cli-dictation: `paseo speech dictate` and `paseo speech wake` outside the app

- **Added:** 2026-10-17
- **Commit:** `custom: paseo speech dictate and wake, for keyboard shortcuts`
- **Why:** Use Paseo's dictation in any app, from a global keyboard shortcut, without copying the
  speech code out of Paseo. The daemon already does the recognition, so the CLI is a second
  client of the same dictation stream and picks up every improvement to it.
- **What:** `dictate` opens the default mic with `pw-record` (16 kHz mono PCM, the app's format)
  first and connects to the daemon while you talk, buffering the audio until then; 100 ms
  segments stream as they are recorded. On Ctrl+C/SIGTERM it finishes the stream, prints the
  text and copies it with `wl-copy`. `wake` listens until stopped and runs the app's
  `WakeDictationController`: each energy-bounded utterance is transcribed, "wake up" starts
  capturing, and a spoken "done" copies what was said before it. The wake log
  (`$XDG_RUNTIME_DIR/paseo-wake.log`) shows each utterance as `Heard:`, to see why a phrase was
  missed. Both take `--toggle` (stop the running
  one, found by `$XDG_RUNTIME_DIR/paseo-<command>.pid`, or start one), `--no-copy`, `--notify`
  (`notify-send`, for use without a terminal) and `--home`/`--host`. Media is not paused (that
  lives in Electron). Stopping `wake` mid-capture drops the uncopied text. A daemon restart ends
  `wake` with an error notification; start it again.
- **Files:** `packages/cli/src/commands/speech/{shared,dictate,wake}.ts` and `shared.test.ts`.
  `custom/bin/paseo-speech` runs them from anywhere (keyboard shortcuts have no nvm `node` on
  PATH and no `~` expansion). Symlink it into `~/.local/bin` as `paseo-dictate` and `paseo-wake`;
  the name picks the command. With no arguments it runs `--toggle --notify --home ~/.paseo`,
  logging to `$XDG_RUNTIME_DIR/paseo-<command>.log`. For a fast shortcut it stops a running
  command itself in bash, and starts by running an esbuild bundle of
  `custom/bin/paseo-speech.entry.ts` with plain node (~0.5 s to recording, against several
  seconds through `tsx` and the full CLI). The bundle is `packages/cli/dist/paseo-speech.mjs`,
  rebuilt when the CLI sources or the workspace `dist` folders are newer; it must sit in
  `packages/cli/dist` because bundled code resolves `../package.json` and `require()` relative
  to its own file. Like the CLI, it reads `@getpaseo/client` from `packages/client/dist`, so run
  `npm run build:client` after changing the shared controller.
- **Core files touched:** `packages/cli/src/commands/speech/index.ts` adds both subcommands to
  the `speech` group. `packages/client/package.json` exports `./wake-dictation`, and
  `packages/client/src/wake-dictation.ts` (moved from the app's
  `always-listening/controller.ts`) holds the controller the app sidebar toggle also imports.
- **Re-apply:** Add `createDictateCommand()` and `createWakeCommand()` to the `speech` command
  group and re-add the client export. If upstream changes the `dictation_stream_*` client calls,
  update `DictationUpload`.
- **Verify:** `shared.test.ts` and the client's `wake-dictation.test.ts` are in the update
  script. By hand: `paseo-dictate`, speak, run it again; the text is on the clipboard. `paseo-wake`,
  say "wake up", a sentence, "done"; the sentence is on the clipboard. `paseo-wake` again stops it.

## title-max-four-words: agent and workspace titles stay at four words

- **Added:** 2026-10-18
- **Commit:** `custom: limit generated agent titles to four words`
- **Why:** Long titles overflow tabs and the sidebar; four words are enough to tell tasks apart.
- **What:** The provisional title (first line of the prompt) and the generated workspace title
  are cut to four words. The title prompt says "at most 4 words", and the result is clamped in
  code in case the model or a custom title style ignores it. Explicit and manually renamed titles
  are not limited. `~/.paseo/config.json` also pins `agents.metadataGeneration.providers` to
  `claude-haiku-5-5` (local config, not in the repo).
- **Core files touched:** `packages/server/src/server/agent/create-agent-title.ts` (adds
  `clampTitleWords`) and `packages/server/src/server/worktree-branch-name-generator.ts` (title
  prompt and clamp).
- **Re-apply:** Run `clampTitleWords` on the derived prompt title and on the generated `title`,
  and replace the "about 4 words" line in the title style with a hard 4-word limit.
- **Verify:** `cd packages/server && npx vitest run src/server/session.create-agent-title.test.ts --bail=1`
  (in the update script). A new agent from a long prompt gets a tab title of four words or fewer.

## desk-explorer: the Explorer sidebar in Tasks mode

- **Added:** 2026-10-18
- **Commit:** `custom: Explorer sidebar in Tasks mode`
- **Why:** DeskScreen replaced the workspace screen without its Explorer toggle, so Tasks mode had
  no Files or Changes sidebar and Ctrl+E did nothing.
- **What:** The Desk header shows the Explorer toggle; it and Ctrl/Cmd+E show the focused task's
  workspace Explorer docked at the right, with the same width, tabs and resize handle as in the
  workspace view. Its tabs and width are the workspace's, but open or closed belongs to each Desk
  tab: a new tab starts closed, switching a draft's project with Up keeps the tab's state, and the
  workspace view keeps its own. Changes, folder links and plugins that reveal the workspace's
  Explorer open it for the focused tab too. Files and diffs
  opened from it become Desk tabs in the focused pane. Its + menu launches into the Desk. Dragging
  tabs between the Explorer and Desk panes does nothing.
- **Files:** `packages/app/src/task-navigation/desk-explorer.tsx` (`useDeskExplorer`,
  `DeskExplorerDock`).
- **Core files touched:** `components/split-container.tsx` takes an optional
  `externalExplorerSidebar` (`{ workspaceKey, render }`) that replaces its own dock and keys the
  dock width by that workspace. `task-navigation/desk-screen.tsx` renders the toggle, passes the
  dock, and registers `sidebar.toggle.right`.
- **Re-apply:** In SplitContainer, when `externalExplorerSidebar` is set, render the resize handle
  and dock column as for its own Explorer pane but call `render()` for the content, and read and
  write `explorerSidebarWidthByWorkspace` under the external key. The Desk dock reads the
  workspace's layout from `useWorkspaceLayoutStore` (`selectExplorerSidebarPaneId`) and wraps
  `ExplorerSidebarDock` in null `WorkspaceTabOwnerProvider` / `WorkspaceTabMoveProvider` so the
  Desk's owner map and Move to Desk never apply to workspace tab ids. Keep visibility in the Desk
  (`explorerTabIds`, pruned by `withLayout`, carried over when a retarget changes a tab id), never in
  the workspace layout: reading the workspace's visibility made Up in a draft open the Explorer
  whenever the next project had it open. The dock still needs the workspace's Explorer pane, so
  create it hidden when missing. Follow the workspace's visibility only on a closed-to-open change
  for the same workspace key. Compact layouts keep `toggleExplorerSidebar`.
- **Verify:** `task-navigation/store.test.ts` covers the per-tab state. The third test in desktop
  `e2e/task-navigation.spec.ts` (both already in the update script) opens the Explorer from the
  Desk header, toggles it with Ctrl+E, checks a new tab starts closed and the task tab reopens it,
  and checks the workspace view stays closed.

## commit-selection: commit or discard the files checked in Changes

- **Added:** 2026-10-18
- **Commit:** `custom: commit and discard selected files from Changes`
- **Why:** The Changes sidebar could only commit everything (the header Commit action runs
  `git add -A`). Splitting work into commits, or throwing away part of it, meant leaving Paseo.
- **What:** In the Explorer's Changes tree, on the Uncommitted comparison, every file and folder
  row ends with a checkbox. A folder checks or clears every file under it and shows a dash when
  only some are checked. Nothing is checked when the app starts; the selection survives switching
  tabs and drops files that stop being changed. Below the tree, **Select all**, **Select none** and
  **Discard selected** (after a confirm dialog) act on the selection, and a message box with a
  **Commit N files** button commits only the checked files. Other changes, staged or not, stay as
  they were. A rename commits and discards both its paths. Hidden on daemons without the feature.
- **Files:** `packages/app/src/git/commit-selection/` (`model.ts` selection rules, `store.ts`,
  `use-commit-selection.ts`, `checkbox.tsx`, `commit-box.tsx`).
- **Core files touched:**
  - Protocol: `CheckoutCommitRequestSchema` gets optional `paths`; `server_info.features` gets
    `checkoutCommitPaths`.
  - Server: `utils/checkout-git.ts` `commitChanges` takes `paths` (`commitSelectedPaths`);
    `session/checkout/checkout-session.ts` passes `msg.paths`; `websocket-server.ts` advertises
    the feature.
  - Client: `daemon-client.ts` `checkoutCommit` sends `paths`.
  - App: `git/actions-store.ts` `commit` takes `message` and `paths`; `git/file-header.tsx` and
    `git/diff-folder-row.tsx` render `RowCommitCheckbox` after the diff stat;
    `git/changed-files-tree.tsx` takes `commitSelection`; `git/diff-pane.tsx` builds the selection
    for the tree presentation and renders `CommitBox` above the Commits section.
- **Re-apply:** On the server, stage only the selected paths that exist in the worktree or the
  index (`git add -A`), then `git commit --only -- <all selected paths>`, always with
  `--literal-pathspecs`. A staged rename's old path is in neither the index nor the worktree, so it
  must skip `git add` but stay in the commit pathspecs. While a merge, cherry-pick or revert is
  pending (`MERGE_HEAD`, `CHERRY_PICK_HEAD`, `REVERT_HEAD`), git refuses `--only` ("cannot do a
  partial commit during a merge"): stage the selection and commit the whole index, which
  concludes the operation. In the app, gate on
  `features.checkoutCommitPaths`, enable only for the tree presentation on the uncommitted
  comparison, and keep row checkboxes as primitive props (state + stable callback) so the rows'
  memo and the react-perf lint rules hold. Discard reuses `checkout.discard_changes`.
- **Verify:** `commit-selection/model.test.ts`, the `commitChanges with paths` server suite and
  `e2e/browser/changes-commit-selection.spec.ts` are in the update script. The browser test checks
  folder selection, mixed state, Select all/none, a partial commit, and a dismissed then accepted
  discard. Needs a daemon from this build: restart the daemon after installing.

## history-ai-search: ask History which session answers a question

- **Added:** 2026-10-18
- **Commit:** `custom: History AI search`
- **Why:** Finding a past session by keywords means guessing the words and the day it happened.
  An agent can do it by reading candidate sessions and judging them; this puts that in History.
- **What:**
  - An **Ask AI** field under History search. Enter sends the question, the list is replaced by
    the picks, best first, each with a one-line reason under its title. Clearing the field brings
    the History list back. A status line shows the keyword searches and the date range the model
    chose, or the error.
  - The daemon makes two calls to the metadata model, the same one that writes agent titles
    (`agents.metadataGeneration.providers`, here `claude-haiku-5-5`). The first turns the question
    into up to 6 keyword queries in the History search syntax plus an optional date range. Those
    run against the [history-content-search](#history-content-search-history-search-finds-sessions-by-what-was-said)
    index and session titles, and the 30 sessions found by the most queries become candidates. A
    dated question with few hits is filled with that period's other sessions. The second call
    reads each candidate's title, dates, opening request and matching messages, and picks at most
    8 with a reason in the question's language.
  - About 20 s per question. Results are cached for 5 minutes per question. With several hosts,
    each host searches its own History and the lists are interleaved.
  - Hidden on hosts without `features.historyAiSearch`.
- **Files:** `packages/server/src/server/history-ai-search.ts` (prompts, candidate collection,
  pick mapping) with `history-ai-search.test.ts`; app `hooks/use-history-ai-search.ts` and
  `components/history-ai-search.tsx` (field, status, results panel). New files; no conflict risk.
- **Core files touched** (each marked `CUSTOM(history-ai-search)`):
  - Protocol `messages.ts`: `history.ai_search.request` / `.response` schemas in the session
    unions, their types, and `features.historyAiSearch`.
  - Server: `session.ts` `handleHistoryAiSearch` and `dispatchHistoryAiSearchMessage` (chained in
    `dispatchWorkspaceLifecycleMessage` because the top-level dispatch chain is at the complexity
    limit); `history-content-index.ts` `firstUserMessage`; `websocket-server.ts` advertises the
    feature; `authorization/operation-permissions.ts` maps both messages to `workspace.read`.
  - Client `daemon-client.ts`: `searchHistoryWithAi` (180 s timeout).
  - App: `hooks/use-agent-history.ts` exports `toAggregatedHistoryAgents` (the entry mapping
    `fetchAgentHistoryPage` used inline); `hooks/use-aggregated-agents.ts` adds `aiReason`;
    `components/agent-list.tsx` adds `orderBy="relevance"` (no date sections) and
    `HistoryAiReasonLine`; `screens/sessions-screen.tsx` calls `useHistoryAiSearch` and wraps the
    host-error banner and the list states in `<HistoryAiSearchPanel>`, which shows them only while
    no question is submitted.
- **Re-apply:** Add the RPC pair with `requestId`, `question` in and `results: {entry, reason}[]`,
  `queries`, `since`, `until`, `error` out, and gate it on a feature flag. In the session, list
  agents like History does (`includeArchived`, `includeUnavailablePersisted`), run
  `runHistoryAiSearch` with `createAgentStructuredTextGeneration` (no focused selection, cwd the
  home dir), and build each pick's project placement. In the app, keep the History list as the
  panel's children so a submitted question swaps it for the picks.
- **Verify:** `history-ai-search.test.ts` is in the update script. By hand, on a daemon from this
  build: open History, type a question in Ask AI (for example "relatório de melhorias para android
  de hoje") and press Enter. After about 20 s the picks appear with reasons, and the status line
  lists the searches and the date.

## diff-stat-uncommitted: the workspace diff stat counts what `git status` shows

- **Added:** 2026-10-18
- **Commit:** `custom: workspace diff stat counts only uncommitted changes`
- **Why:** The composer pill and the sidebar rows counted the branch against its base
  (`origin/main` on a main checkout), so local commits not yet pushed inflated the number and it
  never matched the Uncommitted count in the Changes sidebar.
- **What:** The workspace diff stat (composer pill, sidebar workspace rows) is the tracked diff
  against HEAD plus the lines of untracked files. Committing makes it drop; pushing does not change
  it. A repository without commits compares against the empty tree. Needs a daemon from this build.
- **Core files touched:** `packages/server/src/utils/checkout-git.ts`
  (`getCheckoutShortstatUncached`, marked `CUSTOM(diff-stat-uncommitted)`; the comparison-ref
  helper it used is removed). Upstream tests that asserted the branch diff in
  `checkout-git.test.ts` and `checkout-git-ref-derived.test.ts` now expect only uncommitted work.
- **Re-apply:** In the uncached shortstat loader, drop the comparison-ref and merge-base lookup and
  run `git diff --shortstat HEAD` (the empty tree when `rev-parse --verify HEAD` fails), keeping the
  untracked-line count. Leave refresh triggers alone: a commit rewrites `.git/index`, which already
  schedules a worktree refresh. Fix the upstream shortstat tests to the new numbers.
- **Verify:** The shortstat tests are in the update script. By hand, after restarting the daemon:
  on a checkout with unpushed commits and a few edits, the composer pill matches the Uncommitted
  total in Changes, and committing brings it to zero.

## bottom-panel-warp: a new bottom panel opens Warp

- **Added:** 2026-10-19
- **Commit:** `custom: a new bottom panel opens Warp`
- **Why:** The bottom panel is where Warp gets used, so opening a terminal there and then switching
  to Warp was a wasted step every time.
- **What:** When Ctrl+J (or the sidebar button) creates the bottom panel, its launcher tab becomes
  the Warp plugin panel, which turns itself into the Warp tab, in workspace mode and in Tasks mode.
  It falls back to a terminal outside Electron or when the workspace's host doesn't have the Warp
  plugin installed. A panel that already exists is only shown or hidden, as before.
- **Files:** `packages/app/src/workspace-tabs/bottom-panel-default.ts` and its test.
- **Core files touched** (marked `CUSTOM(bottom-panel-warp)`):
  - `packages/app/src/screens/workspace/workspace-screen.tsx`: `handleBottomPanelToggle`.
  - `packages/app/src/task-navigation/new-tab-menu.tsx`: the `workspace.bottom-panel.toggle` handler.
- **Re-apply:** Where a `created` bottom panel fills its launcher tab with `createTerminal`, first
  call `resolveBottomPanelWarpTarget({ serverId, plugins: pluginRegistry.getSnapshot(),
isElectron: getIsElectron() })`. If it returns a target, retarget the launcher tab to it
  (`replaceWorkspaceTabTarget` in the workspace screen, `useDesksStore.getState().updateTab` in
  Tasks mode) instead of creating the terminal.
- **Verify:** `(cd packages/app && npx vitest run src/workspace-tabs/bottom-panel-default.test.ts)`.
  In the app, close every tab in the bottom panel and press Ctrl+J: a Warp prompt opens there.

## shell-command-composer: history and Tab completion for `!<command>`

- **Added:** 2026-10-19
- **Commit:** `custom: history and Tab completion for !<command>`
- **Why:** Typing `!<command>` (see [shell-command](#shell-command-run-command-from-the-chat))
  had no shell conveniences: every command was typed in full, and running one again meant finding
  its card.
- **What:** On a one-line composer text that starts with `!`:
  - **Up / Down** walk the commands run before in this project, newest first. What is typed after
    `!` filters them by prefix, like zsh's history-beginning-search (`!git` + Up shows only `git`
    commands). Down past the newest restores the typed text. Up on an empty composer still selects
    the last message for rewind.
  - **Tab** completes. The list only opens on Tab, never while typing. With the cursor at the end,
    past commands that extend the line come first; then files and folders for the word under the
    cursor, resolved on the agent's host like a shell does (`src/co`, `~/`, absolute paths;
    dotfiles only after a `.`; names with spaces come back escaped). A lone `!` lists history only.
    A single match applies directly; several open the list (Up/Down, Tab or Enter picks, Escape
    closes). Files get a trailing space; folders a `/`, so Tab again goes deeper. Typing a space or
    leaving the word closes the list.
  - History is per project, so a project's worktrees share it. An agent without a workspace falls
    back to per-directory history. It is stored on the daemon in
    `$PASEO_HOME/plugin-data/shell-command/history.json`, newest 500 per project, so every
    device sees the same history. Run again on a Terminal card also counts.
  - Desktop and browser only: the composer gets no key events on iOS/Android.
- **Files:**
  - `custom/plugins/shell-command/`: `server/history.ts` (store, project lookup from the
    workspace, cached), `server/complete.ts` (path listing), the `history` and `complete-path`
    RPCs, and an optional `workspaceId` on `run` (also kept on the timeline row for Run again).
  - `packages/app/src/shell-command-composer/`: `model.ts` (line parsing, history stepping,
    completions) and `use-shell-command-completion.ts` (queries, list state, keys). No conflict
    risk.
- **Core files touched** (marked `CUSTOM(shell-command-composer)`):
  - `packages/app/src/hooks/use-agent-autocomplete.ts`: calls `useShellCommandCompletion`, runs
    its `onKeyPress` before the slash/@ list's, and `withShellCompletion` swaps in its list while
    open. `AgentAutocompleteKeyPressEvent` gains `hasModifier`.
  - `packages/app/src/plugins/client-slash-commands/model.ts`: exports `BANG_COMMAND_NAME`.
- **Re-apply:** In the composer's autocomplete hook (the one that owns the slash and @ lists and
  the key handler the composer calls first), call `useShellCommandCompletion` with the agent's
  server and id, the text, cursor, `setUserInput`, and the plugin slash commands. Try its
  `onKeyPress` before the existing one, and while its `isVisible` is true return its options,
  selected index, and `onSelectOption` instead of the slash/@ ones. The composer must pass
  `hasModifier` through to that handler.
- **Verify:** `npx vitest run custom/plugins/shell-command packages/app/src/shell-command-composer`
  and the shell-command e2e test (the update script runs both). In the desktop app, run `!git
status` and `!ls`, type `!g` + Up: `git status` shows. Type `!cat packages/ap` + Tab: it
  completes to `packages/app/`.

## tldr: a TLDR pill that asks the agent for a TLDR

- **Added:** 2026-10-19 (based on upstream 0.11.2, `0d61cca50`). Changed 2026-10-20: Haiku wrote
  the summary into a TLDR row; dropped the same day because the summaries were poor. The pill now
  sends the prompt to the agent.
- **Commit:** `custom: TLDR pill in the composer`
- **Why:** Agents often answer with two pages. One click asks for the short version without typing
  it.
- **What:** Each open agent's composer gets a **TLDR** pill, after the other plugin pills. Clicking
  it sends the saved message (`TLDR` until you change it, see
  [tldr-prompt](#tldr-prompt-the-tldr-pills-chevron-edits-its-message-tldr-sends-it)) to the agent
  as a normal message (`paseo.agents.ref(id).send`), so the agent answers in the chat with its full
  context. While a turn runs, it behaves like any message sent then.
- **Files:** `custom/plugins/tldr/` (client only: `client/pills.ts`; the server entry is empty). No
  conflict risk.
- **Core files touched:** none.
- **Re-apply:** Nothing to re-apply. If upstream changes the plugin API, register one composer pill
  per open agent whose action sends `TLDR` to that agent.
- **Setup:** One-time plugin install per daemon. See [README.md](README.md#one-time-setup-plugins).
- **Verify:** `npx vitest run custom/plugins/tldr` (the update script runs it). In the app, click
  **TLDR** under an agent's composer: `TLDR` shows as your message and the agent answers.

## agent-status-summary: what each agent was asked and where it stands, under the composer

- **Added:** 2026-10-20 (based on upstream 0.11.2, `0d61cca50`)
- **Commit:** `custom: agent status line under the composer`
- **Why:** With many tabs open, coming back to one meant scrolling up to remember what it was
  about.
- **What:**
  - A line of small, soft text under the composer box (12 px, muted) with the session's topic,
    at most 6 words, like a tab title ("Resumo de sessão em uma frase"). It is plain text, not a
    pill, so it doesn't compete for attention or squeeze the pills. It sits 6 px under the box,
    with the dock's bottom padding below it. Hover it (press it on mobile) for the current
    request and status in full, plus when, by which model and at what cost the summary was
    written. It appears once the agent has a summary; summaries from before the topic existed
    show the request instead.
  - The daemon writes the summary with Haiku through a lean `claude -p` call
    (`lean-claude.ts`: no tools, settings, MCP servers, CLAUDE.md or saved session), about 1-2k
    tokens and $0.0003-0.0007 at list price per call. Not the metadata model: that path starts a
    full Claude Code session per call, 20k-40k tokens of context, and reports no model or cost.
    It runs 4 s after a turn starts, 2 s after it ends, and at most every 3 minutes while a long
    turn keeps producing output. It skips the call when the messages and state are the same as
    last time, runs at most 2 at a time, and never for internal agents.
  - The panel's last line names the model and cost of the call that wrote the summary.
  - **Usage:** every call adds a line to
    `$PASEO_HOME/custom-llm-usage.jsonl` with model, tokens, list-price cost, duration and
    errors. `node custom/llm-usage.mjs` totals calls, tokens and cost per day and feature for
    `~/.paseo` and `~/.paseo-telus` (`--home`, `--days`). The calls are billed to the Claude
    subscription, so the cost is what the API would charge, not money spent.
  - The input is the first user message, the last three, and the activity after the last one
    (about 3k characters), plus the previous summary. "Request" follows the latest messages, so it
    changes when the session changes goal.
  - The summary is also saved in the agent's record, so a daemon restart or an agent reload
    shows the last one (see
    [agent-status-summary-persist](#agent-status-summary-persist-the-line-under-the-composer-survives-restarts)).
- **Files:** `packages/server/src/server/agent-status-summary.ts` (triggers, prompt, queue) and
  `lean-claude.ts` (the `claude -p` runner and usage file), each with a test;
  `packages/app/src/composer/agent-status-line.tsx`; `custom/llm-usage.mjs`. New files; no
  conflict risk.
- **Core files touched** (each marked `CUSTOM(agent-status-summary)`):
  - Protocol `messages.ts`: `AgentStatusSummaryPayloadSchema` (with optional `topic`, `model`
    and `costUsd`) and an optional `statusSummary` on `AgentSnapshotPayloadSchema`.
  - Server: `agent/agent-manager.ts` (`statusSummary` on `ManagedAgentBase`,
    `setStatusSummary`/`getStatusSummary`, which emit state without touching `updatedAt`);
    `agent/agent-projections.ts` (`toAgentPayload` copies it); `bootstrap.ts` (starts and stops
    `AgentStatusSummaries`).
  - App: `stores/session-store.ts` (`Agent.statusSummary`); `utils/agent-snapshots.ts` (both
    mappers copy it); `panels/agent-panel.tsx` (renders `AgentStatusLine` after `<Composer>` in
    `ActiveAgentComposer`).
- **Re-apply:** Add the optional `statusSummary` to the agent snapshot and copy it from the managed
  agent in the payload projection. Start `AgentStatusSummaries` in bootstrap with
  `createLeanClaudeStatusGenerate(config.paseoHome)`. In the app, carry the field through snapshot
  normalization and render `AgentStatusLine` right after the agent composer. Since upstream v0.17
  (`e9f897a66`) the composer's bottom padding lives on the dock slot, below the line, so the
  line keeps a 6 px top margin and no bottom padding. If upstream moves that padding back into
  `Composer`, the line would float too far down: tuck it in with a negative top margin again.
- **Verify:** `(cd packages/server && npx vitest run src/server/agent-status-summary.test.ts
src/server/lean-claude.test.ts)` (the update script runs them). On a daemon from this build,
  send an agent a message: a few seconds later the line under the composer box shows the request
  and status, and hovering it names `claude-haiku-5-5`; after the turn ends it updates.
  `node custom/llm-usage.mjs` lists the calls.

## commit-wip: a "Commit: wip" pill beside the diff stat

- **Added:** 2026-10-20 (based on upstream 0.11.2, `0d61cca50`)
- **Commit:** `custom: Commit: wip pill beside the diff stat`; `custom: Commit: wip waits for the
commit, then offers Git push`
- **Why:** Saving work in progress was typing the same `!git add . && git commit -m 'wip'` again
  and again.
- **What:** Right of the composer's diff stat pill (`+255 -18`), a **Commit: wip** pill runs
  `git add . && git commit -m 'wip'` in the agent's directory, as if typed after `!`
  ([shell-command](#shell-command-run-command-from-the-chat)): the output shows in a Terminal card,
  the command enters the `!` history, and the agent never sees it. The pill always shows, with or
  without changes: gating it on the diff stat hid it at times while there were changes, and with
  nothing to commit git says so in the card. Without the shell-command plugin on the daemon, a
  press shows an error toast. Commits with no confirmation.
  While the command runs the pill fades and ignores presses. A commit that exits 0 turns it into
  **Git push** (runs `git push` the same way); a push that exits 0 turns it back. A failure keeps
  the label, for a retry. Git push turns back into **Commit: wip** when the checkout changes again,
  read from `gitRuntime.isDirty` in the workspace descriptor: it must read clean once first,
  because it can still say dirty right after the commit. The pill opens on Git push when the
  checkout is clean and ahead of its remote (`aheadOfOrigin`). No file watcher: the pill reads the
  `!<command>` card's status from the agent's stream (last 40 items, only while a run is pending)
  and the descriptor the daemon already sends.
- **Core files touched** (marked `CUSTOM(commit-wip)`):
  - `packages/app/src/composer/commit-wip-pill.tsx`: the pill. New file.
  - `packages/app/src/composer/commit-wip-pill-model.ts`: finds the run's card, decides the next
    step. New file, tested in `commit-wip-pill-model.test.ts`.
  - `packages/app/src/panels/agent-tracks.tsx`: renders it (now second in the row, see
    [pill-order](#pill-order-tldr-commit-wip-and-rename-session-lead-the-pill-row)), and
    `hasAgentTracks` returns true so the track row (and its clearance in `agent-panel.tsx`) always
    shows.
  - `packages/app/src/chat-code-run/context.tsx`: the `!<command>` runner moved out of
    `ChatCodeRunProvider` into `useRunChatCommand`, which both use. Its `run` takes an optional
    `onError`, so the pill stops waiting when the command never starts.
- **Re-apply:** In the composer track bar, after the workspace diff stat pill, render a pill that
  always shows (make the track row's "has tracks" check true) and, on press, runs the command
  through the plugin client slash command `sh` (resolve `!<command>` with
  `resolvePluginClientSlashCommand`, run it with `executePluginClientSlashCommand`). To wait for
  it, note the newest shell-command plugin card with the same `data.command` before running, then
  wait for a newer one to leave `running` (`completed` with `exitCode` 0 is success). Flip between
  the commit and `git push` on success; return to commit when `gitRuntime.isDirty` goes false and
  then true.
- **Verify:** Typecheck. In the app, **Commit: wip** shows under every agent's composer. Edit a
  file and press it: the pill fades, a Terminal card shows the commit, the diff stat pill goes away
  and the pill reads **Git push**. Edit a file again: it reads **Commit: wip**. Press Git push: it
  fades, pushes, and reads Commit: wip.

## task-pins: pinned sessions under the Tasks filters

- **Added:** 2026-10-20
- **Commit:** `custom: pinned sessions under the Tasks filters`
- **Why:** A few sessions the user keeps going back to drift around the Tasks sidebar as their state
  changes. Pinning keeps them in one place.
- **What:** Right-clicking a task offers **Pin**, an agent tab **Pin to Tasks** (named apart
  from [tab-pins](#tab-pins-pin-tab-keeps-a-tab-at-the-left-of-its-row)' **Pin tab**); a pinned one
  offers **Unpin** / **Unpin from Tasks** (archived sessions offer neither). Pinned sessions show right under the filter buttons, in pin order, with no
  heading and a divider below, whatever the search, project selection or filter. They also stay
  in their usual place in the list. Only the copy you clicked shows as selected; a session
  opened another way (a tab, Ctrl+1..9) selects its list row. A pinned crew member shows on its own, without its children.
  Pins are task keys (`serverId:agentId`) kept in this app's storage (`custom-task-pins`). The
  daemon only sees them as agent labels, for auto-archive (see
  [auto-archive-skip-pinned](#auto-archive-skip-pinned-pinned-sessions-are-never-auto-archived)).
  A pin whose session is archived or gone is skipped.
- **Files:** `task-navigation/pinned-tasks-store.ts`, `pinnedTaskNodes` in
  `task-navigation/model.ts`, `togglePin` in `task-navigation/task-row-menu.tsx`, the
  `ListHeaderComponent` in `task-navigation/sidebar.tsx`, `task-navigation/agent-tab-pin.ts`.
- **Core files touched:** `components/sidebar/sidebar-workspace-menu.tsx` gains an optional
  `pinLabel`, because upstream's workspace pin reads "Pin to top".
  `screens/workspace/workspace-tab-menu.ts` gains an optional `agentPin` input and `pin`/`pin-off`
  icons; `screens/workspace/workspace-desktop-tabs-row.tsx` passes `useAgentTabPin` into it and
  renders the icons (all marked `CUSTOM(task-pins)`).
- **Re-apply:** Pass `isPinned`, `onTogglePin` and `pinLabel="Pin"` from `TaskRowContextMenu` to
  `SidebarWorkspaceContextMenu` (upstream's workspace menu already renders the item). Build the
  pinned nodes from the unfiltered task tree and render them as `TaskRow`s in the list's
  `ListHeaderComponent`, with their own `task-pinned-<agentId>` test ids so the original row's
  `task-agent-<agentId>` stays unique. Remember which copy opened the task and highlight only
  that one. In the tab menu, add the Pin/Unpin entry after Rename for agent tabs, keyed by the
  tab owner's host.
- **Verify:** `model.test.ts` covers `pinnedTaskNodes`. The row menu test in desktop
  `e2e/task-navigation.spec.ts` pins and unpins from the task and the tab menus and checks that
  only the clicked copy is selected. Both are already registered in the update
  script.

## agent-tab-project-icon: agent tabs show the project icon

- **Added:** 2026-10-20
- **Commit:** `custom: agent tabs show the project icon`
- **Why:** With every tab showing the same provider icon, tabs from different projects looked
  alike.
- **What:** Agent tabs (tab strip, tab switcher, drag chip, subagents track) show the icon of the
  agent's project: the uploaded or discovered image, or the colored initial. The status ring and
  dots still sit on top. Until the project resolves, the tab keeps the provider icon.
- **Files:** `panels/agent-project-tab-icon.tsx`. It reuses `resolveComposerProjectIdentity` from
  [composer-project-icon](#composer-project-icon-identify-the-project-beside-context-usage).
- **Core files touched:** `panels/agent-panel.tsx`, in `useAgentPanelDescriptor` (marked
  `CUSTOM(agent-tab-project-icon)`).
- **Re-apply:** In the agent panel descriptor, set `icon` to `useAgentProjectTabIcon(serverId,
agentId) ?? useProviderIcon(provider, serverId)`. Call both hooks unconditionally. The hook
  returns a memoized component, so the tab presentation only changes when the project icon does.
- **Verify:** The row menu test in desktop `e2e/task-navigation.spec.ts` checks the
  `agent-tab-project-icon` inside the agent's Desk tab (already registered in the update script).

## desk-dead-terminals: Desks close tabs of terminals that are gone

- **Added:** 2026-10-21
- **Commit:** `custom: Desks close tabs of terminals that are gone`
- **Why:** Desks persist their tabs locally, but the daemon's terminals die with it. After every
  reboot the Desk restored its terminal tabs (bottom panel included) as blank panes with only a
  cursor. A shell that exited left the same blank tab. The workspace screen already closes those
  tabs (`collapseStaleEntityTabs`); Desks never did.
- **What:** For each workspace that owns a terminal tab in any Desk, the Desk screen keeps that
  workspace's terminal list (the same replica query and push route as the workspace screen). Each
  list fetched or pushed after it mounts closes, in every Desk, that workspace's terminal tabs
  whose terminal isn't in it. A list cached before it mounted is refetched instead of trusted, so
  a script terminal opened a moment before isn't closed.
- **Files:** `packages/app/src/task-navigation/desk-terminal-tabs.tsx`.
- **Core files touched:** none. In the Desk files: `task-navigation/desks-store.ts`
  (`closeDeadTerminalTabs`, marked `CUSTOM(desk-dead-terminals)`) and
  `task-navigation/desk-screen.tsx` (mounts `<DeskTerminalTabs />` next to `DeskVisibleAgents`).
- **Re-apply:** Keep the query key `buildTerminalsQueryKey(serverId, directory, workspaceId)` and
  `workspaceTerminalsPushRoute`, as `useWorkspaceTerminals` uses them: a terminal created from a
  Desk is upserted into that cache before its tab opens. Close tabs only through the store action,
  matching the tab's owner workspace, never all terminal tabs of a host.
- **Verify:** `(cd packages/app && npx vitest run src/task-navigation/store.test.ts)` and the
  desktop `e2e/task-navigation.spec.ts`, which kills the bottom panel's terminal through the daemon
  and expects the pane to go. Both are already registered in the update script. In the app,
  open a terminal in a Desk, type `exit`: the tab closes. After a reboot, no blank terminal tabs.

## new-agent-projects: the + menu's Agent row lists projects on hover

- **Added:** 2026-10-21
- **Commit:** `custom: + menu Agent row opens a project flyout`
- **Why:** Starting an agent in another project meant opening a default agent, then switching its
  project (Ctrl+M, the composer's project icon, or Up). One click from the **+** menu is faster.
- **What:** In the **+** (new tab) menu, a click on **Agent** still opens a default agent where it
  did. Hovering it opens a flyout with every project that has a workspace on that host (icon and
  name, sorted). A click on a project opens a new agent tab in that project: its main checkout, or
  a worktree when it has none. The current project uses the default launch, so a worktree stays
  in its worktree. Workspace mode navigates to that workspace; Tasks mode opens the tab in the
  focused pane of the Desk. Where there is no hover (native, sheets), pressing the row opens the
  project list as before for submenus.
  - Projects with no workspace are listed too (2026-10-22). Adding a project only registers it,
    so a folder added from the Projects page, such as a git worktree added as its own project,
    had no workspace and never showed. Picking one creates a workspace in the project's root
    (`createWorkspace` with a `directory` source and the `projectId`; a worktree gets
    `kind: worktree`), then opens the agent there.
  - Each project shows its main workspace's current branch, small and faint at the right of the
    row (2026-10-23, commit `custom: the new agent project flyout shows each project's branch`).
    Projects with no workspace show none.
- **Files:** `packages/app/src/new-agent-projects/` (`model.ts` picks one workspace per project,
  `menu.tsx` builds the page and launches), with `model.test.ts`.
- **Core files touched** (marked `CUSTOM(new-agent-projects)`):
  - `packages/app/src/components/ui/menu/menu-sub.tsx`: `MenuSubTrigger` takes `onSelect` (a press
    runs it and closes the menu where hover opens the flyout) and `accessory` (shown before the
    chevron, used for the shortcut).
  - `packages/app/src/screens/workspace/workspace-new-tab-menu.tsx`: the `agent` launch item renders
    as a `DropdownMenuSubTrigger`, and the content passes the projects page.
- **Re-apply:** Give the menu engine's sub-trigger an optional press action that applies only on web
  popovers, keeping hover-to-open. In the new-tab menu, render the `agent` launch item through it
  with `buildNewAgentProjectsPage`, passing the item's own launch as `launchDefault`. Keep the page
  content a component so closed menus don't subscribe to projects or icons. Feed the model the
  session's `projects` as well as its workspaces, and create a workspace before launching when a
  project has none.
- **Verify:** `(cd packages/app && npx vitest run src/new-agent-projects/model.test.ts)` and the
  "New agent flyout" test in desktop `e2e/task-navigation.spec.ts` (both in the update script). In
  the app, open **+**, hover **Agent**, click another project: a new agent tab opens with that
  project's icon in the composer.

## session-auto-rename: the status summary names the session, once

- **Added:** 2026-10-21 (based on upstream 0.11.2, `0d61cca50`); reworked 2026-11-04
- **Commits:** `custom: the status summary renames the session`, then
  `custom: auto-rename from the first summary, following it until renamed by hand`, then
  `custom: a session is named once, with at most two words`.
- **Why:** A session's tab title is the first line of its first message, which rarely says what
  the session turned out to be about. The status summary under the composer already knows. A name
  that keeps changing is worse than none, and two words say the subject at a glance.
- **What:**
  - The [agent-status-summary](#agent-status-summary-what-each-agent-was-asked-and-where-it-stands-under-the-composer)
    call also asks Haiku for a `title` of at most 2 words: a complete name for the subject. The
    reply is clamped to two words (`tidyGeneratedTitle`), and connector words the cut leaves at the
    end ("de", "e", "por", "and", "of"...) are dropped.
  - The daemon renames the session from its first summary, a few seconds after the first message,
    and never again. It only replaces a title that is empty or still the first message's
    provisional title, so a later summary, a rename by hand and an explicit title from the CLI/MCP
    all leave the name alone, daemon restarts included.
  - A **Rename session** pill right of **Commit: wip** renames the session to the current summary
    title on demand (falling back to the topic for older summaries). It is a manual rename: it no
    longer hands the title back to the auto-rename. With no summary yet, it shows an error toast.
  - **History:** until 2026-10-25 the rename waited for the third user message. Until 2026-11-04
    the title had 2 to 4 words and followed the summary while it was the one this feature wrote.
- **Core files touched** (marked `CUSTOM(session-auto-rename)`):
  - Protocol `messages.ts`: optional `title` on `AgentStatusSummaryPayloadSchema`.
  - Server `agent-status-summary.ts`: the `title` field in the prompt and reply,
    `tidyGeneratedTitle` and `maybeAutoRename`; `agent/create-agent-title.ts`: `clampTitleWords`
    takes an optional word limit; `bootstrap.ts` passes `agentStorage` to `AgentStatusSummaries`.
  - App `composer/rename-session-pill.tsx` (new) and `panels/agent-tracks.tsx` (renders it after
    `CommitWipPill`).
- **Re-apply:** Depends on agent-status-summary and commit-wip. Add `title` to the summary prompt
  ("at most 2 words"), schema and payload. After storing a summary, call `agentManager.setTitle`
  with its title only when the stored title is empty or equals
  `resolveCreateAgentTitles({ initialPrompt: firstUserMessage }).provisionalTitle`. In the app, a
  pill after Commit: wip calls `client.updateAgent(agentId, { name: summary.title })`.
- **Verify:** `(cd packages/server && npx vitest run src/server/agent-status-summary.test.ts)`
  (already in the update script) covers the first rename, the name staying after later summaries,
  the kept manual title and the two-word tidying. In the app, send a fresh agent a message: a few
  seconds later its tab title changes to a name of up to 2 words. Send more messages that change
  the subject: the title stays. Needs the daemons restarted.

## status-topic-breadcrumb: the line under the composer keeps the first topic

- **Added:** 2026-11-07 (based on upstream 0.14.0)
- **Commit:** `custom: status line shows first topic › current topic`
- **Why:** The [agent-status-summary](#agent-status-summary-what-each-agent-was-asked-and-where-it-stands-under-the-composer)
  topic changed with every summary, so the line under the composer lost what the session started
  as and was confusing to read.
- **What:** The daemon saves the first summary's topic as `firstTopic` and carries it into every
  later summary. From the second summary on, once the topic differs, the line reads
  `first topic › current topic` (the Tasks sidebar hover card too). A summary from before this
  change promotes its topic to `firstTopic` on the next summary.
- **Core files touched** (marked `CUSTOM(status-topic-breadcrumb)`):
  - Protocol `messages.ts`: optional `firstTopic` on `AgentStatusSummaryPayloadSchema`.
  - Server `agent-status-summary.ts`: `generate` sets `firstTopic` from the previous summary
    (`previous.firstTopic ?? previous.topic`), or from the new topic when there is none.
  - App `composer/agent-status-line.tsx`: `formatSummaryTopic`.
- **Re-apply:** Add the optional field, set it in the daemon before `setStatusSummary`, and render
  `${firstTopic} › ${topic}` when both exist and differ.
- **Verify:** `(cd packages/server && npx vitest run src/server/agent-status-summary.test.ts)`
  (already in the update script). In the app, send an agent two messages on different subjects:
  after the second summary the line reads `first › current`. Needs the daemons restarted.

## agent-status-summary-persist: the line under the composer survives restarts

- **Added:** 2026-10-23 (based on upstream 0.11.2, `7f9b65d46`)
- **Commit:** `custom: the status summary survives daemon restarts`
- **Why:** The [agent-status-summary](#agent-status-summary-what-each-agent-was-asked-and-where-it-stands-under-the-composer)
  line lived only in daemon memory. Whenever the daemon restarted (closing Paseo, an update,
  `kill-paseos-and-daemons.sh`), every tab came back without its line until the agent's next turn.
- **What:** Each new summary is also written to the agent's JSON record (`statusSummary`). Agent
  payloads built from a record, or from a loaded agent that has no summary in memory yet, carry
  the stored one. The next summary call gets it as the previous summary.
- **Core files touched** (marked `CUSTOM(agent-status-summary-persist)`):
  - Server `agent/agent-storage.ts`: optional `statusSummary` in the stored schema,
    `setStatusSummary`, and `applySnapshot` keeps the existing one (snapshots don't carry it).
  - `agent/agent-manager.ts`: `setStatusSummary` also persists it (not for internal agents).
  - `agent/agent-projections.ts`: `buildStoredAgentPayload` copies it.
  - `session.ts`: `enrichAgentPayload` fills it from the record when the live agent has none.
  - `agent-status-summary.ts`: the previous summary falls back to the stored one.
- **Re-apply:** Add `statusSummary` (the protocol's `AgentStatusSummaryPayloadSchema`, optional)
  to the stored agent record. Write it from `AgentManager.setStatusSummary` through a storage
  mutation on the existing record, keep it across `applySnapshot`, and read it wherever a payload
  comes from a record or is enriched from one. No protocol change.
- **Verify:** `(cd packages/server && npx vitest run src/server/agent/agent-storage.test.ts -t "keeps the status summary")`
  (in the update script). In the app: wait for a summary line, run `kill-paseos-and-daemons.sh`;
  after the restart the line is back before the agent does anything.

## draft-agent-title: New Agent tabs show the project icon and can be named

- **Added:** 2026-10-23 (based on upstream 0.11.2, `7f9b65d46`)
- **Commit:** `custom: New Agent tabs show the project icon and take a name`
- **Why:** A New Agent tab showed a generic pencil, so several drafts in different projects looked
  the same; and naming a session meant waiting for the agent to exist.
- **What:**
  - The New Agent tab shows its workspace's project icon (the same as
    [agent-tab-project-icon](#agent-tab-project-icon-agent-tabs-show-the-project-icon)), falling
    back to the pencil. A Desk draft moved to another project (Ctrl+M, the composer's project
    icon) switches icon with it; a new project icon shows as soon as it is set.
  - Its context menu has **Rename**, and F2 renames it too. The name shows as the tab label and is
    kept in this app's storage (`custom-draft-agent-titles`) until the agent is created.
  - The agent is created with the name as its explicit `config.title`. The daemon keeps an
    explicit title instead of deriving one from the prompt, and
    [session-auto-rename](#session-auto-rename-the-status-summary-names-the-session) never
    replaces a title that differs from the prompt-derived one, so the LLM never renames it.
- **Files:** `packages/app/src/draft-agent-title/store.ts` (`withDraftAgentTitle`).
- **Core files touched** (marked `CUSTOM(draft-agent-title)`):
  - `panels/agent-panel.tsx` (`useDraftPanelDescriptor`: icon and title) and
    `panels/draft-panel-descriptor.ts` (optional `title`).
  - `panels/agent-project-tab-icon.tsx`: `useWorkspaceProjectTabIcon`, which the agent hook now
    calls.
  - `screens/workspace/use-workspace-tab-rename.tsx`: a `draft` rename kind that writes the store.
  - `screens/workspace/workspace-tab-menu.ts`: Rename for draft tabs.
  - `composer/draft/workspace-tab.tsx`: `withDraftAgentTitle` on the create config; clears the
    name after creation.
- **Re-apply:** In the draft panel descriptor, resolve the project icon from the descriptor
  context's `workspaceId` and use the stored name as label. Let the tab rename hook handle draft
  targets locally. Pass the name as `config.title` when the draft creates its agent.
- **Verify:** `(cd packages/app && npx vitest run src/panels/agent-panel-descriptor.test.tsx src/screens/workspace/workspace-tab-menu.test.ts)`
  (in the update script). In the app, open a New Agent tab: it shows the project icon. Right-click
  it, Rename to "Auth fix", send a prompt: the agent tab stays "Auth fix" after three messages.

## tab-pins: "Pin tab" keeps a tab at the left of its row

- **Added:** 2026-10-23 (based on upstream 0.11.2, `7f9b65d46`)
- **Commit:** `custom: Pin tab in the tab context menu`
- **Why:** The tabs the user keeps going back to drift around the row as others open and close.
- **What:** Right-clicking any tab offers **Pin tab** (**Unpin tab** when pinned): after Rename,
  right before **Pin to Tasks** on agent tabs; before the close actions on tabs without Rename. Pinning
  moves the tab right after the pinned tabs already at the left; unpinning moves it to the start of
  the unpinned ones. At rest (not active, not hovered) a pinned tab is a shade darker than the row:
  black at 32% in dark themes, 7% in light ones. Pins are per workspace and per Desk (the split
  layout's `workspaceKey`), kept in this app's storage (`custom-tab-pins`), and work in every pane
  and the bottom panel. Dragging still moves pinned tabs freely; only pin and unpin reorder.
- **Files:** `packages/app/src/tab-pins/` (`model.ts` reorders, `store.ts`, `use-tab-pins.ts`),
  with `model.test.ts`.
- **Core files touched** (marked `CUSTOM(tab-pins)`):
  - `components/split-container.tsx`: `SplitPaneView` takes `pinScope={workspaceKey}` and passes
    it to its tab row.
  - `screens/workspace/workspace-screen.tsx`: the fallback tab row gets `pinScope={persistenceKey}`.
  - `screens/workspace/workspace-tab-menu.ts`: optional `tabPin` input and its entry after Rename;
    the task pin entry reads **Pin to Tasks**.
  - `screens/workspace/workspace-desktop-tabs-row.tsx`: the optional `pinScope` prop;
    `WorkspaceDesktopTabsRow` builds the toggle over all its tabs and reorders through
    `onReorderTabs`; the chip gets the `tabPinned` style and `data-tab-pin="pinned"`.
- **Re-apply:** Pass the split layout's workspace key to its tab rows as `pinScope` (a row without
  one offers no pin). In the tab row, pass `{ pinned, toggle }` into the tab menu builder; the
  toggle updates the store and calls the row's `onReorderTabs` with `reorderForPinToggle`. Add the
  darker style to the chip when pinned and neither active nor hovered.
- **Verify:** `(cd packages/app && npx vitest run src/tab-pins/model.test.ts src/screens/workspace/workspace-tab-menu.test.ts)`
  and the first test of desktop `e2e/task-navigation.spec.ts` (pins the last Desk tab and expects
  it first), all in the update script. In the app, pin the third tab: it moves first and darkens;
  pin another: it sits second.

## bottom-panel-warp-tab-button: a + in the bottom panel's Warp chip opens a Warp tab in the agent's project

- **Added:** 2026-10-23 (based on upstream 0.11.2, `7f9b65d46`)
- **Commits:** `custom: a bottom panel button opens a tab inside Warp in the agent's project`,
  `custom: the new Warp tab button moves into the Warp tab chip as a +`, then
  `custom: the Warp chip's + sits a space after the label, clear of the ×`. It replaces
  `desk-bottom-panel-warp` (commits `custom: showing the Tasks bottom panel opens Warp in the
task's workspace` and `custom: showing the Tasks bottom panel opens a session inside Warp in the
task's folder`), which did this on every show of the panel and never opened the Warp tab: the
  Ctrl+Shift+T it sent through `sendInputEvent` didn't reach Warp. Showing the panel only shows it
  again.
- **Why:** In Tasks mode one bottom panel serves every task, so its Warp shells sit in whatever
  folder they started in. The + gives a shell in the current agent's project in one click.
- **What:** Every Warp tab chip in the bottom panel has a `+` about a space after its label, with
  20px clear before the `×`, so hovering the chip never covers it. Clicking it selects that Warp tab and opens a new tab inside Warp in the
  agent's project folder: in Tasks mode the workspace of the last focused agent tab
  ([desk-context-tab](#desk-context-tab-the-explorer-follows-the-last-focused-agent-tab)), in a
  workspace the workspace itself. Its accessibility label names the folder.
- **How the Warp tab opens:** the Warp patch `PASEO: the host page opens a terminal tab with a
paseo-warp-new-tab event` listens for that window event. Paseo runs `executeJavaScript` on the
  webview to set the `cwd` of `window.PASEO_WARP_PTY_URL`, which Warp reads for every new session,
  and dispatch the event. Warp tabs whose page loaded before that Warp build ignore the event until
  reloaded.
- **Files:** `packages/app/src/workspace-tabs/bottom-panel-warp-tab-button.tsx` (the `+`) and
  `packages/app/src/workspace-tabs/warp-session.ts`.
- **Core files touched** (marked `CUSTOM(bottom-panel-warp-tab-button)`):
  - `screens/workspace/workspace-desktop-tabs-row.tsx`: in the `bottom-panel` pane the row finds
    its Warp tabs (browser tabs with `hideToolbar`), adds `WARP_CHIP_NEW_TAB_WIDTH` to their label
    width (`actionWidth` on `WorkspaceTabLabel`) so the label ends before the `+`, and passes
    `warpNewTabWorkspaceId` through `ResolvedDesktopTabChip` to `TabChip`, which renders
    `WarpChipNewTabButton` after the close overlay.
- **Re-apply:** Give the bottom panel's Warp tab chips an absolutely positioned `+` that opens a
  session with `openWarpSession`, and widen those chips by its width in the row's tab measurement,
  or the label runs under it.
- **Verify:** No unit test: the logic is the chip wiring and the Warp page call. In the app, with
  a Warp tab in the bottom panel, focus an agent of another project and click the `+` in the Warp
  chip: a new tab opens inside Warp, and `pwd` prints that project's folder. Hover the chip: the
  `+` stays put, 20px left of the `×`.

## btw: `/btw` asks about the session without interrupting the agent

- **Added:** 2026-10-23 (based on upstream 0.11.2, `7f9b65d46`)
- **Commit:** `custom: /btw asks about the session from a fork of its live context`
- **Why:** Claude Code's `/btw`: ask "what did you change so far?" while the agent works, without
  queueing a message, stopping the turn or adding the question to its history.
- **What:** `/btw <question>` in a Claude agent's composer adds a **BTW** card to the chat with the
  question; about a second later the answer fills it in (plain text, selectable, Copy). It works
  while a turn runs. The agent never sees the question or the answer.
  - The daemon calls `askSideQuestion` on the agent's live Claude Agent SDK `Query`: the
    `side_question` control request Claude Code's own `/btw` uses. The CLI answers from a fork of
    the live context, with no tools and outside the transcript. Same process, model, system prompt
    and tools as the main session, so the request reuses its prompt cache. The SDK ships the method
    without declaring it in `sdk.d.ts`; the provider types it locally.
  - For text at the current effort, an idle agent with no running CLI starts one (resume),
    as `listCommands` does. Isolated forks can start without opening the main query.
  - **Images and effort** (2026-12-08): `/btw` takes images pasted or attached in the composer
    (the plugin command opts in with `acceptsImages`), and every question carries the agent's
    thinking option, which the composer's effort selector sets right away. The CLI's
    `side_question` takes text only and answers with the effort the process runs with (it passes
    no `pinnedEffort` to its fork), so a question with images, or with a thinking option the
    process is not running with (a change still waiting for the turn to end), goes through
    `providers/claude/side-question-fork.ts`: a one-off `query()` that resumes a fork of the
    transcript (`forkSession`) with the session's system prompt, tools disabled, and one turn.
    The fork disables local settings, local hooks and configured MCP startup. Administrative
    policies can keep managed hooks active. The fork can reduce prompt-cache reuse.
    The card runs in the background after publishing its pending state. Closing
    the app leaves the question active until it completes or reaches the 170-second daemon deadline.
    Disconnecting the plugin IPC cancels the question. For an SDK fork, the daemon closes the query,
    terminates its process and deletes the fork transcript if the SDK reported its ID. With SDK
    0.3.326 and Claude Code 2.1.326, an isolated signed-out resume passed `--no-session-persistence`
    and made no transcript writes through the login error. A control run with persistence enabled
    wrote a fork transcript. Pre-init writes on an authenticated resume remain unverified.
    Older hosts retain text-only questions with the live effort. The fork costs a process start
    (seconds) and does not see a running turn's unsaved partial output. The daemon logs the route
    as `provider.claude.side_question` (`route`, `thinkingOptionId`, `images`). Images over 5 MB
    or of a type Claude does not read go in as a note.
  - Other providers answer with an error in the card.
  - Cards live in daemon memory, like other plugin rows: a daemon restart drops them.
- **Files:** `custom/plugins/btw/` (slash command `btw`, RPC `ask`, card renderer, `answeredData`
  test); `packages/server/src/server/plugins/custom-btw-plugin.e2e.test.ts`,
  `providers/claude/side-question-fork.ts`, `providers/claude/agent.side-question.test.ts`,
  `packages/app/src/plugins/client-slash-commands/pasted-images.ts` (+ test). New files.
- **Core files touched** (each marked `CUSTOM(btw)`):
  - Protocol `messages.ts`: `agent.side_question.request` / `.response` (`answer`, `error`) in the
    session unions, `AgentSideQuestionResponse`, and `features.agentSideQuestion`. Optional
    `images` and `thinkingOptionId` on the request, gated on `features.agentSideQuestionImages`.
  - Server: `agent/agent-sdk-types.ts` (optional `AgentSession.askSideQuestion`),
    `agent/provider-registry.ts` (binds it), `agent/providers/claude/agent.ts` (calls
    `query.askSideQuestion`, or the fork for images/another effort; tracks
    `liveQueryThinkingOptionId`; `resolveThinkingConfig` takes the option), `session.ts`
    (`handleAgentSideQuestion`, chained in
    `dispatchWorkspaceLifecycleMessage` next to History AI search), `websocket-server.ts`
    (advertises the feature), `authorization/operation-permissions.ts` (same permissions as
    `send_agent_message`), `test-utils/fake-agent-client.ts` (echo answer for tests).
  - Client: `daemon-client.ts` `askAgentSideQuestion`; `index.ts` `PaseoAgentHandle.askSideQuestion`,
    which the plugin's server handler calls (both pass `images` and `thinkingOptionId`).
  - Plugin SDK `client/contracts.ts`: `acceptsImages` on agent slash commands and `images`
    (`PluginSlashCommandImage`) in their `onSubmit`. App: `plugins/client-slash-commands/model.ts`
    resolves an opted-in command when the composer holds only images, `index.ts` passes them on,
    `composer/index.tsx` encodes them before clearing the draft.
- **Re-apply:** Add the RPC pair gated on a feature flag. In the session, load the unarchived agent
  and call the optional `askSideQuestion` on its session; the Claude session gets it from
  `ensureQuery()` and the SDK's `query.askSideQuestion(question)` (`{ response } | null`). Expose it
  on the SDK agent handle for the plugin. If a newer SDK declares `askSideQuestion` on `Query`, drop
  the local type. Images/effort: if a newer CLI's `side_question` takes content blocks or an effort,
  pass them there and drop the fork; otherwise keep routing images and a thinking option other
  than the live one to `side-question-fork.ts`, and keep the `acceptsImages` opt-in in
  `resolvePluginClientSlashCommand` (it returned null for any attachment before).
- **Setup:** One-time plugin install per daemon. See [README.md](README.md#one-time-setup-plugins).
  Needs a daemon from this build (otherwise the card says "Update the host to use /btw.").
- **Verify:** `npx vitest run custom/plugins/btw` and
  `(cd packages/server && npx vitest run src/server/plugins/custom-btw-plugin.e2e.test.ts)` (the
  update script runs both), plus `src/server/agent/providers/claude/agent.side-question.test.ts`
  and the app's `src/plugins/client-slash-commands/{model,pasted-images}.test.ts`. In the app,
  while a Claude agent runs a long command, send `/btw what are you doing right now?`: a BTW card
  answers in about a second and the turn goes on. Paste a screenshot and send `/btw what is in
this image?`: the card shows `📎 image-1.png` and the answer describes the image (a few seconds:
  it is the fork). The daemon log shows `provider.claude.side_question` with `route: "fork"`.

## btw-actions: follow-ups, TLDR, branch and copy icons in the BTW card

- **Added:** 2026-10-25 (based on upstream 0.11.2, `7f9b65d46`)
- **Commit:** `custom: the BTW card asks follow-ups, TLDRs and branches into a tab`
- **Why:** A /btw answer often needs one more question, a shorter version, or turns into real work
  worth its own session.
- **What:** Under the answer of a [btw](#btw-btw-asks-about-the-session-without-interrupting-the-agent)
  card:
  - Right side, left to right: **TLDR** (list icon), **branch** (the chat's fork icon), then 25px
    later **copy** (the latest answer).
  - **TLDR** asks the side thread for the gist of its last answer; it shows in the same card.
  - **Ask follow up** on the left opens, under it, a half-width composer: dictation, **+** to
    upload files (or paste an image), send, Esc closes. The answer lands in the same card. The
    daemon inlines attached text files into the question (64 KiB each), sends PNG/JPEG/GIF/WebP
    images as images (see [btw](#btw-btw-asks-about-the-session-without-interrupting-the-agent)),
    and notes binary files as left out.
  - Follow-ups and TLDR pass the card's earlier answered questions as `history` of Claude Code's
    `side_question`, so the fork answers in the thread.
  - **Branch** forks the whole chat (no boundary, so it includes a running turn) and appends the
    card as text: every question, follow-up, attached file name and answer.
  - In Tasks mode every fork button (this one and the one on assistant replies) opens the branch in
    a tab right away, without the "new tab or new workspace" menu.
  - Cards from before this change have no `id` in their data and show no actions.
- **Files:** `custom/plugins/btw/` (`follow-up` RPC in `server/ask.ts`, thread helpers in
  `shared/btw.ts`, card in `client/btw-card.tsx`). New in the app:
  `packages/app/src/plugins/react-native/host-components.tsx`, `follow-up-composer.impl.tsx`,
  `agent-fork-menu.impl.tsx`.
- **Core files touched** (marked `CUSTOM(btw-actions)` or `CUSTOM(btw)`):
  - Protocol `messages.ts`: optional `history` on `agent.side_question.request`. Client
    `daemon-client.ts` `askAgentSideQuestion(agentId, question, { requestId, history })` and
    `index.ts` `askSideQuestion(question, { history })`. Server `session.ts`,
    `agent-sdk-types.ts`, `providers/claude/agent.ts` (maps `answer` to the SDK's `response`),
    `test-utils/fake-agent-client.ts` (echoes how many history turns it got).
  - Plugin SDK `packages/plugin/src/client/react-native.ts`: declares `FollowUpComposer` and
    `AgentForkMenu`; `packages/app/src/plugins/react-native/runtime.ts` supplies them.
  - `hooks/use-fork-agent.ts`: optional `extraContext`, appended to the chat history attachment.
  - `components/assistant-fork-menu.tsx`: in Tasks mode, a plain button that forks into a tab.
- **Re-apply:** Add the optional `history` array to the side question request and thread it to
  `query.askSideQuestion(question, { history: [{ question, response }] })`. Lend the plugin two app
  components through the plugin react-native runtime: the chat `MessageInput` with a file-only
  attachment menu, and `AssistantForkMenu` driving `useForkAgent` with `extraContext`. In
  `AssistantForkMenu`, when `useTaskNavigationStore` is enabled, render a button that calls
  `onFork("tab")`.
- **Setup:** `plugin reload btw` on each daemon, and a daemon from this build for the follow-up
  history (an older daemon answers each follow-up without the thread).
- **Verify:** `npx vitest run custom/plugins/btw` and
  `(cd packages/server && npx vitest run src/server/plugins/custom-btw-plugin.e2e.test.ts)` (the
  update script runs both). In the app, `/btw what changed?`, then **Ask follow up** "and why?"
  with a text file attached, then the TLDR icon: both answers land in the card. Branch: a new tab
  whose draft carries the chat history ending with the BTW thread. Turn on Tasks and press a fork
  icon on an assistant reply: it opens a tab with no menu.

## attachment-thumbnail-zoom: hovering an image thumbnail shows it magnified

- **Added:** 2026-10-24 (based on upstream 0.11.2, `7f9b65d46`)
- **Commit:** `custom: hovering an image attachment thumbnail shows it magnified`
- **Why:** A pasted screenshot shows as a 48px square crop, too small to tell what was pasted
  without opening the lightbox.
- **What:** On web and desktop, hovering an image thumbnail (composer and sent messages) opens a
  card above it with the whole image, uncropped: the short side at 6× the thumbnail (288px), the
  long side up to 3× that (864px), shrinking both past that ratio. It uses the app's `HoverCard`,
  so it closes when the pointer leaves and never shows on native.
- **Files:** `packages/app/src/attachments/attachment-thumbnail-zoom.tsx` (the hover card) and
  `attachment-thumbnail-zoom-size.ts` (+ test). New files.
- **Core files touched** (marked `CUSTOM(attachment-thumbnail-zoom)`):
  - `components/attachment-pill.tsx`: `AttachmentThumbnail` wraps its `Image` in
    `AttachmentThumbnailZoom`.
- **Re-apply:** Wrap the image of the attachment thumbnail component in a `HoverCard` whose
  content is the same URI at `computeAttachmentZoomSize`, placed on top.
- **Verify:** `(cd packages/app && npx vitest run src/attachments/attachment-thumbnail-zoom-size.test.ts)`
  (the update script runs it). In the app, paste a screenshot in the composer and hover its
  thumbnail: the whole image shows above it, and leaving the thumbnail closes it.

## chat-file-actions: file links in the chat resolve to full paths and get a hover card of actions

- **Added:** 2026-10-25 (based on upstream 0.11.2, `7f9b65d46`)
- **Commit:** `custom: chat file links resolve against the session's files and get hover actions`
- **Why:** Agents name files by basename or by a path relative to wherever they were working
  (`deploy.sh`, `out/report.html`), so a link could open the wrong file or nothing, and a script
  could only be run by typing its path by hand.
- **What:**
  - **Session file paths.** A chat file link first matches the files the agent's tool calls touched
    in this session (Read, Edit and Write `filePath`, Search `filePaths`, and every file name with
    an extension in a Shell command, after its `cd`: `shellMentionedFiles` in
    `components/shell-output-files.ts`), newest first: the same relative path, or a full path
    ending in `/<link>`. Only then the workspace and the daemon's suffix lookup, as upstream does.
    This finds files outside the workspace too. Shell commands count because agents often work
    with `cd <dir>; grep … file.html` and then name the file by its basename; before 2026-11-10 a
    file touched only that way, outside the workspace, never resolved.
  - **Hover card.** On web and desktop, resting the pointer on a file link for 200 ms opens a card
    with icons first and the full path after them. The card opens with its first icon right above
    the pointer (`pointerAnchorOffset`), shifting left only when the screen's right edge is near: **Copiar caminho completo** and **Abrir em aba** (what clicking
    the link does) for every file; for a `.sh`, **Executar aqui** (the shell-command plugin, as
    `!cd <folder> && bash ./<script>`) and **Executar no Warp** (a new tab inside the bottom
    panel's Warp, in the script's folder, running `bash ./<script>`); for `.html`,
    **Abrir no navegador**; for anything else,
    **Abrir no gerenciador de arquivos** (Electron's `shell.showItemInFolder`). Browser and file
    manager only show for the local desktop host; Warp only in Electron with the Warp plugin.
  - **Web links** get the same card (`UrlHoverActions`): **Copiar link** (the same Copy icon as
    files; a chain-link icon read as "open"), **Abrir em aba** (a Paseo browser tab of the chat's
    workspace, Electron only), **Abrir no navegador** (what clicking does) and **Novo agente com
    este link** (see link-new-agent), then the URL (a markdown link shows its target).
    `useFileLink` returns `externalUrl` for them.
  - Every action closes the card (`useHoverCardClose`): after **Abrir em aba** the link is hidden
    behind the new tab, the pointer never "leaves" it, and the card stayed up over the new tab.
  - The card also closes, in the same render, when its retained chat goes inactive, and can't open
    while it is. A hidden chat freezes one commit later (`retained-chat-content.web.tsx`,
    react-freeze); a card still open then could never commit its close and stayed in the
    workspace's portal host over the new tab until that tab closed. Tooltip already gated itself
    this way. `hover-card.browser.test.tsx` reproduces it.
  - While the daemon's suffix lookup runs, the card says **Procurando arquivo…**; when it finds
    nothing (`useFileLink`'s `lookupFailed`), **Arquivo não encontrado na pasta do workspace**.
    Before, a failed lookup left "Procurando arquivo…" up forever.
  - When the daemon's suffix lookup finds a `.sh` (it wasn't a session file) and more than one file
    matches, the card lists each match with its own actions instead of guessing.
  - **Executar no Warp** shows the bottom panel and selects its Warp tab. Without a bottom panel it
    runs Ctrl+J's action, which opens Warp there, and waits up to 20 s for the page. A bottom panel
    without a Warp tab gets a toast instead.
  - Labels are Portuguese only.
- **How the command reaches Warp:** `openWarpSession` adds `run` and a fresh `run_id` to
  `window.PASEO_WARP_PTY_URL`. The Warp bridge (`paseo-bridge/server.mjs`, commit `PASEO: the
bridge types a command into a new session after Warp bootstraps it`) types the command into
  that session once per `run_id`. See `docs/custom-warp-web-embedded.md`.
- **Files:** `packages/app/src/assistant-file-links/session-paths.ts` (+ test),
  `hover-actions.tsx`, `hover-actions-model.ts` (+ test), and
  `packages/app/src/workspace-tabs/warp-run.ts`. New files.
- **Core files touched** (marked `CUSTOM(session-file-paths)` or `CUSTOM(chat-file-actions)`):
  - `assistant-file-links/resolver.ts`: `classifyForResolution` checks `context.sessionPaths`
    right after the external-link case.
  - `assistant-file-links/provider.tsx` and `use-file-link.ts`: carry `sessionPaths` (also in the
    context value, so links re-resolve) and return `lookupQuery`.
  - `assistant-file-links/link.tsx`: upstream 0.14 deleted it; the fork keeps it for
    `wrapWithFileLinkHover(source, useFileLink result, anchor)` (file links get
    `FileLinkHoverActions`, web links `UrlHoverActions`, anything else null) and the standalone
    `AssistantMarkdownCodeLink` of shell-output-files.
  - `components/markdown/renderers.web.tsx`: `WebLink` returns `wrapWithFileLinkHover(...)` when
    it is not null, instead of the path tooltip.
  - `agent-stream/view.tsx`: `useSessionFilePaths` over the stream, passed to the provider.
  - `components/ui/hover-card.tsx`: `openDelayMs` on `HoverCard`, `style` on `HoverCardTrigger`,
    `useHoverCardClose()`, `pointerAnchorOffset` on `HoverCardContent` (the trigger tracks the
    pointer's x until the card opens), and `open` gated on `useRetainedPanelActive()` with an
    effect that closes the card when the panel goes inactive. Test in
    `hover-card.browser.test.tsx`.
  - `chat-code-run/context.tsx`: `ChatCodeRunProvider` also provides `useChatWorkspace()`.
  - `screens/workspace/workspace-tab-menu-actions.ts`: exports `resolveFullTabFilePath`.
  - `workspace-tabs/warp-session.ts`: `openWarpSession` takes an optional command.
  - Desktop: `features/file-opener.ts` gains mode `reveal` (+ test in `opener.test.ts`),
    `main.ts` passes `shell.showItemInFolder`, and the mode type in `preload.ts` and the app's
    `desktop/host.ts`.
- **Re-apply:** Pass the agent's tool-call file paths to the chat's file link resolver and match
  them before the workspace lookup. Wrap web file links in a `HoverCard` whose content gets the
  chat's contexts as props: the card renders in a portal, outside the chat's providers (resolver,
  run command, keyboard dispatcher, query client), and throws if it reads them itself. The web
  Markdown link renderer (`WebLink` in `components/markdown/renderers.web.tsx` since 0.14) is
  where the wrapping happens; keep the upstream tooltip for links that are neither.
- **Verify:** `(cd packages/app && npx vitest run src/assistant-file-links/session-paths.test.ts src/assistant-file-links/hover-actions-model.test.ts src/assistant-file-links/use-file-link.test.tsx src/components/shell-output-files.test.ts)`
  and the desktop opener test (the update script runs both). In the app, have an agent read a
  `.sh` outside the workspace and name it by basename in backticks; hover it: the card shows its
  full path, and **Executar aqui** prints the script's folder for `pwd`. **Executar no Warp** opens
  a Warp tab in that folder with the script running as its first block.

## desk-close-returns: closing a tab in Tasks mode returns to the tab it was opened from

- **Added:** 2026-10-25 (based on upstream 0.11.2, `7f9b65d46`)
- **Commit:** `custom: closing a Desk tab returns to the tab it was opened from`
- **Why:** Opening a file from the chat in Tasks mode and closing it landed on the tab next to it,
  not on the agent the user came from.
- **What:** In Tasks mode, a tab opened while another had focus (a file from the chat, an agent from
  the sidebar, a new terminal) records that tab as its parent. Closing it focuses the parent while
  it is still open, else the neighbor as before. Workspace mode already did this for chat files:
  the workspace screen passes `parentTabId` when it opens them.
- **Core files touched** (marked `CUSTOM(desk-close-returns)`):
  - `packages/app/src/task-navigation/desks-store.ts`: `openInDesk` wraps the old body
    (`openInDeskWithoutParent`) and sets `layout.parentTabIdByTabId[opened] = previous`.
  - `task-navigation/store.test.ts`: a test for it.
- **Re-apply:** Where Desks open a tab, remember the focused tab before and record it in the
  layout's `parentTabIdByTabId` for the tab focused after. `closeTabInLayout` already prefers an
  open parent.
- **Verify:** `(cd packages/app && npx vitest run src/task-navigation/store.test.ts)` (the update
  script runs it). In Tasks mode, from an agent tab with other tabs to its right, click a file in
  the chat, then close the file tab: the agent tab gets focus.

## power-workboard: a board of registered tasks with an agent orchestrator

- **Added:** 2026-10-25 (based on upstream 0.11.2). It started as a copy of our patched
  [fxbing/paseo-workboard](https://github.com/fxbing/paseo-workboard) 0.2.0 (`custom/plugins/workboard`,
  plugin id `paseo-workboard`), which was then removed from the repo and from both daemons. The
  old board is saved in `<home>/plugin-settings.bak-workboard-20261025/`.
- **Commit:** `custom: Power Workboard replaces Workboard, with a review step and a tab beside the Desks`
- **Why:** Workboard imports every Paseo workspace as a task (280+ cards) and watches all of them.
  We want a board that only holds tasks created on it, and an orchestrator that hands them to
  agents and brings their work back for review.
- **What:**
  - Plugin id `power-workboard` (folder `custom/plugins/power-workboard`), its own storage
    (`plugin-settings/power-workboard`, images in `plugin-data/power-workboard/images/`).
  - **On by default:** the update script installs it on every daemon home with plugins enabled
    that has no entry for it. A daemon where the user disabled it keeps it disabled.
  - **No import:** a workspace enters the board only when one of its tasks starts work on it
    (Start work, or the orchestrator). The host inventory, conversation reads, provider-child
    listings and pins only cover those workspaces; changes and agent streams elsewhere are ignored.
  - **Groups:** Backlog, Ready to start, In progress, Ready to review, Done, on labels `pwb:*`, so
    the original Workboard never saw them as its own (Ready to start is a new draft kind, `ready`;
    a board saved without it gets it after Backlog on load). Inbox and Canceled are no longer
    required (a Canceled group can still be added; archiving a draft needs one).
  - **Refinement:** a draft's **Refine** button opens a real agent chat in the task's project
    folder (mode `default`, so it asks before any edit), primed with the title and description.
    `/write-ticket [focus]` in that chat (a plugin slash command) asks the agent for the final
    ticket between `<ticket>` tags; when its turn ends the plugin replaces the draft's title and
    description with it. The card shows the refinement state; moving it to Ready to start is
    still the user's call. Reopening uses the same chat while its agent is not archived. The chat
    is named `<task title> · refine` (`refinementChatTitle()`; it was `Refine: <title>` until
    2026-11-21): the kind goes last so the agent list reads by subject, and the title is cut so
    the suffix fits in 200 characters. Task workers keep the bare task title.
  - **Orchestrators:** the board screen has tabs: **Board**, **Orchestrators** (the admin
    panel), and one closable tab per opened orchestrator. Create as many as needed. Each one has a
    name, a project (or all projects), a schedule, how many tasks at a time, how many tasks per
    run, the agent (`provider/model`, mode, thinking), worktree or project folder, and
    instructions prepended to every task prompt. Schedules (daemon host's local time):
    **Manual** (only **Run now**), **Time window** (days plus from/to; keeps taking tasks while
    open, an end before the start crosses midnight), **Daily times** (days plus `HH:MM` list; each
    time starts one run, a trigger missed by more than an hour is skipped). A run (Run now or a
    daily time) takes up to its batch, as many at a time as its limit allows, and ends when the
    batch is used or Ready to start has nothing for it; **Stop** ends it. Disabling an orchestrator
    stops its schedule; Run now still works. There is no global Play any more.
  - **Which orchestrator takes a task:** the one chosen in the task editor (a chip row under the
    projects); a task sent back from review stays with the one that ran it; otherwise the first
    orchestrator in the list whose project matches, and only for a project with no orchestrator
    of its own, the first that covers all projects (see resource-pools). Tasks are taken
    from the top of Ready to start. Moving a task there, or editing it, triggers a pass at once;
    otherwise passes run with the minute refresh. A task without a project takes its
    orchestrator's. A task with no project at all, or whose start fails, shows the error on its
    card and is retried after it is edited. Deleting an orchestrator sets its tasks back to
    automatic.
  - **Starting a task:** a workspace in the task's project (a worktree for git projects), the
    task moves to In progress, and an agent starts whose first message is the title and
    description. When the agent's turn ends the task moves to Ready to review with the agent's
    last reply. The card names the orchestrator and has an **Open agent** link that opens the
    agent's chat, like clicking it in the sidebar.
  - **Orchestrator tab:** the settings form (Save), Run now / Stop, Delete, the tasks it runs now
    with Open agent links, and its log (newest first, last 100 entries: runs, starts, finishes,
    skips and errors, each with an Open agent link when it has an agent). Start work on a card
    still works by hand, from any draft group.
  - **Review:** a Ready to review card asks like an agent's question: the agent's last reply
    (Show more past six lines), then **Done** and **Continue task**. Done moves it to the first
    Done group. Continue task opens a feedback field; **Send back** moves the task, workspace and
    all, to the first Ready to start group with status `queued` and the feedback. The next pass of
    the orchestrator that ran it (right away when it is active; otherwise its next run or window)
    sends the feedback to the same agent, or starts a new one in the workspace with the task and
    the feedback when the agent is gone, and moves the task to In progress. A queued task takes a
    slot like a new one, in column order.
  - **Done:** marking a task Done changes its group, and the workspace is archived once its
    branch is merged and nothing is uncommitted (see
    [done-auto-archive](#done-auto-archive-a-done-tasks-worktree-is-archived-as-soon-as-it-is-safe)).
    Until then its work stays in the worktree. A Done
    card in a git project shows three buttons, each the user's call: **Commit** (everything
    uncommitted, with a generated message), **PR description** (asks the task's agent through a
    side question, which stays out of its history, and shows the title and body with **Copy
    description**; no PR is created), and **Merge into project** (commits what is left, then merges
    the branch into the project's base branch in the main checkout). The card shows the step
    running, Committed or Merged with its date, or the git error. Once merged, Commit and Merge
    are gone and PR description stays as a plain button; with no PR description body the Merged
    line and that button share one row instead of stacking. The board does not watch the worktree
    after the merge, so later changes there are not offered for another merge. Commit and merge
    are the daemon's own `checkout_commit` and `checkout_merge` requests, the same as the app's Git
    menu; results are in `finishes`. The workspace is not archived.
  - **Task editor:** New task and Edit open at 80% of the window (see
    [plugin-modal-size](#plugin-modal-size-plugin-modals-at-80-of-the-window)), with a bold title,
    a description that takes the free height, and Ctrl+Enter to save. A **+** under the
    description inserts an image from a file (web and desktop, same upload as pasting), a
    checklist item, an Acceptance criteria section or an Out of scope section at the cursor.
    Project and orchestrator chips wrap instead of scrolling sideways; each project has its own
    color, from the icon the app shows for it
    ([project-icon-colors](#project-icon-colors-project-colors-come-from-the-apps-project-icon)).
    A new task picks **Create in**:
    its To do group or Ready to start, where an active orchestrator takes it at once.
  - **Default orchestrator:** a board with no orchestrators gets one named Default when it loads:
    all projects, always on (a window from 00:00 to 00:00 every day), 2 at a time, with the agent
    defaults. `defaultOrchestratorSeeded` keeps it from coming back after it is deleted.
  - **Tab and images** (from the patched Workboard): the board is also a workspace panel ("+"
    new-tab menu, or "Open Power Workboard tab" in the Command Center). In Tasks mode both select
    the Desk chip instead
    ([workboard-chip-only](#workboard-chip-only-power-workboard-always-opens-on-its-desk-chip-with-a-status-icon)). Pasting an image into a
    task description uploads it to the daemon and inserts `![image](<absolute path>)`; thumbnails
    show under the field. Web and desktop only; PNG, JPEG, GIF and WebP up to 10 MB. The read RPC
    serves only files directly inside the image folder.
- **Core files touched:**
  - `packages/app/src/components/sidebar/sidebar-nav-rows.tsx` (`CUSTOM(sidebar-pinned-plugins)`):
    plugins in `PINNED_SIDEBAR_PLUGIN_IDS` render right under Wake dictation, above the Show more
    toggle, instead of inside it.
  - `.oxlintrc.json` and `.oxfmtrc.json` skip `custom/plugins/power-workboard/**`. The plugin keeps
    upstream Workboard's style (Prettier, 80 columns) and is checked with its own `tsc`, `vitest`
    and `prettier`. JSON has no comments; on conflict, re-add the patterns.
- **Re-apply:** Plugin: none. Sidebar: in the header rows, split the visible plugin items with
  those ids out of the Show more list and render them before the toggle.
- **Tests:** `tests/power-workboard.test.ts` (no import, tracking, Ready to start migration,
  orchestrator limits, disable, project retry, Run now batches, daily time and Stop, task
  assignment and delete, refinement and `/write-ticket`, review Done, Continue while active and
  while disabled, the default orchestrator, Commit, Merge and PR description, creating in Ready to
  start), `tests/finish-buttons.test.ts` (the Done card's buttons before and after the merge, and
  when the status and the button share a row)
  and `tests/schedule.test.ts` (windows across midnight, daily triggers, next run). The upstream
  Workboard suites that assume import and the old groups were moved to `tests/upstream-workboard/` and are not run. The update script runs
  `tsc` and `vitest` in the plugin folder.
- **Setup:** automatic (see On by default). By hand:
  `paseo plugin install "$PWD/custom/plugins/power-workboard" --home <home>`. **Don't
  `plugin remove` it without saving the board first:** removing a plugin deletes
  `$PASEO_HOME/plugin-settings/<id>/`, which holds the board.
- **Verify:** `(cd custom/plugins/power-workboard && npm run check)`. In the app, Power Workboard
  sits under Wake dictation; create a task with a project, move it to Ready to start, press Play,
  and watch it go to In progress and then Ready to review with the agent's summary. Press
  Continue task, write feedback and Send back: the same agent chat gets it and the card returns
  to In progress.

## project-icon-colors: project colors come from the app's project icon

- **Added:** 2026-11-20
- **Commit:** `custom: project colors from the app's project icon`
- **Why:** The board picked a project's color from a hash of its id, so the P of pipeline and the
  P of paseo showed palette colors that matched nothing the app showed for those projects. The app
  already has an icon per project (a repository favicon or the generated letter); its color is what
  the board should use.
- **What:**
  - `PaseoHost.inventory` asks the daemon for each project's icon (`project.icon.get`), computes
    the dominant color once per icon revision, and stores the accent pair in the board's project
    entry.
  - `server/dominant-color.ts`: PNG through `pngjs`, SVG through its fill, stroke and gradient
    colors, including named colors and classes declared in a `<style>` block. The weighted average
    skips transparent, near-white and near-black pixels and weights chroma higher. Achromatic
    icons become the neutral gray; formats it cannot decode, and icon errors, keep the palette.
  - `shared/project-color.ts`: the palette moved here, plus the app's letter-color and
    letter-foreground tables and view-key grouping (mirrors
    `packages/app/src/styles/identity-colors.ts` and
    `packages/app/src/projects/workspace-structure.ts`). An image icon gives its dominant color; a
    project with no image gets the app's letter color (the darker fill on light, the lighter
    foreground on dark); unknown projects get the stable palette.
  - Each accent is a light/dark pair, chosen by `supplementalColor` from the theme surface, so the
    badge, borders and accents stay readable in both themes.
  - Used by the board cards (badge and left border), the task editor's project chips, the
    Dashboard (Needs you and History chips), Reports (project chips, task row and ticket header),
    the Conversations tree and the reports timeline. The assistant pages read the accents from the
    new `workboard.project-accents` RPC.
  - Group (column) colors are untouched; a color picked by hand in Group settings still wins for
    that group.
- **Core files touched:** none.
- **Re-apply:** None for the app. The plugin is self-contained; `pngjs` is a new runtime
  dependency (`npm install` in `custom/plugins/power-workboard` after merging).
- **Verify:** `(cd custom/plugins/power-workboard && npm run check)`. In the app, Power Workboard:
  DreamMMO's badge is the same violet as its letter icon, gnome-custom's is its logo blue, a
  black-and-white logo is gray, and a project with no icon keeps its letter color in both themes.

## project-icon-images: the board draws the app's project icons

- **Added:** 2026-11-20
- **Commit:** `custom: draw the app's project icons on the board`, then
  `custom: match the app's project placeholder in both themes`
- **Why:** The color came from the app's icon, but the board still drew its own letter. paseo and
  pipeline, which have images in Settings > Projects, showed a generated "P" on the board; projects
  without an image did not always match the app's letter either, and the two registered pipeline
  roots (a symlink and its target) were treated as unrelated projects.
- **What:**
  - The board project entry now carries the resolved `iconRevision`. The new
    `workboard.project-icons` RPC serves the image bytes (and the SVG text, for the native
    renderer) outside the 1.5 s snapshot. The revision is part of the query key, so the client
    fetches once per revision and refetches when it changes, without a periodic poll; editing a
    project in the app needs no plugin reload.
  - `client/ProjectIcon.tsx` draws the image when the definition has one (raster through
    `Image` with the app's `cover` fit, SVG through the host `Icon` on native and `Image` on
    web), and otherwise the app's letter placeholder: the last path segment's first letter, white,
    on the app's identity fill. The board project now carries that `letterFill` separately from
    the accent, because the accent moves with the theme and an image or a hand-picked color
    replaces it; the theme-selected accent still drives borders and chips. The image is drawn
    before the initial, so a project with an image and an empty name still shows it. Uploaded
    images keep the app's rule of no rounded corners; the letter box keeps its radius.
  - Used by the cards, the project filter's trigger and options, the side panel, the task editor's
    project chips and the Start task project list. The assistant pages keep the accents from
    `workboard.project-accents`.
  - `shared/project-color.ts` adds `resolveProjectDefinitions`: projects are matched by their
    daemon project id, and a root path is compared with symlinks resolved. A board project takes
    the icon from the best definition on its real path: its own when it has one, otherwise a
    sibling with an icon (a hand-picked icon wins over an automatic one, then the lowest project
    id). With no icon anywhere, it keeps its own record, so the letter and color are the ones the
    app shows for that placement.
  - The app has no separate project color field. An image project's accent is the dominant color
    extracted from that image (gray when it is monochrome); a project without an image uses the
    app's letter color.
  - The plugin's `@getpaseo/*` dev dependencies move to 0.14.0 and the manifest requires Paseo
    > = 0.13.0: the icon uses the `Icon` `icon` prop and `findSvgIconProblem` added in 0.13.0.
- **Core files touched:** none.
- **Re-apply:** None for the app. Run `npm install` in `custom/plugins/power-workboard` after
  merging to pick up the 0.14.0 dev dependencies.
- **Verify:** `(cd custom/plugins/power-workboard && npm run check)`. In the app, Power Workboard:
  paseo and pipeline show the same images as Settings > Projects, cropped the same way; DreamMMO,
  tdwey, supernotes and the other projects without an image show the same letter, fill and white
  letter color as the app in both themes; the closed project filter shows the selected project's
  icon; changing a project's icon in the app updates the board when the revision changes. The
  app's custom icon text (the emoji/word typed into the generated icon) lives only in the app's
  local storage and is not exposed by the daemon, so the board still shows the letter for it.

## plugin-modal-size: plugin modals at 80% of the window

- **Added:** 2026-10-25 (based on upstream 0.11.2)
- **Commit:** `custom: Power Workboard task editor at 80% of the window, colored projects and an insert menu`
- **Why:** Plugin modals are capped at 520 px; Power Workboard's task editor needs room for a
  long ticket.
- **What:** `Modal.Content` takes `size: "large"`: on desktop the card is 80% of the window's
  width (`desktopMaxWidth`) and 80% of its height. Phone sheets are unchanged. A plugin passes it
  untyped (`{ size: "large" } as object`) because published plugin types lack it; an older Paseo
  ignores it.
- **Core files touched** (marked `CUSTOM(plugin-modal-size)`):
  `packages/plugin/src/client/react-native.ts` (the prop) and
  `packages/app/src/plugins/react-native/modal.tsx` (width from `useWindowDimensions`, height
  `"80%"`).
- **Re-apply:** Add the optional prop to `ModalContentProps`; in the app's `ModalContent`, pass
  `desktopMaxWidth` and `desktopHeight` to `AdaptiveModalSheet` when it is `"large"`. Rebuild
  `@getpaseo/plugin` (`npm run build:plugin`) before typechecking the app.
- **Verify:** In Power Workboard, New task opens at 80% of the window.

## desk-workboard: the Power Workboard plugin's surfaces as tabs beside the Desks

- **Added:** 2026-10-25 (based on upstream 0.11.2); generalized to several surfaces 2026-11-17
- **Commit:** `custom: Power Workboard replaces Workboard, with a review step and a tab beside the Desks`
- **Why:** The board, and the Projects Assistant's dashboard and conversations, are where tasks get
  handed out, reviewed and followed; they should be one click away in Tasks mode, next to the
  Desks, without leaving them.
- **What:** In Tasks mode the header shows one chip per entry of `DESK_SURFACES` that a connected
  host has (the local daemon's copy first), before the Desk chips. Since
  [workboard-inner-pages](#workboard-inner-pages-the-projects-assistant-pages-are-tabs-inside-power-workboard)
  that is only **Power Workboard** (`sidebar` identity `power-workboard`); the Projects Assistant
  pages are tabs inside it. Clicking a chip shows that surface under the Desk header; at most one
  is selected, and the Desk stays mounted underneath, hidden, so its tabs
  keep their state. Clicking a Desk chip, switching Desks or opening another tab (a task in the
  sidebar, or a workspace/agent a surface opens) returns to the Desk. Each chip's × or
  right-click > Close removes it; then **+** opens a menu with **New Desk** and every closed
  surface, which brings it back. The rendered surface also gets
  `navigation.openDeskSurface(surfaceId)` and `navigation.setDeskWorkboardTab(tab)` (not in
  `packages/plugin` types; the plugin reads them with a cast): the first opens, re-opens and
  selects a chip (an old page id selects Power Workboard on that page's tab), the second records
  the board's inner tab, which comes back as `params.tab`. Open flags, the selected surface and the
  inner tab are kept in this app's storage (`custom-desk-workboard`, version 3; version 1's
  `open`/`selected` migrate to Power Workboard, version 2's page chips migrate to Power Workboard
  on that page's tab).
- **Files:** `packages/app/src/task-navigation/desk-workboard.tsx` (the installation lookup
  per surface, the cover that swaps the surface in, and the surface renderer modeled on
  `plugins/surface-screen.tsx`), `desk-workboard-store.ts` (the store, re-exported by
  `desk-workboard.tsx`) and `desk-workboard-model.ts` (the surface list, the persisted
  schema and its migration; tested in `desk-workboard.test.ts`).
- **Core files touched:** `packages/app/src/task-navigation/desk-screen.tsx`
  (`CUSTOM(desk-workboard)`): the chips and the + menu in the header, Desk chips unselected while
  a surface shows, the Desk content wrapped in `DeskWorkboardCover`, and `DeskVisibleAgents`
  stops marking agents visible while covered. `desk-docs/open.ts` calls `deselect()`.
- **Re-apply:** In `DeskScreen`, call `useDeskWorkboard(desk.id, active)`. In the header, render a
  `DeskWorkboardChip` per open entry before the Desk chips, and `DeskCreateMenu` instead of the
  New Desk button when some entry is closed. Wrap everything inside the root view up to the
  bottom-panel expand button in `DeskWorkboardCover` with `surface` set to the selected entry. If
  upstream changes how plugin screens render, follow `SurfaceRenderer` in
  `plugins/surface-screen.tsx`. To add a surface, add it to `DESK_SURFACES`; a page that belongs
  inside the board goes to `WORKBOARD_INNER_PAGES` instead.
- **Verify:** Typecheck, lint, `vitest run src/task-navigation/desk-workboard.test.ts`. In Tasks
  mode with the plugin installed: the Power Workboard chip shows and opens the board; clicking a
  task in the sidebar returns to the Desk; × hides the chip and + > its name brings it back.

## task-summary-hover: hovering a Tasks sidebar row shows the agent's status summary

- **Added:** 2026-10-25 (based on upstream 0.11.2, `7f9b65d46`)
- **Commit:** `custom: hovering a Tasks sidebar row shows the agent's status summary`
- **Why:** The sidebar shows a title and the workspace name, which often isn't enough to tell
  sessions apart; the summary under each agent's composer is.
- **What:** Resting the pointer on a row of the Tasks sidebar for 400 ms opens a card to its right
  with the [agent-status-summary](#agent-status-summary-what-each-agent-was-asked-and-where-it-stands-under-the-composer):
  the topic, the request, the status, and when, by which model and at what cost it was written.
  Rows without a summary, compact layouts and native get no card. The delay keeps a sweep down
  the list from flashing a card per row.
- **Files:** `packages/app/src/task-navigation/task-summary-hover-card.tsx`.
- **Core files touched** (marked `CUSTOM(task-summary-hover)`):
  - `task-navigation/sidebar.tsx`: `TaskRow` wraps its row in `TaskSummaryHoverCard`.
  - `composer/agent-status-line.tsx`: exports `StatusDetails`, with an optional topic on top.
- **Re-apply:** Wrap each task row of the Tasks sidebar in a `HoverCard` (`openDelayMs`,
  placement `right`) whose content renders `StatusDetails` for the row's agent.
- **Verify:** No unit test: the logic is the hover wiring. In the app, in Tasks mode, rest the
  pointer on a session that has a line under its composer: the card shows that line's topic,
  request and status.

## bottom-panel-warp-project-tab: showing the bottom panel puts Warp on the project's tab

- **Added:** 2026-10-25 (based on upstream 0.11.2, `7f9b65d46`)
- **Commit:** `custom: showing the bottom panel switches Warp to the project's tab`
- **Why:** One bottom panel serves every task in Tasks mode (and every visit to a workspace), so
  Warp kept showing whatever tab was last used, often another project's. The
  [+ in the Warp chip](#bottom-panel-warp-tab-button-a--in-the-bottom-panels-warp-chip-opens-a-warp-tab-in-the-agents-project)
  opened a new tab every time, piling up tabs.
- **What:** When Ctrl+J or the sidebar button shows a hidden bottom panel whose selected tab is
  Warp, Warp switches to the tab whose shell is in the agent's project (in Tasks mode the last
  focused agent tab's workspace, in a workspace the workspace itself), or opens one there when no
  tab is. The active tab stays when it is already in the project or below it. A panel whose
  selected tab is a terminal or another page is left alone. How Warp picks the tab is in
  [docs/custom-warp-web-embedded.md](../docs/custom-warp-web-embedded.md#warp-tabs-opened-by-paseo).
- **Warp side:** the commit `PASEO: the host page shows the tab of a folder with a
paseo-warp-show-cwd event` on the `paseo` branch of `~/projetos/warp-web-custom`
  (`app/src/workspace/view.rs`). Needs a Warp rebuild; Warp pages loaded before it ignore the
  event until reloaded.
- **Files:** `packages/app/src/workspace-tabs/bottom-panel-warp-project.ts`;
  `bottomPanelWarpBrowserId` in `bottom-panel-default.ts` (+ test) and `showWarpSessionIn` in
  `warp-session.ts`.
- **Core files touched** (marked `CUSTOM(bottom-panel-warp-project-tab)`):
  - `screens/workspace/workspace-screen.tsx`: `handleBottomPanelToggle` on a `shown` result.
  - `task-navigation/new-tab-menu.tsx`: the `workspace.bottom-panel.toggle` handler, through
    `showDeskBottomPanelWarpProject`.
- **Re-apply:** Where Ctrl+J's toggle returns `kind: "shown"`, call `showBottomPanelWarpProject`
  with the returned layout and the agent's server and workspace.
- **Verify:** `(cd packages/app && npx vitest run src/workspace-tabs/bottom-panel-default.test.ts)`
  (already in the update script). In the app, in Tasks mode with Warp in the bottom panel, hide it,
  focus an agent of another project and press Ctrl+J: Warp shows a tab in that project (`pwd`
  prints its folder). Hide and show again from an agent of the first project: Warp goes back to
  its tab instead of opening another.

## shell-output-files: shell tool calls link the files their command writes or reads back

- **Added:** 2026-10-25 (based on upstream 0.11.2, `7f9b65d46`)
- **Commit:** `custom: shell tool calls link the log files their command writes or reads back`
- **Why:** Agents often send a command's output to a file and print only part of it
  (`... > $S/out.txt; head -150 $S/out.txt`), or poll a file a tool writes. The chat then shows a
  fraction of the log, and the file sits in a scratchpad folder nobody opens.
- **What:** A **Logs:** row above the command in an expanded shell tool call lists those files by
  name. Each is a chat file link
  ([chat-file-actions](#chat-file-actions-file-links-in-the-chat-resolve-to-full-paths-and-get-a-hover-card-of-actions)):
  clicking opens the file in a tab, hovering shows the full path and the usual actions. The files
  are the targets of `>`, `>>`, `&>` and `N>` redirects and of `tee`, and the files given to
  `cat`, `head`, `tail`, `less` and `more`. Variables assigned in the same command
  (`S=/tmp/x; ... $S/out.txt`) and `cd` are followed; paths that depend on what the shell
  computes at run time (`$(...)`, unknown variables, `~`, globs) are left out, as are
  `/dev/null`, descriptor copies like `2>&1` and heredoc bodies. Relative paths need the tool
  call's `cwd` or an absolute `cd`. Web and desktop only.
- **Files:** `packages/app/src/components/shell-output-files.ts` (+ test) and
  `shell-output-file-links.tsx`.
- **Core files touched** (marked `CUSTOM(shell-output-files)`):
  - `components/tool-call-details.tsx`: `ShellDetailSection` renders `ShellOutputFileLinks` and
    takes the detail's `cwd`.
  - `agent-stream/view.tsx`: shell tool calls get an `AssistantFileLinkResolverProvider`, like
    assistant messages, so their links resolve.
  - `assistant-file-links/provider.tsx`: `useHasAssistantFileLinkResolver`, since tool call details
    also render outside the stream (the native tool call sheet).
- **Re-apply:** Run `shellOutputFiles(command, cwd)` in the shell tool call detail and render each
  path as an `AssistantMarkdownCodeLink`, only where a file link resolver provider is mounted; in
  the agent stream, wrap shell tool calls in that provider.
- **Verify:** `(cd packages/app && npx vitest run src/components/shell-output-files.test.ts)` (in
  the update script). In the app, have an agent run `S=/tmp/x; mkdir -p $S; ls / > $S/out.txt;
head -3 $S/out.txt` and expand the tool call: **Logs: out.txt** opens the full listing.

## content-width-boost: -, + and maximize buttons widen the chat content on a maximized window

- **Added:** 2026-10-26
- **Commit:** `custom: content width buttons in the agent panel on a maximized window`
- **Why:** On a maximized window the chat column (Settings > Appearance > content width) leaves
  most of the screen empty; the user wants to widen it on the spot.
- **What:** While the desktop window is maximized, the top left of the agent panel (below the
  tabs) shows `-`, `+` and the maximize-pane icon. They step the content width through 1x (the
  configured width), 1.5x, 2x and full pane width: `+`/`-` move one step, maximize jumps to full
  and back to 1x. The step is saved in app storage, so it holds for every agent and across
  restarts. Unmaximizing the window restores the
  configured width. Web and desktop only.
- **Files:** `packages/app/src/content-width-boost/store.ts` (+ test) and `controls.tsx`.
- **Core files touched** (marked `CUSTOM(content-width-boost)`):
  - `appearance/provider.tsx`: wraps the resolved `contentMaxWidth` in `boostContentMaxWidth`.
  - `panels/agent-panel.tsx`: renders `ContentWidthBoostControls` in `dockContent`.
  - `agent-stream/view.tsx` (`StreamItemWrapper`, empty state), `agent-stream/turn-footer.tsx`,
    `composer/tracks.tsx`, `composer/agent-status-line.tsx`: add `useContentMaxWidthStyle()` after
    the stylesheet entry. Unistyles patches `theme.contentMaxWidth`, but these stylesheet entries
    kept handing the re-rendered rows the old width (checked in the browser), so the width is
    passed inline. The provider publishes `appliedWidth` after patching the theme.
  - `composer/index.tsx`, `composer/dock/index.tsx`: `useContentWidthBoostRerender()`; a re-render
    is enough for their styles.
  - `agent-stream/view.tsx`: the list's `contentMaxWidth` (height estimates, image rail) is the
    applied width.
- **Re-apply:** Where the appearance provider passes `contentMaxWidth` to `applyAppearance`, pass
  `boostContentMaxWidth(width, store state)` and re-run on store changes; mount the controls
  (absolute, top left) inside the agent panel content container.
- **Verify:** `(cd packages/app && npx vitest run src/content-width-boost/store.test.ts)` (in the
  update script). In the app, maximize the window, press `+` twice: the messages, pill row and
  composer double at once; maximize icon: they fill the pane.

## worktree-pill-done: a done worktree session gets a green Worktree pill at the front

- **Added:** 2026-10-26
- **Commit:** `custom: the Worktree pill turns green and leads the row when the agent is done`
- **Why:** With several worktree sessions open, the user wants to see at a glance which ones are
  ready to review and merge back.
- **What:** The
  [status summary](#agent-status-summary-what-each-agent-was-asked-and-where-it-stands-under-the-composer)
  gets a `done` flag: Haiku sets it when the agent says the current request is done or nearly
  done (only review, a commit or a merge left), and clears it while work, a question or a failure
  is pending. While it is set, the **Worktree: <branch>** pill has a green border
  (`statusSuccess`) and moves to the first slot of the pill row. A loose `done` from the model
  ("true" as a string) still counts; anything else is not done, and never costs the rest of the
  summary. Summaries written before this change have no flag, so the pill stays as it was until
  the next summary.
- **Files:** `readDoneFlag` in `packages/server/src/server/agent-status-summary.ts` (+ test).
- **Core files touched** (marked `CUSTOM(worktree-pill-done)`):
  - Protocol `messages.ts`: optional `done` on `AgentStatusSummaryPayloadSchema`.
  - Server `agent-status-summary.ts`: the prompt asks for `done` and shows the previous one;
    `SummarySchema` reads it loosely.
  - App `composer/worktree-pill.tsx`: `done` prop, green border.
  - App `panels/agent-tracks.tsx`: renders the pill first when `done`, in its usual slot
    otherwise.
- **Re-apply:** Add `done` to the status summary JSON the Haiku prompt asks for and pass it into
  the payload. In the pill row, read `useAgentStatusSummary(serverId, agentId)?.done` and render
  `WorktreePill` with a `statusSuccess` border as the row's first child when it is true.
- **Verify:** `(cd packages/server && npx vitest run src/server/agent-status-summary.test.ts)` (in
  the update script). Needs the daemon from this build (`kill-paseos-and-daemons.sh`). In a
  worktree session, let the agent finish a task: a few seconds after the turn ends, the Worktree
  pill is green and first in the row; send a new request and it goes back once the next summary
  says work is pending.

## scroll-arrows: the chat's scroll arrows fade when idle, and a top arrow joins the bottom one

- **Added:** 2026-10-26
- **Commit:** `custom: scroll-to-top arrow, and both scroll arrows fade after 3 s without scrolling`
- **Why:** Going back to the start of a long chat meant dragging or spinning the wheel, and the
  scroll-to-bottom button sat over the messages for as long as the chat was not at the bottom.
- **What:** Scrolling up in the chat shows an up arrow at the top center, the mirror of the
  scroll-to-bottom button. It jumps to the start of the loaded history; older pages load from
  there as on a manual scroll, so pressing it again goes further back. Both arrows show only
  while scrolling and fade 3 s after the last scroll. The top arrow needs upward input behind the
  move (wheel, keys, scrollbar, touch drag), so layout corrections and history loading don't flash
  it, and it hides once the start of the conversation is on screen. The reading modes (Columns,
  Compact) keep their bottom arrow as before, without the fade.
- **Files:** `packages/app/src/agent-stream/scroll-arrows.ts` (+ test).
- **Core files touched** (marked `CUSTOM(scroll-arrows)`):
  - `agent-stream/strategy.ts`: `onScrollActivity` on `StreamRenderInput`, `scrollToTop` on
    `StreamViewportHandle`.
  - `agent-stream/strategy-web.tsx`: `handleDomScroll` reports through `reportWebScrollActivity`;
    the handle's `scrollToTop` stops following output, marks upward input and rearms history
    loading.
  - `agent-stream/strategy-native.tsx`: `handleScroll` reports drags (the list is inverted, so a
    growing offset is up); `scrollToTop` is `scrollToEnd`.
  - `agent-stream/view.tsx`: `useScrollArrows`, `ScrollToTopArrow`, and `isScrollAwake` in
    `shouldShowScrollToBottom`.
- **Re-apply:** Have each stream viewport call `onScrollActivity({ direction, atTop })` on user
  scrolls and expose `scrollToTop`. In the stream view, feed `useScrollArrows(agentId)` from it,
  gate the scroll-to-bottom button on `awake` in chat mode, and render a ChevronUp copy of it at
  the top while `showTop`.
- **Verify:** `(cd packages/app && npx vitest run src/agent-stream/scroll-arrows.test.ts)` (in the
  update script). In the app, scroll up in a long chat: the up arrow appears at the top and the
  down arrow at the bottom; stop scrolling and both fade after 3 s; press the up arrow and the
  chat jumps to the start of what is loaded.

## effort-favorites: star effort levels; → cycles only the starred ones

- **Added:** 2026-10-26
- **Commit:** `custom: star effort levels in the effort menu; → cycles only the starred ones`
- **Why:** → in an empty composer
  ([task-shortcuts](#task-shortcuts-keyboard-navigation-and-draft-selection-in-tasks-mode)) walked every effort level; the user only uses a few.
- **What:** Each row of the effort menu has a star at the right. Clicking it stars the level
  (yellow) without selecting it or closing the menu. When any level offered by the current model
  is starred, → cycles only through starred levels; with none starred it cycles all of them.
  Stars are per model since 2026-11-15, keyed `${provider}:${modelId}` like the model favorites
  (store version 2; the old global stars are dropped), so Haiku and Opus keep their own; the
  effort chip click cycles the same way. With the Jev router on and its lock
  ([jev-router-modes](#jev-router-modes-model-focused-or-effort-focused-and-a-locked--)), → walks
  the starred efforts the lock allows. Saved in app storage.
- **Files:** `packages/app/src/composer/effort-favorites-store.ts` (`effortFavoriteKey`,
  `toggleEffortFavorite`, `getEffortFavorites`).
- **Core files touched** (marked `CUSTOM(effort-favorites)`):
  - `composer/empty-shortcuts.ts`: `nextEffortId` takes `favoriteIds`; `resolveDraftModelId`
    (an untouched draft runs the provider default) (+ test).
  - `composer/agent-controls/index.tsx`: `ThinkingComboboxOption` passes a star `trailingSlot`
    to `ComboboxItem`, keyed by the model of `cycleControls` (the same resolved model the →
    handlers read); the agent → handler and the chip click pass that model's favorites; the
    draft picker controls resolve the model with `resolveDraftModelId`.
  - `composer/draft/workspace-tab.tsx`: the draft → handler passes the favorites of
    `resolveDraftModelId(selectedModel, models)`.
- **Re-apply:** Give the effort menu rows a star toggle bound to the store under the current
  model's key, and pass that model's ids into whatever picks the next effort level for →. Key
  the star and the handlers with the same resolved model id, or an untouched draft stars one key
  and cycles another.
- **Verify:** `(cd packages/app && npx vitest run src/composer/empty-shortcuts.test.ts)` (in the
  update script). In the app, on Haiku star Medium and Max, empty the composer, press →: it goes
  Medium → Max → Medium; switch to Opus: no stars there, → walks every level.

## worktree-pill-merged: a done worktree session already merged gets a filled pill with a check

- **Added:** 2026-10-26
- **Commit:** `custom: the Worktree pill fills green with a check once the worktree is merged`
- **Why:** After merging a finished worktree session, the user wants to see it is merged, and to
  see when the agent changed it again and it needs another merge.
- **What:** On top of
  [worktree-pill-done](#worktree-pill-done-a-done-worktree-session-gets-a-green-worktree-pill-at-the-front),
  every 10 s the daemon checks each agent whose status summary is `done`: its worktree is merged
  when it is clean and its HEAD is contained in the main checkout's HEAD (the branch the pill's
  Merge action merges into, not the repo's default branch). The result is a `merged` flag on the
  summary. A done and merged pill gets a green tint background, green label and a check before
  the label. Uncommitted changes, or commits the main checkout lacks, clear the flag within 10 s,
  leaving the green border of a done session that needs merging again. A new turn that clears
  `done` also clears the look. Agents outside linked worktrees cost one `git rev-parse` per poll
  while done; others four git calls, with `GIT_OPTIONAL_LOCKS=0` so status never takes the index
  lock.
- **Files:** `packages/server/src/server/worktree-merge-status.ts` (+ test, on real git repos).
- **Core files touched** (marked `CUSTOM(worktree-pill-merged)`):
  - Protocol `messages.ts`: optional `merged` on `AgentStatusSummaryPayloadSchema`.
  - Server `bootstrap.ts`: starts and stops `WorktreeMergeStatus`.
  - App `composer/worktree-pill.tsx`: `merged` prop (tint, label color, `Check` icon).
  - App `panels/agent-tracks.tsx`: passes `merged` when the summary is done and merged.
- **Re-apply:** Start a poller in bootstrap that, for agents with a `done` summary, runs
  `readWorktreeMerged(agent.cwd)` and writes `merged` into the summary with `setStatusSummary`
  when it changes. In the pill, fill it with `statusSuccessTint` and prepend a `Check` when the
  summary is done and merged.
- **Verify:** `(cd packages/server && npx vitest run src/server/worktree-merge-status.test.ts)` (in
  the update script). Needs the daemon from this build. In a done worktree session, use the pill's
  **Merge back to main project**: within 10 s it fills green with a check. Have the agent change a
  file: the fill and check go away, the green border stays.

## bottom-panel-toggle-inline: the bottom panel toggle sits left of the agent summary

- **Added:** 2026-10-26
- **Commit:** `custom: bottom panel toggle left of the agent summary, ⌃⌃ to show and ⌄⌄ to hide`
- **Why:** The floating ⌃⌃ button
  (`bottom-panel-expand-button.tsx`, part of [bottom-panel](#bottom-panel-ctrlj-toggles-a-bottom-panel)) sat far from the chat; the user wants it next to
  the summary under the composer, and usable to hide the panel as well.
- **What:** While an agent status line
  ([agent-status-summary](#agent-status-summary-what-each-agent-was-asked-and-where-it-stands-under-the-composer))
  is on screen, a toggle sits left of its summary: ⌃⌃ shows the bottom panel, ⌄⌄ hides it. The
  floating ⌃⌃ button hides meanwhile, and comes back where no status line shows. The ⌄⌄ in the
  bottom panel's own tab row stays.
- **Files:** `packages/app/src/workspace-tabs/bottom-panel-expand-button.tsx` (a small store: the
  floating button publishes whether the panel is open, and the inline toggles count themselves).
- **Core files touched** (marked `CUSTOM(bottom-panel-toggle-inline)`):
  - `composer/agent-status-line.tsx`: renders `BottomPanelInlineToggle` first in the row, which
    is now a row.
- **Re-apply:** Have `BottomPanelExpandButton` publish the panel state and hide while an inline
  toggle is mounted; render the inline toggle at the start of the status line.
- **Verify:** In the app, open an agent with a summary line: ⌃⌃ left of it opens the bottom panel
  and turns into ⌄⌄, which closes it.

## chip-cycle: clicking the model or effort chip cycles favorites, its chevron opens the menu

- **Added:** 2026-10-26
- **Commit:** `custom: model and effort chips cycle favorites on click, their chevron opens the menu`
- **Why:** The user switches between a few models and effort levels all the time; one click on
  the chip is faster than opening a menu.
- **What:** In the composer toolbar (agents and drafts, desktop layout):
  - A click on the model chip outside its ⌄ moves to the next favorite model (the ★ ones in the
    Ctrl+M picker, in picker order, wrapping). With no favorite to move to, it opens the picker.
  - A click on the effort chip outside its ⌄ moves to the next effort level, only through starred
    ones when any are starred ([effort-favorites](#effort-favorites-star-effort-levels--cycles-only-the-starred-ones)).
  - The ⌄ is its own button and opens the menu the chip opened before (the Ctrl+M picker for the
    model, the effort menu for effort).
  - The ⌄ button covers the chip's full height, from 2px before the glyph to the chip's right
    edge, so a click anywhere right of that line opens the menu (follow-up, 2026-11-14). The same
    split serves the Jev router and Delegation toggles.
- **Files:** none new.
- **Core files touched** (marked `CUSTOM(chip-cycle)`):
  - `components/ui/combobox-trigger.tsx`: `onChevronPress` makes the chevron a nested button;
    `rowSplit` / `chevronButton` stretch it to the full height and, with negative margins sized for
    the 28px chips' `spacing[2]` padding, to the right edge.
  - `components/combined-model-selector.tsx`: `onBodyPress` (returns false to fall back to
    opening) and `splitTriggerPress`.
  - `composer/agent-controls/index.tsx`: `cycleFavoriteModel` / `cycleFavoriteEffort` /
    `useChipCycle`; `ControlledAgentControls` takes `cycleControls` (the agent's
    `commandCenterControls`, the draft's `pickerControls`) and the desktop content wires the
    chips.
  - `composer/empty-shortcuts.ts`: `nextModelSelection` (+ test).
- **Re-apply:** Split the toolbar chip triggers so the chevron opens the menu and the body calls a
  cycle function built from the same controls the ←/→ shortcuts use.
- **Verify:** `(cd packages/app && npx vitest run src/composer/empty-shortcuts.test.ts)` (in the
  update script). In the app, star two models in Ctrl+M and two effort levels; clicking each chip
  alternates between them, and its ⌄ opens the menu.

## commit-box-keys: Ctrl+Enter commits then pushes, Ctrl+E focuses the message, stale lists stop

- **Added:** 2026-10-26
- **Commit:** `custom: Changes commit box: Ctrl+Enter commits then pushes, Ctrl+E focuses it, stale lists refresh`
- **Why:** Committing from the Changes sidebar needed the mouse, and a list that trailed the
  working tree let the user commit without seeing the latest changes.
- **What:** Follow-up to [commit-selection](#commit-selection-commit-or-discard-the-files-checked-in-changes).
  - Ctrl/⌘+Enter in the commit message presses the primary button.
  - With no uncommitted changes left and commits ahead of origin, the button reads **Push** and
    Ctrl+Enter pushes. After a commit the message takes focus again, so commit then push is
    Ctrl+Enter twice.
  - An empty message commits as `wip` (the placeholder says so); the Commit button is never
    disabled for a missing message.
  - Committing with nothing checked asks "Nothing is selected, do you want to select all?"
    (**Select All** is the default). Select All checks every file and commits them.
  - Before committing, the app fetches the current uncommitted diff and compares paths and line
    counts with the list on screen. If they differ it alerts, refreshes the list, and doesn't
    commit.
  - Ctrl+E (upstream's Explorer toggle; ⌘+E on macOS) focuses the commit message when it opens
    the Explorer on the Changes tab. Closing is unchanged.
- **Files:** `git/commit-selection/use-commit-guard.ts` (the stale-list check),
  `git/commit-selection/focus-request.ts` (a focus request, from Ctrl+E or a finished commit,
  that any commit box mounted in the next 2 s honors; the box can remount while the status
  catches up after a commit, and the expiry keeps a later switch to Changes from stealing focus), `model.ts` `changesDifferFromList` (+ test).
- **Core files touched:**
  - `git/diff-pane.tsx`: passes `status` and `beforeCommit` (`useCommitGuard`) to `CommitBox`.
  - `screens/workspace/workspace-screen.tsx` and, for Tasks mode,
    `task-navigation/desk-screen.tsx` (`CUSTOM(commit-selection)`): each `sidebar.toggle.right`
    handler requests commit focus when the Explorer was closed.
- **Re-apply:** Keep Ctrl+E on upstream's `sidebar.toggle.right`; a second Ctrl+E binding never
  fires because that one matches first. Tasks mode has its own handler for that action (the
  desk Explorer); request focus in both, or Ctrl+E in Tasks mode leaves focus in the chat. The request has to outlive the toggle because the commit
  box mounts only after the Explorer opens, and a claim-once request with a short TTL keeps it
  from firing later.
- **Verify:** `commit-selection/model.test.ts` and `e2e/browser/changes-commit-selection.spec.ts`
  (both already in the update script). The second browser test closes and reopens the Explorer
  with Ctrl+E, checks the message is focused, and with no message commits everything as `wip`
  with Ctrl+Enter through the Select All prompt.

## turn-usage-inline: the token-ledger usage row joins the turn footer line

- **Added:** 2026-10-26
- **Why:** The token-ledger plugin appends a usage row (`in 10 · cache 1.18M · out 2.2k · $0.32 · 45s`)
  after each finished turn. It sat on its own line between the reply and the footer icons, pushing
  the copy and fork icons away from the message.
- **What:** The stream no longer draws that row on its own. The turn footer draws it on the same
  line, after the icons and "Worked for ...". A turn with no footer (no assistant message) keeps
  the standalone row.
- **Files:** `packages/app/src/agent-stream/turn-usage.ts` (+ test).
- **Core files touched** (marked `CUSTOM(turn-usage-inline)`): `agent-stream/view.tsx` (skips the row
  when a footer shows it, passes `renderTurnUsage`, and `renderStreamItemWithTurnFooter` still draws
  the footer of an item that renders nothing), `agent-stream/turn-footer.tsx` (finds the row,
  passes `trailing`), `components/message.tsx` (`AssistantTurnFooter` renders `trailing`).
- **Gotcha:** A finished turn's footer hangs off the turn's last item, which is this usage row.
  Upstream's `renderStreamItemWithTurnFooter` returns `null` for an item with no content, footer
  included, so hiding the row also hid every footer above the latest turn: copy, fork, and time
  showed only on the bottom footer. Fixed in
  `custom: earlier turns keep their footer when the usage row moves inline`.
- **Re-apply:** Find the plugin's `turn-usage` timeline item newer than the footer's assistant
  message in the same response, render it through `PluginTimelineItemView` after the footer's
  duration label, and return `null` for that item in the list. In `renderStreamItemWithTurnFooter`,
  return early only when there is neither content nor a `completedFooter`, and skip the content
  wrapper when the content is empty.
- **Verify:** `(cd packages/app && npx vitest run src/agent-stream/turn-usage.test.ts)`. In the app,
  finish a turn: one line with copy, fork, "Worked for", then the dot and token figures. Send
  another message: the earlier turn keeps that line.

## shell-shortcuts: `/wip` and `/status` slash commands

- **Added:** 2026-10-26 (based on upstream v0.13.0, `7f9b65d46`)
- **Commit:** `custom: /wip and /status slash commands`
- **Why:** To commit work in progress or check `git status` from the composer without reaching for
  the pill or typing the `!` command.
- **What:** In an agent's composer, `/wip` does what the **Commit: wip** pill does
  ([commit-wip](#commit-wip-a-commit-wip-pill-beside-the-diff-stat)): runs
  `git add . && git commit -m 'wip'` as if typed after `!`. `/status` runs `!git status`. Both go
  through the shell-command plugin's `run` RPC, so the output lands in a Terminal card, the
  command enters the `!` history, and the agent never sees it. Arguments are ignored. As plugin
  commands they win over a provider's command of the same name, so Claude Code's own `/status`
  is hidden in Paseo.
- **Files:** `custom/plugins/shell-command/client/shortcut-commands.ts` (+ test), registered in
  `custom/plugins/shell-command/index.client.tsx`. No conflict risk.
- **Core files touched:** none. `packages/app/src/composer/commit-wip-pill.tsx` only gains a comment
  pointing at `/wip`; keep the two commands in step.
- **Re-apply:** In the shell-command plugin's client, add agent slash commands `wip` and `status`
  whose `onSubmit` calls `runShellCommandRpc` with the fixed command, the agent's id, cwd and
  workspace id.
- **Verify:** `npx vitest run custom/plugins/shell-command/client` (in the update script through
  `custom/plugins/shell-command`). Plugin-only: reload `shell-command` on each daemon, then type
  `/wip` and `/status` in an agent's composer: each shows a Terminal card.

## project-icon-text: your own text in a project's generated icon

- **Added:** 2026-10-26 (based on upstream v0.13.0, `7f9b65d46`)
- **Commit:** `custom: click a project's generated icon in Edit project to put your own text in it`
- **Why:** The generated icon only showed the project's first letter, so projects starting with
  the same letter (DreamMMO, DreamMMO-wt1) looked alike.
- **What:** In Settings > project > Edit project, the colored icon is a button. Clicking it shows
  an "Icon text" field (up to 8 characters, emoji too); the preview follows as you type, and Save
  changes keeps it. Everywhere the project's generated icon shows (sidebar, tabs, composer,
  menus), the text replaces the initial and shrinks to fit on one line. Empty text goes back to
  the initial. An uploaded image still wins: the icon is only clickable while no image is set
  (Use automatic first). The text is saved in this app's storage (`custom-project-icon-text`),
  keyed by project view key, so each install and launcher profile keeps its own; the phone
  doesn't see it.
- **Files:** `packages/app/src/projects/icon-text-store.ts`.
- **Core files touched** (marked `CUSTOM(project-icon-text)`):
  - `components/project-icon-view.tsx`: optional `text` prop, the store lookup by
    `projectViewKey`, and `projectIconTextFontSize`.
  - `components/project-edit-sheet.tsx`: the icon `Pressable`, the text field, and Save writing
    the store (Save is enabled when only the text changed).
- **Re-apply:** Have `ProjectIconView` render the stored text for its `projectViewKey` instead of
  `initial`, sized down for longer text. In the edit sheet, make the preview icon open a text
  input whose value previews in the icon and is written to the store on save.
- **Verify:** In the app, open a project's settings, Edit project, click the "D" icon, type `wt1`,
  Save: the sidebar and composer show `wt1` in that project's icon. Clear it and Save: back to
  "D".

## project-favorites: star projects; ↑/↓ cycle only the starred ones

- **Added:** 2026-10-26 (based on upstream v0.13.0, `7f9b65d46`)
- **Commit:** `custom: star projects in the composer's project menu; ↑/↓ cycle only the starred ones`
- **Why:** Like [effort-favorites](#effort-favorites-star-effort-levels--cycles-only-the-starred-ones):
  ↑/↓ in an empty draft ([task-shortcuts](#task-shortcuts-keyboard-navigation-and-draft-selection-in-tasks-mode))
  walked every project; the user only switches between a few.
- **What:** Each row of the project menu opened by the composer's project icon
  ([composer-project-icon](#composer-project-icon-identify-the-project-beside-context-usage)) has a
  star at the right. Clicking it stars the project (yellow) without picking it or closing the
  menu. When any listed project is starred, ↑/↓ in an empty draft and ← on New Workspace cycle
  only through starred ones; with none starred they cycle all of them. Stars are keyed by project
  view key and saved in app storage (`custom-project-favorites`). The + menu's Agent flyout
  ([new-agent-projects](#new-agent-projects-the--menus-agent-row-lists-projects-on-hover)) lists
  starred projects first, then the rest; each group stays sorted by name (added 2026-10-28,
  commit `custom: the + menu's Agent flyout lists starred projects first`).
- **Files:** `packages/app/src/composer/project-favorites-store.ts`.
- **Core files touched** (marked `CUSTOM(project-favorites)`):
  - `composer/empty-shortcuts.ts`: `projectCycleIds` (+ test).
  - `model-picker/project.ts`: optional `favoriteKey` on `ModelPickerProjectOption`.
  - `composer/project-icon.tsx`: star `trailing` on `ProjectMenuItem`.
  - `composer/draft/workspace-tab.tsx`: the ↑/↓ handler cycles `projectCycleIds(...)`.
  - `screens/new-workspace-screen.tsx`: ← cycles `projectCycleIds(...)`; the Ctrl+M project
    options carry `favoriteKey` (the option ids there are prefixed, the view key is not).
  - `new-agent-projects/model.ts`: `favoritesFirst` (+ test); `new-agent-projects/menu.tsx` sorts
    the flyout with it, matching stars by the identity's `target.projectViewKey`.
- **Re-apply:** Give the composer project menu rows a star toggle bound to the store and filter
  the ids the project cycle walks to the starred ones when any are starred. In the Agent flyout,
  move the rows whose project view key is starred to the top with a stable partition.
- **Verify:** `(cd packages/app && npx vitest run src/composer/empty-shortcuts.test.ts)` and
  `src/new-agent-projects/model.test.ts` (both in the update script). In the app, star two
  projects in the composer's project menu, empty the composer of a draft, press ↑: it alternates
  between the two. Hover + > Agent: the two starred projects come first.

## desk-header: New Desk + before the Desks, a soft green selected Desk, no project name

- **Added:** 2026-10-27 (based on upstream v0.13.0, `7f9b65d46`)
- **Commit:** `custom: Desk tabs sit in free rows; the Desk header loses the project name`
- **Why:** The user never looked at the project name at the start of the header (every tab shows
  its project's icon), kept clicking the New Desk + when they meant the tab row's +, and couldn't
  tell the selected Desk from the selected tab because both used the same grey fill.
- **What:** The Desk header starts with the sidebar toggle, then the New Desk **+** (or the
  New Desk / Power Workboard menu while the board is closed), a thin divider, and the Desk chips.
  The project icon and name (or "Choose a task") are gone. The selected Desk has a soft green fill
  (green at 20% in dark themes, 12% in light) with light green text; the others use the extra-muted
  text color.
- **Core files touched** (marked `CUSTOM(desk-header)`): `task-navigation/desk-screen.tsx` only
  (`DeskProject` removed; `newDeskDivider`, `deskTabSelected`, `deskTabText*` styles).
- **Re-apply:** In the Desk `headerLeft`, drop the project element and render the create button
  before the Desk chips, followed by a 1px divider. Recolor the selected Desk chip.
- **Verify:** In the app, Tasks mode: the header reads `[sidebar] + | Primary tasks …`, and the
  selected Desk is green, not grey.

## tab-lanes: Desk tabs sit in free rows; drop a tab anywhere

- **Added:** 2026-10-27 (based on upstream v0.13.0, `7f9b65d46`)
- **Commit:** `custom: Desk tabs sit in free rows; the Desk header loses the project name`
- **Why:** With many tabs the single row scrolled and hid tabs past the right edge. The user wanted
  a second row they can use whenever they like, not only once the first is full, and to put a tab
  anywhere in it (alone in the middle, gaps included) with nothing re-packing around it.
- **What:** With [flexible-tabs](#flexible-tabs-the-flexible-tab-movement-setting-and-the-tidy-button)
  on, every Desk pane's tab row in Tasks mode (not the bottom panel, not the Explorer) holds its
  tabs at free positions. It is one row by default. While any tab is dragged, an extra row
  shows below the tab bar, over the pane content; dropping a tab there starts a second row (and so
  on). A tab dropped in empty space stays exactly where it lands. A tab dropped over others fits
  into the gap between the tabs left and right of its center: if the gap is wide enough nothing
  else moves; if not, the gap opens just enough, taking room first from the side the tab came from
  (so moving a tab past its neighbor in a packed row swaps them, like a reorder), then pushing the
  tabs on the right. Dragging never shoves the neighbors along. A new tab opens right after the
  tab before it in the pane's list (next to the tab you were on), nudging its neighbors; with no room it goes to the end
  of the next row with room, or a new row. Closing a tab leaves its gap. (Since
  [tab-lanes-sticky](#tab-lanes-sticky-only-tabs-you-moved-keep-their-spot), only tabs you dragged
  keep their spot; the rest pack left.) A row that gets too narrow
  (window resize, a title that grows) slides its tabs back left and hands its rightmost tabs to the
  row below; empty rows disappear. Tabs keep their natural width (no squeezing, no scrolling). The
  inline + sits after the rightmost tab of the first row; the split/maximize/Explorer buttons stay
  on the first row. **Pin tab** also moves the tab to the start of the first row, after the other
  pinned ones. After a drop, the pane's tab list is reordered by row then x, so Ctrl+1…9 and
  Ctrl+Tab follow what you see. Dragging to another pane's rows moves the tab there. Positions are
  per Desk, kept in this app's storage (`custom-tab-lanes`); closed tabs are forgotten.
- **Files:** `packages/app/src/tab-lanes/` (`model.ts` the placement rules, `store.ts` storage and
  drop/pin commits, `geometry.ts`, `lanes.tsx` the rows, `dnd.web.tsx`/`dnd.native.tsx` the dnd-kit
  draggable chip and drop area), with `model.test.ts`.
- **Core files touched** (marked `CUSTOM(tab-lanes)`):
  - `components/split-container.tsx`: `tabLanes` prop, passed to panes as `laneScope`
    (`workspaceKey`); a `tab-lanes` drop kind that wins collision detection; `laneDropPreview`
    from the dragged chip's rect; `applyLaneDropEnd` commits, moves the tab between panes and
    reorders the pane; `paneTabs` gets `zIndex: 1` so the drag row paints over the pane content.
  - `screens/workspace/workspace-desktop-tabs-row.tsx`: `laneScope`/`laneDrop` props;
    `resolveLaneRow` and `LaneTabsArea` replace the scrolling row with `TabLanes`, measure tabs
    unbounded, and put the pane buttons in a one-row-tall box; the pin toggle calls
    `commitLanePin`.
  - `task-navigation/desk-screen.tsx`: `tabLanes` on the Desk's `SplitContainer`; an effect
    forgets the positions of closed tabs.
- **Re-apply:** Give the tab row an alternative to the sortable scroll list: absolutely
  positioned chips (dnd-kit `useDraggable` with the same `workspace-tab` data) at stored
  `{row, x}` per tab id, plus a `useDroppable` area covering the rows and one more. In the split
  container's drag handlers, treat that area like a tab drop: compute row/x from the overlay
  chip's rect, show it as a preview, and on drop save positions through `dropOnLanes`.
- **Verify:** `(cd packages/app && npx vitest run src/tab-lanes/model.test.ts)` and the first test
  of desktop `e2e/task-navigation.spec.ts` (drags a tab into the second row and back), both in
  the update script. In the app, Tasks mode: drag a tab down and to the middle; it stays there on
  a second row, and the first row keeps the gap.

## flexible-tabs: the "Flexible tab movement" setting and the tidy button

- **Added:** 2026-10-27 (based on upstream v0.13.0, `7f9b65d46`)
- **Commit:** `custom: Flexible tab movement setting (off by default) and a button that tidies Desk tabs`
- **Why:** [tab-lanes](#tab-lanes-desk-tabs-sit-in-free-rows-drop-a-tab-anywhere) should be a
  choice per install: the user wants it in `paseo-personal` but not forced everywhere. And after
  moving tabs around freely, they wanted one click to line them all up again.
- **What:** Settings > Bruno's Customizations > Tabs has a **Flexible tab movement** switch (desktop app only). Off, the
  default, Desks use the original single scrolling tab row. On, they use the free rows of
  tab-lanes, and each row starts with a refresh button (**Tidy tabs**) before the pinned tabs that
  packs every tab to the left in the order they show, wrapping to more rows only when one is full.
  The switch is a desktop setting (`tabs.flexibleMovement` in `<userData>/desktop-settings.json`),
  so each launcher profile has its own: on in `~/.config/Paseo` (paseo-personal), off in
  `~/.config/Paseo-telus`. The key is absent until first saved, and absent means off.
- **Files:** `packages/app/src/tab-lanes/settings.ts` (`useFlexibleTabMovement`); `packLanes` in
  `tab-lanes/store.ts`.
- **Core files touched** (marked `CUSTOM(flexible-tabs)`):
  - `packages/desktop/src/settings/desktop-settings.ts`: optional `tabs` in the settings, schema,
    patch coercion and merge (+ a test in `desktop-settings.test.ts`).
  - `packages/app/src/desktop/settings/desktop-settings.ts`: the same optional field in the
    renderer's parse, merge and patch.
  - `screens/settings/editor-section.tsx`: the switch row.
  - `task-navigation/desk-screen.tsx`: `tabLanes={flexibleTabs}`.
  - `screens/workspace/workspace-desktop-tabs-row.tsx`: the Tidy tabs button in `LaneTabsArea`.
  - `packages/desktop/e2e/support/runtime.ts`: a `flexibleTabMovement` option for the fake
    desktop bridge.
- **Re-apply:** Add an optional boolean desktop setting, read it where the Desk renders its
  `SplitContainer`, and show its switch in Settings > Bruno's Customizations > Tabs. Put a button before the lane
  chips that clears the pane's stored positions in row order.
- **Verify:** `(cd packages/desktop && npx vitest run src/settings/desktop-settings.test.ts)` and
  the first test of desktop `e2e/task-navigation.spec.ts` (turns the setting on, drags a tab to a
  second row, tidies it back), both in the update script; the other tests there run with it off.
  In the app, Settings > Bruno's Customizations > Tabs: turn the switch off and the Desk shows one scrolling row.

## history-search-tabs: a History search becomes a tab

- **Added:** 2026-10-28 (based on upstream v0.13.0, `7f9b65d46`)
- **Commit:** `custom: History searches open as tabs`
- **Why:** The user wanted each History search kept, like a browser tab, instead of losing it when
  they leave History.
- **What:** Enter in the History search field, or in its Ask AI field, opens a **History search**
  tab in the last workspace (or the current Desk in Tasks mode) and goes there. The tab shows the
  History list filtered by the search, without the screen header; its label is the search, its icon
  is History (Sparkles for an Ask AI question). Typing in the tab filters live; Enter on another
  search opens another tab. The same search reveals its existing tab. With no workspace opened
  yet, History searches in place as before. Tabs persist with the layout.
- **Files:** `packages/app/src/history-search-tabs/` (`open.ts` opens the tab from History,
  `use-history-search-tabs.ts` routes Enter in both fields, `panel.tsx` the panel).
- **Core files touched** (marked `CUSTOM(history-search-tabs)`):
  - `workspace-tabs/model.ts`: `HistorySearchTabTarget` (`kind: "history_search"`, `query`, `ai?`).
  - `workspace-tabs/identity.ts`: normalize, equality (`historySearchTabTargetsEqual`) and the
    deterministic id `history_search_<ai|keywords>_<query>`.
  - `stores/workspace-layout-storage.ts`: the storage schema entry.
  - `panels/panel-manifest.ts` and `panels/register-panels.ts`: manifest and registration.
  - `screens/sessions-screen.tsx`: `SessionsScreenContent` is exported and takes an optional
    `tab` binding; the header is hidden in a tab; `useHistorySearchTabs` supplies the AI search
    and the Enter handler.
  - `components/ui/search-field.tsx`: optional `onSubmit`. `components/history-ai-search.tsx`
    and `hooks/use-history-ai-search.ts`: an optional initial question.
  - `compact-workspace-header/tab-switcher.tsx` and `workspace-tab-menu.ts`: the label and the
    close-button test id for the new kind.
- **Re-apply:** Add the tab kind everywhere a kind is enumerated (model, identity, storage schema,
  manifest, register). Render the History screen's content in the panel with the tab's query, and
  route Enter in both History fields through `openHistorySearchTab` (History screen) or the pane's
  `openTab` (inside a tab).
- **Verify:** `workspace-tabs/identity.test.ts` is in the update script. By hand: open History,
  type a word and press Enter: the app goes to the last workspace with a tab named after the word.
  Ask AI a question and press Enter: another tab, with the Sparkles icon, shows the picks.

## chat-comments: right-click selected response text to comment on it

- **Added:** 2026-10-28 (based on upstream v0.13.0, `7f9b65d46`)
- **Commit:** `custom: comment on parts of a response`
- **Why:** Reviewing a long answer means replying to several parts of it. Quoting each one by hand
  is slow.
- **What:** On desktop and web, right-clicking text selected inside a response opens a menu with
  **Comment** and **Copy** in place of the browser menu. Comment opens a small box at the click
  showing the excerpt; Enter (Shift+Enter for a new line) adds the excerpt as a `>` quote and the
  comment under it to the end of that agent's composer, and focuses the composer. Several comments
  pile up there and go with the next message. Text comments only for now: no highlight stays on the
  commented text, and selections outside responses (tool calls, user messages) keep the browser
  menu. Native has no right click, so it has no comments.
- **Files:** `packages/app/src/chat-comments/` (`model.ts` formats the quote, `registry.ts` lets
  a chat reach its composer, `surface.web.tsx` the menu and the box, `surface.tsx` the native
  pass-through).
- **Core files touched** (marked `CUSTOM(chat-comments)`):
  - `chat-esc-focus/surface.web.tsx`: wraps `AssistantSelectionCopySurface` in
    `ChatCommentSurface`.
  - `composer/index.tsx`: `useRegisterChatComposerAppend` appends the comment to the input.
- **Re-apply:** Listen for `contextmenu` around the chat timeline; when
  `createAssistantSelectionClipboardContent` returns text for the selection, prevent the default
  menu and open a `ContextMenu` at the click. Each composer registers an append function for its
  agent, beside the chat-esc-focus focus registration.
- **Verify:** `chat-comments/model.test.ts` is in the update script. By hand: select part of a
  response, right-click, Comment, type and press Enter: the composer gets the quote and the comment.

## composer preferences across providers

- **Added:** 2026-12-05
- **Commit:** `custom: apply fast and cache warm preferences across providers`
- **Why:** Codex renamed its speed control, bypassing the Fast mode preference. The cache-warming
  control disappeared when switching away from Claude.
- **What:** Fast mode controls the visibility of the Codex speed picker. Keep cache warm follows
  Chat Options on desktop and in Tools. Claude retains its existing defaults. Other providers
  require session opt-in and use a best-effort four-to-five-minute idle window because harnesses
  do not expose a shared cache lifetime. Drafts carry explicit choices into the new session.
- **Core files touched:** `composer/chat-options.ts` and `cache-warmup/` under `packages/app/src/`.
- **Re-apply:** Map Codex's `service_tier` to `feature:fast_mode`. Render the cache control for
  every provider and persist opt-ins independently of Claude's default-on behavior. Use the
  same opt-in in the scheduler and move explicit choices when creating an agent from a draft.
- **Verify:** Run the existing cache warm-up, composer extras, and plugin buttons model tests.
  Disable Fast mode and enable Keep cache warm in Chat Options, then check Codex and Claude.

## composer planning and permission visibility

- **Added:** 2026-12-05
- **Commit:** `custom: honor planning and permission visibility across composer actions`
- **Why:** Planning can be a choice inside the permissions selector, and Command Center can
  expose controls hidden by Chat Options.
- **What:** Apply Plan mode to permission choices and cycling, and apply Agent permissions,
  Plan mode, and Fast mode to Command Center contributions.
- **Core files touched:** `composer/agent-controls/mode-control.tsx` and
  `command-center/agent-control-{registration,contributions}.*` under `packages/app/src/`.
- **Re-apply:** Filter planning choices with `isPlanningAgentMode` and gate the three command
  groups independently so disabling permissions does not also hide standalone Plan commands.
- **Verify:** Run `command-center/agent-control-contributions.test.ts` and
  `composer/agent-controls/mode.test.ts`.

## cache-warmup: big idle Claude sessions get a ping before their cache expires

- **Added:** 2026-10-28 (based on upstream v0.13.0, `7f9b65d46`)
- **Commit:** `custom: keep the prompt cache of big idle Claude sessions warm`, then
  `custom: hide cache keep-alive pings and add a toggle for them`,
  `custom: cache keep-alive counts from the last turn, not agent activity`,
  `custom: a cache keep-alive ping no longer notifies`
- **Why:** Anthropic's prompt cache lives an hour after its last use. A session over 100k tokens
  left idle loses it, and the next message pays to write the whole context again. The pings and
  their "pong" replies cluttered the chat and raised an "Agent finished / pong" OS notification,
  and some sessions are not worth keeping warm.
- **What:** Every 30 s the app looks for Claude sessions that are idle, over 100k context tokens
  (the composer's context meter), open in a tab of any workspace or Desk, and whose cache was last
  used 57 to 60 minutes ago. Cache use is the later of the agent's last user message and the last
  time this app saw its turn start or end (kept in memory). The agent's activity time doesn't
  count: the daemon moves it for things that send nothing to Claude (reloading the agent when
  Paseo reopens, a title change, a label write), so tabs reopened the next day got pinged. Each gets the message "Keep-alive ping to keep the prompt cache warm.
  Reply with just: pong", once per idle stretch; the reply starts the next 57 minutes. Past the
  hour the cache is already gone, so the session is left alone; that also keeps tabs left open for
  days from being pinged. A session stays warm for as long as its tab stays open, with one ping
  every 57 minutes. Another window or device showing the same agent sees its activity move after
  the first ping and skips it. Only the app pings, so with every Paseo window closed nothing does.
  The chat hides each ping and everything after it up to the next user message. The daemon
  doesn't count a ping's turn as finished: no OS or push notification, and the agent isn't marked
  unread. A flame toggle
  after the Ctrl+M chip in a Claude session's composer turns pings off for that session (on by
  default, saved per session in app storage). On, the flame is filled in a muted red; off, it is a
  gray outline. Its tooltip says whether it is on and how many minutes until the cache goes cold.
- **Files:** `packages/app/src/cache-warmup/` (`model.ts` the rule, the tooltip text and the chat
  filter, `cache-warmup.tsx` the timer, `store.ts` the sessions turned off, `toggle.tsx` the
  toggle); `packages/protocol/src/cache-warmup.ts` (the ping text, shared with the daemon).
- **Core files touched:** `app/_layout.tsx` renders `<CacheWarmup />` in `ProvidersWrapper`;
  `agent-stream/view.tsx` runs `hideCacheWarmupTurns` on the stream tail and head before
  `useRetainedValue`; `composer/agent-controls/index.tsx` passes `cacheWarmupAgentId` from
  `AgentControls` to `ControlledAgentControls`, which renders `<CacheWarmupToggle>` after
  `ModelPickerShortcutChip`; server `agent/agent-manager.ts` `checkAndSetAttention` returns
  before setting "finished" attention when the turn's last user message is the ping, read with
  `getLastUserMessage` added to `agent/agent-timeline-store.ts` (all marked
  `CUSTOM(cache-warmup)`).
- **Re-apply:** Mount a root component that records in `useCacheWarmupStore.lastTurnSeenAt` when an
  agent's status goes into or out of `running` (a `useSessionStore.subscribe`), and every 30 s reads
  the session store (agent status, `lastUsage.contextWindowUsedTokens`, `cacheLastUsedAt` of
  `lastUserMessageAt` and the recorded turn time; never `lastActivityAt`), the workspace layouts
  and the Desks, and sends `client.sendAgentMessage` to what `pickAgentsToWarm`
  returns, skipping the keys in `useCacheWarmupStore`. Filter the items the agent stream view
  renders through `hideCacheWarmupTurns`, and render `CacheWarmupToggle` at the end of the
  composer's agent control row. In the daemon's running-to-idle "finished" branch, skip attention
  when the last user message in the timeline is the ping.
- **Verify:** `cache-warmup/model.test.ts` and the server's
  `agent-manager.test.ts -t "keep-alive ping"` are in the update script. By hand: leave a Claude session
  over 100k tokens idle with its tab open; 57 minutes later the session's activity moves but no
  ping or "pong" shows in the chat and no "Agent finished" notification appears. Close Paseo with such a tab open and reopen it more than an
  hour later: the flame's tooltip says "Cache is cold" and the session is never pinged. Hover the flame: "Cold in N min". Click it: the flame turns
  to a gray outline and that session is no longer pinged.

## tab-lanes-sticky: only tabs you moved keep their spot

- **Added:** 2026-10-28 (based on upstream v0.13.0, `7f9b65d46`)
- **Commit:** `custom: Desk tabs pack left unless you moved them`
- **Why:** With [tab-lanes](#tab-lanes-desk-tabs-sit-in-free-rows-drop-a-tab-anywhere) every tab
  kept its spot, so closing a tab the user never touched left a hole. They want tabs tidy by
  default, with only the ones they placed by hand staying put.
- **What:** A tab is **sticky** once you drag it to a spot (or pin it); only sticky tabs have a
  stored position. Every other tab packs to the left, row after row, in the pane's list order,
  flowing around the sticky ones, so closing or opening an untouched tab never leaves a gap. A
  dropped tab that lands less than 48 px from the tab on its left snaps against it, so a drag that
  reorders leaves no sliver. **Tidy tabs** makes every tab of the pane loose again. Moving to this
  version clears the stored positions once (store `custom-tab-lanes` version 2), since version 1
  stored a spot for every tab.
- **Files:** `packages/app/src/tab-lanes/model.ts` (`flow`, `firstFit`, the snap in
  `dropOnLanes`, `sticky` in `LaneLayout`), `store.ts` (stores only sticky spots, per pane; the
  version 2 migration), `lanes.tsx` (no longer stores a spot for new tabs; the drop preview starts
  from the sticky spots). Marked `CUSTOM(tab-lanes-sticky)`. No core files.
- **Re-apply:** Keep positions only for dropped or pinned tabs. When laying out, settle those, then
  place the rest in list order at the first spot from a running cursor that fits between them.
- **Verify:** `tab-lanes/model.test.ts` (already in the update script) covers packing around
  sticky tabs, a closed untouched tab and drops. In the app, Tasks mode with Flexible tab movement
  on: close a tab you never moved; the tabs to its right slide left. Drag one tab to the middle;
  close another; the dragged one stays.

## task-double-click: double-clicking a task opens it in a new tab

- **Added:** 2026-10-28 (based on upstream v0.13.0, `7f9b65d46`)
- **Commit:** `custom: double-clicking a task opens it in a new tab`
- **Why:** A click on a task in the Tasks sidebar swaps the Desk's preview tab to it. The user
  wants that, but also a quick way to open a task beside the current one without losing it.
- **What:** Double-clicking a task row (web and desktop) opens it in a new kept tab and leaves
  the preview tab showing what it showed before. The double click's first click already swapped
  the preview tab, so the row saves the Desks before each click and the double click restores
  them, then opens the task pinned. The snapshot only counts for 1 s.
- **Files:** `packages/app/src/task-navigation/sidebar.tsx` (`TaskRow`: `beforeClick`,
  `openInNewTab`, `DOUBLE_CLICK_MS`), `use-middle-click.ts` (optional `onDoubleClick`, a
  `dblclick` listener). Marked `CUSTOM(task-double-click)`. No core files.
- **Re-apply:** In the task row, before opening on a click, keep `desks` and `activeDeskId` from
  `useDesksStore` unless a snapshot from the last second exists. On the row's DOM `dblclick`, put
  them back with `useDesksStore.setState` and open the task with `pin = true`.
- **Verify:** `e2e/task-navigation.spec.ts` (already in the update script), "Desks preview and
  pin": double-clicking a task leaves the preview on the other task and adds one kept tab. In the
  app, Tasks mode: click task A (preview), double-click task B; A stays in the italic tab and B
  opens in a new upright tab.

## desk-preview-tabs: the "Preview tabs" setting, off by default

- **Added:** 2026-10-31
- **Commit:** `custom: Preview tabs setting; off, a task click opens its own tab`
- **Why:** The user prefers every task click in Tasks mode to open a tab of its own, with no
  shared preview tab that the next click replaces.
- **What:** Settings > Bruno's Customizations > Tabs > **Preview tabs**, off by default. Off, every Desk open keeps its
  tab (a task already open just gets focus), no tab reads as a preview (italic label, Keep tab
  button) and a preview left from before the setting changed becomes a kept tab on the next open.
  On restores the earlier behavior: a click replaces the preview tab and a double click
  ([task-double-click](#task-double-click-double-clicking-a-task-opens-it-in-a-new-tab)) or
  middle click keeps it. Saved with the app settings, so each launcher profile has its own.
- **Files:** `packages/app/src/task-navigation/preview-tabs.ts` reads the setting inside and
  outside React.
- **Core files touched** (marked `CUSTOM(desk-preview-tabs)`):
  `hooks/use-settings/storage.ts` (`deskPreviewTabs` field, default, schema),
  `task-navigation/desks-store.ts` (`openTab`), `task-navigation/desk-screen.tsx` (preview id
  and empty-Desk hint), `screens/settings/editor-section.tsx` (the switch row),
  `packages/desktop/e2e/task-navigation.spec.ts` (seeds the setting on, since it tests previews).
- **Re-apply:** Add `deskPreviewTabs: boolean` to `AppSettings` with default and schema fallback
  `false`. In the Desks store's `openTab`, when the setting is off, clear the Desk's
  `previewTabId` and open with `pin = true`. In `DeskScreen`, treat `previewTabId` as null while
  it is off. Keep `DeskScreen` under the lint complexity limit (helpers live outside it). Any
  spec or unit test that checks preview tabs turns the setting on first.
- **Verify:** `task-navigation/store.test.ts` ("opens every task in its own tab while preview tabs
  are off") and `e2e/task-navigation.spec.ts`, both in the update script. In the app, Tasks mode:
  click task A, then task B; both stay open as upright tabs. Turn Preview tabs on in Settings > Bruno's Customizations >
  Tabs and B replaces A in an italic tab.

## lazy-model-switch: switching a Claude agent's model answers at once

- **Added:** 2026-10-29 (based on upstream v0.13.0, `7f9b65d46`)
- **Commit:** `custom: switching a Claude agent's model no longer relaunches Claude Code`
- **Why:** Clicking the model chip ([chip-cycle](#chip-cycle-clicking-the-model-or-effort-chip-cycles-favorites-its-chevron-opens-the-menu))
  in a long chat with images took a second or more, while the effort chip was instant. Changing
  the effort only records it for the next launch. Changing the model called `ensureQuery()`,
  which, when no Claude Code process was live or the live one was due a restart (any effort
  change marks it so), killed the old process and spawned a new one that resumes the whole
  transcript, all before the switch answered.
- **What:** `ClaudeAgentSession.setModel` sends `setModel` to the Claude Code process only when a
  live, current query exists. Otherwise it records the model in `config.model`, which
  `buildOptions()` passes on the next launch, and turns off fast mode in config when the new model
  lacks it.
- **Core files touched:** `packages/server/src/server/agent/providers/claude/agent.ts`
  (`setModel`), marked `CUSTOM(lazy-model-switch)`.
- **Re-apply:** In the Claude session's `setModel`, replace `await this.ensureQuery()` with
  `this.query && !this.queryRestartNeeded ? this.query : null`; call the query's `setModel` and
  `applyFastModeFeature` only when that is non-null, else set `featureValues.fast_mode = false`
  directly. Drop this if upstream stops launching a query in `setModel`.
- **Verify:** `providers/claude/agent.test.ts -t "switches the model"` (in the update script). In
  the app, in a long Claude chat with images, click the effort chip and then the model chip: the
  model changes at once, and the next message runs on it. Daemon-side, so it needs a daemon
  restart.

## backspace-image: Backspace in an empty composer removes the last image

- **Added:** 2026-10-29 (based on upstream v0.13.0, `7f9b65d46`)
- **Commit:** `custom: Backspace in an empty composer removes the last attached image`
- **Why:** After pasting a picture by mistake the user had to reach for the thumbnail's X. Tag
  inputs let Backspace delete the last chip; the composer should too.
- **What:** On web and desktop, Backspace with no modifier and nothing typed in the composer
  removes the last image attachment (other attachments are skipped). With any text, even a space,
  Backspace edits the text as usual.
- **Files:** `packages/app/src/composer/backspace-attachment.ts` (`imageIndexToRemoveOnBackspace`)
  and its test.
- **Core files touched:** `composer/index.tsx`: `handleCommandKeyPress` calls
  `imageIndexToRemoveOnBackspace` right after the parent's `onKeyPress`, and on a hit calls
  `handleRemoveAttachment(index)` (marked `CUSTOM(backspace-image)`).
- **Re-apply:** In the composer's key handler that gets `ComposerKeyPressEvent` (the one that
  runs autocomplete and the empty-composer shortcuts), when the key is `Backspace`, there is no
  modifier and `event.input.text` is empty, find the last `kind: "image"` in the selected
  attachments, `preventDefault()`, remove it through the same function as the thumbnail's X, and
  return true.
- **Verify:** `composer/backspace-attachment.test.ts` is in the update script. By hand: paste two
  images into an empty composer and press Backspace twice; each press removes the last one. Type
  a letter with an image attached; Backspace deletes the letter and keeps the image.

## shortcut-additional-bindings: up to five shortcuts per command

- **Added:** 2026-10-29 (based on upstream v0.13.0, `7f9b65d46`)
- **Commit:** `custom: a command takes up to five shortcuts`
- **Why:** The user wants more than one key combination for the same command, without giving up
  the default.
- **What:** Settings → Shortcuts: the row menu gains **Bind additional** (once the command has a
  shortcut and fewer than five) and one **Remove <keys>** item per extra shortcut. The row lists
  every shortcut, primary first. **Clear** removes all of them; **Reset to default** drops the
  extras and restores the default. Extras fire exactly like the primary binding (same `when`,
  payload and focus rules, minus the default-combo `editable` guard, like any override). The
  cheat sheet lists them and its search finds a row by them. Badges, tooltips and the command
  center keep showing only the primary shortcut.
- **Storage:** extras are ordinary entries in the existing override map, keyed
  `<binding id>#2` .. `#5`. No new storage key or schema; Reset all clears them too. Removing a
  middle extra leaves a gap that the next Bind additional fills.
- **Core files touched (app):** `keyboard/keyboard-shortcuts.ts` (`MAX_SHORTCUTS_PER_ACTION`,
  `additionalBindingIds`, `resolveAdditionalShortcutsForAction`, `buildEffectiveBindings` appends
  extras after every primary binding, help rows get `additionalChords`),
  `keyboard/shortcut-override-store.ts` (`apply` for multi-key changes in one write),
  `hooks/use-keyboard-shortcut-overrides.ts` (`applyOverrides`),
  `screens/settings/keyboard-shortcuts-section.tsx`, `components/keyboard-shortcuts-dialog.tsx`,
  `keyboard/shortcut-help-search.ts`, and `settings.shortcuts.actions.bindAdditional` /
  `removeKeys` in all nine `i18n/resources/*.ts`. Marked `CUSTOM(shortcut-additional-bindings)`.
- **Re-apply:** In `buildEffectiveBindings`, after mapping the defaults, append for each default
  binding and each id in `additionalBindingIds(binding.id)` a copy of the binding with the
  override's combo (same parsing/guard stripping as a primary override) and `id` set to the slot
  id, skipping empty or unparseable values. Appending keeps primary bindings first in matching.
  In `buildKeyboardShortcutHelpSections`, when a later binding hits an already-seen row and its id
  ends in `#<n>`, push its display chord to `row.additionalChords`. In the settings section,
  capture into a target id (the row's binding id or the first free slot) instead of the row's
  binding id, and route Clear/Reset through one `applyOverrides` call that also deletes the
  extras.
- **Verify:** `keyboard-shortcuts.test.ts` ("additional shortcuts"), `shortcut-override-store.test.ts`
  and `shortcut-help-search.test.ts` plus the desktop e2e
  `keyboard-shortcut-unassign.spec.ts --grep 'additional shortcuts'` (all in the update script).
  By hand: Settings → Shortcuts → Toggle command center → ⋯ → Bind additional, press a combo,
  Done; both combos open the command center.
- **Known:** the older e2e "unassigning a shortcut leaves it inert until it is reset" already
  fails on `custom` before this change (two rows show "Not set"), which is why the update script
  greps around it.

## waiting-turn-judge: a turn that ends "I'll wait for the build" is not finished

- **Added:** 2026-10-29 (based on upstream v0.14.0)
- **Commit:** `custom: a turn that ends waiting on a build no longer marks the agent finished`
- **Why:** Agents end turns with "the build is running, I'll wait for the notification" or "te aviso
  assim que terminar". Paseo marked those agents "ready to review" and notified, with nothing to
  review.
- **What:** When a turn goes from running to idle, the daemon scores the last 500 characters of the
  agent's last message (Portuguese and English). Strong waiting phrases ("vou esperar", "te aviso
  assim que", "I'll wait", "I'll let you know once") count 2, weak ones ("ainda está rodando",
  "once it finishes", "still running") count 1; done words ("pronto", "done") and a closing question
  count against. Waiting score 0 is finished as before; 2 or more with no done words is waiting and
  the agent is not marked finished. Anything between asks the metadata model (Haiku by default, set
  in `agents.metadataGeneration`) whether the agent is still waiting. A model that errors counts as
  not waiting, so the user is notified. Waiting on the user ("vou esperar sua resposta") scores
  nothing. The next turn that ends clear of waiting words marks it finished.
- **Files:** `packages/server/src/server/agent/waiting-turn.ts` (score, judge prompt and schema),
  its test; tests at the end of the monitor/keep-alive tests in `agent/agent-manager.test.ts`.
- **Core files touched:** `agent/agent-manager.ts` (`checkAndSetAttention`, `setWaitingTurnJudge`,
  `raiseFinishedAttention`, `judgeThenRaiseFinished`); `bootstrap.ts` wires the judge with
  `createAgentStructuredTextGeneration` before `setAgentArchivedCallback` (all marked
  `CUSTOM(waiting-turn-judge)`).
- **Re-apply:** In `checkAndSetAttention`, after the cache-warmup check, read
  `timelineStore.getLastAssistantMessage`, return on `waiting`, and on `unsure` run the judge in a
  tracked background task that raises attention when it says "not waiting" (and the agent is still
  idle with the same last message). Set the judge in bootstrap from the metadata generation.
- **Verify:** `npx vitest run src/server/agent/waiting-turn.test.ts` and the `a turn that ends
waiting` tests in `agent-manager.test.ts`.

## task-navigation-compact: Tasks list in the phone sidebar

- **Added:** 2026-10-29 (upstream 0.11.2)
- **Commit:** `custom: phone sidebar shows the Tasks list and opens a task in its workspace`
- **Why:** The Tasks switch is desktop only (the header has no room on a phone, and Desks are a
  desktop layout), so the phone had no cross-project list to follow running and recent sessions.
- **What:** On a compact layout with Tasks mode off, the sidebar shows the same Tasks & crews list
  as the desktop. Tapping a task opens it as the agent tab of its own workspace, like tapping a
  workspace row, and the open agent's row is highlighted. The phone has no Tasks | Workspaces
  switch anymore: the saved `compactTasks` (in `custom-task-navigation`, default Tasks) still
  decides which list shows. Wide layouts are unchanged, and a compact window with the desktop
  Tasks switch on keeps Desks as before.
- **Files:** `packages/app/src/task-navigation/store.ts` (`compactTasks`, optional in the schema so
  older saved state still loads) and `task-navigation/sidebar.tsx` (`SidebarNavigationMode`,
  `useWorkspaceFocusedAgentKey`, the non-Desk branch of `openTask`).
- **Core files touched:** none.
- **Re-apply:** In the mode boundary, keep the desktop rule (`enabled` → Tasks sidebar, wide →
  children) and add the compact branch that picks Tasks or children from `compactTasks`, with no switch. In `openTask`, when `enabled` is off, call
  `navigateToWorkspace` with the agent target and `pin: true` instead of opening a Desk tab. Without
  Desks, take the highlighted row from the active workspace's focused agent tab.
- **Verify:** `store.test.ts` and the "Phone sidebar" case in `e2e/task-navigation.spec.ts`
  (390×844), both already in the update script. On the phone itself this needs an app build from
  this branch; the store app is upstream and has none of these customizations.

## phone-tasks-parity: the phone's Tasks list reads like the desktop's

- **Added:** 2026-12-27 (upstream 0.17.0)
- **Commit:** `custom: phone Tasks list matches the desktop's flat list`
- **Why:** The phone opened on "Attention first", with group headings, while the desktop was set to
  "Last activity". On a phone with a large system font the tab names and project letters were cut.
- **What:** The native app sorts by last activity by default, and a phone that saved the old default
  moves over once (`custom-desks` version 3). Compact layouts show the tabs as User, Orch. and
  Workers, with no gap between task rows. A project icon's letter ignores the system font scale,
  because its box does not grow with it. Desktop is unchanged.
- **Files:** `packages/app/src/task-navigation/desks-store.ts` (`migrateTaskSort`),
  `task-navigation/sidebar.tsx` (`shortLabel`, row styles).
- **Core files touched:** `packages/app/src/components/project-icon-view.tsx`.
- **Re-apply:** Default `sort` to `activity` when `isNative` and migrate a saved `attention` from
  versions below 3. Render `shortLabel` when compact. In `ProjectIconView`, set
  `allowFontScaling={false}` and `includeFontPadding: false` on the fallback text.
- **Verify:** `store.test.ts`. On a phone with font scale 1.3, the sidebar lists tasks without
  headings, the three tabs are readable and the letters are whole. Needs a new APK.

## background-chat: the open chat keeps updating while the phone app is in the background

- **Added:** 2026-12-27 (upstream 0.17.0)
- **Commit:** `custom: the open chat keeps updating while the phone app is in the background`
- **Why:** On Android the open chat stopped watching its timeline as soon as the app went into the
  background, so new messages did not appear until the app returned to the foreground.
- **What:** While the Android app is hidden with an open chat and the setting on, a `specialUse`
  foreground service runs a headless JS task that keeps the open chat's timeline observed. Its
  low-importance ongoing notification names the chat. The hold ends when the app becomes visible,
  the open chat disappears, the setting is turned off, 10 minutes pass with the agent not running
  (a running turn or waking monitor resets the timer), or 2 hours pass after hiding; while still
  hidden it does not restart until the next visible → hidden transition. Only the timeline
  observation changes: heartbeats and unread/attention clearing still follow real visibility.
  Settings > Bruno's Customizations > Chat has the Android-only "Keep the open chat updating"
  switch (`backgroundChatUpdates`, on by default).
- **Files:** `packages/app/modules/paseo-keep-alive/` (new Android module:
  `AndroidManifest.xml`, `PaseoKeepAliveModule.kt`, `KeepAliveService.kt`),
  `packages/app/src/background-chat/` (`keep-alive.ts`, `keep-alive.android.ts`, `controller.ts`,
  `store.ts`, `bind.ts`, `controller.test.ts`), `custom/update-paseo-source-and-apply-customization.sh`.
- **Core files touched:** `packages/app/src/app/_layout.tsx`,
  `packages/app/src/contexts/session-context.tsx`,
  `packages/app/src/hooks/use-settings/storage.ts` (`backgroundChatUpdates`),
  `packages/app/src/hooks/use-settings/storage.test.ts`,
  `packages/app/src/screens/settings/bruno-customizations/section.tsx`.
- **Re-apply:** Keep the mount in `HostRuntimeBootstrapProvider` and the `isAppVisible ||
held` timeline activation in `SessionProvider`, with the setting default and schema entry in
  `storage.ts`. Recreate the new module and `src/background-chat` files if the tree moved.
- **Verify:** `controller.test.ts` and `storage.test.ts`, both in the update script. Needs a new
  APK; background the app on an Android phone with an open running chat and check the chat updates
  before the app is reopened.

## task-filters-toggle: the arrow beside the tabs hides the filters

- **Added:** 2026-10-30 (upstream 0.14.0)
- **Commit:** `custom: the arrow beside Tasks & crews hides search, sort and filters`
- **Why:** In the phone sidebar the search, project picker, sort and status chips took so much
  height that little room was left for the tasks themselves.
- **What:** The header has an arrow button (⌄ open, › closed). Pressing it hides or shows the
  search, project picker, sort and status filters, on desktop and phone. The choice is saved per
  installation (`filtersCollapsed` in `custom-task-navigation`). The search, projects and filter
  still apply while hidden. Since [sidebar-agent-tabs](#sidebar-agent-tabs-user-agents-orchestrators-and-workers-tabs)
  the arrow sits beside the three tabs instead of beside the "Tasks & crews" title.
- **Files:** `packages/app/src/task-navigation/store.ts` (`filtersCollapsed`, optional in the
  schema so older saved state still loads), `task-navigation/sidebar.tsx` (`TaskTabsHeader`'s
  collapse button). Marked `CUSTOM(task-filters-toggle)`. The same commit swaps the file's raw
  `Pressable`s (task row, crew expand arrow) for `PressHighlight`: upstream 0.14's
  `no-raw-pressable` lint blocked committing the file. Without `highlightStyle` it renders the
  same `Pressable`.
- **Core files touched:** none.
- **Re-apply:** Put a pressable arrow (`ChevronDown`/`ChevronRight`) at the end of the sidebar
  header and render the controls block only when `filtersCollapsed` is false.
- **Verify:** `store.test.ts` and the "Phone sidebar" case in `e2e/task-navigation.spec.ts`, both
  already in the update script. In the app, press the arrow: the controls disappear, the list
  moves up, and they stay hidden after reopening the app.

## chat-links: a list of the links the agent sent, beside the chat

- **Added:** 2026-10-30 (upstream 0.14.0)
- **Commit:** `custom: link list beside the chat`
- **Why:** Agents scatter URLs and file paths across a long chat. Opening one again meant
  scrolling back to the message that had it.
- **What:**
  - A box at the bottom of the right gutter, under the
    [image strip](#chat-images-an-image-strip-beside-the-chat), listing every distinct URL and
    HTML or Markdown file (`.html`, `.htm`, `.md`, `.markdown`) the agent's messages link:
    Markdown links, linked code spans (`` `/tmp/x.md` ``), and bare URLs and paths in text. Source
    files and folders are left out on purpose: the list is for reports and notes to reopen.
  - Mentions that only look like links are dropped (`model.ts`, tested in `model.test.ts`): an
    extension on its own (`.md`), globs and templates (`*.md`, `<name>.md`, `${id}.html`, `...`),
    any URL that is not http(s) with a dotted host, `localhost` or an IP (the resolver calls
    `custom: some text` a URL), example hosts (`example.com`, `.invalid`), and a bare `notes.md`
    when the same name is listed with its folder. Oldest
    at the top; a link sent again moves to the bottom. Ten rows show at once and the rest scroll;
    the list follows new links unless you scrolled up.
  - Settings > Bruno's Customizations > Chat > **Link list** turns it off (`chatLinksEnabled` in the app settings, on by
    default). Off, the image strip goes back to its usual height.
  - Each row shows the file name (with `:line`) or the URL without its scheme. Hovering a row opens
    the same card as hovering the link in the message
    ([chat-file-actions](#chat-file-actions-file-links-in-the-chat-resolve-to-full-paths-and-get-a-hover-card-of-actions):
    full path or URL, copy, open in a tab, open in the browser), through `useFileLink` and
    `wrapWithFileLinkHover`. Click opens it the same way clicking it in the message does, through
    the same `AssistantFileLinkResolverProvider`.
  - It sits above the composer pills (the scroll-to-bottom button's offset), and the image strip
    ends above it instead of at 20% from the bottom when the box is taller.
  - Width up to 280 px when the gutter fits at least 168 px. A narrower gutter shows a link
    button that opens the list over the transcript; one too narrow for the button hides it.
    Desktop and web only.
  - It lists the loaded part of the history. Links in your own messages and in tool calls are not
    listed.
- **Files:** `packages/app/src/agent-stream/chat-links/` (`model.ts` parses and dedupes the links,
  `box.web.tsx` is the box, `box.tsx` the native no-op, `model.test.ts`). New files; no conflict
  risk. The same commit swaps the image strip's raw `Pressable` for `PressHighlight`, which
  upstream 0.14's `no-raw-pressable` lint requires to commit the file.
- **Core files touched** (each marked `CUSTOM(chat-links)`):
  - `packages/app/src/agent-stream/view.tsx`: `chatLinks` and `chatLinksReservedHeight` next to
    the chat-images state, and `<ChatLinksBox>` right after `<ChatImagesRail>`, which gets
    `bottomReserve`.
  - `packages/app/src/hooks/use-settings/storage.ts`: `chatLinksEnabled` in the type, the
    defaults and the schema, next to `chatOutlineEnabled`; a test in `storage.test.ts`.
  - `packages/app/src/screens/settings/chat/chat-section.tsx`: the **Link list** switch after
    the chat outline switch.
  - `packages/app/src/components/markdown/source.ts`: exports the renderer's bare URL and path
    regex as `PROSE_LINK_PATTERN`, so the list finds exactly the text links the chat draws.
- **Re-apply:** In the agent stream view, collect links with
  `collectChatLinks([...tail items, ...head items], workspaceRoot)` and render `ChatLinksBox` beside
  the image strip, passing the same client, server, workspace root, session paths, inline path
  handler and toast the assistant message's `AssistantFileLinkResolverProvider` gets, the
  scroll-to-bottom button's bottom offset, and a setter whose value goes to the strip's
  `bottomReserve`. Pass an empty list when `chatLinksEnabled` is off. If upstream renames the renderer's text link regex, re-export the new one.
- **Verify:** `(cd packages/app && npx vitest run src/agent-stream/chat-links/model.test.ts)` (the
  update script runs it). In the app, ask an agent to reply with a URL, a file path in backticks
  and a folder path, then hover and click the rows at the bottom right.

## tldr-prompt: the TLDR pill's chevron edits its message; `/tldr` sends it

- **Added:** 2026-10-30 (upstream 0.14.0)
- **Commit:** `custom: the TLDR pill's chevron edits the message it sends; /tldr sends it too`
- **Why:** `TLDR` alone gets a different shape of answer each time. A saved message ("TLDR in 3
  bullets, in Portuguese") gets the same one, and `/tldr` sends it without leaving the keyboard.
- **What:**
  - The TLDR pill is split: the left half sends, a chevron on the right opens the **TLDR message**
    modal (multi-line text, **Use default**, Cancel, Save).
  - The message lives in the plugin's host settings (`tldrSettings` in
    `custom/plugins/tldr/shared/tldr.ts`, id `prompt`), so each daemon keeps its own and it
    survives reopening the app and restarting the daemon. Empty is rejected; nothing saved means
    `TLDR`.
  - `/tldr` in an agent's composer sends the same saved message, through the same `sendTldr`.
  - The split is a generic plugin button option: `chevron: { title, Content }` on a composer pill.
    The host draws the chevron inside the pill's border and mounts `Content` until it calls
    `close()`; `Content` renders its own `Modal`. Header buttons ignore it.
- **Files:** `custom/plugins/tldr/` (`index.server.ts` registers the settings, `client/prompt.ts`
  sends, `client/prompt-modal.tsx` is the modal, `index.client.tsx` adds `/tldr`).
- **Core files touched** (each marked `CUSTOM(pill-chevron)`):
  - `packages/plugin/src/client/buttons.ts`: the optional `chevron` field on `PluginButton`.
  - `packages/app/src/plugins/buttons/validation.ts`: `validateChevron`, which resolves the title
    and checks `Content`; `chevron` in `ResolvedPluginButton`. Test in `model.test.ts`.
  - `packages/app/src/plugins/buttons/view.tsx`: in `ButtonControl`, a composer pill with a
    chevron wraps the usual control and `ButtonChevron` in a `splitPill` view that owns the
    border, and the action half takes `splitAction` instead of `composerPillStyles.body`.
- **Re-apply:** Add `chevron?: { title; Content: ComponentType<PluginButtonContentProps> }` to the
  plugin button type and resolve it next to `behavior` in the app's button validation. Where the
  app renders a composer pill, when `chevron` is set, put the pill's control and a chevron
  `Pressable` side by side in one bordered row, and mount `Content` (inside the button's
  `ButtonEnvironment` and error boundary) while the chevron is open. Rebuild `@getpaseo/plugin`
  (`npm run build --workspace=@getpaseo/plugin`) so the app sees the new type.
- **Setup:** The plugin now has a server entry: after updating, run
  `npx tsx packages/cli/src/index.js plugin reload tldr --home ~/.paseo` (and `~/.paseo-telus`).
  The chevron needs the rebuilt app; an older app shows the plain pill.
- **Verify:** `npx vitest run custom/plugins/tldr packages/app/src/plugins/buttons/model.test.ts`
  (the update script runs both). In the app, click the chevron on **TLDR**, save "TLDR em 3
  linhas", reopen the app, click the chevron again: the text is still there. Click **TLDR** and
  type `/tldr`: both send it.

## recent-tabs: Ctrl+Tab walks the tabs in the order you visited them

- **Added:** 2026-10-31 (based on upstream v0.14.0)
- **Commit:** `custom: Ctrl+Tab walks the tabs in the order you visited them`
- **Why:** The user switches back and forth between a few tabs and wants Ctrl+Tab to work like
  Alt+Tab, not to step to the tab beside. The tab beside moves to Ctrl+PageUp/PageDown, which the
  user binds in Settings (their Silakka54 sends those from Space+D / Space+F).
- **What:** Two new commands in Settings → Shortcuts → Tabs & panes, both rebindable:
  **Last visited tab (hold to go further back)** (default Ctrl+Tab) and **Visited tabs in
  reverse** (default Ctrl+Shift+Tab). On web (desktop and browser), a press opens a switcher in
  the middle of the screen listing the tabs in visit order, like Alt+Tab, with the tab the walk
  is on highlighted; holding the modifier and pressing again moves the highlight further back.
  The tab only changes when the walk ends: releasing Ctrl, Alt or Meta, a mouse move or click
  without them, the window losing focus, or 10 s without a press. Escape closes the switcher
  without switching, and a click on a row (modifier still held) switches to it. The 10 s cover a
  modifier released inside a browser tab or HTML preview, whose key events never reach the app
  window. The tab you land on becomes the most recent. On native there is no switcher: each
  press switches right away, so it toggles between the last two tabs. **Settings > Bruno's Customizations > Tabs >
  Skip pinned tabs** (off by default; the user has it on) leaves the
  [pinned tabs](#tab-pins-pin-tab-keeps-a-tab-at-the-left-of-its-row) out of the walk; from a pinned tab,
  the first press goes to the most recent unpinned one. Each workspace and each Desk keeps its own
  visit order, in memory (gone after a reload); open tabs never visited come last. In a
  workspace or a Desk only the main content's tabs count: tabs in the bottom panel and the Explorer pane
  are never visits nor stops, so the walk never reopens a panel you closed with Ctrl+J. From a
  focused bottom-panel tab, the first press goes to the most recent main tab. "Previous
  tab" / "Next tab" keep their upstream defaults (Alt+Shift+[ / ]).
- **Files:** `packages/app/src/workspace-tabs/recent-tabs-model.ts` (order, walk and
  `walkableTabIds`, pure, tested in `recent-tabs-model.test.ts`),
  `packages/app/src/workspace-tabs/recent-tabs.ts` (visit record, the walk as a small external
  store read by `useRecentTabWalk`, release/Escape listeners, the pinned-tab filter,
  `mainContentTabIds` / `mainContentTabId`, which leave the bottom panel and Explorer pane out,
  and `useWorkspaceRecentTabs`, which records the visit; tested in `bottom-panel.test.ts`),
  `packages/app/src/workspace-tabs/recent-tab-switcher.tsx` (the switcher, rows from
  `WorkspaceTabPresentationResolver` + `WorkspaceTabOptionRow`).
- **Core files touched (app):** each marked `CUSTOM(recent-tabs)`:
  `keyboard/actions.ts` (`workspace.tab.navigate.recent`),
  `keyboard/keyboard-action-dispatcher.ts` (`workspace.tab.navigate-recent` with `delta`),
  `keyboard/route-shortcut.ts` (`TAB_DELTA_DISPATCH` routes it and the relative tab action
  before the switch, which sits at the lint complexity limit),
  `keyboard/keyboard-shortcuts.ts` (the two bindings after "Next tab", their rows in
  `SHORTCUT_HELP_ROW_ORDER`), `screens/workspace/workspace-screen.tsx` and
  `task-navigation/desk-screen.tsx` (an effect records the focused tab as a visit; a separate
  `useKeyboardActionHandler` with the same priority as the screen's tab actions handles the
  command; `<RecentTabSwitcher>` is rendered over the content, inside `DeskProviders` in a Desk),
  `hooks/use-settings/storage.ts` (`recentTabsSkipPinned`, default `false`),
  `screens/settings/editor-section.tsx` (the Skip pinned tabs row).
- **Re-apply:** Add the action id, the dispatcher definition and its route (any way that keeps
  `routeKeyboardShortcut` under the complexity limit). Add the two bindings with
  `payload: { type: "delta", delta: ±1 }` and help rows in the tabs section. In each screen that
  owns tab navigation, call `recordTabVisit(scope, focusedTabId)` when the focused tab changes and
  handle the action with `stepRecentTab({ scope, openTabIds, currentTabId, delta, navigate })`,
  where `navigate` focuses a tab the same way "Next tab" does. `openTabIds` and `currentTabId` are
  main content only: `useWorkspaceRecentTabs` in a workspace, `mainContentTabIds` /
  `mainContentTabId` in a Desk, whose bottom panel uses the same pane id. The scope must be the
  same key the tab pins use (the workspace key, `desk:<id>`). Render
  `<RecentTabSwitcher scope tabs ownerOf>` as the last child of the screen's content column, under
  the providers the tab descriptors read. Add the boolean app setting and its row.
- **Verify:** `recent-tabs-model.test.ts`, plus the Ctrl+Tab cases in `keyboard-shortcuts.test.ts`
  and `route-shortcut.test.ts` (all in the update script). By hand: open tabs A, B, C, visit A
  then C; Ctrl+Tab shows the switcher with A highlighted and goes to A on release, Ctrl+Tab again
  to C; holding Ctrl and pressing Tab twice from C moves the highlight to B without switching, and
  releasing Ctrl switches to B. Escape while holding closes the switcher and stays on C. Pin A and
  turn on Skip pinned tabs: A drops out of the switcher. Open the bottom panel on a terminal, close it with Ctrl+J, then Ctrl+Tab: the panel
  stays closed, in a workspace and in Tasks mode. If an old override still puts "Next tab" on Ctrl+Tab, that row wins: rebind it in
  Settings.

## chat-options: choose the pills above the chat composer

- **Added:** 2026-11-09
- **Commit:** `custom: add chat option toggles`
- **Why:** Let Bruno hide individual chat pills without disabling their features or plugins.
- **What:** Settings > Bruno's Customizations > Chat Options controls built-in and plugin pills.
  Missing preferences default to visible. Registered plugin pills also get a toggle, keyed by
  plugin and pill rather than session, so the choice applies across agents and hosts.
  The page also controls the composer's toolbar and shows an icon for each choice; Critic and Jev
  retain their existing preferences. Hiding a control does not disable its keyboard shortcuts.
  The page has three blocks, each just a label ("Above chat", "Inside left", "Inside right").
  Inside a block the movable rows have a grip handle and can be dragged; the composer renders
  the items in that order (app setting `chatOptionOrder`, `{above?, left?, right?}` lists of keys;
  `orderChatOptions` puts keys missing from the saved list after their default predecessor, so new
  items and plugin pills appear in place, and an order saved before the attachments, model, effort,
  mode and feature keys existed gets them at the start). In "Inside left" every control moves:
  the attachment "+", Model (provider chip and model selector together), Effort, Agent
  permissions, the features (several `feature:other` features share one slot; the aggregated
  features button sits at the earliest feature key present) and the trailing chips. "+", Model and
  Effort have no switch. Only the right block has fixed rows: Git branch (drawn inside the project
  icon), Send and Stop last. A done Worktree pill still leads the row.
  Plugin pills are individually orderable and default to right after the last known plugin pill
  (`LAST_DEFAULT_PLUGIN_KEY`). A plugin pill that only exists sometimes gets a fixed `CHAT_OPTIONS`
  entry so its row is listed even while the pill is absent: the Vitals RAM/disk warning
  (`plugin:vitals:pressure`, only shown above 90% RAM or disk) is one.
- **Core files touched:** `composer/chat-options.ts` (groups, `orderChatOptions`),
  `hooks/use-settings/storage.ts` (`chatOptions`, `chatOptionOrder`),
  `screens/settings/bruno-customizations/chat-options-page.tsx` (the page, `DraggableList`),
  `panels/agent-tracks.tsx` (keyed pills sorted by `above`), `panels/agent-panel.tsx`,
  `plugins/buttons/view.tsx` (`usePluginComposerPillEntries` and `PluginComposerPill` replace
  `PluginComposerPills`), `composer/agent-controls/index.tsx` (the whole left row sorted by `left`; desktop only, compact
  keeps its internals and sorts the trailing chips),
  `composer/attachment-slot.tsx` (context carrying the "+" from the input to the agent controls),
  `composer/index.tsx` (project icon and context meter as separate nodes),
  `composer/input/input.tsx` (provides the "+" through the slot on desktop; `projectContent` prop; project, meter, dictation and voice sorted by
  `right`, then Send), and `composer/project-icon.tsx`.
- **Re-apply:** Store the visibility map and the order lists in app settings; apply them to each
  built-in pill and plugin composer contribution, build each group as keyed nodes sorted with
  `orderChatOptions`, and list the controls in the Chat Options page. Normalize agent-specific
  plugin pill IDs before looking them up.
- **Verify:** Run `storage.test.ts` and `plugins/buttons/model.test.ts`; toggle pills in a chat;
  drag a row in each block (also Model, Effort, Mode and the "+" on the left) and check the composer
  follows, also after a reload; compact layout keeps the "+" first.

## mouse-tab-nav: the mouse's back/forward buttons switch tabs

- **Added:** 2026-11-09
- **Why:** The mouse's back button made Chromium run `history.back()`, which moved between routes
  (often into Settings) instead of tabs.
- **What:** Back (button 3) and forward (button 4) walk the chronological tab history of the
  workspace or Desk. Selecting another tab after going back clears the forward branch. Closed
  and skipped pinned tabs are passed over. The guest preload forwards clicks from browser tabs.
  Ctrl+Tab keeps its separate recent-tab order.
- **Files:** `packages/app/src/hooks/use-mouse-tab-navigation.web.ts` (listeners) and
  `use-mouse-tab-navigation.ts` (native no-op).
- **Core files touched (app):** each marked `CUSTOM(mouse-tab-nav)`: `app/_layout.tsx` (calls
  the hook), `keyboard/keyboard-action-dispatcher.ts` (optional `immediate` on
  `workspace.tab.navigate-recent`), `workspace-tabs/recent-tabs.ts` (`immediate` skips the
  switcher); `workspace-screen.tsx` and `desk-screen.tsx` pass `immediate` through.
- **Re-apply:** Record tab visits in a per-scope history, route immediate mouse actions through it,
  and forward guest button events from the sandboxed preload through the resident webview.
- **Verify:** Run `recent-tabs-model.test.ts`, then test back and forward over a browser tab.

## clear-keeps-agent: `/clear` starts a fresh draft and keeps the old agent

- **Added:** 2026-11-01 (based on upstream v0.14.0)
- **Commit:** `custom: /clear keeps the old agent as an idle task`
- **Why:** The user wants `/clear` to give a clean conversation in the same tab, with the same
  setup, without losing the old one. Upstream archives the old agent.
- **What:** `/clear` (and `/new`) still turns the current tab into a draft with the agent's
  provider, folder, mode, model, effort and features, and still hides the old agent from the
  workspace tabs. It no longer archives it: the old agent shows in the Tasks sidebar and Sessions
  as a normal task (idle once it finishes; a running turn keeps running). `/exit` still archives.
- **Files:** `packages/app/src/client-slash-commands/clear-keeps-agent.ts`
  (`clientSlashCommandArchivesAgent`, tested in `clear-keeps-agent.test.ts`).
- **Core files touched (app):** `panels/agent-panel.tsx` (`handleClientSlashCommand` returns
  before `archiveAgent` when the command does not archive), marked `CUSTOM(clear-keeps-agent)`;
  the `/clear` description in `client-slash-commands/index.ts` and `freshDraft` in
  `i18n/resources/en.ts` and `pt-BR.ts`; the slash clear case in
  `e2e/browser/client-slash-commands.spec.ts` expects the old session not archived.
- **Re-apply:** In the composer's client slash command handler, keep the tab retarget to a draft
  built by `buildDraftAgentSetup`, and skip `archiveAgent` unless the command kind is
  `archive-agent`. Reword the `/clear` description.
- **Verify:** `clear-keeps-agent.test.ts` and `index.test.ts` (in the update script). By hand:
  in an agent tab, send `/clear`: the tab becomes a draft with the same model and mode, and the
  old agent stays in the Tasks sidebar, not archived; clicking it opens it in a tab again.

## worktree-pill-own-project: a worktree opened as its own project gets the Worktree pill

- **Added:** 2026-11-01 (based on upstream v0.14.0)
- **Commit:** `custom: the Worktree pill shows for a worktree opened as its own project`
- **Why:** `~/uprojects/DreamMMO-wt1` is a git worktree of DreamMMO, but it was added as its own
  project, so its folder is the project root. The
  [Worktree pill](#worktree-pill-done-a-done-worktree-session-gets-a-green-worktree-pill-at-the-front)
  hid it, because "folder equals project root" was how it told the main checkout apart (the main
  checkout can also report kind `worktree`).
- **What:** The pill shows when the workspace kind is `worktree` and the checkout's
  `mainRepoRoot` differs from both the workspace folder and its `worktreeRoot`. The checkout
  comes from the workspace's `project.checkout`, or the agent's `projectPlacement.checkout` when
  the workspace came from the app's cache (which drops `project`). Without either, the old
  project-root rule applies.
- **Files:** `isLinkedWorktreeWorkspace` in `packages/app/src/composer/worktree-pill-model.ts`
  (tested in `worktree-pill-model.test.ts`, already in the update script).
- **Core files touched:** `packages/app/src/composer/worktree-pill.tsx` (custom file), marked
  `CUSTOM(worktree-pill-own-project)`.
- **Re-apply:** In the pill's workspace selector, replace the "directory equals project root"
  test with `isLinkedWorktreeWorkspace`, passing the workspace's checkout or the agent's.
- **Verify:** `worktree-pill-model.test.ts`. By hand: open a session in DreamMMO-wt1; the pill
  reads **Worktree: <branch>**. A session in the main DreamMMO or Paseo checkout has no pill.

## git-sync: "Trazer do <worktree>" and "Resolver conflitos" chips above the composer

- **Added:** 2026-11-01 (based on upstream v0.14.0)
- **Commit:** `custom: "Trazer do <worktree>" and "Resolver conflitos" chips`
- **Why:** The user works in worktrees (DreamMMO-wt1) branched off the branch the main checkout
  has checked out, and wants to pull that work in from the main project's sessions, and to hand
  merge conflicts to an agent with a good prompt.
- **What:**
  - **Trazer do <worktree folder>**, last in the main checkout's chip row: one per linked
    worktree whose branch was created from the main checkout's current branch (the branch's
    oldest reflog entry, `branch: Created from <branch>` or `<remote>/<branch>`) and that has
    commits HEAD lacks or uncommitted changes. Its menu item **Fazer merge de <branch> aqui**
    runs, as a `!<command>`, a "wip" commit of the worktree's changes (like the Worktree chip's
    Merge) and `git merge --no-edit <branch>`.
  - **Resolver conflitos** (warning colors): when a checkout has unmerged files. In a linked
    worktree the Worktree chip turns into it in place, also when the main checkout is stuck in a
    conflicting merge of this worktree's branch (its `MERGE_HEAD` is in the worktree's HEAD).
    Elsewhere it is last in the row and replaces the Trazer chips. Pressing it opens a new tab
    with the agent's provider, model, mode and features, in the conflicted checkout (its open
    workspace when there is one), whose draft holds a resolve prompt in Portuguese: operation,
    branches, files, how to read both sides, finish command per operation (`git commit
--no-edit`, `git rebase --continue`, ...), ask before `--abort`/`reset`/whole-file
    ours/theirs. Not sent; the caret is at the end.
  - The Worktree chip's menu gains, in this order: **Sync projects (merge into main, then back
    into the worktree)** first (commits "wip", merges the worktree's branch into the main
    checkout's branch, then merges that back here; stops at the first failure or conflict), then
    the existing Copy path and Merge back, then **Pull changes from main project (merge)** (merges
    the main checkout's branch here; commits nothing, so git refuses when a local change is in the
    way) and **Check sync status between projects**. The last posts a SYNC card in the chat, like
    the BTW card: verdict in the header (In sync / N commits to bring to main · M to pull from
    main · uncommitted files / files in conflict), both checkouts with branch, path, uncommitted
    and conflicted counts, up to 8 commits each side lacks, a `git merge-tree` preview of
    whether merging the two HEADs conflicts, and what to do next.
  - The app polls every 5 s while the composer is mounted (paused in a hidden browser tab), and
    1 s and 2.5 s after a chip runs a merge. Read-only git with `GIT_OPTIONAL_LOCKS=0`; about
    0.25 s on DreamMMO.
- **Files:** `custom/plugins/shell-command/server/git-sync.ts` (`git-sync` RPC, `gitSyncRpc` in
  `shared/shell-command.ts`, tested on real repos in `git-sync.test.ts`);
  `server/sync-report.ts` (`sync-report` RPC, appends the card; `summarizeSync` in
  `shared/shell-command.ts`; tested in `sync-report.test.ts`), `client/sync-report-card.tsx`
  (renderer registered in `index.client.tsx`); `PULL_FROM_MAIN_COMMAND` and
  `SYNC_PROJECTS_COMMAND` in `packages/app/src/composer/worktree-pill-model.ts` (run on real
  repos in its test);
  `packages/app/src/git-sync/` (`model.ts` + test, `use-git-sync.ts`, `pills.tsx`,
  `open-resolve-tab.ts`).
- **Core files touched (app):** `panels/agent-tracks.tsx` (calls `useGitSync`, passes it to both
  Worktree chips, renders `GitSyncTrailingPills` after the Worktree chip), marked
  `CUSTOM(git-sync)`; `composer/worktree-pill.tsx` (custom file: `gitSync` prop, renders
  `ResolveConflictsPill` in place, refreshes after Merge, the three new menu items).
- **Re-apply:** In the composer chip row, call `useGitSync` once and render
  `GitSyncTrailingPills` at the end, before `ReadingModePill`; give `WorktreePill` the result.
- **Setup:** `plugin reload shell-command` on each daemon. No daemon restart. A host whose
  shell-command plugin lacks the RPC shows no chips.
- **Verify:** `npx vitest run custom/plugins/shell-command` and `src/git-sync/model.test.ts` (in
  the update script). By hand: in a DreamMMO main checkout session with wt1 ahead, **Trazer do
  DreamMMO-wt1** is last in the row; merge it; on a conflict the chip turns into **Resolver
  conflitos** within seconds, and pressing it opens a tab with the prompt, unsent.

## critic: a second model reviews each answer before the user reads it

- **Added:** 2026-11-03 (based on upstream v0.14.0)
- **Commit:** `custom: a critic model reviews each answer before the user reads it`, then
  `custom: an agent turns its own critic on or off with a skill and tool`
- **Why:** The user wants a critic LLM in the loop of any conversation, not only the Power
  Workboard's review step in Tasks mode: a prompt (with reference images) and a model of their
  choice judge each answer, and a rejected answer goes back to the agent with the critique.
- **What:** A toggle after the flame in a running agent's composer (any provider), off by default.
  It opens a sheet: on/off, model, critic prompt, reference images, **Per request** (a fresh critic
  for each user message, kept across its rounds) or **Persistent** (one critic for the whole chat),
  tools **Off** or **Read only**, include the workspace diff, max rounds (a number field, 1 to 50,
  default 10), save as default.
  - The toolbar icon toggles the Critic for the current agent or draft. The caret opens settings.
    The shortcut preserves the saved model and options, including a draft's pending default choice.
  - Turning it on or off puts a `<critic-notice>` in front of the user's next message (the chat
    strips it): the agent is told every answer goes through a reviewer and to end each turn with a
    full report.
  - **From the chat:** every interactive agent (never a critic) gets the `set_critic` agent tool
    at session open. `enabled` plus optional `model` (`provider/model`), `prompt`, `mode`, `tools`,
    `includeDiff` and `maxRounds` turn the critic on or off for the calling agent only. The tool
    writes the same `config.set` store as the sheet and updates the `custom.critic.enabled` label,
    so the sheet and the composer toggle show the same state. The bundled **paseo-critic** skill
    teaches the agent to call it when the user says "usa um critic", "liga o critic", "desliga o
    critic" or "revisor crítico", and to confirm the effective model and mode. The tool returns
    them; nothing changes on the RPC or wire contract.
  - When a turn of a reviewed agent completes, the `critic` plugin reads the user's request, the
    agent's answer since the last user message and `git status` + `git diff HEAD`, and asks the
    critic, a Paseo subagent of the reviewed agent (label `custom.critic.role=critic`, in its
    subagents track), for a `<verdict>` JSON block: approved, rejected, question, waiting, unverified.
  - Rejected: the critique goes back to the agent as a `<critic-feedback round="N">` message and the
    loop runs again. On the last round the answer is shown as it is (status `limit`).
  - The chat hides the answer while the critic reads it and after it rejects it, and hides the
    feedback messages; a **critic-review** card per round shows the verdict, opening to the
    critique and the rejected answer. The toggle shows ✓ / warning / busy for the last review.
  - The daemon holds the "finished" notification of a reviewed agent (label
    `custom.critic.enabled=true`) and raises it when the plugin appends a review row that ends the
    loop (approved, limit, question, unverified, failed). Critic agents never notify.
  - Read only is enforced for Claude critics (`disallowedTools`, default mode); for other providers
    the critic is told not to change anything and the plugin denies every permission it asks for.
    Off also takes Claude's read tools away.
  - The critic is sent the images the answer links to (`server/evidence.ts`). Claude's read tools
    stop at the workspace (default mode asks permission outside it, and the plugin denies every
    permission), and agents keep screenshots in `/tmp`: on 2026-11-03 a critic rejected 11 rounds of
    a visual task without seeing one capture. Linked pages are opened for their `<img>` files. At
    most 6 images, the latest citations first; what is left out is listed in the prompt.
  - Verdict **unverified**: the critic could not see what the verdict depends on. The answer goes to
    the user with a warning card and the note, and nothing goes back to the agent.
  - On web and desktop, pasting an image anywhere in the sheet adds a reference image
    (`packages/app/src/critic/image-paste.ts`); a capture listener keeps it from the composer behind
    the sheet. A text paste still reaches the prompt.
- **Files:** `packages/protocol/src/critic.ts` (labels, markers, config and row schemas, RPC
  names); `custom/plugins/critic/` (`server/loop.ts` the loop, `server/store.ts` the config file
  `$PASEO_HOME/custom-critic.json`, `server/diff.ts`, `server/evidence.ts`, `server/set-critic.ts`
  the agent tool, `shared/set-config.ts` its input and merge, `shared/review.ts` prompt/verdict/turn
  reading, `client/review-card.tsx`); `skills/paseo-critic/SKILL.md`;
  `packages/app/src/critic/` (`model.ts` the chat filter and last status, `store.ts` pending
  notices, `rpc.ts`, `form-model.ts`, `toggle.tsx`, `sheet.tsx`, with tests);
  `packages/server/src/server/plugins/custom-critic-plugin.e2e.test.ts`.
- **Core files touched:** server `agent/agent-manager.ts` (`checkAndSetAttention` returns early for
  critic agents and, on running → idle, for reviewed agents; `appendTimelineItem` calls
  `raiseFinishedWhenCriticSettles`); app `agent-stream/view.tsx` (`hideCriticRounds` after
  `hideCacheWarmupTurns`), `composer/actions.ts` (`dispatchComposerAgentMessage` prepends a
  pending notice), `composer/agent-controls/index.tsx` (`<CriticToggle>` after
  `<CacheWarmupToggle>`); client `index.ts` (`PaseoAgentHandle.update` wraps the existing
  `updateAgent` RPC, so the tool can set the label). All marked `CUSTOM(critic)`.
- **Re-apply:** In the daemon's attention check, skip agents labeled as critics, and skip
  "finished" for agents labeled critic-enabled; when a `critic`/`critic-review` plugin row whose
  status notifies is appended to an idle agent without attention, raise "finished". In the app,
  filter the stream through `hideCriticRounds`, render `CriticToggle` at the end of the composer's
  agent control row, and prefix the next sent message with `buildCriticNotice` while a notice is
  pending. In the plugin, return the `set_critic` tool from an `agent.session_open` `before` hook
  for interactive agents that are not critics; the tool merges the input into the stored config,
  writes it with `saveAsDefault: false`, and calls `paseo.agents.ref(id).update` with the
  `custom.critic.enabled` label. Keep `PaseoAgentHandle.update` in the client wrapping
  `DaemonClient.updateAgent`.
- **Setup:** `paseo plugin install "$PWD/custom/plugins/critic" --home <home>` once per daemon, a
  desktop build for the app, and a daemon restart for the notification hold. After a plugin update,
  reload the plugin and reopen an agent's session: the `set_critic` tool is attached at session
  open, and the `paseo-critic` skill is installed by the daemon's skill sync at startup.
- **Verify:** `npx vitest run custom/plugins/critic`, `packages/app/src/critic`, the e2e
  `custom-critic-plugin.e2e.test.ts` and `agent-manager.test.ts -t "the critic holds the finished
notification"` (all in the update script), plus `packages/client/src/index.test.ts`. By hand: turn
  the critic on with a strict prompt; send a task; the answer stays hidden while a "Critic is
  reviewing" card shows, a rejection sends the critique back, and only the approved answer shows
  with a ✓ card; one notification at the end. From an agent chat, say "usa um critic"; the agent
  calls `set_critic`, confirms the model and mode, the composer icon turns on, the sheet shows the
  same config, and the next answer gets a critic-review card. "desliga o critic" turns both off.

## jev-router: a new Claude session starts on Sonnet or Haiku when its first prompt is small

- **Added:** 2026-11-03 (based on upstream v0.14.0). Changed the same day: no shadow mode (just
  on/off, on by default), a card in the chat when the model changed, and a button on it to undo.
- **Commit:** `custom: Jev router picks a cheaper model for a new session's small first prompt`,
  then `custom: Jev router is on or off, and a routed session gets a card to undo it`
- **Why:** Most first prompts need the user's usual Opus/high, but some are a rename or a quick
  question. gnome-custom's `jev-router/route.py` asks TypeSafe Jev (~200 ms, ~US$ 0.00005) and,
  under the `downgrade_only` policy measured on the user's own prompts, drops to Sonnet or Haiku
  only when Jev is sure the task is small and plain. Handoff:
  https://app.notion.com/p/40d0cc33bd4781ddbf4af8d1b08092c0
- **What:** The `jev-router` plugin (Settings > Plugins > jev-router > Jev router):
  - **Route new sessions**, on by default. A route icon in the composer, after the critic's (in
    drafts too, where the critic doesn't show), is tinted while it is on. A press on the icon
    skips Jev for the next new agent on that host only (untinted until then; a second press undoes
    it; in memory, `jev-router/skip-next.ts` + test, consumed in `route.ts`); the router comes back
    by itself. Only the sheet turns it off for good; with it off, the icon opens the sheet. The
    caret opens the router sheet (since 2026-11-11, `showCaret` + `onChevronPress`; `AgentControlTrigger` drops the 28 px
    icon-only width when it has a caret) ([jev-router-modes](#jev-router-modes-model-focused-or-effort-focused-and-a-locked--)); its
    tooltip also says what Jev did for that session.
  - **TypeSafe provider** per host: API key, endpoint and Jev model (since 2026-11-11, so
    paseo-telus can call Jev on another TypeSafe account or gateway than the personal host). The
    plugin hands them to route.py as `TYPESAFE_API_KEY`, `TYPESAFE_API_URL` and `JEV_MODEL`
    (`buildRouterEnv` in `shared/decision.ts`); an empty field keeps the daemon's environment, so
    the key falls back to `~/.config/typesafe/env` and the rest to jev.py's defaults (gnome-custom
    jev.py reads `TYPESAFE_API_URL` since the same day). Edited in Settings > Bruno's
    Customizations > Composer > **TypeSafe provider** (`jev-router/provider-sheet.tsx`, with a
    **Test** that routes a sample prompt on the saved provider) and in the plugin screen. Also
    router script path (default `~/projetos/gnome-custom/jev-router/route.py`), Python, Jev
    timeout (default 2 s), **Log decisions** (`~/.local/state/jev-router/decisions.jsonl`, read
    with `route.py review`), and a **Test** button that routes a sample prompt without applying.
  - When the user sends a draft's first message, the app calls the plugin's `route` RPC before
    creating the agent, with the prompt, cwd, image count and the selected model/effort. Only
    Claude sessions above Haiku are routed; auto-submitted setups, follow-ups and other providers
    are not. Only a strictly cheaper family is applied, never a stronger one.
  - Threads are never routed (since 2026-11-13): a draft whose attachments carry a previous
    conversation (`contextKind: "chat_history"`, from a fork or a /btw thread) keeps the source
    agent's model, because switching it would invalidate the prompt cache the thread warmed.
    `isThreadDraft` in `jev-router/model.ts` + test; `route.ts` checks it, and `workspace-tab.tsx`
    passes the create request's `attachments` to `routeDraftAgent`. Re-apply: skip routing in
    `route.ts` when any wire attachment has `contextKind === "chat_history"`.
  - Fail-open: a missing plugin, an error, a script failure or no answer in 15 s creates the
    session as selected.
  - Every routed session gets `custom.jev.pick`, `.home`, `.why` and `.applied` labels.
  - Consumption on hover (since 2026-11-14): the route icon's tooltip adds "Jev this session: 3
    calls · 2.7k tokens (≈ US$ 0.00014)". route.py reports `usage` (input/output tokens); the first
    route labels the session `custom.jev.calls`, `.input-tokens` and `.output-tokens` whenever Jev
    answered (applied or not, never for a Test), and each later call
    ([jev-upgrade-effort](#jev-upgrade-effort-jev-raises-the-effort-mid-session-when-a-follow-up-is-hard))
    adds to them (`addJevUsage`, `readJevUsage` in the protocol; `describeJevUsage` in the app's
    `model.ts`). The price is an estimate, `JEV_USD_PER_MILLION_TOKENS` = 0.05: the gateway gives no
    price, only tokens.
  - When the model changed, the RPC also stashes a card (by `custom.jev.route-id`, in memory for
    10 min) and the plugin's `agent.created` hook appends it to the new agent: one line, "Jev
    começou em Haiku 5.5 · low (você escolheu Opus 5.5 · high)", and **Ignorar recomendação e
    reiniciar com modelo selecionado**. That button turns Jev off, creates a session like the
    agent's (provider, folder, mode, features) on the selected model and effort with the same
    first prompt (text only; attached images are not resent), puts it in the routed agent's own
    tab (since 2026-11-13: the tab showing that agent is retargeted, so it keeps its id, pane and
    focus: with Desks on, `useDesksStore.updateTab` on the desk tab, in any Desk, plus the
    sidebar's `openedAt` entry moved to the new agent; with Desks off, the workspace layout's
    `replaceTab`; a new tab only when the agent was open in neither) and archives the routed
    one (workspace tabs close by agent id and that tab already shows the new agent; the desks store never closes tabs on archive). Same for
    the composer chip and Esc 3×. `jev-router/replace-agent-tab.ts` + test, called from
    `use-restart-agent.ts` before `archiveAgent`; it falls back to `navigateToWorkspace`. A first prompt over 30k characters is not kept, and its card has no button.
  - Esc 3× (since 2026-11-13): one more plain Esc within `CHORD_TIMEOUT_MS` (1.5 s) after the
    keyboard `agent.interrupt` does what the card's button does (Jev off, restart on the selected
    model/effort with the first prompt), whether interrupt is bound to `Escape` or `Escape Escape`.
    Only when the agent has a card with a prompt; otherwise the Esc does what it always did, and
    nothing is delayed or swallowed.
    Esc storm: once the restart fires, every Escape keydown (modifiers and repeats included) is
    swallowed (preventDefault + stopImmediatePropagation: no chord progress, no interrupt, no
    composer focus) until 2 s (`ESC_STORM_QUIET_MS`) pass since the last Escape; each Escape
    extends the window, other keys neither extend nor end it, and the Escape that triggers the
    restart is swallowed too. The swallow only starts when a restart actually began. The card shows a muted "· 3× Esc" after its button on web.
    `jev-router/triple-esc.ts` + test (pure `shouldRestartOnEscape`, last-interrupt memory, a
    listener), `turn-off.ts` (saves `enabled: false` from the app), `use-esc-restart.ts`
    (`useJevEscRestart`, mounted in `AgentPanel`, interactive panel only, a ref guards double
    triggers). The interrupt is recorded in `composer/index.tsx` (`dispatchComposerKeyboardAction`,
    after `handleCancelAgent()`, via `onKeyboardInterrupt`); the next Esc is seen by a
    window capture keydown listener that `triple-esc.ts` adds when it loads (before any component
    effect, so it runs ahead of the shortcut handler, overlays, browser pane, recent tabs and the
    chat-esc-focus bubble listener). `hooks/use-keyboard-shortcuts.ts` only subscribes
    (`subscribeEscapeSwallowed`) to reset a half-typed chord, like `handlePointerDown`. Re-apply:
    call `recordKeyboardInterrupt(serverId, agentId)` where the composer handles
    `agent.interrupt`, keep the listener at the bottom of `triple-esc.ts`, subscribe the shortcut
    hook's chord reset to `subscribeEscapeSwallowed`, and mount `useJevEscRestart` in `AgentPanel`.
  - Installed on both daemons. It was personal-only at first, to keep work prompts away from
    TypeSafe; on 2026-11-09 the user had it installed on paseo-telus too, still on TypeSafe. Each
    host keeps its own settings, TypeSafe provider included; the sessions it routes use that
    host's Claude provider.
- **Files:** `packages/protocol/src/jev-router.ts` (ids, settings schema, RPC schemas, labels,
  card schema, `formatClaudeModel`); `custom/plugins/jev-router/` (`shared/decision.ts`
  home/args/output/plan/card + test, `shared/settings.ts`, `server/run.ts` spawns route.py,
  `server/stash.ts`, `client/settings-screen.tsx`, `client/route-card.tsx`);
  `packages/app/src/jev-router/` (`model.ts` + test, `route.ts`, `toggle.tsx`, `provider-sheet.tsx`);
  `packages/app/src/plugins/react-native/restart-agent-button.impl.tsx`;
  `packages/server/src/server/plugins/custom-jev-router-plugin.e2e.test.ts` (fake route.py).
- **Core files touched:** app `composer/agent-controls/index.tsx` (`<JevRouterToggle>` after
  `<CriticToggle>`), `composer/draft/workspace-tab.tsx` (`submitDraftCreateRequest` passes the
  config through `routeDraftAgent` and spreads its `labels` into the create request),
  `plugins/react-native/host-components.tsx` and `plugins/evaluate.ts` (lend
  `RestartAgentButton` to plugins, next to btw-actions' `AgentForkMenu`); plugin SDK
  `packages/plugin/src/client/react-native.ts` (`RestartAgentButton` declaration). All marked
  `CUSTOM(jev-router)`.
- **Re-apply:** Render `JevRouterToggle` at the end of the composer's agent control row. Where the
  draft tab builds the create-agent config from the composer selection, await `routeDraftAgent`
  on it (skipping auto-submitted drafts) and add its `createOptions` to the request. Declare
  `RestartAgentButton` in the plugin react-native entry and add it to the app's
  `pluginReactNativeCompatRuntime`, lazily required like `AgentForkMenu`.
- **Setup:** `paseo plugin install "$PWD/custom/plugins/jev-router" --home ~/.paseo` and again
  with `--home ~/.paseo-telus`, a desktop build for the app.
- **Verify:** `npx vitest run custom/plugins/jev-router packages/app/src/jev-router` and the e2e
  `custom-jev-router-plugin.e2e.test.ts` (in the update script; it checks the provider env reaches
  route.py). On a host, Bruno's Customizations > Composer > TypeSafe provider > **Test** answers
  "Jev answered: …" with the saved key and endpoint. By hand: on the personal Paseo,
  send "rename count to total in utils.ts" from Opus/high in a draft; the session starts on
  Haiku/low with the Jev card; its button turns the icon off and reopens the prompt on Opus/high
  in the same tab, the routed one archived. Esc 3×: after the restart, keep pressing Esc; nothing
  interrupts the new session until 2 s after the last press.

## bruno-customizations: one Settings section for the fork's own settings

- **Added:** 2026-11-09
- **Commit:** `custom: Bruno's Customizations settings section, critic and Jev icons can be hidden`
- **Why:** The fork's settings were spread over Chat, Editor and the host's Voice page, and the
  composer's critic and Jev icons could not be hidden. The user wants one organized place.
- **What:** A sidebar group **Bruno's Customizations** (between App and Host), with one page per
  former tab (slugs `customizations-composer`, `-chat`, `-chat-options`, `-tabs`, `-voice`; the old
  `customizations` slug redirects to Composer, `COMPAT(customizationsSlug)`):
  - **Composer**: **Toolbar icons** with **Critic** and **Jev router** switches (on by default,
    app settings `showCriticToggle` / `showJevRouterToggle`), and \*\*Jev router > Router settings
    > Open\*\*, the router sheet for the selected host when it has the plugin. A hidden Jev icon
    > hides only the icon: the router runs, the ←/→ lock keeps its settings and a moved session
    > still gets its green chip. Below it, **TypeSafe provider > Edit / Test** for that host
    > ([jev-router](#jev-router-a-new-claude-session-starts-on-sonnet-or-haiku-when-its-first-prompt-is-small)).
  - **Chat**: **Link list** ([chat-links](#chat-links-a-list-of-the-links-the-agent-sent-beside-the-chat)).
  - **Tabs**: **Flexible tab movement**, **Preview tabs**, **Skip pinned tabs** (from Editor).
  - **Voice**: the host's Voice and dictation page
    ([voice-settings](#voice-settings-settings--voice-and-dictation)) for the host the settings
    screen points at. The host sidebar no longer lists Voice; its slug still opens the page.
  - Keyboard shortcut customizations stay in Shortcuts, plugin settings in each host's Plugins.
- **Files:** `packages/app/src/screens/settings/bruno-customizations/section.tsx` (Composer, Chat,
  Tabs, Voice pages) and `chat-options-page.tsx` ([chat-options](#chat-options-choose-the-pills-above-the-chat-composer)).
- **Core files touched** (marked `CUSTOM(bruno-customizations)`): `screens/settings-screen.tsx`
  (the `BRUNO_SECTION_ITEMS` sidebar group, title and content cases, Voice out of the host
  items), `utils/host-routes.ts` (the five slugs), `app/settings/[section].tsx` (legacy slug
  redirect), `i18n/resources/*.ts` (`settings.sections.customizations` is now unused), `hooks/use-settings/storage.ts` (the two switches),
  `composer/agent-controls/index.tsx` (gates the two icons), `jev-router/toggle.tsx`
  (`showIcon`); the moved rows left `screens/settings/editor-section.tsx` and
  `screens/settings/chat/chat-section.tsx`, which are upstream again.
- **Re-apply:** Add the five slugs and a sidebar group between App and Host rendering the pages
  (`BrunoComposerPage`, `BrunoVoicePage` get the active host id); drop Voice from the host items but keep
  its route case; add the two app settings and wrap the critic toggle and the Jev icon in them.
  Any new fork setting goes into a page of this group.
- **Verify:** typecheck. In the app, Settings > Bruno's Customizations: each page shows its
  rows; turning Composer > Critic off removes the critic icon from the composer; Jev router off
  removes its icon but the green chip still appears on a routed session.

## jev-router-modes: Model focused or Effort focused, and a locked ←/→

- **Added:** 2026-11-09
- **Commit:** `custom: Jev router sheet with Model focused and Effort focused modes, locked ←/→`
- **Why:** The user moved to two models: Opus for every non-trivial task, on low effort to start
  and explore (as fast as Sonnet high, about the same price) and high for hard questions, and
  Haiku for operational sessions (search code, an easy merge, an HTML page). On 5.5 models an
  effort change keeps the prompt cache, so stepping from Opus low to high mid-session costs
  nothing, and starting every session on the same model removes the model choice and the
  session migrations.
- **What:**
  - The composer's route icon caret opens a sheet (like the critic's): **Route new sessions**, the mode,
    the selected mode's settings, **Restore this mode's defaults**, Save. All of it lives in the
    plugin's host settings (`mode`, `modelFocused`, `effortFocused`), so the Settings > Plugins
    screen and the icon see the same document; documents saved before this get the defaults.
  - **Model focused** is the old behavior (route.py `downgrade_only`), with its two thresholds
    editable (small task 0.7, hard signal limit 0.3) and **Use Sonnet for small tasks**, off by
    default: off, route.py's Sonnet pick keeps the selection, so only chat and tiny tasks move
    (to Haiku). The user wants Sonnet out in practice but kept as a choice.
  - **Effort focused** (route.py `--policy effort_focused`): chat and tiny tasks go to the
    **Operational** model (Haiku) on Jev's effort moved to the nearest checked one (low, medium,
    high; chat on the lowest); hard reasoning or a hard signal ≥ 0.5 to **Hard** (Opus high);
    everything else to **Default** (Opus low). It ignores the selection, so it may move up, and
    it routes Haiku selections too. Models, efforts and the three thresholds are editable.
    **Operational** also has **Off** before its models (`operationalEnabled`): chat and tiny tasks
    then start on Default, and ←/→ leave its model out (added 2026-11-10, so a Sonnet or Haiku
    pick can be dropped without unchecking every effort, which blocks Save). On the
    78 labeled real prompts (cached Jev answers) it picked ~47% Opus low, ~41% Opus high, ~12%
    Haiku.
  - **Lock models/effort fast cycling**, on by default, in Effort focused, and only while the
    router is on: in a Claude composer, ← moves between the picks' models (keeping
    the effort when the new model allows it, else the nearest allowed one) and → between the
    current model's allowed efforts, narrowed to the model's starred efforts
    ([effort-favorites](#effort-favorites-star-effort-levels--cycles-only-the-starred-ones)) when
    any allowed one is starred. Defaults: Haiku low/medium/high, Opus low/high. A model outside
    the lock leaves → to the regular cycling. A one-effort lock stays on that effort. Until
    2026-11-15 the lock followed the mode even with the router off, so with Operational efforts =
    low, → on Haiku never left low although Jev was off; the user wants the router's limits only
    while it routes.
  - With the router on in Effort focused, a new agent tab (no inherited setup: not a fork, /clear
    or resolve-conflicts tab) starts on **Default** (Opus low) instead of the last session's
    model and effort, and the chips that differ from the session you came from flash green (the
    route chip's green): the effort, the model, or both. "Came from" is the agent panel last
    interactive on that host (`jev-router/last-viewed-agent.ts`, recorded in `AgentPanel`); the
    draft's own start can't tell, because it comes from the saved preferences, which a routed
    session doesn't update (after a first send they say Opus low, so nothing would change and
    nothing flash). A chip also flashes whenever it changes in front of you. The session is read
    when the tab opens, and a focused draft clears it, so a tab opened from a draft never compares
    against an older session. Model and effort
    change in one render (`setModelAndThinkingFromUser`) and the effort is remembered for the new
    model. The flash request waits by draft key in `jev-router/flash-signal.ts` until the chip
    shows it (the chips can mount after the change, and a chip's first value never flashes). A
    draft that loads with no model is left alone, so Jev never replaces your first pick. Each
    draft is handled once per app run. Added 2026-11-10 (`new-draft-default.ts` + test).
  - In every mode, → with text in the composer changes the effort too when the caret is at the
    end with nothing selected (web and desktop).
  - The model and effort chips flash briefly when their value changes, however it changed
    (`composer/agent-controls/change-flash.tsx`); a chip's first value never flashes.
  - A session Jev moved gets a soft green chip (the selected Desk's green, lighter text) after the
    route icon: "Model: Haiku 5.5 Effort: low", or "Effort: high" when only the effort changed. It
    flashes when it appears and stays while the agent is still on Jev's pick. Its menu offers
    **Run with Opus 5.5 · high** (what was selected): the first prompt again in a new session,
    this one archived, Jev left as it is. It reads the router card the plugin appends, so it
    needs no new labels; the card's button and the chip share `useRestartAgent`.
- **Files:** `packages/protocol/src/jev-router.ts` (modes, `effortFocusedPick`,
  `effortFocusedCycle`, `nearestEffort`); `custom/plugins/jev-router/shared/decision.ts`
  (`resolveHome`/`planRoute` by mode, `applyEffortFocused`, the policy and threshold args) +
  test; `packages/app/src/jev-router/` (`sheet.tsx`, `form-model.ts` + test, `cycle.ts` + test
  with the settings store the icon fills, `use-locked-cycle-keys.ts`, `toggle.tsx` opens the
  sheet, `route-chip.tsx`, `use-restart-agent.ts`); gnome-custom `jev-router/route.py` (`--policy`, `--t-small`, `--t-hard`, `--t-deep`,
  `jev_effort` in the output) and `strategies.py` (`effort_focused_decide`).
- **Core files touched** (marked `CUSTOM(jev-router)`): app `composer/agent-controls/index.tsx`
  (`useLockedCycleKeys` in `AgentControlCommandCenterRegistration` and `DraftAgentControls`; the
  agent ←/→ handler lets → through with the caret at the end), `composer/draft/workspace-tab.tsx`
  (same for the draft handler; also `useJevDefaultPickForNewDraft` after the composer state),
  `panels/agent-panel.tsx` (`useRecordViewedAgent` in `AgentPanel`),
  `hooks/use-agent-form-state.ts` (`setModelAndThinkingFromUser`: SET_MODEL_FROM_USER then
  SET_THINKING_OPTION_FROM_USER, and the preference for the new model),
  `keyboard/keyboard-shortcuts.ts` (the → help label); the model
  and effort chips in `composer/agent-controls/index.tsx` are wrapped in `<ChangeFlash>`, and `DesktopAgentControlsContent` gets `draftKey` to read
  the green flash (`useJevChipSignal`).
- **Re-apply:** Register `useLockedCycleKeys` (priority above the regular ←/→ handlers) wherever
  a composer registers its model-picker source, with the same source id and controls. In the
  handlers that cycle model and effort only in an empty composer, also let `task.draft.effort`
  through when `isFocusedComposerCaretAtEnd()`. In `useAgentFormState`, add
  `setModelAndThinkingFromUser` (both reducer actions back to back, then persist the model and
  `thinkingByModel` for it) and return it; in the draft tab, call `useJevDefaultPickForNewDraft`
  with the composer state once it exists, `isFreshDraft` true only without an `initialSetup`; in
  `AgentPanel`, call `useRecordViewedAgent(serverId, agentId, isInteractive)`.
- **Verify:** `npx vitest run custom/plugins/jev-router packages/app/src/jev-router` and the e2e
  `custom-jev-router-plugin.e2e.test.ts` (in the update script). By hand, on the personal Paseo:
  click the route icon, pick Effort focused, turn Route new sessions on, Save; Operational > Off
  hides its efforts and still saves, ← no longer lands on its model; turn routing off and ←/→
  cycle the favorites again; on again, in a draft on Opus high, ← goes to Haiku high
  and → walks Haiku's efforts, ← again Opus high, → Opus low; type text and press → at its end:
  the effort changes; each change flashes its chip. With the router on, from an Opus high
  session open a new agent tab: it shows Opus low and only the effort chip flashes green. Send "rename count to total in utils.ts": the
  session starts on Haiku with the Jev card and the green chip, whose menu runs it again on the
  selection.

## draft-composer-ready: a New Agent tab has its commands and composer controls from the start

- **Added:** 2026-11-03 (based on upstream v0.14.0)
- **Commit:** `custom: a New Agent tab has its commands, ! and composer toggles before the first message`
- **Why:** In a new agent tab, `/` commands and skills, `!` and part of the composer bar only
  worked after the first message. The commands were there but loaded on the first `/`, and each
  load starts a provider session (1-2 s, measured on the personal daemon), so the list stayed
  hidden while it loaded. `!` and the other plugin commands that need an agent were left out
  because the agent didn't exist yet. The flame, the critic and the context meter rendered only
  for a running agent.
- **What:**
  - A draft loads its `/` list as soon as its config is complete, not on the first `/`. A model
    or effort change keeps the old list on screen while the new one loads.
  - Plugin commands with `context: "agent"` (`!`/`/sh`, `/btw`, the shell shortcuts...) show in a
    draft. Running one creates the session with no first message, as the voice button does, then
    runs the command on it; a `!` line's output lands in the new agent's chat. `!` history and Tab
    path completion use the draft's directory.
  - The flame and the critic show in a draft. The flame's choice is stored under the draft's key
    and moves to the new agent. The critic sheet saves to the draft; the create request carries
    `custom.critic.enabled` and the critic notice in front of the first message, and the plugin
    gets the config right after creation (an empty first message queues the notice instead).
  - The context meter shows in a draft, empty, without the usage cards (they need an agent).
  - The Jev router skips an empty first message (voice, `!`): it has nothing to judge.
- **Files:** `packages/app/src/composer/draft/composer-extras.ts` + test (create-request extras
  and the post-create hand-off), `packages/app/src/critic/draft.ts`,
  `packages/app/src/cache-warmup/draft.ts`.
- **Core files touched (all marked `CUSTOM(draft-composer-ready)`):** app
  `hooks/use-agent-commands-query.ts` (`placeholderData` for drafts),
  `hooks/use-agent-autocomplete.ts` (`shouldLoadCommands`, `draftCwd` for the shell completion),
  `shell-command-composer/use-shell-command-completion.ts` (`draftCwd` fallback),
  `plugins/client-slash-commands/index.ts` (`createAgent` option), `composer/index.tsx`
  (`onCreateAgentForCommand` prop, meter for drafts), `usage/agent-usage.tsx` (nothing for an
  unknown agent), `composer/agent-controls/index.tsx` (`draftKey` to the flame and critic),
  `composer/draft/workspace-tab.tsx` (`draftKey`, `handleCreateAgentForCommand`, extras in
  `submitDraftCreateRequest`); `critic/store.ts`, `critic/sheet.tsx`, `critic/toggle.tsx`,
  `cache-warmup/toggle.tsx` (draft mode); `jev-router/route.ts` (empty prompt).
- **Re-apply:** In the draft's command query, enable it for drafts without waiting for `/` and
  keep previous data. Give `usePluginClientSlashCommands` a `createAgent` that the draft tab
  implements like `voice-new-agent` (empty first message, resolve with the new id after
  `onCreated`), and build the agent context from the new agent's workspace. Pass the draft id as
  `draftKey` from the draft tab's agent controls to `CacheWarmupToggle` and `CriticToggle`; in
  `submitDraftCreateRequest`, merge `draftComposerCreateExtras` into the request and call
  `applyDraftComposerExtras` after `createAgent`.
- **Verify:** `npx vitest run src/composer/draft/composer-extras.test.ts` (in the update script).
  By hand: open a New Agent tab and type `/` right away: the list shows at once; `!ls` creates
  the agent and shows the output in its chat; turn the critic on and the flame off in the draft,
  send a message: the new agent shows the critic on and the flame off.

## shortcut-file: save and load the keyboard shortcuts as a JSON file

- **Added:** 2026-11-03
- **Commit:** `custom: Export and Import buttons save the keyboard shortcuts to a JSON file`
- **Why:** The shortcuts live in the browser storage of one install (`@paseo:keyboard-shortcut-overrides`).
  A fresh install, another machine or a cleared profile starts from the defaults. A file moves the
  setup between them and can sit in a dotfiles repo.
- **What:** Settings > Shortcuts has **Export** and **Import** beside the search field (desktop and
  web; mobile has no shortcuts).
  - Export downloads `paseo-shortcuts.json`: `{ "format": "paseo-shortcuts", "version": 1,
"shortcuts": { "<binding id>": "Mod+K" | null } }`. Only the changed shortcuts are in it. `null`
    is an unassigned shortcut, and extra shortcuts are `<binding id>#2` .. `#5`.
  - Import replaces the current setup with the file (one write through `applyOverrides`), so ids the
    file lacks go back to their default. Entries with an unknown binding id, a slot above 5 or a
    combo that does not parse are skipped and counted in the toast. A file that isn't JSON, isn't
    this format, or has a newer `version` is refused and nothing changes.
- **Files:** `packages/app/src/keyboard/shortcut-file.ts` (+ test), `shortcut-file-io.ts` (download
  and file picker), `i18n/resources/custom-shortcut-file.ts` (strings for the 9 locales).
- **Core files touched:** `screens/settings/keyboard-shortcuts-section.tsx` (two buttons and their
  handlers) and the 9 locale files (`shortcutFile: SHORTCUT_FILE_<LOCALE>` under `settings`). All
  marked `CUSTOM(shortcut-file)`.
- **Re-apply:** Add the two buttons next to `resetAllButton` in `KeyboardShortcutsSection` and call
  `serializeShortcutFile(overrides)` / `diffShortcutOverrides(overrides, parsed.overrides)` through
  `applyOverrides`. Add the `shortcutFile` strings to each locale.
- **Verify:** `npx vitest run src/keyboard/shortcut-file.test.ts src/i18n/resources.test.ts`. By hand:
  rebind a shortcut, Export, Reset all, Import: the rebind comes back.

## token-ledger: our fork of the TokenLedger plugin, with turn jumps and MLflow trace links

- **Added:** 2026-11-03 (based on upstream v0.14.0)
- **Commit:** `custom: vendor token-ledger 0.7.0 into custom/plugins` (unchanged baseline, diff
  against it), then `custom: token ledger rows jump to their turn and link to the MLflow trace`
- **Why:** The third-party TokenLedger plugin (`stv1024/token-ledger`, MIT) has the right numbers
  but its turn rows were dead ends. MLflow's tracing hooks (`mlflow-tracing` for Claude in
  `~/.claude-personal`, `mlflow-codex` for Codex) record every tool call of a turn, but they are
  not a usable data source: a Claude trace keeps only some of the model requests (one 16-request
  turn was logged as 3, 213k cache reads instead of 1.04M), and a Codex trace has no cache split
  or cost. So Paseo keeps the numbers and MLflow serves the per-tool detail.
- **What:** `custom/plugins/token-ledger/`, plugin id still `token-ledger` so the history in
  `<PASEO_HOME>/plugins/token-ledger/` and the turn-usage rows already in agent timelines keep
  working (see turn-usage-inline).
  - Clicking a turn row in the session ledger opens the agent at that turn's prompt
    (`navigation.openAgent({ agentId, turnStartedAt })`, see turn-jump). Old rows work too.
  - Each row with a session id gets **trace ↗**: the `ledger.trace` RPC searches every MLflow
    experiment for the session's trace that started within 2 minutes of the turn, closest first,
    and the row opens it in a Paseo browser tab (system browser where there is none). "no trace"
    when nothing matches (other providers, the work `~/.claude`, MLflow down).
  - Settings > TokenLedger > MLflow traces: the server address (default
    `http://localhost:5000`); empty hides the links.
- **Files:** plugin-only: `shared/trace.ts`, `server/mlflow.ts` (+ `mlflow.test.ts`),
  `shared/preferences.ts` (`mlflowUrl`), `index.server.ts`, `client/settings.tsx`,
  `client/panel.tsx`. Marked `CUSTOM(token-ledger-trace)` / `CUSTOM(turn-jump)`. Excluded from
  the root oxlint/oxfmt like power-workboard; it has its own `tsc` and `node --test` suite.
- **Gotcha:** `paseo plugin remove token-ledger` deletes `<PASEO_HOME>/plugins/token-ledger/`
  with the ledger in it (`managed-source.ts` removes the managed install root, which is also the
  plugin's data folder). The switch from the npm plugin on 2026-11-03 was: `plugin disable`, copy
  `ledger.jsonl`, `pricing.json`, `openrouter-pricing.json` and `tracker-state.json` out
  (`~/.paseo-backups/token-ledger-*`), `plugin remove`, copy them back, `plugin install` the
  folder. Back up before any future remove.
- **Re-apply:** Plugin-only; an upstream merge can't conflict. To take a new upstream
  token-ledger, diff it against the baseline commit and replay the changes listed above.
- **Setup:** `paseo plugin install "$PWD/custom/plugins/token-ledger" --home <home>` (both
  daemons), after the backup dance above if the npm version is installed.
- **Verify:** `(cd custom/plugins/token-ledger && npx tsc --noEmit && npm test)`. In the app,
  open the TokenLedger panel of a Claude agent: **trace ↗** opens the turn in MLflow, and a row
  click scrolls the chat to that turn's prompt.

## token-ledger: per-turn tokens per second

- **Added:** 2026-11-19
- **Commit:** `custom: token-ledger shows output tokens per second`, then
  `custom: token-ledger counts OpenCode turns right and divides by model time`
- **Why:** Paseo shows a turn's duration and the plugin its token counts, but neither shows how
  fast the reply came out. Speed is how you compare models and routes at a glance.
- **What:** The timeline summary and each turn row append `N tok/s`, and the in-progress card
  shows a running rate next to its elapsed time. The rate is `output / (durationMs / 1000)`, so it
  includes tool waits inside the turn and runs below the provider's generation rate.
- **Files:** plugin-only: `shared/rate.ts` (+ test), `client/timeline.tsx`, `client/panel.tsx`.
- **Re-apply:** Compute from `output` and `durationMs`, which the timeline schema and turn rows
  already carry; no daemon or schema change. Add the string after the token figures in the
  timeline row, after the duration in a turn row, and next to the elapsed time in the in-flight
  card.
- **Verify:** `(cd custom/plugins/token-ledger && npx tsc --noEmit && npm test)`. In the app,
  finish a turn: its timeline row and ledger row show `N tok/s`.

## usage-cache-writes: agent usage carries Claude's cache write tokens

- **Added:** 2026-11-03 (based on upstream v0.14.0)
- **Commit:** `custom: agent usage carries Claude's cache write tokens`
- **Why:** Cache creation is billed at 1.25× input, apart from reads. Paseo dropped it, so the
  token ledger's estimate for a tool-heavy Claude turn missed a large part of the cost (55k
  cache-write tokens in one turn).
- **What:** `AgentUsage` gets an optional `cacheWriteInputTokens`, set from the Claude result's
  `cache_creation_input_tokens` when present. The token ledger already reads that name.
- **Core files touched** (marked `CUSTOM(usage-cache-writes)`): `packages/protocol/src/agent-types.ts`
  and `messages.ts` (`AgentUsageSchema`), `packages/server/src/server/agent/agent-sdk-types.ts`,
  `agent-projections.ts` (`sanitizeUsage` field list), `providers/claude/agent.ts`
  (`buildResultUsage`).
- **Re-apply:** Add the optional field to both `AgentUsage` interfaces and the zod schema, to the
  field list in `sanitizeUsage`, and set it in `buildResultUsage` from
  `message.usage.cache_creation_input_tokens`.
- **Verify:** `(cd packages/server && npx vitest run src/server/agent/agent-projections.test.ts
src/server/agent/providers/claude/agent.test.ts)`. Daemon-side: needs the daemons restarted.

## turn-jump: plugins can open an agent at one of its turns

- **Added:** 2026-11-03 (based on upstream v0.14.0)
- **Commit:** `custom: plugins can open an agent at one of its turns`
- **Why:** The token ledger lists turns; a row should take you to that turn in the chat.
- **What:** Plugin `navigation.openAgent` takes an optional `turnStartedAt` (ISO). The app stores
  the request (`turn-jump/store.ts`), opens the agent, and the chat view finds the turn's prompt
  in the chat outline's prompt index by time: the last prompt at or before the turn start, with 5 s
  of slack. `jumpToPrompt` then scrolls there, loading older history when needed. Matching by time
  needs no timeline seq in the ledger, so rows recorded before this change jump too. A request
  waits until the chat is active and the index has loaded, and is dropped after 15 s. The prompt
  index loads even with the outline turned off while a jump is pending. Web and desktop only
  (the outline's index is web-only); elsewhere the agent just opens.
- **Files:** `packages/app/src/turn-jump/` (`model.ts` + test, `store.ts`, `use-turn-jump.ts`).
- **Core files touched** (marked `CUSTOM(turn-jump)`): plugin SDK
  `packages/plugin/src/client/contracts.ts` (`openAgent` input), app
  `plugins/host-navigation-model.ts` (+ test) and `host-navigation.ts` (`requestTurnJump`),
  `agent-stream/view.tsx` (`useTurnJumpRequest` before `useChatOutline`, `shouldLoadChatOutline`
  as its `enabled`, `useTurnJump` after it).
- **Re-apply:** Give `openAgent` the optional field and make the host navigation call
  `requestTurnJump` before `openAgent`. In the agent stream view, read the pending request for
  the agent, keep the chat outline enabled while one is pending, and feed `chatOutline.prompts`,
  `isActive` and `chatOutline.jumpToPrompt` to `useTurnJump`.
- **Verify:** `(cd packages/app && npx vitest run src/turn-jump/model.test.ts
src/plugins/host-navigation.test.ts)`. In the desktop app, click an old row in an agent's
  TokenLedger panel: the chat scrolls to that turn's message.

## dictation-live-text: dictation types into the text box as you speak

- **Added:** 2026-11-04 (based on upstream v0.14.0)
- **Commit:** `custom: dictation shows live text in the composer and survives a dead stream`
- **Why:** A long dictation gave no feedback beyond the volume meter, and you only learned it had
  failed after pressing stop. The daemon already sent `dictation_stream_partial`, but the composer
  dropped it. `dictation_stream_error` also went unheard while recording, because only
  `startDictationStream` and `finishDictationStream` wait for it.
- **What:**
  - Each partial writes `base + partial` to the composer (`handleDictationPartial`), where `base` is
    the text from before the first partial. The final transcript replaces the partial. Partials
    also reach the draft, so a failure or leaving the screen keeps what was transcribed.
  - Cancel (Esc, Esc Esc, the X) and discarding a failed dictation keep the transcribed text and
    drop the audio. On web and desktop the focus returns to the box and Ctrl+Z removes that text:
    setting a textarea's value leaves nothing to undo, so `insertDictationTextWithUndo` puts it back
    with `document.execCommand("insertText")`. It runs after the overlay closes, because the box is
    read-only until then.
  - The dictation controls take the toolbar's row below the text box instead of covering the
    composer. The box takes no input until dictation ends. Realtime voice still covers it.
  - When the daemon loses the stream mid-recording, the bar says so and the sender replays every
    segment on a new stream (at most 3 times per dictation, because each replays the whole
    recording). After a permanent error or the last restart it only buffers, and stop tries again
    on a new stream; if that fails, the existing failed state offers retry.
  - The daemon logs failed streams to `daemon.log` ("Dictation stream failed").
- **Core files touched** (marked `CUSTOM(dictation-live-text)`): app `composer/input/input.tsx`,
  `composer/input/state.ts` (`composeDictationText`), `components/dictation-controls.tsx`,
  `dictation/dictation-stream-sender.ts`, `hooks/use-dictation.ts`,
  `hooks/use-dictation.shared.ts` (`onCancelled`), `i18n/resources/custom-voice-settings.ts`; server
  `dictation/dictation-stream-manager.ts`.
- **Re-apply:** Pass `onPartialTranscript` to `useDictation` in the composer and write
  `base + partial` with `replaceText`; use `base` for `applyDictationTranscript`'s `value`. On
  cancel keep the text and re-insert the part after `base` as an undoable edit once the box is
  editable. Render the `DictationOverlay` in the `toolbar` slot of
  `ComposerInputPresentation`, and call `resolveComposerSurfacePresentation` with the realtime flag
  only. Keep the box non-editable and without pointer events while the bar shows; otherwise a
  double-click on an empty box starts voice mode (`empty-composer-voice`). In the sender, handle
  `dictation_stream_error` for the active id when the stream is ready and not finishing: restart
  while retryable and under the limit, otherwise hold.
- **Verify:** `(cd packages/app && npx vitest run src/dictation/dictation-stream-sender.test.ts
src/composer/input/state.test.ts)`. In the desktop app, type something and dictate: the words appear
  after it within a few seconds. Press Esc: the text stays and the caret is in the box; Ctrl+Z
  leaves only what you typed. To test recovery, kill the
  `Paseo Voice` child of your daemon during a long dictation (`kill -9`): the bar shows the error
  for a few seconds, the text comes back, and stop inserts everything. The app part needs a new app
  build; the daemon log line needs the daemons restarted. `dictation-stream-manager.test.ts` needs
  `PASEO_DICTATION_DEBUG` unset: with it set, final messages wait on a disk write and 3 tests fail.

## desk-file-search: Ctrl+P opens files in Tasks mode

- **Added:** 2026-11-04
- **Commit:** `custom: Ctrl+P opens files as Desk tabs in the focused task's project`
- **Why:** In Tasks mode Ctrl+P seemed to do nothing. The file opened in the workspace layout, which
  the Desk doesn't show, and the search ran in the route's project, which a Desk doesn't follow.
- **What:** In Tasks mode the Search files palette searches the project the Explorer shows (the
  context task's). The picked file opens as a kept Desk tab in the main content, never in the bottom
  panel. The Files tab shows the search project's icon and name. In Tasks mode, click it or press
  Shift+Tab to cycle projects with a searchable workspace. The choice lasts until the popup closes.
- **Follow-up:** `custom: cycle the Files search project in Tasks mode`
- **Core files touched** (marked `CUSTOM(desk-file-search)`):
  `command-center/workspace-file-search.ts`, `task-navigation/open-desk-target.ts`
  (`openDeskTargetInMainContent`, `placement` on `openDeskTarget`).
- **Re-apply:** In `useWorkspaceFileSearch`, read `deskContextTab` when `useTaskNavigationStore` is
  enabled and prefer its `serverId`/`workspaceId` over the route's selection. Call
  `openDeskTargetInMainContent` first in `openWorkspaceTabInFocusedPane`, and fall back to the
  workspace layout's `openTab` when it returns null.
  Keep the project override in `command-center/file-search-project.ts` and pass it only to file
  search. Capture Shift+Tab in the Command Center overlay while cycling is available.
- **Verify:** The "opens files from Ctrl+P and the Explorer" test in desktop
  `e2e/task-navigation.spec.ts` (already in the update script). In the app: in Tasks mode, focus a
  task of a project other than the route's, press Ctrl+P and open a file: a Desk tab shows it. Needs
  a new app build; no daemon restart.

## workspace-content-search: Ctrl+Shift+F searches inside the project's files

- **Added:** 2026-11-04
- **Commit:** `custom: Ctrl+Shift+F searches the text of the project's files`
- **Why:** Ctrl+P only matches file names, and the daemon had no way to search file contents.
- **What:**
  - Ctrl/Cmd+Shift+F opens the command center in an "In files" scope. It finds literal text, ignoring
    case unless the query has a capital, in tracked and untracked files; ignored and binary files are
    skipped. It shows at most 200 results and says so when it stops there.
  - Each result shows `file:line`, its folder and the matching line. Opening one opens the file at
    that line, in the project the Explorer shows (see `desk-file-search`).
  - In Tasks mode another line of an open file moves that file's tab instead of opening a second tab.
  - Focus mode moved to Ctrl/Cmd+Alt+F. A chord the user customized keeps working, because the binding
    ids did not change.
  - Focus that a scoped palette's chip gets from outside goes to the input, for Ctrl+P too. A composer
    mounting late could leave focus on the chip, and what you typed was lost.
  - Hosts without `features.workspaceContentSearch` show a message asking to restart or update the
    daemon.
- **Files:** server `utils/workspace-content-search.ts`; app
  `command-center/workspace-content-search.ts`, `i18n/resources/custom-content-search.ts` (strings for
  the 9 locales).
- **Core files touched** (marked `CUSTOM(workspace-content-search)`): protocol `messages.ts`
  (`workspace.files.search_content.request` / `.response`, `features.workspaceContentSearch`); client
  `daemon-client.ts` (`searchWorkspaceContent`); server `session.ts`, `websocket-server.ts`,
  `authorization/operation-permissions.ts`; app `command-center/command-center.tsx`, `interaction.ts`,
  `results.ts` (`match` on file results), `workspace-file-search.ts`,
  `keyboard/keyboard-shortcuts.ts`, `keyboard/actions.ts`, `keyboard/route-shortcut.ts`,
  `stores/keyboard-shortcuts-store.ts`, `screens/workspace/workspace-file-open-command.ts`
  (`lineStart`), `task-navigation/desks-store.ts` (`retargetOpenFile`), and each locale file
  (`contentSearch` under `shell.commandCenter`).
- **Re-apply:** Add the RPC and feature flag, with both message types in the permission map. The search
  runs `git grep -n -z -I -F`, with `--untracked --exclude-standard` in a repo and `--no-index` outside
  one, and `-c grep.fullName=false` so paths stay relative to the workspace. Don't move it to ripgrep:
  it isn't guaranteed on the host. Add scope `"content"` to `CommandCenterScope`; `interaction.ts`
  treats every scope as daemon-served. Rebind `view.toggle.focus` under its existing binding ids. In
  `openInDeskWithoutParent`, retarget a tab with the same owner and path before looking for an equal
  target, because `sameDeskTarget` compares lines too. `routeKeyboardShortcut` is at the complexity
  limit, so scoped routing lives in `routeScopedCommandCenter`.
- **Verify:** `(cd packages/server && npx vitest run src/utils/workspace-content-search.test.ts)`,
  `(cd packages/app && npx vitest run src/keyboard/route-shortcut.test.ts
src/keyboard/keyboard-shortcuts.test.ts src/task-navigation/store.test.ts)`, and the "searches inside
  files" tests in desktop `e2e/task-navigation.spec.ts`. Needs a new app build and the daemons
  restarted; before the restart the search shows the message about the daemon.

## desk-docs: a Docs tab in the Explorer sidebar

- **Added:** 2026-11-04; moved from a Desk header chip to the sidebar on 2026-11-05; folder tree
  on 2026-11-20
- **Commit:** `custom: Docs tab in the Explorer sidebar with the HTML and Markdown files each project mentions`;
  the folder tree in `custom: Docs tab groups each project's documents into a folder tree`
- **Why:** The link list beside a chat dies with the chat tab, and reports an agent wrote last week
  are hard to find again. The Docs tab keeps them per project, opens them in the browsing Desk, and
  also shows any folder you add. It lives in the sidebar next to Files and Changes.
- **What:**
  - **Docs** is a singleton panel of the Explorer sidebar (target kind `docs`). Open it from the
    sidebar's **+** menu; its tab has a close button and stays where you put it, in the workspace
    layout and in Tasks mode alike.
  - The page has one collapsible section per project (icon, name, count, folded state remembered).
    Projects with content come first.
  - Documents: every `.html`, `.htm`, `.md` and `.markdown` file an agent's chat links, the same
    rule as [chat-links](#chat-links-a-list-of-the-links-the-agent-sent-beside-the-chat). They are
    copied into the tab with their full path when the chat shows them, so closing the agent tab
    keeps them. A file that doesn't exist on the host is ignored. The same file again changes
    nothing. The same file name at another path moves the entry when the old path is gone, and is
    a second entry when the old one still exists. Right-click: Open, Copy full path, Remove from
    Docs.
  - Inside a project the documents form a folder tree relative to the workspace, the way the Files
    tab draws one: folders first, then files, each folder with a chevron, a folder icon and the
    count of documents under it. Single-child folder chains fold into one row
    (`.claude/skills/mw-terrain-advanced-usage`), so `SKILL.md` and `index.html` are told apart by
    where they sit. A document in a nested workspace is placed under the deepest workspace that
    holds it.
  - Documents outside every workspace (agent memory, `~/.claude/…`, `~/uprojects/tmp/…`) get one
    group per root, labelled short (`memory`, `~/.claude`, `tmp`), so they stay reachable. The
    group is a folder row like the others.
  - A folder's open state is remembered in `custom-desk-docs` (`folderOverrides`, by project and
    path). Folders start closed when the project has more than 15 documents and open otherwise.
    The added-folder trees use the same store, starting closed as before.
  - A **+** with a discreet border on each project picks a folder with the desktop folder dialog
    (projects on the local daemon only; other hosts get a toast) and adds it as a collapsible tree
    like the Files sidebar, listed by the project's daemon. Right-click removes it from Docs.
  - Sorting, top right: **Most recent** (default; the file's modification time) or **A to Z**.
    Folders come before files. In **Most recent** a folder is ordered by the newest document under
    it; in **A to Z** by its name.
  - A project filter comes first in the toolbar, then **All** and **None**, on the same row as the
    sort menu. The combo lists every project with a check; unchecking one hides its section right
    away and the menu stays open. Its label reads **All projects**, **N projects** or **No
    projects**. The store keeps the hidden refs rather than the checked ones, so a project that
    appears later starts checked. With every project hidden the list says **No projects selected.**
  - In Tasks mode the sidebar's **+** launches into the Desk, so `launchDeskTarget` sends a `docs`
    launch to the workspace's Explorer pane instead (Docs has no place in a Desk).
  - Clicking a document or a tree file opens it as a file tab. In Tasks mode it goes to the Desk
    named **Navegadores** (any case or accents, also "Navegador") and shows that Desk; with no such
    Desk, it opens in the Desk that is showing. In the workspace layout it opens in the project's
    workspace.
  - Folder rows carry `desk-docs-folder-<path>` testIDs.
- **Files:** `packages/app/src/desk-docs/` (`model.ts` pure capture, tree, sort and project-filter
  rules with `model.test.ts`, `store.ts` persisted as `custom-desk-docs` with `store.test.ts`,
  `capture.ts` the hook the agent view calls, `projects.ts`, `open.ts`, `panel.tsx`, `view.tsx`).
  New files; no conflict risk.
- **Core files touched** (marked `CUSTOM(desk-docs)`): the new `docs` tab target in
  `workspace-tabs/model.ts`, `workspace-tabs/identity.ts` (normalize, equality, deterministic id)
  and `stores/workspace-layout-storage.ts` (schema); `panels/panel-manifest.ts` and
  `panels/register-panels.ts`; the launcher (`workspace-tabs/launcher/index.tsx` and
  `internal/catalog.ts`, supporting order only, with its test); the label and close-button id of a
  docs tab in `screens/workspace/workspace-desktop-tabs-row.tsx`,
  `compact-workspace-header/tab-switcher.tsx` and `workspace-tab-menu.ts`;
  `task-navigation/new-tab-menu.tsx` (`launchDeskTarget` sends `docs` to the Explorer); and
  `agent-stream/view.tsx` (`useDeskDocsCapture` after the chat-links memo).
- **Re-apply:** Model `docs` on `files`: a singleton Explorer-host panel with no fields, added
  wherever `files` is listed as a target kind (type, schema, normalize, equality, id, manifest,
  registration, launcher, tab labels). Its component is `DeskDocsView`. In the agent view, call
  `useDeskDocsCapture` with the chat links, the client, the workspace root and the session's file
  paths.
- **Verify:** `(cd packages/app && npx vitest run src/desk-docs/model.test.ts
src/desk-docs/store.test.ts src/workspace-tabs/launcher/internal/catalog.test.ts
src/desk-docs/launch.test.ts)` (the update script runs the Docs ones). In
  the app: in the Explorer sidebar, + > Docs. Ask an agent to write and link a Markdown file: the
  project lists it. Move the file and have the agent link the new path: still one entry. With a
  Desk named Navegadores, click the entry: that Desk shows with the file open. With a project that
  has documents in several folders, the section shows a tree, a single-child chain on one row, and
  a group for a document outside the workspace; close a folder, reload the app, and it stays
  closed. Use + to add a folder, expand it, switch sorting. Needs a new app build; no daemon
  restart.

## task-idle-divider: Expand / Collapse on the line under the pinned tasks

- **Added:** 2026-11-09
- **Commit:** `custom: Tasks sidebar Expand/Collapse on the divider, Ctrl+Z reopens a closed tab, right-click opens a link in a background tab`
- **Why:** Once the idle tasks were expanded, the only way to fold them back was the **Show less**
  row at the very end of a long list, and under **Last activity** nothing was held back at all.
- **What:** The line under the pinned tasks reads **⌄ Expand N ———** while idle tasks are hidden
  and **⌃ Collapse ———** once they are all shown. Expand shows every idle task; Collapse goes
  back to the opening limit. The idle limit of
  [task-sidebar-actions](#task-sidebar-actions-idle-limit-row-menu-and-archived-sessions-in-the-tasks-sidebar)
  now applies to every sort: under **Last activity** and the others, idle crews past the limit are
  dropped from the list in place and the **Show next 5** row sits at the end. With no pinned tasks
  the line still shows when there is something to expand or collapse.
- **Core files touched:** `packages/app/src/task-navigation/sidebar.tsx` (`CUSTOM(task-idle-divider)`:
  the non-attention branch of `rows`, `TaskListDivider`, the pinned section lost its bottom border).
- **Re-apply:** In `TaskNavigationSidebar`'s `rows`, run `limitIdleTasks` on the idle/closed roots of
  every sort and push `idleToggleRow` at the end. Render `TaskListDivider` after the pinned header
  in `ListHeaderComponent`; it reads the idle-toggle row (`mode === "less"` means expanded) and
  sets `idleShown` to `Infinity` or `null`.
- **Verify:** Tasks sidebar under **Last activity** with more than 5 idle tasks: the line under the
  pinned tasks says Expand N; clicking it shows all and the line says Collapse. Needs a new app
  build; no daemon restart.

## link-context-tab: right-clicking a web link in the chat opens it in a background tab

- **Added:** 2026-11-09
- **Commit:** same as task-idle-divider.
- **Why:** Opening several links from an answer meant leaving the chat for each one.
- **What:** On desktop (Electron), right-clicking or middle-clicking a web link in the chat opens it in a Paseo browser
  tab of the chat's workspace, like the hover card's **Abrir em aba**, but the focus stays on the
  tab you were in. A toast says "Link aberto em aba". When the right-click lands on selected
  response text, the chat-comments menu wins (it runs first and calls `preventDefault`). Plain web
  keeps the browser's menu.
- **Core files touched:** `assistant-file-links/hover-actions.tsx` (`openUrlInWorkspaceTab`, the
  trigger's `onContextMenu`), `components/ui/hover-card.tsx` (`HoverCardTrigger` passes
  `onContextMenu` and `onAuxClick` to the View; react-native-web forwards them), and
  `task-navigation/desks-store.ts` (`openTabInBackground`). All marked `CUSTOM(link-context-tab)`.
  The workspace layout uses its existing `intent: "background"`.
- **Re-apply:** Give `HoverCardTrigger` `onContextMenu` and `onAuxClick` props. In `UrlHoverCardBody`, pass handlers that
  opens the URL as a browser tab without focus. In the Desks store, `openTabInBackground` opens a
  kept tab with `openInDesk` and then refocuses the tab that had focus.
- **Verify:** `(cd packages/app && npx vitest run src/task-navigation/store.test.ts -t "background")`.
  In the desktop app, right-click and middle-click a link in a chat: a browser tab appears for each and the chat keeps focus.

## link-new-agent: a web link's hover card starts a new agent with the link as its prompt

- **Added:** 2026-11-13
- **Commit:** `custom: a web link's hover card opens a new agent tab with the link in its composer`
- **Why:** Handing a link to a fresh agent meant opening a new tab and pasting it by hand.
- **What:** The web link hover card gets a last icon (BotMessageSquare, **Novo agente com este
  link**) between **Abrir no navegador** and the URL. It opens a new agent tab (a draft, no
  parent, no setup copied from the current agent) in the chat's workspace, with the URL as the
  composer text, unsent: the user picks the model and presses Enter. Tasks mode opens it in the
  Desk; otherwise in the workspace layout. Shows wherever the chat has a workspace, web included.
- **Core files touched:** `assistant-file-links/hover-actions.tsx` only (`CUSTOM(link-new-agent)`:
  `openNewAgentWithUrl`, and `openWorkspaceTab` shared with `openUrlInWorkspaceTab`).
- **Re-apply:** Save the draft text with `useDraftStore.getState().saveDraftInput` under
  `buildDraftStoreKey({ serverId, agentId: "", draftId })` for a fresh `generateDraftId()`, then
  open the target `{ kind: "draft", draftId }` the same way the card opens a browser tab (Desks
  store `openTab`, or the workspace layout store with `intent: "reveal"`). Same pattern as
  `git-sync/open-resolve-tab.ts`.
- **Verify:** Hover a web link in a chat, click the robot icon: a "New Agent" tab opens with the
  link in the composer and nothing sent. Needs a new app build; no daemon restart.

## reopen-closed-tab: Ctrl+Z right after closing a Desk tab reopens it

- **Added:** 2026-11-09
- **Commit:** same as task-idle-divider.
- **Why:** A tab closed by mistake (Ctrl+W, middle click) had to be found again in the sidebar.
- **What:** In Tasks mode, closing Desk tabs remembers them (up to 20, empty launchers skipped).
  The next Ctrl+Z (Cmd+Z) reopens the newest one in the Desk it was closed from, and pressing it
  again reopens the one before. Any other key disarms it, so Ctrl+Z goes back to undoing text as
  soon as you type. The tab comes back as a kept tab at the focused pane, not in its old position.
  The workspace layout (Tasks mode off) is not covered.
- **Files:** `packages/app/src/task-navigation/reopen-closed-tab.ts` (+ `.test.ts`), new. Core:
  `task-navigation/desk-screen.tsx` (`CUSTOM(reopen-closed-tab)`: `closeTabs` remembers the tabs,
  and the screen mounts `useReopenClosedTabShortcut`). It listens on `window` in the capture phase
  instead of a keyboard action so the composer's own undo never sees that Ctrl+Z.
- **Re-apply:** In the Desk screen's `closeTabs`, call `rememberClosedDeskTabs` with the active Desk
  id and the closing tabs (without `id`) before closing them, and call
  `useReopenClosedTabShortcut(isFocused)`.
- **Verify:** `(cd packages/app && npx vitest run src/task-navigation/reopen-closed-tab.test.ts)`
  (the update script runs it). In the app, close a tab with Ctrl+W, press Ctrl+Z: it is back.
  Needs a new app build; no daemon restart.

## skills-loaded: our fork of the Skills plugin, with a tab for what the session has loaded

- **Added:** 2026-11-09
- **Commit:** `custom: vendor paseo-skills 0.4.0 into custom/plugins` (unchanged baseline, diff
  against it), then `custom: Skills/MCPs popover shows the skills and MCPs the session loaded`
- **Why:** The third-party Skills plugin (`@gpambrozio/paseo-skills`, MIT) lists the skills on
  disk, which is not what the agent has in its context: Claude Code drops descriptions past its
  budget, adds plugin and bundled skills, and loads MCP tools by name only until they are
  searched. The session file records all of that, so no model call is needed.
- **What:** `custom/plugins/skills/`, plugin id still `skills`. The composer pill reads
  **Skills/MCPs** (with the count). Its popover has two tabs: **Search Skill** (the original
  browser) and **Skills and MCPs Loaded**, backed by the `skills.loaded` RPC.
  - Claude: replays the transcript's `attachment` lines (`skill_listing`, `deferred_tools_delta`,
    `mcp_instructions_delta`); a `compact_boundary` resets them. ToolSearch's `tool_reference`
    results count as full schemas. The transcript is
    `<config>/projects/<encoded cwd>/<sessionId>.jsonl`, looked up in `CLAUDE_CONFIG_DIR`, then
    `~/.claude-personal`, then `~/.claude`, then in any project folder of those.
  - Codex: the last `<skills_instructions>` in the rollout (`$CODEX_HOME/sessions/.../rollout-*-<threadId>.jsonl`).
    Rollouts record no MCP state, so the servers come from `config.toml` as configured/disabled.
  - An agent without a session file shows the newest session of the same project (Claude: the
    project folder of the daemon's config dir; Codex: the newest rollouts whose cwd matches),
    without that session's ToolSearch loads, and says so with its date.
  - Skills are grouped your own (in `<config>/skills`, `~/.agents/skills`, or `.claude/skills` /
    `.agents/skills` up to the repo root; for Codex, any root that is not `.system` or the plugin
    cache), then the rest with a description, then name-only. Each row shows its badge and
    category. MCP servers show status, tool count, full schema vs name only, and whether their
    instructions are in context.
  - The **Search Skill** tab scans Claude's personal skills in `$CLAUDE_CONFIG_DIR/skills`, falling
    back to `~/.claude/skills`, like it already did with `$CODEX_HOME` for Codex
    (`server/skills.ts`, `CUSTOM(skills-claude-config-dir)`). Upstream hard-codes `~/.claude`, so
    the personal daemon (`CLAUDE_CONFIG_DIR=~/.claude-personal`) listed the TELUS skills.
- **Files:** plugin-only. New: `server/loaded/` (`claude.ts`, `codex.ts`, `report.ts`,
  `sources.ts`, `handler.ts`, tests and trimmed fixtures), `client/loaded.tsx`, `tsconfig.json`,
  `.gitignore`, `package-lock.json`. Changed: `shared/skills.ts` (RPC), `index.server.ts`,
  `client/popover.tsx` (tabs), `client/pill.tsx` (label), `package.json` (devDependencies and a
  `node --test` script, like token-ledger). Marked `CUSTOM(skills-loaded)`. Excluded from the root
  oxlint/oxfmt like token-ledger.
- **Gotcha:** the npm plugin keeps no data: its install folder only holds `node_modules`, so
  `paseo plugin remove skills` loses nothing. Session files can be large (a Codex rollout passed
  200 MB); the server streams them and caches each parse until the file's size or mtime changes.
- **Re-apply:** Plugin-only; an upstream merge can't conflict. To take a new upstream
  paseo-skills, diff it against the baseline commit and replay the changes listed above.
- **Setup:** `paseo plugin remove skills --home <home>`, then
  `paseo plugin install "$PWD/custom/plugins/skills" --home <home>` (both daemons).
- **Verify:** `(cd custom/plugins/skills && npx tsc --noEmit && npm test)` (the update script runs
  it). In the app, open the Skills/MCPs pill of a Claude agent and pick **Skills and MCPs Loaded**:
  your skills come first, and the MCP servers match `/mcp`. A new agent shows "From your last
  session in this project".

## no-git-hooks: run checks manually

- **Added:** 2026-11-09
- **Commit:** pending
- **Why:** Commits should not run formatting, lint, or typecheck automatically.
- **What:** Remove Lefthook, its configuration and its npm prepare script. Run the checks manually.
  An `npm install` in an upstream checkout (a worktree that started on `main`) still runs
  `lefthook install --force` and writes hooks into the hooks dir every worktree shares. Where
  lefthook isn't installed, the generated hook falls back to `pnpm lefthook -h`, which
  pnpm-installs over the worktree's `node_modules` (`node_modules/.pnpm`, `pnpm-lock.yaml`,
  react-dom 19.2.3 linked to react 19.3.1, app tests fail with "Incompatible React versions").
  So `custom/scripts/worktree-deps.sh`, the first step of every worktree setup, deletes hooks
  containing `call_lefthook` from `git rev-parse --git-path hooks` and keeps the rest. A hook
  written after a worktree's setup survives until the next setup; `LEFTHOOK=0 git commit` skips
  it meanwhile.
- **Core files touched:** `lefthook.yml` (removed), `package.json` and `package-lock.json`.
- **Re-apply:** Remove the Lefthook dependency, configuration and `prepare` script if upstream restores them.
  The hook sweep lives in `custom/scripts/worktree-deps.sh` (`drop_lefthook_hooks`).
- **Verify:** `ls "$(git rev-parse --git-common-dir)/hooks"` shows only `*.sample`;
  `bash custom/scripts/worktree-deps.test.sh` ("lefthook hook removed"). In a worktree after
  `npm ci`, `git commit --allow-empty -m t` creates no `pnpm-lock.yaml` or `node_modules/.pnpm`
  (undo with `git reset --soft HEAD~1`). `npm run typecheck` and `npm run lint` remain available.

## delegation: Opus sessions plan and review, a cheaper subagent writes the code

- **Added:** 2026-11-11 (based on upstream v0.14.0)
- **Commit:** `custom: delegation icon and plugin, Opus sessions hand implementation to a Sonnet subagent`
- **Why:** In 30 days only 34 of 825 Claude sessions used a subagent, and the Opus main sessions
  re-read ~215k tokens of context per turn (52% of their cost is cache reads). Claude Code's own
  Agent tool description pushes against delegating ("When in doubt, don't spawn"), and a
  general-purpose subagent inherits Opus. Measured elsewhere, an Opus session that delegates to a
  Sonnet implementer cost ~40% less per PR, mostly because the main session stays smaller.
  Analysis script: `~/uprojects/tmp/subagent-usage-cost.py`.
- **What:** The `delegation` plugin and a composer icon (Split), after Jev's.
  - The icon turns delegation on or off for the host's **new** sessions (tinted while on); the
    caret opens the sheet: **Delegate in new sessions**, implementer model (Sonnet/Opus/Haiku,
    default Sonnet) and effort (default medium), **When to delegate** (Conservative, Balanced,
    Aggressive), **Review in the session**, **Broad searches** (Off/Haiku/Sonnet, an Explore
    subagent), **Extra instructions**. Off by default. The same sheet opens from
    Settings > Bruno's Customizations > Composer > Delegation; Chat options > Delegation hides
    the icon.
  - The plugin's `agent.create` hook appends the rule (`shared/policy.ts`) to the saved
    `systemPrompt` of a new Claude session on Opus, Fable or the provider default. It tells the
    session to call the Agent tool with `model`/`effort` per call, so no agent file is needed and
    the terminal CLI is untouched. Written once at creation: changing a running session's system
    prompt would throw its prompt cache away, so open sessions keep what they started with.
    Sonnet/Haiku sessions, other providers and daemon-internal agents are skipped; a prompt that
    already has the rule (a restart copying the config) doesn't get it twice.
  - **Sheet tabs** (2026-11-13): Delegation (switch, **Implementer**, **Policy**), Subagents,
    Advanced (Extra instructions), Reports. One Save (footer on the first
    three tabs) writes everything.
  - **Additional instructions** (setting `subagentInstructions`, Subagents tab, empty by default):
    text added to every subagent's instructions, in two places. (a) Paseo subagents (label
    `paseo.parent-agent-id`, any provider): the `agent.session_open` hook sets
    `PASEO_SUBAGENT_APPEND_PROMPT`, and the daemon folds it into the launch config's
    `daemonAppendSystemPrompt` after any daemon append (`withSubagentAppendPrompt`, called from
    `resolveProviderLaunchConfig`, so create, resume, refresh and import all get it). It is not
    saved in the stored config. Providers that read `daemonAppendSystemPrompt` (Claude, Codex,
    OpenCode, Pi, OMP, plugin providers) use it; the ACP ones (Copilot, Cursor, Kimi, Kiro,
    generic ACP) ignore it. (b) A delegating session (Agent tool): `buildDelegationPolicy` adds a
    line telling it to end every subagent prompt with the text, verbatim.
  - **Subagent context** (setting `subagentContext`, Subagents tab, default `full`): trims the
    memory files a subagent created through Paseo (label `paseo.parent-agent-id`) loads. The
    plugin's `agent.session_open` hook sets an env var on every launch (create and resume),
    whether or not delegation is on. Claude: `none` sets `CLAUDE_CODE_DISABLE_CLAUDE_MDS=1`;
    `project` sets `PASEO_CLAUDE_MD_EXCLUDES` (JSON list from `server/claude-md-excludes.ts`:
    the config dir's `CLAUDE.md` and `rules/**`, and `CLAUDE.md`, `CLAUDE.local.md`,
    `.claude/CLAUDE.md`, `.claude/rules/**` of every folder above the git root), which the Claude
    provider passes to the SDK as the `claudeMdExcludes` setting. Codex: only `none` does
    anything, `PASEO_CODEX_AGENTS_MD=none` becomes `project_doc_max_bytes=0` in the thread config
    (drops the repo's AGENTS.md). Codex 0.163 has no setting for `$CODEX_HOME/AGENTS.md`
    (checked with `codex exec -c ...` and the rollout file), so the global file is always read and
    `project` is a no-op for Codex. Claude Code's own Agent-tool subagents are not affected.
  - Per-agent override (`CUSTOM(delegation-factory-override)`, `shared/override.ts` + test): an agent-create
    env `PASEO_DELEGATION_OVERRIDE` (JSON, any subset of the settings; sent by the Factory board in
    `power-workboard`) is merged over the host settings for that agent, in `agent.create` and in
    `session_open` (replayed launch env); its Paseo subagents use the parent's effective settings.
    Invalid JSON or values: the whole override is ignored with one warning.
  - Pairing: `agent.create` puts `PASEO_DELEGATION_ID` in the first launch's env,
    `agent.session_open` (reason create) ties it to the agent id, and `agent.created` appends a
    card ("Delegação ligada: implementação vai para Sonnet · medium, …") and a line to
    `~/.local/state/paseo-delegation/sessions.jsonl` (`PASEO_DELEGATION_LOG` moves it).
  - The sheet's **Reports** tab (`reports`, added 2026-11-11, plugin RPC `report`,
    `server/report.ts` + test, app `reports.tsx` + `report-model.ts` + test): 7 or 30 days of this
    host's Claude sessions on Opus/Fable, split by whether the saved system prompt in
    `PASEO_HOME/agents` has the rule (so it doesn't need the session log), each priced at API
    rates from its transcript found by `persistence.sessionId` under
    `CLAUDE_CONFIG_DIR/projects` (main and `subagents/`, one count per request id). Shows a
    verdict on cost per session with a small-sample warning, a table (sessions, cost per session,
    subagent share, context per turn, turns, cheap delegations per session) and the 50 newest
    sessions (● delegated). The first read of 30 days took ~12 s on 636 sessions; each transcript
    is cached by size and mtime in the plugin process (~0.4 s after).
- **Files:** `packages/protocol/src/delegation.ts` (ids, settings schema, card schema);
  `custom/plugins/delegation/` (`shared/policy.ts` + test, `shared/settings.ts`,
  `server/tracker.ts` + test, `server/session-log.ts`, `server/report.ts` + test, `client/card.tsx` + test);
  `packages/app/src/delegation/` (`form-model.ts` + test, `report-model.ts` + test, `sheet.tsx`,
  `reports.tsx`, `toggle.tsx`);
  `packages/server/src/server/plugins/custom-delegation-plugin.e2e.test.ts`.
- **Core files touched:** server `agent/providers/claude/agent.ts` (`buildSettingsOptions` adds
  `claudeMdExcludes`, new `claude-md-excludes.ts` + test) and `agent/providers/codex-app-server-agent.ts`
  (`launchEnv` in the session deps, `buildCodexInnerConfig` merges `codex-agents-md.ts` + test),
  marked `CUSTOM(delegation-subagent-context)`; server `agent/agent-manager.ts`
  (`resolveProviderLaunchConfig` calls `withSubagentAppendPrompt`) and new
  `agent/subagent-append-prompt.ts` + test, marked `CUSTOM(delegation-subagent-instructions)`; app `composer/agent-controls/index.tsx` (`<DelegationToggle>` after
  `<JevRouterToggle>`), `composer/chat-options.ts` (`delegation` key),
  `screens/settings/bruno-customizations/section.tsx` (icon and the Composer card). Marked
  `CUSTOM(delegation)`.
- **Re-apply:** In `resolveProviderLaunchConfig` (agent-manager), run the merged config through
  `withSubagentAppendPrompt(merged, launchContext.env)` before the `paseoTools` strip. In the Claude provider's `buildSettingsOptions`, merge
  `claudeMdExcludes` from `parseClaudeMdExcludes(this.launchEnv)` into the settings (and don't
  return `{}` early). In the Codex provider, pass the launch env into the session deps and
  `Object.assign(innerConfig, codexAgentsMdConfig(deps.launchEnv))`. Render `DelegationToggle` at the end of the composer's agent control row when the
  `delegation` chat option is on; add the key to `CHAT_OPTIONS`. Everything else is plugin code.
- **Setup:** `paseo plugin install "$PWD/custom/plugins/delegation" --home ~/.paseo` and again
  with `--home ~/.paseo-telus`, a desktop build for the app.
- **Verify:** `npx vitest run custom/plugins/delegation packages/app/src/delegation` and the e2e
  `custom-delegation-plugin.e2e.test.ts` (both in the update script), plus
  `claude-md-excludes.test.ts` and `codex-agents-md.test.ts` in `packages/server`. By hand: turn the icon on,
  start an Opus session; the card shows at the top, and a multi-file change goes to a Sonnet
  subagent pane. Set Subagent context to Project only, have a session create a Claude subagent
  and ask it which CLAUDE.md files it sees (or run `getContextUsage` on it): only the repo's.
  `subagent-append-prompt.test.ts` in `packages/server/src/server/agent`. For Additional
  instructions, the daemon part needs a daemon restart (`kill-paseos-and-daemons.sh`) to load;
  then create a subagent through Paseo and check that it follows the text.

## later: `/later <duration> <message>` sends a message to this agent once, later

- **Added:** 2026-11-11 (based on upstream v0.14.0)
- **Commit:** pending
- **Why:** To say "run the tests again in 5 minutes" or "ping me in 1h30m" from the composer and
  have it survive a daemon restart, without leaving a recurring schedule behind.
- **What:** The `later` plugin adds the client slash command `/later 5m run the tests again`
  (units `s`, `m`, `h`, `d`, combinable like `1h30m`; at most 365d). A missing, zero or invalid
  duration, or an empty message, shows a toast error and sends nothing. There is no success toast
  (the plugin API has none).
  - The command calls the plugin RPC `send-later`; the daemon creates a schedule named
    `later: <first 40 chars>` with target `{type:"agent", agentId}`, `maxRuns: 1`,
    `runOnCreate: false` and `expiresAt` 10 minutes after the run.
  - Cadence: a one-shot **cron** for the minute at or after now + duration, in the daemon's time
    zone (`0 10 11 11 *`). Minute granularity: `5m` fires at the next whole minute at or after 5
    minutes, so `90s` fires at most 30 s late and anything under a minute fires at the next
    minute. `every` was not used: it is marked COMPAT in `schedule/cron.ts` (to be removed after
    2027-01-17), defaults to running at create, and the client type only allows cron.
  - After the single run the schedule is `completed` (`nextRunAt: null`) and stays in the list as
    history. If the daemon is down at the due minute, restart skips the missed run (the cursor
    moves to next year) and `expiresAt` completes the schedule: the message is lost, not delayed.
  - Feedback (added 2026-11-11): one **composer pill** per pending `/later` message of any agent:
    clock icon, label `HH:MM · preview` (local time, `DD/MM HH:MM` when not today, `paused` for a
    paused schedule). Tapping the pill opens a menu with one item, X **Cancel this message**, which
    deletes the schedule. The pill API has no inline button, so the X lives in that menu. The
    pills come from `client/pending-pills.ts` (plain entry code, no React): it calls the RPC
    `list-later` on load, right after `/later` succeeds, after a cancel, every 30 s, and 2 s after
    the earliest send time so a fired message's pill goes away. `cancel-later` refuses any schedule
    whose name does not start with `later:`. The slash-command context has no toast, so there is
    no "Scheduled for HH:MM" notice; the pill is the confirmation.
  - Pure logic (filtering, time label, refresh delay) and the parser in `shared/later.ts` with
    `shared/later.test.ts`.
- **Core files touched:** `packages/client/src/index.ts`: `PaseoScheduleActions` and the
  `schedules` member of `PaseoApi` with `create`, `list` and `delete` (marked `CUSTOM(later)`),
  because plugins had no way to manage schedules. They wrap `DaemonClient.scheduleCreate`,
  `scheduleList` and `scheduleDelete`.
- **Re-apply:** Add `schedules: { create, list, delete }` to `PaseoApi` and `createPaseoApi` again, calling
  the matching `daemonClient.schedule*` method and throwing on `payload.error`. If upstream adds a
  schedules surface to the plugin API, drop the patch and call that from `server/schedule.ts`.
- **Verify:** `npx vitest run custom/plugins/later --bail=1`. Then `npm run build:client`, and
  `npx tsx packages/cli/src/index.js plugin install "$PWD/custom/plugins/later" --home ~/.paseo`
  (or `plugin reload later` after edits). In an agent composer, `/later 1m hello`: the agent gets
  "hello" at the next minute and `paseo schedule ls` shows it `completed`. Right after typing `/later 5m hi`
  the pill `HH:MM · hi` appears above the composer; its menu's Cancel removes it and the schedule.

## confirmed-barge-in: noise no longer cuts a spoken reply off

- **Added:** 2026-11-11
- **Commit:** `custom: voice mode interrupts on words or a second of speech, not on any sound`
- **Why:** The voice detector's speech start interrupted the reply and the agent right away. A
  short noise, or the reply's own echo through a speaker, cut replies off mid-sentence, and both
  cut-offs seen on 2026-11-11 transcribed to an empty string. The faster barge-in in
  [voice-settings](#voice-settings-settings--voice-and-dictation) (300 ms and 4x gain while a
  reply plays) made false starts more likely.
- **What:** Speech interrupts once it transcribes to words, or, while no reply plays, once it
  lasts 1 s (`BARGE_IN_CONFIRM_MS`). An empty transcript interrupts nothing. While a reply plays
  only words count: on the first build the reply's own echo held the detector open for 1.4 s,
  transcribed to nothing, and still cut the reply off. `voice_input_state isSpeaking=true` waits for the same
  confirmation, because the app stops playback when it sees it. A short "stop" now cuts the reply
  after transcription, about half a second later than before.
- **Core files touched:** `packages/server/src/server/session/voice/voice-session.ts`
  (`onSpeechStarted`, `onSpeechStopped`, `onFinalTranscript`, `cancel`, new `armBargeIn` /
  `confirmBargeIn`), its test.
- **Re-apply:** In the voice turn controller callbacks, replace the immediate
  `handleVoiceSpeechStart()` on speech start with a timer, and call the same confirmation before
  handling a non-empty final transcript.

## voice-live-transcript: voice mode shows your words while you talk

- **Added:** 2026-11-11
- **Commit:** `custom: voice mode shows your words live and stops a reply at the first one`
- **Why:** Voice mode only showed text after you stopped talking, and a barge-in during a spoken
  reply waited for the final transcript. Dictation already shows live partials.
- **What:** The voice STT session (`SherpaOnnxParakeetSTT.createSession`) takes `partialIntervalMs`
  and re-decodes the open segment on that cadence (one decode in flight, only changed text,
  dropped if the segment was committed or cleared meanwhile, skipped when low-confidence, since
  a partial with words interrupts a reply and echo must not); the final path and its confidence
  filtering are unchanged. The worker passes `decodeIntervalMs ?? 500`. The turn controller now
  forwards every changed non-filler partial, not just the first. `VoiceSession` turns each
  non-empty partial into a barge-in confirmation (reason `partial`) and a `voice_input_state`
  `{ isSpeaking: true, transcript }`. The app keeps `liveTranscript` in the voice telemetry,
  shows it as one muted line (head-truncated) above the volume meter, clears it on the
  transcription result, on stop, and when a new utterance starts. A repeated `isSpeaking: true`
  no longer re-stops playback; only the false to true transition does.
- **Core files touched:** `packages/protocol/src/messages.ts` (optional `transcript` on
  `voice_input_state`), `packages/server/src/server/speech/providers/local/sherpa/sherpa-parakeet-stt.ts`,
  `.../local/worker-process.ts`, `packages/server/src/server/session/voice/voice-turn-controller.ts`,
  `.../voice-session.ts`, `packages/app/src/voice/voice-runtime.ts`,
  `packages/app/src/contexts/session-context.tsx`, `packages/app/src/contexts/voice-context.tsx`,
  `packages/app/src/components/realtime-voice-overlay.tsx`, and their tests.
- **Re-apply:** Re-add the optional `transcript` field, the interim decode in the voice STT
  session, `partialIntervalMs` in the worker, drop the once-per-turn limit in
  `firePartialTranscript`, and the `onPartialTranscript` body in `voice-session.ts`; then the
  `liveTranscript` plumbing in the app.
- **Verify:** `cd packages/server && npx vitest run src/server/session/voice/ src/server/speech/providers/local/sherpa/sherpa-parakeet-stt.test.ts --bail=1`
  and `cd packages/app && npx vitest run src/voice/voice-runtime.test.ts --bail=1`. In voice mode,
  talk: words appear above the meter; speak words while a reply plays: it stops at once.

## voice-ack-silences-reply: "okay" only silences the reply

- **Added:** 2026-11-11
- **Commit:** (uncommitted when written)
- **Why:** Saying "okay" while the agent spoke aborted its run and sent "okay" as a new prompt.
  An acknowledgement should only make it stop talking.
- **What:** `ACKNOWLEDGEMENT_WORDS` (`ok`, `okay`, `tá`, `ta`, `beleza`; case and punctuation
  ignored, repeats allowed) in `voice-session.ts`. A partial or final transcript made only of
  those words calls `silenceReplyOnly()`: it emits `voice_input_state isSpeaking=true` (the app
  stops playback), replaces the abort controller (stops TTS generation, later replies still
  speak) and cancels pending playbacks. It does not call `handleAbort`, does not interrupt the
  agent, and the final goes through the empty-transcript path, so nothing reaches the agent. The
  1 s sustained-speech timer also skips a partial that is ack-only. A partial that grows into
  other words takes the normal barge-in. Only the reply playing at that moment is silenced; the
  agent's next speak call plays normally.
- **Core files touched:** `packages/server/src/server/session/voice/voice-session.ts`, its test.
- **Re-apply:** Re-add the constant and `isAcknowledgementOnly`, `silenceReplyOnly`, and the
  three branches in `onPartialTranscript`, `onFinalTranscript` and the `armBargeIn` timer.
- **Verify:** `cd packages/server && npx vitest run src/server/session/voice/voice-session.test.ts --bail=1`.
  In voice mode, say "okay" while a reply plays: it stops, the agent keeps working, no prompt.

## voice-hold-to-talk: hold Enter, Space or the hand button to talk, release to send

- **Added:** 2026-11-11
- **Commit:** (uncommitted when written)
- **Why:** Silence detection cuts long or hesitant utterances short. Holding a key keeps the turn
  open until you let go.
- **What:** New optional inbound message `voice.set_hold.request { held }` (fire-and-forget, no
  response) gated by `server_info.features.voiceHold`; the client sends it only when the flag is
  present. Host: `held=true` is a full barge-in (stops playback, interrupts the agent) and opens a
  capture turn through `VoiceTurnController.beginHold()`; while held the detector's `speech_stopped`
  is ignored; `held=false` (`endHold()`) ends the turn like `handleSpeechStopped`. App: Enter
  and Space (web/desktop, released on blur) and a new hand button in the voice overlay (press and
  hold, works on native) call `runtime.setHold`; release is sent 200 ms late so the capture
  buffer's last words arrive first. The keys are claimed in the window capture phase whenever
  `runtime.canHold()` (voice mode on a host with `voiceHold`), including when focus is in the
  composer text field hidden under the overlay (found by the overlay's `realtime-voice-overlay`
  testID inside `message-input-root`); any other text field (terminal, search box) keeps its keys.
  A focused button does not: focus often sits on a sidebar row the user clicked last. The
  global shortcut hook skips those events (`isVoiceHoldKeyEvent`), so on such hosts Space no
  longer toggles mute in voice mode. The overlay shows "Release to send" while held. Muting
  releases the hold. Open mic keeps working beside the hold; the "Hold to talk only" setting
  was removed on 2026-11-13 at the user's request.
- **Core files touched:** `packages/protocol/src/messages.ts` (`VoiceSetHoldRequestSchema`,
  `features.voiceHold`), `packages/server/src/server/websocket-server.ts`, `session.ts`,
  `authorization/operation-permissions.ts`, `session/voice/index.ts`, `voice-session.ts`
  (`handleHold`), `voice-turn-controller.ts`, `packages/client/src/daemon-client.ts`
  (`setVoiceHold`), app `voice-runtime.ts`, `contexts/voice-context.tsx`,
  `contexts/session-context.tsx`, `components/realtime-voice-overlay.tsx`,
  `composer/input/input.tsx`, `hooks/use-keyboard-shortcuts.ts`,
  `i18n/resources/custom-voice-settings.ts`; new `voice/use-voice-hold-key.ts`.
- **Re-apply:** Re-add the schema, flag and dispatch; `beginHold`/`endHold` plus the `held` guard
  on `speech_stopped`; `VoiceSession.handleHold`; then the runtime `setHold`/`canHold`, the key
  hook (capture phase, plus the skip at the top of the shortcut hook's keydown) and the overlay
  button with its testID.
- **Verify:** `cd packages/server && npx vitest run src/server/session/voice/ --bail=1` and
  `cd packages/app && npx vitest run src/voice/voice-runtime.test.ts src/voice/use-voice-hold-key.test.ts --bail=1`. Restart the
  daemon, then in voice mode hold Enter or Space (focus in the composer is fine), talk with
  pauses, release: one utterance is sent, and no space or Enter reaches the composer.

## claude-stt: Claude as the speech-to-text provider for dictation and voice mode

- **Added:** 2026-11-13
- **Commit:** `custom: Claude speech-to-text provider (Claude Code's /voice service)`
- **Why:** Claude Code's `/voice` transcribes through Anthropic with the Claude.ai login, streams
  partial text, and ends utterances on the server. The local Parakeet model re-transcribes the
  whole open segment every 350 ms and costs GPU/CPU; Claude costs nothing extra on a
  subscription.
- **What:** A third STT provider, `claude`, next to `local` (labeled "Local STT") and `openai`.
  The Settings page (Bruno's Customizations > "Voice and Dictation") has tabs, remembered per
  device (`voice/voice-settings-tab.ts`): Dictation (on/off, provider, local model only for Local
  STT, tuning), Voice mode (on/off, listening provider and model, speaking model and voice,
  instructions, thinking tone, microphone), Claude (which features use it, login state, language,
  key terms, config folder), Local engine (GPU, model folders), Status (status and logs). A
  feature on Claude hides its local model picker; the model stays saved for switching back.
  Language is one of the 20 codes Claude Code accepts, plus `pt-BR` (Claude Code only sends `pt`; the service accepts both) (default `en`); the service has no mixed or
  auto mode (`multi` and `auto` are refused), but its final pass handles other-language words.
  - Protocol, read from claude-cli 2.1.322 (`/api/ws/speech_to_text/voice_stream`):
    `speech/providers/claude/stt.ts` has it in its header comment. It is undocumented; a Claude
    Code update can change it. To re-read it, search the binary
    (`~/.local/share/claude/versions/<v>`) for `[voice_stream] Connecting to`.
  - One Paseo segment (between `commit()`s) is one WebSocket; the server splits it into
    utterances, so the segment's text is its ended utterances plus the open one. `commit()`
    sends CloseStream and the final text comes on the next endpoint or close (1.5 s with no data,
    5 s at most). The next audio opens a new socket, buffering while it connects.
  - Login: `<config dir>/.credentials.json` (`claudeAiOauth`); config dir is the setting, then
    `CLAUDE_CONFIG_DIR` of the daemon (`~/.claude-personal` on the personal daemon), then
    `~/.claude`. Claude Code keeps the token fresh while it runs; when it expired, the provider
    refreshes it with Claude Code's OAuth client and writes the file back atomically, keeping the
    other keys, and takes another process's token if that one won the race.
  - Persisted as `features.{dictation,voiceMode}.stt.provider: "claude"` (its `model` is the
    remembered local model) and `providers.claude.{configDir,language,keyterms}`. Env overrides:
    `PASEO_DICTATION_STT_PROVIDER`, `PASEO_VOICE_STT_PROVIDER`, `PASEO_CLAUDE_STT_LANGUAGE`,
    `PASEO_CLAUDE_STT_CONFIG_DIR`. Turn detection stays local; speaking can use Claude too (see "Claude text-to-speech provider").
- **Core files touched:** protocol `speech-settings.ts` (five optional fields on the mutable speech
  config, optional `claudeStt` status). Server: `persisted-config.ts` (`providers.claude`, the
  `claude` STT site), `speech/speech-types.ts` (enum), `speech/speech-config-resolver.ts`,
  `speech/speech-runtime.ts` (chains `initializeClaudeSpeechServices` after OpenAI),
  `bootstrap.ts` (`PaseoSpeechConfig.claude`, `buildMutableSttProviderConfig`; the mutable config
  builders take the persisted config), `daemon-config-store.ts` (`mergeSttSite`,
  `mergeClaudeProviderPatch`, `mergeVoiceTtsPatch`, `providers.claude` reloadable),
  `speech/speech-settings-service.ts` (env names, `claudeStt` status); new
  `speech/providers/claude/{config,credentials,stt,runtime}.ts`. App:
  `voice-settings-page.tsx`, `voice-settings-model.ts`, `dictation-tuning-model.ts`,
  `i18n/resources/custom-voice-settings.ts`; new `claude-stt-section.tsx`, `claude-stt-model.ts`.
- **Re-apply:** Add `claude` to both STT provider enums and the persisted STT union, then chain
  `initializeClaudeSpeechServices` after the OpenAI services in `reconcileServices`. In the config
  store, a model edit keeps the site's provider and a provider edit keeps its model. Render
  `<SttProviderRow>` at the top of the Dictation and Voice mode sections and
  `<ClaudeSttSection>` before Local engine.
- **Verify:** `cd packages/server && npx vitest run src/server/speech/providers/claude src/server/daemon-config-store.test.ts --bail=1`
  and `cd packages/app && npx vitest run src/screens/settings/voice/claude-stt-model.test.ts --bail=1`
  (both in the update script). Needs a daemon restart. In Settings > Voice and dictation, the
  provider section shows "Signed in (max)"; pick Claude for Dictation, set Português, dictate:
  the words appear as you speak and the local model picker is locked.

## subagent-tab-status: an agent's tab keeps working while a subagent runs

- **Added:** 2026-11-13
- **Commit:** `custom: Agent tab shows working while a subagent runs`
- **Why:** When an agent hands work to a subagent and ends its turn, its tab went back to idle
  while the subagents track still said "1 working". The sidebar's workspace status already counts
  running subagents; the tab did not.
- **What:** The agent tab's status bucket becomes `running` when the agent's own bucket is `done`
  or `attention` and one of its direct subagents (Paseo or provider, the same rows and rule as the
  track pill's "N working") is working. The agent's own `needs_input` and `failed` still win.
  `subagents/running.ts` reads the session and provider-subagent stores only (no refresh RPC per
  tab); the daemon pushes provider subagent updates to every client.
- **Core files touched:** `packages/app/src/panels/agent-panel.tsx` (`useAgentPanelDescriptor`,
  already custom for `agent-tab-project-icon`); new `packages/app/src/subagents/running.ts` and
  `running.test.ts`.
- **Re-apply:** In the agent panel's `useDescriptor`, take upstream's descriptor and replace its
  `statusBucket` with `withRunningSubagents(bucket, useHasRunningSubagent(serverId, agentId))`.
  If upstream renames the subagent selectors, point `running.ts` at whatever feeds the track pill.
- **Verify:** `cd packages/app && npx vitest run src/subagents/running.test.ts --bail=1` (in the
  update script). In the app: ask an agent to start a background subagent and finish its turn;
  its tab keeps the working spinner until the subagent finishes, then turns finished.

## task-provider-subagents: Tasks sidebar lists provider subagents under their agent

- **Added:** 2026-11-13
- **Commit:** `custom: Tasks sidebar lists provider subagents under their agent`
- **Why:** The Tasks list showed only managed Paseo children. Subagents owned by Claude Code, Codex
  or OpenCode appeared only in the agent pane's subagents track, so an agent that ended its turn
  while a subagent worked looked idle in the list.
- **What:** An agent whose direct provider subagent runs counts as working (state dot, filters,
  counts). Under each task row with subagents, a collapsed row reads "3 subagents · 1 working";
  clicking it lists the subagents (oldest first, status dot, label, provider subtitle), and a
  click opens the read-only `provider_subagent` tab in the parent's workspace (Desks or plain
  workspace route, like `openTask`). Rows are hidden in the Archived filter and stay out of the
  numbered shortcuts. Each mounted task row lists its subagents once per app session
  (`refreshProviderSubagents`), skipping parents already tracked. Features follow
  `serverInfo.features.providerSubagents` per server.
- **Core files touched:** `packages/app/src/task-navigation/sidebar.tsx` (new `ListRow` kinds,
  `agents` merge, `rows` post-processing, `TaskRow` refresh hook, two row components, styles);
  new `packages/app/src/task-navigation/provider-subagent-rows.ts` and `.test.ts`.
- **Re-apply:** In `TaskNavigationSidebar`, rename upstream's `agents` selector result to
  `ownAgents` and derive `agents` by setting `running: true` for parents in `runningParentKeys`.
  Rename the `rows` memo to `taskRows` and add the `rows` memo that appends
  `buildProviderSubagentRows` after each `task` row. Add `useRefreshProviderSubagentsOnce` to
  `TaskRow` and the two row components to `renderRow`.
- **Verify:** `cd packages/app && npx vitest run src/task-navigation/provider-subagent-rows.test.ts --bail=1`
  (in the update script). In the app, Tasks mode: an agent with a running subagent shows the
  working dot and a collapsed "N subagents · 1 working" row; click expands it, click a subagent
  opens its tab.

## dictation-live-mic: dictation turns green only once the microphone delivers audio

- **Added:** 2026-11-13
- **Commit:** `custom: dictation turns green only once the microphone delivers audio`
- **Why:** The user's only microphone is a Bluetooth speakerphone (LG XG5S). Measured three
  times: every time it opens it sends ~950 ms of exact digital silence (all samples 0), then a
  click, then real audio. The composer turned green as soon as the mic opened, so words spoken
  right after Ctrl+D were lost with any speech-to-text provider.
- **What:** The web audio source feeds each input block to a detector
  (`hooks/dictation-mic-live.ts`): the first block with a sample above 1e-4 marks the mic live;
  after 2.5 s without one it is marked live anyway. `useDictation` returns `isMicWarming`
  (recording and not live yet). While warming, the dictation overlay uses `surface2`/`foreground`
  instead of the accent green, shows "Starting mic…", and the toolbar voice button skips its
  recording fill. Audio keeps flowing to the daemon while warming; only the look waits. Cancel,
  confirm and media pause behave as before. Native and the MediaRecorder fallback are live at
  once.
- **Core files touched:** app `hooks/use-dictation-audio-source.{web,native,types}.ts`
  (`isLive`), `hooks/use-dictation.ts` and `.shared.ts` (`isMicWarming`),
  `components/dictation-controls.tsx`, `composer/input/input.tsx`,
  `i18n/resources/custom-voice-settings.ts` (`claudeStt.startingMic`); new
  `hooks/dictation-mic-live.ts`.
- **Re-apply:** Add `isLive` to the dictation audio source contract, feed the detector from
  `onaudioprocess`, reset it on stop, and derive `isMicWarming` in `useDictation`. Thread it to
  the overlay and the voice button as a neutral variant of the recording look.
- **Verify:** `cd packages/app && npx vitest run src/hooks/dictation-mic-live.test.ts --bail=1`
  (in the update script). On the desktop with the LG XG5S, press Ctrl+D: the bar shows "Starting
  mic…" in neutral colors for about a second, then turns green; words said after green are kept.

## background-tools: a chip for background shells and monitors, and the tab stays working

- **Added:** 2026-11-13
- **Commit:** `custom: Background tools chip, and the tab stays working while they run`
- **Why:** A Claude agent can end its turn with a `Bash` run in the background or a `Monitor` still
  running. The tab went idle and nothing showed that work was left.
- **What:** Claude Code's `background_tasks_changed` (the full live set, per process) is mapped to
  `shell` / `monitor` / `other` tools; subagents and workflows stay in the subagents pill, ambient
  tasks are skipped. The command line comes from the starting tool call (`task_started`). The
  session emits an internal `background_tasks_changed` stream event, and an empty one when the
  process restarts. The agent manager keeps it on the agent (not on the client event stream), and
  `toAgentPayload` sends it as the optional `backgroundTasks` field. In the app, a `2 tools` chip
  sits next to the subagents pill, split into `1 monitor` (running spinner) and `2 shells` (plain
  dot, since a dev server never ends); its panel lists kind, description and command, and a click
  copies the command (or the description). Each row has an X on the left that stops that task
  (`agent.background_task.stop.request/.response`, gated on `features.backgroundTaskStop`; the
  Claude session calls `query.stopTask` for ids in its last task list, and the refreshed list
  arrives through `background_tasks_changed`). Only monitors keep the agent tab and the Tasks
  sidebar working, same rule as the daemon's wake tasks; shells do not. A new chat option,
  "Background tools", hides or moves the chip. Wording is English only.
- **Core files touched:** protocol `messages.ts` (`AgentBackgroundTaskPayloadSchema`, `backgroundTasks`);
  the stop RPC and feature flag; client `daemon-client.ts` (`stopAgentBackgroundTask`); server
  `agent-sdk-types.ts`, `agent-manager.ts`, `agent-projections.ts`, `provider-registry.ts`,
  `session.ts`, `websocket-server.ts`, `authorization/operation-permissions.ts`,
  `providers/claude/agent.ts`, `providers/claude/wake-tasks.ts`; app `stores/session-store.ts`,
  `utils/agent-snapshots.ts`, `panels/agent-tracks.tsx`, `panels/agent-panel.tsx`,
  `task-navigation/sidebar.tsx`, `composer/chat-options.ts`; new `background-tools/`.
- **Re-apply:** Re-add the field to the snapshot schema, the stream event and the manager case
  (`flags.shouldDispatchEvent = false`, then `emitState`), the projection spread, and the Claude
  session hooks (`observeBackgroundToolStart`, the emit beside `wakeTaskCount`, `resetBackgroundTools`
  where `wakeTaskCount` resets). In the app, carry the field through both snapshot normalizers, add
  the chip node to `AgentTracks` and `hasAgentTracks`, and OR the tools into the tab and sidebar
  running checks (monitors only). Mirror `agent.cancel_steer` for the stop RPC (schemas, unions,
  permissions, session handler, manager, provider-registry bind, client method, feature flag) and
  add `stopBackgroundTask` to the Claude session.
- **Verify:** Needs a daemon restart (the server sends the new field and the stop RPC). Tests are
  in the update script (`background-tools/presentation.test.ts`, `wake-tasks.test.ts`,
  `agent.background-subagent.test.ts`, `agent.background-stop.test.ts`, `messages.test.ts`
  "background task stop"). In the app: ask an agent to start a background `python3 -m http.server`
  and end its turn; the tab goes idle, a `1 shell` chip appears, clicking a row copies the command
  and the X stops it. A `Monitor` shows `1 monitor` and keeps the tab working. A shell that waits
  (`sleep 600`) is the next entry's violet state.

## background-waiting: a violet "waiting" state while a background shell waits for something

- **Added:** 2026-11-17
- **Commit:** `custom: violet waiting state for background shells that poll`
- **Why:** An agent often ends its turn on a background `until …; do sleep 10; done` and Claude
  Code wakes it when that shell exits. The tab showed it finished, with nothing in the timeline
  saying it would come back.
- **What:** App only; the daemon still sends the plain `backgroundTasks` list. Claude Code wakes
  the agent when any background shell exits, so a shell counts as waiting when it ends on its own
  and the command is not a service. Waits: the command is a wait (`until … do`, `while … sleep`,
  a leading `sleep N`, `tail --pid`, `inotifywait`, `gh run watch`, `gh pr checks --watch`, bash
  `wait`) or the description starts with wait/aguard/esper. Finite jobs (added 2026-11-21, after
  an agent ended its turn on an update script and the tab looked done): the command records its
  exit code (`echo "EXIT $?"`, `echo $? > rc`), or it runs a build/test/install word (`build`,
  `test`, `install`, `update`, `deploy`, `vitest`, `make`, …) redirected to a file (`>`, `>>`,
  `&>`, `| tee`; not `/dev/null`), or the description has a finite-work verb (build, install,
  test, verify, commit, merge, deploy, compilar, testar, …) and no server/daemon/serve/watch
  word. Log watchers: `tail -f <file> | grep` (or `rg`/`awk`) with `--line-buffered` or a filter
  on EXIT/FAIL/error/done/passed; their `tail -f` does not veto. Services always veto: `npm run
dev`, `dev-daemon`, `serve`, `http.server`, `vite` (not `vite build`), `expo start`, `--watch`,
  a bare `tail -f`, `docker compose up` without `-d`. The heuristic lives in
  `background-tools/presentation.ts`; add a pattern there when an agent's wait is missed. Since
  upstream v0.17.0 the daemon also sends a `backgroundWork` summary that counts every Claude
  background shell, and upstream's tab and workspace-row buckets show any of them as `running`
  (blue, "Running background work"); then the tab never reaches done, so the violet lift below
  applies only with an older daemon. The Tasks sidebar still uses this heuristic. A waiting shell lifts a done or unread agent tab to
  `waiting`: the status ring in violet (`statusDotWaiting`, hue 300, same generation rule as the
  dot band) turning 2.5× slower. needs_input, failed and running still win. The Tasks sidebar gets
  a `Waiting` state (violet dot) under "In progress" and the "working" filter, and is no longer
  marked read by "mark all read". The chip splits `N waiting` from `N shells`. The Tasks sidebar
  used to count every background shell as working, a dev server included; now only monitors do,
  matching background-tools' rule. The OS "finished" notification still fires at turn end: it is
  daemon-side.
- **Core files touched:** app `styles/theme.ts`, `utils/status-dot-color.ts`,
  `utils/sidebar-agent-state.ts` (`AgentDisplayBucket`, kept out of `SidebarStateBucket` so
  upstream's bucket users stay untouched), `panels/panel-registry.ts`, `panels/agent-panel.tsx`,
  `screens/workspace/workspace-tab-presentation.tsx`, `components/status-icon.tsx`,
  `components/status-ring/*` (`variant` prop), `composer/tracks.tsx`,
  `subagents/running.ts` (generic), `subagents/parent/use-parent-agent.ts`,
  `task-navigation/model.ts`, `task-navigation/sidebar.tsx`.
- **Re-apply:** Add the `statusDotWaiting` pair to both dot bands and map `"waiting"` in
  `getStatusDotColor`. Widen the tab's `statusBucket` (panel descriptor, tab presentation,
  `StatusIcon`) to `AgentDisplayBucket`. Give `StatusRing` a `variant`: its colour goes on the
  Unistyles `track`/`arc`/`centerDot` styles, never on the Reanimated view; the native clock
  publishes wall-clock ms and each ring computes its angle with its own period, the web one passes
  the period to `element.animate`. In `useAgentPanelDescriptor`, apply
  `withWaitingBackgroundTools` after `withRunningSubagents`. In the Tasks sidebar, set `running`
  from `hasWakingBackgroundTools`, add `waiting`, the `waiting` TaskState and its dot.
- **Verify:** No daemon restart. Tests: `background-tools/presentation.test.ts`,
  `task-navigation/model.test.ts`, `subagents/running.test.ts` (already in the update script). In
  the app: ask an agent to run `sleep 120` in the background and end its turn; the tab shows the
  violet slow ring (blue with a v0.17.0+ daemon), the chip says `1 waiting`, the Tasks row has a
  violet dot under "In progress"; when the shell exits the agent wakes and the ring turns blue.
  Same for `npm run build > /tmp/b.log 2>&1; echo "EXIT $?" >> /tmp/b.log` plus
  `tail -f /tmp/b.log | grep --line-buffered EXIT`: the chip says `2 waiting`.

## github-account: GitHub account per host in Bruno's Customizations

- **Added:** 2026-11-13
- **Commit:** `custom: GitHub account per host in Bruno's Customizations`
- **Why:** Two daemons run side by side (personal and work), each with its own `gh` config
  directory. The choice came only from the `GH_CONFIG_DIR` the launcher passed; when a launcher
  inherited the wrong env, the work daemon ran `gh` as the personal account and PR status failed
  ("GitHub batch PR status response is missing repository ...").
- **What:** Settings > Bruno's Customizations > GitHub edits `daemon.github.configDir` of the
  active host (empty = keep the launcher's `GH_CONFIG_DIR`). The daemon applies it to its own
  `process.env.GH_CONFIG_DIR` at startup and on every change (the setting wins, clearing restores
  the launch-time value) and resets the cached shell env so new agents and terminals inherit it;
  the `gh` runner reads `process.env` per call. New RPC `github.account.status.request` /
  `.response` runs `gh api user --jq .login` for the effective dir or a typed candidate (Test),
  gated on `server_info.features.githubAccount`. Running agents keep the old account until restarted.
- **Core files touched:** `packages/protocol/src/messages.ts` (config + patch fields, RPC schemas,
  feature flag), `packages/server/src/server/{persisted-config,config,bootstrap,daemon-config-store,
session,websocket-server}.ts`, `authorization/operation-permissions.ts`,
  `agent/provider-launch-config.ts` (`resetShellEnvCache`), `packages/client/src/daemon-client.ts`
  (`getGithubAccountStatus`), app `screens/settings-screen.tsx`, `utils/host-routes.ts`; new
  `server/github-account.{ts,test.ts}` and `screens/settings/bruno-customizations/github-page.tsx`.
- **Re-apply:** Add `github.configDir` through the same paths as `appendSystemPrompt`
  (`RELOADABLE_PATHS`, `PERSISTED_TO_MUTABLE_PATH`, `resolveStaticLoadConfigSettings`,
  `createInitialMutableDaemonConfig`), call `applyGithubConfigDir` at the top of `createDaemon`
  and from `onFieldChange("github.configDir")`, wire the RPC like `history.ai_search`, and add the
  `customizations-github` slug, sidebar item and page case.
- **Verify:** `cd packages/server && npx vitest run src/server/github-account.test.ts src/server/daemon-config-store.test.ts --bail=1`
  (in the update script). In the app, set the Telus host's directory to `~/.config/gh`, press
  Test, then Save: "Signed in as" shows the work login and PR status loads.

## steer-pending: a steered message shows pending until Claude takes it, with an X to cancel

- **Added:** 2026-11-13
- **Commit:** `custom: steered message shows pending until Claude takes it, with an X to cancel`
- **Why:** A message sent in steer mode while Claude Code is mid-turn (a long tool call) waits in
  the CLI's queue until the next tool boundary, but its bubble looked delivered. There was no way
  to see that Claude had not read it, or to take it back.
- **What:** Claude only. While Claude has not started the message, its bubble carries a muted
  clock and "pending" label plus an X ("Cancel message"). X asks the daemon to withdraw the
  message from the CLI queue (`query.cancelAsyncMessage(uuid)`). On success the bubble
  disappears and its text goes back into that agent's composer when the composer is empty (the
  rewind restore path). If Claude already took the message the daemon answers `cancelled: false`
  and the badge goes away: the message was delivered. Other providers send no fields, so no
  badge. How "started" is detected: the CLI's `command_lifecycle` frame (state other than
  `queued`) for the steer's uuid, the same frame that clears `unstartedMessageUuids`. Fallback
  for a CLI that never sends it: a `user` frame carrying that uuid. A finished or interrupted
  turn, a failed enqueue and closing the session also clear pending, so a steer never stays
  pending. The timeline store is append-only, so a cancelled row stays there and the app hides
  it through `cancelledSteerMessageIds` (the last 50 per agent, in daemon memory); the CLI never
  writes it to Claude's transcript, so a history reload does not show it either.
  - Interrupt and send: an ArrowUp button ("Interrupt and send" / "Interromper e enviar") sits
    before the X. It cancels the steer the same way, and only when the daemon withdrew it
    re-sends the message with `activeTurnBehavior: "interrupt"` (images re-encoded, attachments
    as stored; nothing goes back to the composer). The text is the unprojected one, found by id in
    the stream before `presentStream`, so a spoken message keeps its `<spoken-input>` envelope
    (`findSourceUserMessageText`). The row strings ("pending", "Cancel message", "Interrupt and
    send") live in `i18n/resources/custom-steer-pending.ts` (en and pt-BR translated).
  - Wire: agent snapshots gain optional `pendingSteerMessageIds` and `cancelledSteerMessageIds`;
    new RPC `agent.cancel_steer.request` `{agentId, clientMessageId}` -> `.response`
    `{cancelled, error}` (dotted name per `docs/rpc-namespacing.md`); `server_info.features.steerPending`
    gates the X in the app.
- **Core files touched:** `packages/protocol/src/messages.ts` (snapshot fields, RPC schemas,
  feature flag); `packages/client/src/daemon-client.ts` (`cancelAgentSteer`);
  `packages/server/src/server/agent/agent-sdk-types.ts` (`getPendingSteerMessageIds`,
  `subscribePendingSteers`, `cancelSteer` on `AgentSession`), `provider-registry.ts` (forwards
  them), `providers/claude/agent.ts` (`pendingSteerClientIds`, set in `enqueueSteer`, cleared in
  `forgetStartedMessage`, `withdrawUnstartedMessages`, `notifySubscribers` on turn end, `close`),
  `agent-manager.ts` (`syncPendingSteers`, `cancelAgentSteer`, `subscribeToSession`),
  `agent-projections.ts`, `session.ts` (handler), `authorization/operation-permissions.ts`,
  `websocket-server.ts` (feature flag); app `stores/session-store.ts`, `utils/agent-snapshots.ts`,
  `agent-stream/view.tsx` (selectors, `hideCancelledSteers` next to `hideCriticRounds`,
  `cancelSteer`, `interruptSteer`, `steerPending` prop), `components/message.tsx` (two props and one element),
  each `i18n/resources/<locale>.ts` (import plus `steerPending:` key). New:
  `agent-stream/steer-pending.ts`, `components/steer-pending-row.tsx`,
  `i18n/resources/custom-steer-pending.ts`.
- **Re-apply:** In `ClaudeSession.enqueueSteer`, record `uuid -> clientMessageId` after
  `input.push`; drop the entry wherever the uuid leaves `unstartedMessageUuids`, and clear all of
  them on turn end. Expose the three session methods, mirror them into the manager's agent
  (`pendingSteerMessageIds`, `cancelledSteerMessageIds`) and `toAgentPayload`. In the app, filter
  cancelled user rows in `visibleStream` and pass `steerPending` to `UserMessage` for ids in
  `pendingSteerMessageIds`.
- **Verify:** Needs a daemon restart (`kill-paseos-and-daemons.sh`). Tests (in the update
  script): `agent-stream/steer-pending.test.ts`, `providers/claude/agent.steer-pending.test.ts`,
  the "pending steers" test in `agent-manager.test.ts`, and the "cancel steer" tests in
  `packages/protocol/src/messages.test.ts`. In the app: start a Claude agent on a long
  tool call (`sleep 60`), send a message in steer mode: the bubble shows "pending" and an X.
  X before the tool ends: the bubble disappears and the text returns to an empty composer.
  Without pressing X, the badge goes away when Claude picks the message up.

## local-models-dir: one local speech models folder for every daemon, in `.llm/`

- **Added:** 2026-11-13
- **Commit:** `custom: ignore .llm, the local speech models folder` (plus this entry)
- **Why:** Each daemon home kept its own `models/local-speech` (4.3 GB personal, 985 MB TELUS,
  the TELUS models byte-identical copies), and the TELUS Local STT had only the English models.
- **What:** Machine setup, no code. `providers.local.modelsDir` in `~/.paseo/config.json` and
  `~/.paseo-telus/config.json` is `/home/bruno/projetos/paseo/.llm`; `.llm/` is gitignored. The
  old `~/.paseo*/models/local-speech` paths were left as symlinks to `.llm` so daemons started
  before the change kept working; they can go once every daemon restarted. The daemon reads
  `modelsDir` once at startup, so a change needs `kill-paseos-and-daemons.sh`. Both daemons
  downloading the same missing model at once could collide in `.llm/.downloads`.
- **Core files touched:** `.gitignore`; `custom/README.md` (New machine step 5).
- **Re-apply:** Keep `.llm/` in `.gitignore`.
- **Verify:** `ls ~/projetos/paseo/.llm` lists the Parakeet, Kokoro and Silero folders. After a
  daemon restart, Settings > Voice and Dictation > Status shows the models directory as `.llm`.

## claude-tts: Claude as the speaking provider for voice mode

- **Added:** 2026-11-13
- **Commit:** `custom: Claude text-to-speech provider (claude.ai read-aloud service)`
- **Why:** The local sherpa voices cost CPU/GPU and sound flat. The read-aloud service behind the
  Claude apps speaks with five natural voices, streams audio in under a second, and costs
  nothing extra on a subscription. It is the twin of the Claude speech-to-text provider.
- **What:** `claude` as a second speaking provider next to `local`. Voice mode > "Speaking
  provider" (right above "Speaking model"). With Claude picked, the local speaking model and
  speaker pickers hide (their values stay saved) and the "Speaking voice" section shows a Voice
  picker (Buttery, Airy, Mellow, Glassy, Rounded), the speed, and Preview. The Claude tab lists
  Voice mode speaking among the features that use it. Login, language and config folder are the
  Claude STT ones.
  - Protocol, undocumented, read from the Claude desktop 45.2.1 bundle (search
    `text_to_speech/text_stream` in `/usr/lib/claude-desktop/resources/ion-dist.asar`); the header
    comment of `speech/providers/claude/tts.ts` has it. `wss://api.anthropic.com/api/ws/text_to_speech/text_stream`
    with the STT headers; query `output_format=pcm_24000`, `voice`, `tts_speed` (0.7 to 1.5, two
    decimals), `client_platform=cli`, `language`. Send `text_chunk` frames (text over 800 chars
    split at sentence ends, like the web client), then `close_stream`; `keep_alive` every 4 s.
    Binary frames are raw 16-bit mono PCM at 24 kHz, then `SpeechComplete`. Errors come as
    `SpeechError` / `error` frames or an HTTP status on the handshake.
  - `ClaudeTTS.synthesizeSpeech` resolves on the first audio frame and streams the rest as it
    arrives (`tts-manager` reads the stream incrementally); a later failure errors the stream.
    Handshake timeout 8 s, 20 s without any frame.
  - Persisted as `features.voiceMode.tts = { provider: "claude", voice, speed, model, speakerId }`;
    `model` and `speakerId` are the remembered local values. Speed is the existing `speed`
    field, shared with the local voice and clamped to 0.7 to 1.5 for Claude: the service refuses
    more (`query.tts_speed: Input should be less than or equal to 1.5`, tested 2026-11-13).
    Settings offers 0.85x to 2x for the local voice and stops at 1.5x with Claude
    (`CLAUDE_SPEED_VALUES` in `voice-settings-model.ts`). The voice is only kept on the Claude site.
    Env override: `PASEO_VOICE_TTS_PROVIDER`.
  - Preview reuses `speech.local.preview_voice.request`: with Claude speaking, `model` is read as
    the Claude voice, so there is no protocol change.
- **Core files touched:** protocol `speech-settings.ts` (optional `voiceTtsProvider`,
  `claudeTtsVoice`). Server: `persisted-config.ts` (`claude` TTS branch), `bootstrap.ts`
  (`buildMutableTtsProviderConfig`), `daemon-config-store.ts` (`mergeVoiceTtsPatch`),
  `speech/speech-runtime.ts` (`resolveVoiceTtsLabel`, preview), `speech/speech-settings-service.ts`
  (env name), `speech/providers/local/config.ts` (a Claude site keeps the local speaker/speed),
  `speech/providers/claude/{config,runtime}.ts`; new `speech/providers/claude/tts.ts`. App:
  `voice-settings-page.tsx`, `voice-settings-model.ts`, `claude-stt-section.tsx`,
  `claude-stt-model.ts` (`claudeFeatures`), `i18n/resources/custom-voice-settings.ts`; new
  `claude-tts-model.ts`.
- **Re-apply:** Add `claude` to the TTS persisted union, chain TTS creation in
  `initializeClaudeSpeechServices`, make `mergeVoiceTtsPatch` keep the provider on a model/speed
  edit and the model on a provider switch, and render the `SttProviderRow` for `voiceTtsProvider`
  above the speaking model.
- **Verify:** `cd packages/server && npx vitest run src/server/speech/providers/claude src/server/daemon-config-store.test.ts --bail=1`
  and `cd packages/app && npx vitest run src/screens/settings/voice/claude-stt-model.test.ts src/screens/settings/voice/claude-tts-model.test.ts --bail=1`
  (both in the update script). Needs a daemon restart. In Voice mode pick Speaking provider
  Claude, pick a voice, press Preview, then talk in voice mode and hear the answer.

## bruno-config-file: save and load every Bruno's Customizations setting as one JSON file

- **Added:** 2026-11-13
- **Commit:** `custom: save and load Bruno's Customizations as a JSON file`
- **Why:** Moving to a new machine or launcher profile meant re-entering every Bruno's
  Customizations setting by hand.
- **What:** Settings > Bruno's Customizations > Save and Load. Save downloads
  `paseo-bruno-config.json` with the app settings (chat links, chat options and order, desk preview
  tabs, skip pinned, Critic and Jev toggles), the desktop `flexibleTabMovement`, and the active
  host's `github.configDir`, `speech`, `features`, and the jev-router and delegation plugin
  settings. A switch, "Skip providers and API keys" (on by default, not persisted), applies to both
  Save and Load: it leaves out and ignores `host.github`, `speech.claudeSttConfigDir`, the
  `apiKey`/`baseUrl` inside `features` stt/tts/llm, and the Jev router
  `apiKey`, `apiUrl` and `jevModel`, so a file moves between hosts on different accounts (Load
  reports "Providers and API keys (kept this host's)"). The voice and dictation provider choices
  (local or Claude) and models are not account data and stay in the file. With it off the file includes the
  TypeSafe API key. Plugin loads merge over the host's current values (shallow), so a file
  without `apiKey` keeps the host's key. Load asks to confirm, then applies each section
  on its own and shows an applied / skipped / failed report. Missing sections and keys stay as they
  are; a file with a newer `paseoBrunoConfig` version is refused. Plugins not installed on the host
  are skipped. Web and Electron only; native shows "Only on desktop and web."
- **Files:** New: `packages/app/src/bruno-config/` (`config-file.ts`, `config-file.test.ts`,
  `use-bruno-config-file.ts`), `screens/settings/bruno-customizations/config-file-page.tsx`.
- **Core files touched:** `packages/app/src/screens/settings-screen.tsx` (import, `FileJson`,
  `BRUNO_SECTION_ITEMS` entry, switch case), `packages/app/src/utils/host-routes.ts` (slug).
- **Re-apply:** Add the `customizations-config-file` slug to `SETTINGS_SECTION_SLUGS`, a
  `BRUNO_SECTION_ITEMS` entry and a switch case rendering `BrunoConfigFilePage`.
- **Verify:** Test `bruno-config/config-file.test.ts` (in the update script). In the app, Save,
  change a toggle, Load the file: the toggle returns and the report lists what was applied. With
  the switch on, Save and check the file has no `github`, provider or `apiKey`; set a different
  TypeSafe key on the host, Load: the key stays. Test also covers `stripAccountSettings` and
  `mergePluginValues`.

## claude-tts-whole-text: Claude speaks a whole reply as one stream, no pause between sentences

- **Added:** 2026-11-13
- **Commit:** (not committed yet)
- **Why:** `tts-manager` split every reply into segments of up to 260 characters, synthesized each
  with its own `synthesizeSpeech` call (a new WebSocket per segment for Claude, about 600 ms to
  open), sent one `audio_output` per segment and waited for the client to confirm it before the
  next. Every segment boundary was a separate clip with its own silence plus a round trip, heard
  as a pause between sentences. The split exists for the local engine and stays for it.
- **What:** `TextToSpeechProvider.streamsWholeText` (optional). `ClaudeTTS` sets it. When set,
  `TTSManager` makes one segment with the whole normalized text (one synthesis call, no prefetch)
  and emits audio progressively in one group (`groupId` = audioId, ids `audioId:N`): the first
  chunk about 0.5 s, then about 2 s each, each cut at the quietest 10 ms window of the last 0.5 s
  before the target, on a 2-byte boundary. Low-water rule: Claude audio arrives in bursts with stalls, so `PcmChunker.push(data, nowMs)`
  also estimates the audio still queued in the app (`emitted seconds - time since the first
emit`) and, below 1 s, releases everything buffered except a 10 ms holdback (cut at the quietest
  window of the last 0.25 s), instead of waiting for 2 s. It only releases when at least 0.25 s
  (`MIN_LOW_WATER_SECONDS`) is buffered beyond the holdback; smaller remainders wait for more audio
  or for `flush()`, because tens-of-ms chunks crackled. The last emitted chunk carries `isLastChunk: true`
  and is never empty; `streamEnded` is set after it is emitted. The sample rate comes from the
  `pcm;rate=N` format (default 24000). Other providers take the old path unchanged. No app or
  protocol change: the app already plays multi-chunk groups by `chunkIndex` and acks each id.
  Gapless web/Electron playback: `audio-engine.web.ts` used to start each chunk with
  `source.start()` and wait for `ended` before the queue started the next, so every chunk boundary
  was a gap of several ms plus a waveform cut (crackle). Now each source is scheduled at
  `max(currentTime, nextStartAt)` (`audio/pcm-schedule.ts`), the play promise resolves 0.15 s before
  the scheduled end so the next chunk is queued back to back, live sources sit in a Set, and
  `stop()`/abort/`destroy()` stop all of them and reset `nextStartAt`; `isPlaying()` stays true
  while a scheduled source is audible. Side effect: a chunk is acked up to 0.15 s before it ends.
  The native engine is unchanged.
- **Core files touched:** `packages/server/src/server/speech/speech-provider.ts`,
  `speech/providers/claude/tts.ts`, `agent/tts-manager.ts`; new `agent/pcm-chunker.ts` and
  `agent/pcm-chunker.test.ts`; tests added to `agent/tts-manager.test.ts`;
  `packages/app/src/audio/audio-engine.web.ts`; new `audio/pcm-schedule.ts` and its test.
- **Re-apply:** `rg "CUSTOM\(claude-tts-whole-text\)"`. Add the optional flag, set it in
  `ClaudeTTS`, and in `generateAndWaitForPlayback` use one segment plus the `progressive` branch
  of `emitPreparedSegment` (PcmChunker push per stream chunk, flush as the last chunk). In
  `audio-engine.web.ts` keep the `nextStartAt` scheduling, the live-source Set and `stopAllSources`.
- **Verify:** `cd packages/server && npx vitest run src/server/agent/tts-manager.test.ts src/server/agent/pcm-chunker.test.ts src/server/speech/providers/claude/tts.test.ts --bail=1`
  and `cd packages/app && npx vitest run src/audio/pcm-schedule.test.ts --bail=1`.
  Needs a daemon restart and an app rebuild. In voice mode with the Claude voice, a multi-sentence
  answer plays without gaps between sentences and without crackle.

## delegation-implementer-agent: a lean `paseo-implementer` agent for delegated work

- **Added:** 2026-11-14
- **Commit:** (not committed yet)
- **Why:** The delegation rule sent Opus to a `general-purpose` subagent, which starts with about
  31k tokens of context (every tool incl. all MCP tools, the whole skill listing, all CLAUDE.md
  files). The lean definition starts at about 4.6k.
- **What:** The rule now names `subagent_type "paseo-implementer"`. In `agent.session_open`, every
  Claude session (delegation on or off, subagent or not, since a resumed session keeps the rule in
  its system prompt) gets `PASEO_CLAUDE_AGENTS`, a JSON map with that definition (tools Bash, Read,
  Edit, Write, Glob, Grep; model and effort from the settings; `omitClaudeMd` unless Subagent
  context is `full`; in `project` mode the prompt tells it to read the repo's CLAUDE.md and
  AGENTS.md). The Claude provider merges it into the SDK `agents` option (env wins on a name
  clash). Nothing is written to `~/.claude/agents`. The same map holds `paseo-search` (tools Bash,
  Read, Glob, Grep; `omitClaudeMd`; model from the Search setting, haiku when it is off, since a
  resumed session may still carry the "Search:" line). The rule's Search line now names it instead
  of `Explore`, which still loads the full skill listing and every tool (~20k tokens vs ~4-5k).
- **Core files touched:** `packages/server/src/server/agent/providers/claude/agent.ts` (`agents:`
  line and `mergeEnvAgents`); new `claude-agents-env.ts` and its test next to it.
- **Re-apply:** `rg "CUSTOM\(delegation-implementer-agent\)"`. Parse the env var and merge it with
  `this.defaults?.agents` where the SDK options are built.
- **Verify:** `npx vitest run custom/plugins/delegation/server/implementer-agent.test.ts
custom/plugins/delegation/shared/policy.test.ts --bail=1` and `cd packages/server && npx vitest
run src/server/agent/providers/claude/claude-agents-env.test.ts --bail=1`. Needs a daemon
  restart. A new Opus session with delegation on delegates to `paseo-implementer`; with Search
  on, broad searches go to `paseo-search`.

## delegation-subagent-cache-ttl: prompt-cache TTL setting for subagents

- **Added:** 2026-11-14
- **Commit:** (not committed yet)
- **Why:** Claude Code's subagents write 1-hour cache entries on a subscription, which cost more
  than 5-minute ones; most subagent runs finish well inside 5 minutes.
- **What:** New delegation setting `subagentCacheTtl` (`5m` default, `1h`), shown as "Subagent cache"
  in the sheet's Subagents tab. In `agent.session_open`, every Claude session gets
  `CLAUDE_CODE_SUBAGENT_PROMPT_CACHE_TTL` (its own Agent-tool subagents); a Claude session that is a
  Paseo subagent also gets `CLAUDE_CODE_PROMPT_CACHE_TTL` (its main conversation). Other providers
  get nothing. Applies delegation on or off.
- **Core files touched:** `packages/protocol/src/delegation.ts` (additive, defaulted field). The rest
  is in `custom/plugins/delegation` (`server/session-open-env.ts`) and `packages/app/src/delegation`.
- **Re-apply:** `rg "subagentCacheTtl"`.
- **Verify:** `npx vitest run custom/plugins/delegation --bail=1` and `cd packages/app && npx vitest
run src/delegation/form-model.test.ts --bail=1`. Needs a daemon restart. Then run a subagent and
  check its transcript: assistant `usage.cache_creation.ephemeral_5m_input_tokens` > 0 and
  `ephemeral_1h_input_tokens` == 0.

## voice-turn-silence: how long a silence ends a voice-mode turn

- **Added:** 2026-11-14
- **Commit:** (not committed yet)
- **Why:** The local Silero VAD ended a voice turn after a hardcoded 1000 ms of silence. Slow
  speakers got cut off mid-thought; fast ones waited for nothing.
- **What:** Settings > Voice and dictation > Voice mode > Listening > "Pause before sending"
  (0.5, 0.8, 1, 1.5, 2, 3, 5 s; the current value is added when it is not a preset). Persists in
  `features.voiceMode.turnDetection.silenceMs`; env `PASEO_VOICE_TURN_SILENCE_MS` wins and locks the
  row; default 1000 ms. The daemon resolves it each time voice mode starts listening, so a change
  applies then, with no restart. The row is hidden when the daemon reports no value (old daemon).
  The OpenAI provider reuses the local detector, so it needs no code. Only en and pt-BR are
  translated.
- **Core files touched:** protocol `speech-settings.ts` (optional `voiceTurnSilenceMs`). Server:
  `persisted-config.ts`, `bootstrap.ts`, `daemon-config-store.ts`, `speech/speech-config-resolver.ts`,
  `speech/speech-runtime.ts`, `speech/speech-settings-service.ts` (env lock),
  `speech/turn-detection-provider.ts` (`silenceMs` on `createSession`), `websocket-server.ts`,
  `session.ts`, `session/voice/voice-session.ts`, `session/voice/voice-turn-controller.ts`,
  `speech/providers/local/worker-{protocol,client,process}.ts`,
  `speech/providers/local/sherpa/silero-vad-provider.ts`; new `speech/voice-turn-silence.ts`. App:
  `voice-settings-page.tsx` (one line), `i18n/resources/custom-voice-settings.ts`; new
  `screens/settings/voice/voice-turn-silence-*.ts(x)`.
- **Re-apply:** `rg "CUSTOM\(voice-turn-silence\)"`. Keep `speech/voice-turn-silence.ts` as the one
  place for the default and env name. The value rides on `createSession` and the worker's
  `session.create` message into `SherpaSileroVadSessionConfig.silenceMs`.
- **Verify:** `cd packages/server && npx vitest run src/server/speech/voice-turn-silence.test.ts
src/server/speech/providers/local/sherpa/silero-vad-session.test.ts
src/server/daemon-config-store.test.ts --bail=1` and `cd packages/app && npx vitest run
src/screens/settings/voice/voice-turn-silence-model.test.ts --bail=1`. Needs a daemon restart. In
  Settings > host > Voice and dictation > Voice mode, Listening shows "1 s (default)".

## voice-steer-barge-in: talking over a working agent steers it, a continued sentence interrupts

- **Added:** 2026-11-14
- **Commit:** (uncommitted when written)
- **Why:** Every barge-in in voice mode cancelled the agent's run, even when it had been working
  for minutes, while a typed message steers into the running turn. Only a sentence the turn
  detector cut in the middle should replace the run it started.
- **What:** `VoiceSession.confirmBargeIn` decides once per utterance whether it is a follow-up:
  the last utterance went to the agent less than `FOLLOW_UP_WINDOW_MS` (10 s) ago, started the
  turn (the agent was idle, or it was itself a follow-up) and the agent has not called `speak`
  since. A follow-up keeps the old behavior: `handleAbort` interrupts the run and the transcript
  goes with `activeTurnBehavior: "interrupt"`. Anything else only stops the reply audio
  (`handleAbort({ interruptAgent: false })`) and the transcript goes as a steer, which starts a
  new turn when the agent is idle. The continuation of a steer steers too, so it never kills the
  run it was steered into. An empty transcript renews the aborted abort controller so the
  running agent's later `speak` calls still play. The client `abort_request` still interrupts.
  `VoiceSessionHost.sendSpokenInput` takes the behavior; `Session.handleSendAgentMessage` passes
  it to `sendPromptToAgent` and gives spoken input a message id: the manager records an accepted
  steer in the timeline only when it has a client message id, so without one a spoken steer had
  no bubble. With it, the steer shows as a normal bubble with the
  [steer-pending](#steer-pending-a-steered-message-shows-pending-until-claude-takes-it-with-an-x-to-cancel)
  badge.
- **Core files touched:** `packages/server/src/server/session/voice/voice-session.ts`,
  `packages/server/src/server/session.ts` (`sendSpokenInput` host wiring and
  `handleSendAgentMessage` options), the voice-session test.
- **Re-apply:** Add the behavior argument to `sendSpokenInput` and forward it as
  `activeTurnBehavior`. In `voice-session.ts`, track `lastSpokenInput` (set where the transcript
  is sent, `answered` set in the speak handler), compute the follow-up in `confirmBargeIn`, and
  pass `interruptAgent` from it to `handleAbort` in `handleVoiceSpeechStart`.
- **Verify:** `cd packages/server && npx vitest run src/server/session/voice/voice-session.test.ts --bail=1`.
  Needs a daemon restart. In voice mode, give the agent a long task, then talk while it works:
  it keeps working and picks the message up as a steer. Stop mid-sentence, finish it a second
  later: the run restarts with both parts.

## delegation-paseo-runner: the implementer can run as a Paseo subagent

- **Added:** 2026-11-14
- **Commit:** (not committed yet)
- **Why:** The implementer ran only as a Claude Code Agent-tool subagent: lean, but read-only in the
  subagents track and not something you can open or message. A delegated Opus Paseo subagent also
  got the delegation rule itself, because `agent.create` hooks could not tell a subagent apart.
- **What:** New delegation settings `implementerRunner` (`claude` default, `paseo`) and, for the
  Paseo runner, `paseoProvider` (default `claude`), `paseoModel` and `paseoThinkingOptionId` ("" =
  the provider's default model / the model's default thinking). "Runs as" in the sheet's
  Implementer section picks the runner and shows only its controls: Model and Effort (Claude
  aliases, unchanged, they still drive paseo-implementer) for `claude`; Provider, Model and
  Thinking for `paseo`, fed by the host's provider catalog (`useProvidersSnapshot`, the data the
  agent form uses; changing the provider resets model and thinking, changing the model keeps the
  thinking option only if the new model offers it; a catalog that cannot load shows the saved
  values and an inline error). With `paseo` the rule tells the session to use the Paseo
  `create_agent` tool (provider `<paseoProvider>[/<paseoModel>]`, `settings.thinkingOptionId` only
  when set, `notifyOnFinish`) and `send_agent_prompt` for review fixes, and drops the "Subagent
  instructions" line (a Paseo subagent gets that text in its own system prompt). The chat card and
  the composer tooltip say "Paseo subagent" with the provider/model. `agent.create` hooks now
  receive the new agent's `labels` (read-only), and the plugin skips sessions that have
  `paseo.parent-agent-id`: a Paseo subagent never gets the rule or the card. Sheet text updated to
  say what Context, Subagent cache and Additional instructions apply to.
- **Core files touched:** `packages/protocol/src/delegation.ts` (additive, defaulted/optional
  fields), `packages/plugin/src/server/lifecycle.ts` (`labels?` on `agent.create`),
  `packages/server/src/server/agent/agent-manager.ts` (passes `options.labels` to the hook),
  `packages/server/src/server/plugins/lifecycle/index.ts` (schema accepts `labels`, result check
  rejects a change) and its `handlers.test.ts`. The rest is in `custom/plugins/delegation` and
  `packages/app/src/delegation` (`paseo-catalog.ts` builds the select options).
- **Re-apply:** `rg "CUSTOM\(delegation-paseo-runner\)"` and `rg "implementerRunner"`.
- **Verify:** `npx vitest run custom/plugins/delegation --bail=1`, `cd packages/app && npx vitest
run src/delegation/ --bail=1`, `cd packages/server && npx vitest run
src/server/plugins/lifecycle/handlers.test.ts --bail=1`. Needs a daemon restart. Set "Runs as" to
  Paseo subagent, pick a provider (try codex) and model in the sheet, start an Opus session, ask
  for a multi-file change: the session calls `create_agent` with that provider/model, and the new
  subagent's system prompt has no delegation rule. Also `cd packages/app && npx vitest run
  src/delegation/paseo-catalog.test.ts`.

## usage-persist: context usage survives daemon restarts

- **Added:** 2026-11-14
- **Commit:** not committed yet
- **Why:** The composer's "Context window" hover read `ManagedAgent.lastUsage`, which lived only in
  daemon memory. After a restart every agent said "No context data" until its next turn.
- **What:** The agent's last usage (tokens, cost, context window) is written to its JSON record
  (`lastUsage`). A resumed agent starts with the stored usage, and payloads built from a record
  carry it. A snapshot without usage keeps the stored one.
- **Core files touched** (marked `CUSTOM(usage-persist)`):
  - Server `agent/agent-storage.ts`: optional `lastUsage` in the stored schema; `applySnapshot`
    keeps the existing one when the new record has none.
  - `agent/agent-projections.ts`: `toStoredAgentRecord` writes it; `buildStoredAgentPayload` copies it.
  - `agent/agent-manager.ts`: `resumeAgentFromPersistenceInternal` passes `record.lastUsage` to
    `registerSession`.
- **Re-apply:** Add an optional `lastUsage` object (the `AgentUsage` number fields) to the stored
  record, write it in `toStoredAgentRecord`, keep it across `applySnapshot`, copy it in
  `buildStoredAgentPayload`, and seed `registerSession` with it when resuming. No protocol change.
- **Verify:** `(cd packages/server && npx vitest run src/server/agent/agent-storage.test.ts src/server/agent/agent-projections.test.ts --bail=1)`
  (in the update script). Needs a daemon restart; after `kill-paseos-and-daemons.sh` the Context
  window hover still shows usage before the agent runs again.

## jev-upgrade-effort: Jev raises the effort mid-session when a follow-up is hard

- **Added:** 2026-11-14
- **Commit:** not committed yet
- **Why:** A session starts on Opus low (Effort focused) and a later message may be a hard one. On
  5.5 models an effort change keeps the prompt cache, so raising it mid-session costs nothing, and
  the user no longer has to notice and press → himself.
- **What:** New router setting **Upgrade effort mid-session** (both modes, off by default, in the
  router sheet after the mode's settings, with high / xhigh / max toggles; Save needs one when on;
  "Restore this mode's defaults" leaves it alone; `upgradeEffort` in the settings document, old
  documents parse).
  - Before each follow-up the user types to an idle Claude agent (not steer, not while running),
    when the agent's effort is below the highest checked level its model supports
    (`needsUpgradeCheck`), the composer asks the plugin's `upgrade` RPC about that message. The
    plugin runs route.py with `--policy effort_focused`, the effort-focused thresholds, `--home
<family>/<current effort>` and `--no-log`. A `hard` bucket wants at least high (or Jev's own
    effort when above); other buckets only xhigh or max from Jev. The target is the smallest checked
    level at or above that, else the highest checked; only when above the current effort
    (`planEffortUpgrade`). Never lowers, never changes the model.
  - The send waits for Jev (the bubble shows at once; at most the Jev timeout + 4 s), then the app
    sets the effort the way the effort chip does (`client.setAgentThinkingOption` + the saved
    preference). The plugin appends a card (`jev-upgrade`): "Jev subiu o effort: low → high (pedido
    difícil)", and the green chip shows "Effort: high" while the agent stays on it; its menu offers
    "Voltar para low". A session-start card keeps its chip when no upgrade card follows it.
  - Fail-open: any error, a missing plugin or a timeout sends the message as is. Jev's tokens are
    added to the agent's usage labels (`update_agent` merges labels).
- **Files:** `packages/protocol/src/jev-router.ts` (`JevUpgradeEffortSchema`, `upgradeCandidates`,
  `needsUpgradeCheck`, `planEffortUpgrade`, the `upgrade` RPC schemas, card schema, usage labels and
  helpers); `custom/plugins/jev-router/` (`index.server.ts` handler, `shared/settings.ts`
  `upgradeRpc`, `shared/decision.ts` `upgrade` flag and `usage`, `client/upgrade-card.tsx`,
  `index.client.tsx`); `packages/app/src/jev-router/` (`upgrade.ts`, `model.ts` chip and usage
  line, `route-chip.tsx`, `sheet.tsx`, `form-model.ts`); e2e test with a fake route.py.
- **Core files touched** (marked `CUSTOM(jev-router)`): app `composer/actions.ts`
  (`beforeSend` in `dispatchComposerAgentMessage`, awaited after `submission.begin`),
  `composer/index.tsx` (passes `upgradeEffortBeforeSend` when not steering and not running).
- **Re-apply:** Add `beforeSend?: () => Promise<void>` to `dispatchComposerAgentMessage`, awaited
  right after `input.submission.begin(...)`, and pass it from the composer's send. Don't touch the
  queue drain in host-runtime.ts.
- **Verify:** `npx vitest run custom/plugins/jev-router`, `cd packages/app && npx vitest run
src/jev-router`, and the e2e `custom-jev-router-plugin.e2e.test.ts` (all in the update script).
  By hand: turn Upgrade effort on, on an Opus low session send a hard follow-up ("why does the
  build hang only in CI?"): the effort goes to high before the answer, a card and the green chip
  show, the chip's menu goes back to low, and the route icon's tooltip counts Jev's calls.

## Subagent rows say how the child runs

- **Added:** 2026-11-14
- **Commit:** not committed yet
- **Why:** With Delegation's **Runs as** on "Claude subagent" the track still shows
  `paseo-implementer`, the agent type, so you can't tell from a row whether the child is a subagent
  inside the session or a separate Paseo agent.
- **What:** The subagent row subtitle (track, sheet and sidebar rows) starts with the runner, in
  the Delegation sheet's wording: "Claude subagent · paseo-implementer · Sonnet 5.5 · …" for
  provider rows (another provider shows its id, e.g. "codex subagent"), "Paseo subagent" for
  managed child agents. It comes from the row's `kind`, so changing the setting never relabels old
  rows.
- **Core files touched** (marked `CUSTOM(subagent-runner-label)`): app
  `subagents/track-presentation.ts` (`runnerLabel`, used by `buildSubagentRowPresentationData`).
- **Re-apply:** In `buildSubagentRowPresentationData`, build the subtitle as
  `[runnerLabel(row), <upstream subtitle>].filter(Boolean).join(" · ")`.
- **Verify:** `cd packages/app && npx vitest run src/subagents/track-presentation.test.ts
src/task-navigation/provider-subagent-rows.test.ts` (in the update script). By hand: open a
  session with subagents; each row's second line starts with "Claude subagent" or "Paseo subagent".

## agent-embed: one agent's conversation in an iframe, for the Assets Board panel

- **Added:** 2026-11-15
- **Commit:** see `git log --grep "agent-embed"`
- **Why:** Talk to a Paseo agent from the Assets Board's Power-workspace without leaving the wiki:
  a side panel embeds the agent's conversation from the daemon-served web app.
- **What:** `/h/<serverId>/agent/<agentId>?embed=1` renders only the conversation, with no app
  navigation. The daemon sends `frame-ancestors` limited to `features.webUi.embedAllowedOrigins`
  and hands its own page a 60 s single-use ticket at `POST /api/embed/credential`, accepted in the
  WebSocket hello as a local credential. Design, threat table and limits: `docs/custom-agent-embed.md`.
- **Core files touched** (marked `CUSTOM(agent-embed)`):
  - Server: `persisted-config.ts` and `config.ts` (the new option), `web-ui.ts` (frame headers),
    `bootstrap.ts` (mounts the endpoint before the bearer middleware, passes origins and the ticket
    check), `auth.ts` (`consumeEmbedTicket` on `DaemonAuthConfig`), `session-admission-auth.ts`
    and `websocket-server.ts` (ticket admission). New: `embed-allowed-origins.ts`,
    `embed-credential.ts`, `loopback-address.ts` (the loopback check moved out of bootstrap).
  - App: `app/_layout.tsx` (`EmbedContainer` instead of the chrome), `app/h/[serverId]/_layout.tsx`
    (no redirect for an unknown host), `app/h/[serverId]/agent/[agentId].tsx` (renders the embed
    screen instead of navigating), `panels/agent-panel.tsx` (exports `AgentPanelContent`, hides the
    width boost), `runtime/host-runtime.ts` (credential resolver), `utils/navigate-to-agent/index.ts`
    and `stores/navigation-active-workspace-store/index.ts` (link guards), `composer/input/input.tsx`
    (Enter sends), `i18n/resources/*.ts` (`embed.*`). New: `src/embed/`.
- **Re-apply:** Server: add the option, set the frame headers on every web UI response, mount the
  endpoint (loopback, own Origin, `Sec-Fetch-*`, `X-Paseo-Embed`) before daemon auth, and accept a
  consumed ticket in the `localCredential` branch of `resolveSessionAdmission`. App: keep
  `src/embed/`; gate the root chrome, the host route redirect and the agent route navigation on
  `isEmbedMode()`; route both `localCredential` resolvers in host-runtime through
  `resolveLocalCredentialForConnection`, which runs on every connect on every platform, so it reads
  `window.location` with optional chaining (React Native has `window` but no `location`; the
  plain read broke every Android connection until 2026-11-29); guard
  `navigateToAgent`/`navigateToWorkspace`. The embed
  screen must keep calling `prepareAgentTimeline` + `viewedTimelineSync.replaceVisibleAgentIds`
  and provide `SheetPaneHostProvider` + `DiffDocumentWorkspaceCacheProvider`, or the panel spins
  forever or the subagent track throws.
- **Follow-up:** `plugin-embed` (below) extends the same mode to a plugin screen.
- **Verify:** the server and app test lines in the update script. By hand: needs a daemon restart
  and the config in `docs/custom-agent-embed.md`; then load the embed URL in an iframe on
  `http://127.0.0.1:5178` (conversation shows, Enter sends, reply streams) and on another origin
  (blocked by CSP).

## plugin-embed: a plugin screen in an iframe

- **Added:** 2026-11-30
- **Commit:** see `git log --grep "plugin-embed"`
- **Why:** The game pipeline hub (`http://127.0.0.1:5178`) shows the Workboard for one game project
  inside an iframe, the way the Assets Board shows an agent.
- **What:** `/h/<serverId>/plugin/<pluginId>/surface/<screenId>?embed=1&k=v` renders only that
  plugin screen. `EmbedTarget` is now a union (`agent` | `plugin-screen`); the screen's params are
  every query param except `embed`, plus `embed: "1"`. Same credential ticket, host bootstrap and
  `frame-ancestors` as `agent-embed` (the daemon sets the header on every web UI response, SPA
  fallback included). Navigation out: agent deep link, everything else the "open in the Paseo app"
  toast; the same screen opening itself with new params is a `router.replace` in place. Notes in
  `docs/custom-agent-embed.md`.
- **Core files touched** (marked `CUSTOM(plugin-embed)`): `embed/embed-mode.ts` (union, parser),
  `app/h/[serverId]/plugin/[pluginId]/[contributionKind]/[contributionId].tsx` (embed branch),
  `plugins/surface-screen.tsx` (exports `ThemedSurfaceRenderer`, `pluginThemeMapping`),
  `plugins/navigation.ts` (embed navigation), `i18n/resources/*.ts` (`embed.pluginScreenUnavailable`).
  New: `embed/embedded-plugin-screen.tsx`.
- **Re-apply:** keep the union in `parseEmbedLocation`; the plugin route renders
  `EmbeddedPluginScreen` when `getEmbedTarget()?.kind === "plugin-screen"`; `createPluginNavigation`
  returns the embed variant when `isEmbedMode()`.
- **Verify:** `cd packages/app && npx vitest run src/embed --bail=1`. By hand: load the URL above
  in an iframe on an allowed origin; the Workboard shows with no header and `scope`/`tab`/`embed`
  arrive as screen params.

## embed-hidden-controls: the embedded agent composer hides Plan, Fast, Ctrl+M and Jev

- **Added:** 2026-11-20
- **Updated:** 2026-11-20: Dictation and Voice mode stay on in the embed, and every provider's
  speed control (the zap icon) is hidden there.
- **Commit:** see `git log --grep "embed-hidden-controls"`
- **Why:** The Assets Board panel is narrow; the plan and speed controls only add clutter there.
  Dictation and Voice mode are the ones the panel needs, and the iframe already allows the
  microphone. Provider speed controls do not share a chat-option key: Claude and OMP use
  `fast_mode`, Codex `service_tier` and Cursor `fast`, and only `fast_mode` had its own key, so
  Codex's Speed (a zap) still showed.
- **What:** In embed mode (`?embed=1`) `useAppSettings` forces the Chat Options
  `feature:plan_mode`, `feature:fast_mode`, `model-shortcut` and `jev` off, and the composer's
  agent controls drop any feature whose icon is `zap`. Dictation and Voice mode keep their saved
  state (on by default). The saved settings and the normal app are unchanged.
- **Core files touched:** `packages/app/src/embed/embed-chat-options.ts` (new),
  `packages/app/src/hooks/use-settings/index.ts`, `packages/app/src/composer/agent-controls/index.tsx`
  and `packages/app/src/composer/voice-controls.ts` (new; the gates are shared with
  `composer/index.tsx` and `composer/input/input.tsx`), all marked `CUSTOM(agent-embed)`.
- **Re-apply:** after `useAppSettings` normalizes the settings, when `isEmbedMode()`, replace
  `settings.chatOptions` with a cached copy that sets those keys to `false` and leaves `dictation`
  and `voice` alone. In the agent controls, filter out features with `icon === "zap"` in embed mode.
- **Verify:** `cd packages/app && npx vitest run src/embed src/composer/voice-controls.test.ts
--bail=1` (in the update script). Needs the app build and install; the daemon serves the web UI
  and needs no restart. Reload the Assets Board agent panel: the composer has no plan, speed, Ctrl+M
  or Jev control, and the Dictation mic and Voice mode buttons are there and work; the Paseo app
  still has everything.

## tool-cancel: X on a running tool stops the agent's run

- **Added:** 2026-11-15 (based on upstream 0.14.0)
- **Commit:** pending (uncommitted when this entry was written; subject `custom: X on a running tool cancels the run`)
- **Why:** A tool that hangs (a dev daemon start, a long shell) had no way to stop it from the chat;
  the only stop was the composer's interrupt for the whole turn.
- **What:** While a tool row is running (`executing`/`running`), an X sits beside its label. Click it,
  confirm "Are you sure?", and the app calls `client.cancelAgent(agentId)`, the same per-agent
  interrupt as the composer stop. Providers cancel per agent run, not per tool, so this stops the
  whole current run and the confirmation says so. Native and compact layouts show the X always;
  desktop shows it on hover. Completed tools have no X.
- **Core files touched:** `packages/app/src/components/message.tsx` (`ExpandableBadge`,
  `ExpandableBadgeCancelButton`, `shouldShowToolCancelButton`, `ToolCall` `onCancel` prop and memo
  comparators), `packages/app/src/agent-stream/view.tsx` (`cancelToolCall` in `AgentStreamView`,
  passed to the two `ToolCallSlot`s in `renderSingleToolCallItem`), and the locale files, which
  import `custom-tool-cancel.ts`. Strings live in `packages/app/src/i18n/resources/custom-tool-cancel.ts`.
- **Re-apply:** Add an optional `onCancel` to `ToolCall` and `ExpandableBadge`. Render a small X
  Pressable in the label row when `onCancel` is set, `isLoading` is true, and the row is hovered,
  native, or compact. Its press calls `event.stopPropagation()` so the header does not toggle. In
  `AgentStreamView`, define a callback that runs `confirmDialog` (destructive) and then
  `client.cancelAgent(agentId)`, and pass it as `onCancel` from `renderSingleToolCallItem`. Add
  `toolCancel` to each locale with `toolCancel: TOOL_CANCEL_EN` (or `_PT_BR` for pt-BR).
- **Verify:** Start a tool that runs for a while (for example `sleep 60` through the shell). Hover
  its row on desktop and check the X. Click it, press Cancel in the dialog (the run keeps going),
  then click again and confirm "Stop run". The run should stop and the tool row should show as
  canceled. On a completed tool there should be no X.

## settings-filter, settings-last-page, project-path: Settings sidebar filter, reopen the last page, project paths

- **Added:** 2026-11-16 (based on upstream 0.14.0)
- **Commit:** `custom: Settings sidebar filter, reopen the last Settings page, project paths`
- **Why:** The Settings sidebar has ~35 pages and the setting you want is often inside one whose
  name doesn't say so. Leaving Settings with Back and coming back always landed on General. The
  Projects list showed only names, so two checkouts of the same repo looked identical.
- **What:**
  - **settings-filter:** a "Filter settings" field above the sidebar list. Every word of the query
    has to match the page name (fuzzy: subsequence and typos), a word start of the group name
    (App, Bruno's Customizations, Host), or a setting inside the page (substring or typo, no
    subsequence, to keep noise down). A page found through its content shows the matched setting
    under its name. Enter opens the first match. The query lives in the settings presentation
    store, because each sidebar click remounts the screen; it clears when you leave Settings.
    The content terms come from `settings-search-index.ts`: i18n keys or key prefixes per page,
    resolved in the current language, plus English literals for Bruno's pages.
  - **settings-last-page:** the presentation model remembers the last Settings path (in memory,
    not across restarts) and keeps the sidebar scroll offset after you leave. On desktop,
    `/settings` redirects there instead of General. The compact root list is unchanged.
  - **project-path:** each row of Settings > Host > Projects shows `shortenPath(repoRoot)` under
    the name.
- **Core files touched:** `packages/app/src/screens/settings-screen.tsx` (`SidebarItemText`,
  `subtitle` prop on both sidebar buttons, the filter field and `filteredBody` in
  `SettingsSidebar`, styles `labelColumn`/`subtitle`/`filterBox`/`noMatches`),
  `packages/app/src/navigation/settings-presentation/{model.ts,index.ts}` (`filterQuery`,
  `lastPathname`, no offset reset on leave), `packages/app/src/app/settings/index.tsx` (redirect),
  `packages/app/src/screens/projects-screen.tsx` (`ProjectRow`). New files:
  `packages/app/src/screens/settings/{settings-search.ts,settings-search-index.ts,use-settings-filter-groups.ts}`.
- **Re-apply:** Add `filterQuery` to the settings presentation store and clear it in the
  leaving-Settings branch of `enterRoute`; record `lastPathname` for every settings path except
  `/settings` and stop resetting `sidebarOffset` there. In `SettingsSidebar`, build the groups with
  `useSettingsFilterGroups`, run `filterSettingsSidebar`, render the `SearchField` above the
  `ScrollView` (desktop) or at the top of the list (compact), and render the filtered groups while
  the query is non-empty. Point the desktop redirect in `app/settings/index.tsx` at
  `getLastSettingsPathname() ?? general`. When a settings page gains a setting, add its key or
  English label to `settings-search-index.ts`.
- **Verify:** `cd packages/app && npx vitest run src/screens/settings/settings-search.test.ts
src/navigation/settings-presentation/model.test.ts`. In the app: type "font" in the sidebar
  filter and see Appearance with the matched setting under it; "ntfc" finds Notifications; open
  Host > Projects, click Back, reopen Settings and land on Projects; each project row shows its
  path.

## idle-cleanup-period: configurable idle agent release time

- **Added:** 2026-11-17
- **Commit:** `640bae931`
- **Why:** The daemon released idle agent runtimes after a hard-coded hour. Memory-tight hosts want
  shorter, long-running work wants longer.
- **What:** Host setting `agents.idleRuntimeCleanupMinutes` (integer 5 to 1440, absent means 60),
  persisted in `config.json` and applied live: the next sweep uses the new value and idle clocks
  are not reset. Edited in Settings > Bruno's Customizations > Agents (presets 15 min, 30 min, 1 h,
  2 h, 4 h, 8 h, 24 h, plus a stored custom value). The on/off switch stays in Host > Agents. The
  daemon clamps a patched value to 5..1440. Gated by the `idleRuntimeCleanupPeriodSetting`
  server_info feature, so an old daemon shows "Update this host".
- **Core files touched:** `packages/server/src/server/agent/idle-runtime-cleanup/index.ts`
  (`idlePeriodMs`, `setIdlePeriodMs`), `persisted-config.ts`, `config.ts`, `daemon-config-store.ts`
  (field, patch merge, persisted path map, `clampIdleCleanupMinutes`), `bootstrap.ts`
  (`connectIdleRuntimeCleanupConfig`, `idleRuntimeCleanupPeriodMs`), `websocket-server.ts` (feature
  flag), `packages/protocol/src/messages.ts` (config, patch and feature schemas),
  `packages/app/src/screens/settings-screen.tsx`, `utils/host-routes.ts` and
  `screens/settings/settings-search-index.ts` (the `customizations-agents` page). New file:
  `packages/app/src/screens/settings/bruno-customizations/agents-page.tsx`. Tests in
  `idle-runtime-cleanup.test.ts` and `daemon-config-store.test.ts`. Docs: `docs/agent-lifecycle.md`.
- **Re-apply:** Replace the `IDLE_PERIOD_MS` constant in the cleanup module with a mutable value
  read at each sweep. Mirror every place `idleRuntimeCleanup` flows (persisted schema, resolved
  config, store field/patch/path map, bootstrap initial config) for `idleRuntimeCleanupMinutes`, and
  subscribe with `store.onFieldChange("idleRuntimeCleanupMinutes", ...)` to call `setIdlePeriodMs`.
  Add the field and the feature flag to the protocol schemas, then regenerate validators
  (`build:client`). Grep `CUSTOM(idle-cleanup-period)`.
- **Verify:** `cd packages/server && npx vitest run
src/server/agent/idle-runtime-cleanup/idle-runtime-cleanup.test.ts
src/server/daemon-config-store.test.ts`. In the app it needs a daemon restart (new protocol field
  and feature flag): then pick 15 min in Bruno's Customizations > Agents, and see it persist in
  `config.json` under `agents.idleRuntimeCleanupMinutes`.

## subagent-no-review: a finished subagent never shows "Ready to review"

- **Added:** 2026-11-17
- **Commit:** `7ae1118a1`
- **Why:** A subagent's result is its orchestrator's to review. Showing "Ready to review" for it
  cluttered the Tasks sidebar and lifted its whole crew to review.
- **What:** `taskState()` returns `idle` instead of `review` for a finished agent that has a
  `parentAgentId`. Its attention flag stays set, so the orchestrator still gets notified.
- **Core files touched:** `packages/app/src/task-navigation/model.ts` (`taskState`),
  `model.test.ts` ("shows a finished subagent as idle...").
- **Re-apply:** In `taskState()`, where `requiresAttention && attentionReason === "finished"`
  returns `review`, return `idle` when `agent.parentAgentId` is set.
- **Verify:** `cd packages/app && npx vitest run src/task-navigation/model.test.ts`. In the app, a
  finished subagent shows as idle in Tasks.

## desk-archive-close: a Desk tab closes when its agent is archived

- **Added:** 2026-11-17
- **Commit:** `2b55b9aa0`
- **Why:** In Tasks mode, an agent that archives itself (the `archive_agent` MCP tool) left its tab
  open on a dead agent. Normal layout already closes it through `reconcileWorkspaceTabs`.
- **What:** While the app watches, a Desk tab closes when its agent goes from unarchived to
  archived. Agents already archived when first seen keep their tab, so opening archived sessions
  from History still works.
- **Files:** `packages/app/src/task-navigation/desk-archive-close.ts` (+ `.test.ts`).
- **Core files touched:** none outside `task-navigation/`: `desks-store.ts` (`closeAgentTabs`),
  `desk-screen.tsx` (`DeskArchivedAgentTabs`, rescans only when an agents map is replaced),
  a case in `store.test.ts`.
- **Re-apply:** Render `DeskArchivedAgentTabs` in the Desk screen. It compares each agents map
  against the previous one, collects agents that turned archived, and calls `closeAgentTabs`.
- **Verify:** `cd packages/app && npx vitest run src/task-navigation/desk-archive-close.test.ts
src/task-navigation/store.test.ts`. In the app, have an agent call `archive_agent` on itself in
  Tasks mode and see its Desk tab close.

## idle-closed-tab: a shorter idle release time for agents with no open tab

- **Added:** 2026-11-17
- **Commit:** `5439d97bf`
- **Why:** An agent nobody has open (common in Tasks mode, where finished agents stay around)
  doesn't need to keep a provider process for an hour. An agent with a tab open does.
- **What:** The idle release uses two periods. With a tab open in any client:
  `agents.idleRuntimeCleanupMinutes` (default 60). With none:
  `agents.idleRuntimeCleanupClosedTabMinutes` (5 to 1440, default 15, clamped by the config store).
  All existing vetoes apply to both. Clients report tabs with the label
  `paseo.idle-open-tab.<client-id>` (`true`/`false`), separate from `paseo.open-agent-tab.*`
  because that one drives the subagent archive cascade. The app reports only the tabs of the
  active mode (Desks in Tasks mode, workspace layouts otherwise), writes only labels that differ
  (missing means closed), and waits for the stores to hydrate. A label write on a released agent edits the stored record without resuming it. Unlike other
  label writes it does not bump `updatedAt` (`isIdleTabLabelOnlyPatch` in `agent-manager.ts`), so tab
  clicks neither restart the idle clock nor reorder the Tasks sidebar, which sorts by it. A client that disappears leaves its labels `true`, so its agents keep the longer period.
  A client that never reports (an old app) leaves every agent on the shorter period.
  Edited in Settings > Bruno's Customizations > Agents. Gated by the
  `idleRuntimeCleanupClosedTabSetting` server_info feature.
- **Core files touched:** `packages/protocol/src/agent-labels.ts` (`getIdleOpenTabLabel`,
  `hasIdleOpenTab`), `packages/protocol/src/messages.ts` (config, patch, feature),
  `packages/server/src/server/agent/idle-runtime-cleanup/index.ts` (`hasOpenTab`,
  `closedTabPeriodMs`, `setClosedTabPeriodMs`), `agent/agent-manager.ts`
  (`getRuntimeCleanupCandidates`, `isIdleTabLabelOnlyPatch`, `writeLabels`, `writeStoredMetadata`), `persisted-config.ts`, `config.ts`, `daemon-config-store.ts`,
  `bootstrap.ts`, `websocket-server.ts`, `packages/app/src/app/_layout.tsx` (mounts the reporter
  in `AppShell`), `screens/settings/bruno-customizations/agents-page.tsx`,
  `docs/agent-lifecycle.md`. New files in `packages/app/src/task-navigation/`:
  `idle-open-tab-labels.ts` (+ test), `use-idle-open-tab-labels.ts`.
- **Re-apply:** Add `hasOpenTab()` to `RuntimeCleanupCandidate`, implemented from the live labels
  in `getRuntimeCleanupCandidates`, and pick the period per runtime in the sweep. Mirror the
  `idleRuntimeCleanupMinutes` plumbing for the new field. Mount `useIdleOpenTabLabels()` once in
  `AppShell`. Grep `CUSTOM(idle-closed-tab)`.
- **Verify:** `cd packages/server && npx vitest run
src/server/agent/idle-runtime-cleanup/idle-runtime-cleanup.test.ts
src/server/daemon-config-store.test.ts` and `cd packages/app && npx vitest run
src/task-navigation/idle-open-tab-labels.test.ts`. In the app it needs a daemon restart (new
  protocol fields and feature flag): then close an agent's tab in Tasks mode, set the no-open-tab
  period to 5 min, and see the agent released after 5 minutes while one with a tab stays.

## resume-not-activity: resume events no longer bump an idle agent's activity time

- **Added:** 2026-11-17
- **Commit:** 75d62b83a
- **Why:** Idle agents untouched for weeks jumped to the top of the Tasks sidebar with "now". On
  every (re)connect the app sends `agent.provider_subagents.list.request` per visible row, the
  daemon resumes the agent to answer it, and Codex sends `thread/started` on resume.
  `handleStreamEvent` treated it as live activity and bumped `updatedAt` (persisted as
  `lastActivityAt`, and it restarts the idle-runtime-cleanup clock).
- **What:** `thread_started` and `usage_updated` stream events no longer call `touchUpdatedAt`.
  The rest of the block (coalescer) is unchanged. The listing handler still resumes the agent:
  resume replays provider history into the in-memory subagent registry, so listing without
  loading would drop finished subagents. Only the false activity signal is removed.
- **Core files touched:** `packages/server/src/server/agent/agent-manager.ts`
  (`handleStreamEvent`), test in `agent-manager.test.ts`.
- **Re-apply:** In `handleStreamEvent`, guard the `touchUpdatedAt(agent)` call under
  `!options?.fromHistory` with `event.type !== "thread_started" && event.type !== "usage_updated"`.
  Grep `CUSTOM(resume-not-activity)`.
- **Verify:** `cd packages/server && npx vitest run src/server/agent/agent-manager.test.ts -t
"do not bump updatedAt"`. Needs a daemon restart: after `kill-paseos-and-daemons.sh`, idle Codex
  agents keep their old time in the Tasks sidebar. The daemon log still shows "Agent resumed from
  persistence" for them at connect, as [history loads](#reads-start-no-process-reading-an-idle-agent-leaves-no-provider-process-running).

## search-expand-archived: "Expand search into archived" in the Search palette

- **Added:** 2026-11-17
- **Commit:** `eec81a5c1`
- **Why:** Ctrl+K searches only the active agent directory, so an archived agent could never be
  found from Search; you had to go to History.
- **What:** With a query typed and the agent list loaded, the Agents section ends with an
  "Expand search into archived" row (arrow keys + Enter like any row; the palette stays open).
  Pressing it fetches archived sessions through `useAgentHistory` with the same query and lists
  them after the active matches, with an "Archived" badge. Opening one opens its agent view (with
  Unarchive). Nothing archived is fetched before the press; the expansion resets when the query
  is cleared or the palette closes. The visibility and reset rules are pure functions in
  `command-center/expand-archived.ts`.
- **Core files touched:** `packages/app/src/command-center/command-center.tsx`
  (`useBuiltInSections`, `useCommandCenterState`, `ExpandArchivedContent`, `AgentResultContent`
  badge), `command-center/results.ts` (`expand-archived` result kind), the nine locale files in
  `i18n/resources/` (`shell.commandCenter.expandArchived`). New files:
  `command-center/expand-archived.ts` (+ test), `i18n/resources/custom-search-expand-archived.ts`.
- **Re-apply:** Add the `expand-archived` result kind, append it to the `agents` section in
  `useBuiltInSections` when `shouldOfferArchivedExpansion`, keep the palette open on select, and
  merge `selectArchivedAgents(useAgentHistory({enabled, search}).agents, ...)` into that section.
  Grep `CUSTOM(search-expand-archived)`.
- **Verify:** `cd packages/app && npx vitest run src/command-center/expand-archived.test.ts`.
  In the app (client-only): Ctrl+K, type part of an archived agent's title, press the row, see it
  listed with an Archived badge; clear the query and retype: the row is back.

## history-archived-tab: History splits into Active and Archived sub-tabs

- **Added:** 2026-11-17
- **Commit:** `eec81a5c1`
- **Why:** The History panel loaded archived and unarchived agents together, which is the bulk of
  the list and costs a large fetch on every open.
- **What:** A segmented control (Active / Archived) at the top of the History panel. Active
  (default) sends `filter.includeArchived: false`, so archived agents are never fetched. Archived
  is fetched only once selected, with `filter.includeArchived: true` plus the new request field
  `archivedOnly`, which the server applies before the cursor and page limit (pages are never
  sparse). The search box is shared: the same query runs over whichever view is selected. The
  selected view lives in module memory (per app session, default Active). A host without
  `features.historyArchivedOnly` shows "Update this host to browse archived sessions." on the
  Archived tab.
- **Core files touched:** `packages/protocol/src/messages.ts` (`archivedOnly` on
  `FetchAgentHistoryRequestMessageSchema`, `historyArchivedOnly` feature),
  `packages/server/src/server/session.ts` (`listFetchAgentsEntries`),
  `packages/server/src/server/websocket-server.ts` (feature flag),
  `packages/client/src/daemon-client.ts` (`fetchAgentHistory` forwards it),
  `packages/app/src/hooks/use-agent-history.ts` (`view`, `historyViewRequestParams`,
  `isArchivedSupported`), `packages/app/src/screens/sessions-screen.tsx` (control).
  Tests: `use-agent-history.test.ts`, `session.workspaces.test.ts`.
- **Re-apply:** Add `archivedOnly` and the feature flag to the protocol; in
  `listFetchAgentsEntries` treat it as `includeArchived` and filter `agents` by `archivedAt`
  before the cursor. Pass a `view` through `useAgentHistory` into the request and query key, and
  render a `SegmentedControl` in `SessionsScreenContent`. Grep `CUSTOM(history-archived-tab)`.
- **Verify:** `cd packages/app && npx vitest run src/hooks/use-agent-history.test.ts` and
  `cd packages/server && npx vitest run src/server/session.workspaces.test.ts -t
"fetch_agent_history_request"`. Needs a daemon restart (new protocol field and feature flag): then
  History opens on Active with no archived rows, and Archived lists only archived sessions.

## auto-archive-closed: archive sessions that stay closed for days

- **Added:** 2026-11-17
- **Commit:** `eec81a5c1`
- **Why:** Closed sessions (no runtime, released by idle cleanup or never loaded since boot) pile
  up in the active lists. After a couple of days nobody is coming back to them soon.
- **What:** The daemon archives an agent that is unarchived, has no runtime, and whose `updatedAt`
  is older than `agents.autoArchiveClosedDays` (0 off, 1 to 365, default 2 when absent). It is
  skipped while an idle-open-tab label is `true`, and while any unarchived descendant is live, open
  in a tab, or recently active (archive cascades). An eligible parent is archived once and its
  children ride the cascade. The sweep runs 10 min after boot (clients report open tabs first), then hourly, and 5 min after the setting changes (`sweepSoon`), one agent at a time
  through `AgentManager.archiveSnapshot` (stored-only archive: provider hook, cascade and client
  events, but no workspace or worktree change). Each archive is logged with agent id and age.
  Edited in Settings > Bruno's Customizations > Agents ("Auto-archive closed sessions after": Off,
  1, 2, 3, 7, 14, 30 days). Gated by the `autoArchiveClosedSetting` server_info feature. The
  setting applies on the next sweep.
- **Core files touched:** `packages/protocol/src/messages.ts` (config, patch, feature),
  `packages/server/src/server/persisted-config.ts`, `config.ts`, `daemon-config-store.ts`,
  `bootstrap.ts` (creates and closes the sweep), `websocket-server.ts` (feature flag),
  `packages/app/src/screens/settings/bruno-customizations/agents-page.tsx`,
  `docs/agent-lifecycle.md`. New files: `packages/server/src/server/agent/auto-archive-closed/`
  (`index.ts`, `auto-archive-closed.test.ts`).
- **Re-apply:** Mirror the `idleRuntimeCleanupMinutes` plumbing for `autoArchiveClosedDays`, create
  `createAutoArchiveClosed` in bootstrap after the idle cleanup (records from `agentStorage.list()`,
  live from `agentManager.getAgent`, archive with `agentManager.archiveSnapshot`) and close it on
  shutdown. Grep `CUSTOM(auto-archive-closed)`.
- **Verify:** `cd packages/server && npx vitest run
src/server/agent/auto-archive-closed/auto-archive-closed.test.ts
src/server/daemon-config-store.test.ts`. In the app it needs a daemon restart (new protocol field
  and feature flag): then the daemon log shows "Auto-archived closed agent" about 10 minutes after
  boot for sessions closed longer than the setting, and they appear in History > Archived.

## task-row-compact: tighter Tasks rows

- **Added:** 2026-11-17
- **Commit:** `a6261ea81`
- **Why:** The Tasks list spent a line on the project name (the project icon already says it) and
  a whole list row on each "N subagents" toggle.
- **What:** Task rows no longer show the project name (the host label still shows alone on
  multi-host setups; the accessibility label keeps the project). The provider subagents toggle
  (`› 3 subagents` / `⌄ 3 subagents`) is a separate press target inside the task row, on the second
  line; it toggles and never opens the task. The separate toggle list row is gone; the expanded
  subagent rows still follow the task row. A task without subagents is one title line. No
  "Ready to review" text line either: the green dot already says it ("Failed" and "Needs you"
  keep their line).
- **Core files touched:** `packages/app/src/task-navigation/sidebar.tsx` (`TaskRow` body,
  `InlineSubagentsToggle`, `renderRow`), `provider-subagent-rows.ts` (no toggle row kind, new
  `providerSubagentsToggleLabel`), `provider-subagent-rows.test.ts`.
- **Re-apply:** Grep `CUSTOM(task-row-compact)`. Make `TaskStateLabel` return null for `review`.
  Drop the project-name `Text` from `TaskRow`'s body,
  render `InlineSubagentsToggle` there from `subagentsLabel` / `subagentsExpanded` props
  (`providerSubagentsToggleLabel(providerSubagents.get(key))`), and keep
  `buildProviderSubagentRows` emitting only the `provider-subagent` rows when expanded.
- **Verify:** `cd packages/app && npx vitest run src/task-navigation/provider-subagent-rows.test.ts`.
  In the app: Tasks rows have no project line nor "Ready to review" line; clicking "N subagents"
  expands without opening the task.

## task-count-roots: Tasks filter counts leave out subagents

- **Added:** 2026-11-17
- **Commit:** `0c4e4df02`
- **Why:** the All/Idle/... numbers counted every Paseo subagent as its own task, so a few crews
  with many delegated tasks inflated them.
- **What:** the counts use the top-level tasks only, each counted under its crew's state
  (`crewState`: a crew with a child needing you counts under Needs you). Provider subagents were
  never counted. The Archived count is unchanged.
- **Core files touched:** none (`packages/app/src/task-navigation/sidebar.tsx`, the `counts` memo).
- **Re-apply:** in the Tasks sidebar's `counts` memo, count `scopedRoots` (skip context-only roots
  without children) with `matchesTaskFilter(node.crewState, key)` instead of flattening the tree.
- **Verify:** with a crew of several subagents, All grows by one for the crew, not one per member.

## archive-promptless: archive a closed agent that never got a user message

- **Added:** 2026-11-17
- **Commit:** `8d532929f`
- **Why:** Some creation paths leave an agent nobody ever prompted: voice start, a `!` or `/sh`
  command in a draft, an empty new-workspace submit, a failed first send. Those paths are
  deliberate customizations (voice-new-agent, draft-composer-ready). Archiving such an agent once
  it is closed keeps a `!` command's output, which deleting it would lose, and doesn't leave
  empty sessions in the lists for days.
- **What:** In auto-archive-closed, an agent with no stored `lastUserMessageAt` and no provider session (`persistence` / `runtimeInfo.sessionId`; agents started by another agent have a session but no `lastUserMessageAt`) counts as
  quiet as soon as it has no runtime and no open tab, with no N-day wait. The descendant rule is
  unchanged, and Off (`autoArchiveClosedDays: 0`) disables this too. Idle cleanup calls a new
  `onCollected` option after a sweep that released a runtime, and bootstrap wires it to
  `autoArchiveClosed.sweepSoon()`, so a promptless agent whose tab is closed is archived a few
  minutes after it is released (about 15 minutes after going idle).
- **Session-less runtimes:** upstream's idle cleanup never released a runtime with no provider
  session (nothing to resume), so a never-prompted agent restored live at boot never closed and
  never reached the archive rule. `keepsSessionlessRuntime` in `idle-runtime-cleanup/index.ts` and
  the matching check in AgentManager's `closeIfEligible` now release it once no tab shows it.
- **Core files touched:** `packages/server/src/server/agent/auto-archive-closed/index.ts`
  (`prompted`), `agent/idle-runtime-cleanup/index.ts` (`onCollected`), `bootstrap.ts` (record
  mapping and the callback), `docs/agent-lifecycle.md`. Tests in `auto-archive-closed.test.ts` and
  `idle-runtime-cleanup.test.ts`.
- **Re-apply:** Add `prompted: boolean` to `AutoArchiveRecord` and use it in `quiet()`; map it from
  `lastUserMessageAt != null || persistence != null || runtimeInfo.sessionId != null` in bootstrap; add `onCollected` to the idle cleanup options and call
  it when a sweep collected something. Grep `CUSTOM(archive-promptless)`.
- **Verify:** `cd packages/server && npx vitest run
src/server/agent/auto-archive-closed/auto-archive-closed.test.ts
src/server/agent/idle-runtime-cleanup/idle-runtime-cleanup.test.ts`. Needs a daemon restart. Then
  start a voice session or run `!ls` in a draft, close its tab, and see it in History > Archived
  after idle cleanup releases it.

## projects-assistant: a delivery manager for Power Workboard tasks, in Tasks mode

- **Added:** 2026-11-17 (upstream 0.11.x line of `custom`). Modeled on ideas from
  [deepseek-ai/dsh-superagent](https://github.com/deepseek-ai/dsh-superagent-prototype): a
  structured report instead of reading prose, an observe mode, delivery owned by the assistant and
  not by the task's agent, the user's attention spent only where action is needed.
- **Commit:** `custom: Projects Assistant for Power Workboard tasks (delivery, dashboard, conversations)`
- **Why:** When an orchestrator's agent finishes a task, the next step (check, commit, merge, PR
  text, telling the user) was manual for every task. We want it decided per project, with a
  history, and one place to follow the orchestrators' agents.
- **What:**
  - **Report:** with the assistant on, task and continuation prompts tell the agent not to merge,
    push or open PRs and to end with `<report>{json}</report>` (status done / blocked /
    needs_input / failed, summary, files, checks, risks, question). The reviewer's summary is the
    reply without that block. No valid report means "Needs you". A turn is over only when the
    agent is idle, not waiting on background work (see
    [board-turn-end](#board-turn-end-a-turn-that-waits-on-a-background-subagent-is-not-the-end)),
    and has stayed idle for 20 s. A task settled as `no-report` whose agent later ends a turn with
    a valid report is delivered as if the report had come on time ("The report arrived late").
    The same section tells the agent that review and delivery run the checks in its worktree: install
    missing dependencies there, never delete `node_modules` or builds as cleanup, and never symlink
    another checkout's `node_modules` (the `node_modules/` ignore rule skips symlinks, and the
    delivery commit stages every untracked file). An agent with no profile prompt deleted its
    symlink and the review could not run the tests.
  - **Delivery per project** (Settings > Bruno's Customizations > Projects Assistant, which also has a **Chat** section for
    the assistant chat's model, thinking and mode, used by new conversations): Assistant reviews
    (default), Merge, Prepare PR, Tell me or Nothing. **Merge is never a default**; it runs only
    in a project where it was chosen. Assistant reviews (`review`): a `done` report goes to
    **Needs you** with reason `review` and wakes the assistant chat, which reviews the diff and
    runs `merge-now` itself in a low-risk project (see the review policy in
    `assistant-review-policy`). Merge merges with no review: optional check command in the
    worktree (a failure goes back to the same agent up to the project's auto-fix count), commit,
    then `checkout_merge` into the base branch with `requireCleanTarget`, one merge per project at
    a time; the task moves to Done. A merge conflict goes back to the task's agent (a prompt to run
    `git merge <base>`, keep both sides, rerun the checks and commit), twice at most; when that
    agent reports `done` the delivery returns to merging, also after a `merge-now` from the
    assistant, without going through the project's action again. A dirty base checkout is waited
    for: the delivery stays in `merging` and retries every 5 minutes, 12 times, then lands in
    Needs you with the dirty paths. Prepare PR: commit and the agent's PR title/body (no PR is
    created; GitHub stays out for now). Every commit the board makes (Merge, Prepare PR and the
    task's Commit/Merge buttons) first reads `git status --porcelain`: a new untracked or added
    path that is or sits in `node_modules`, `.venv`, `venv` or a similar dependency folder (a
    symlink included) stops it. Nothing is committed and the delivery lands in Needs you with
    reason `dependency-files` and the paths (`dependencyRefusal` in `server/assistant/delivery.ts`);
    the buttons show the same text as their error. `commit` sends `addAll`, so a symlinked
    `node_modules` left by an agent would otherwise reach the base branch. Observe only records "would merge" instead. blocked /
    needs_input / failed reports, conflicts and dirty checkouts that outlast their retries,
    failed checks and agent errors (after 3 "continue" nudges at 30 s / 60 s / 120 s) land in
    **Needs you**. Nothing is archived. Each step is persisted (`data.assistant.deliveries`, with
    `conflictFixes` and `dirtyRetries`) and resumed after a daemon restart. The review action, conflict hand-back, dirty wait and dependency check are marked `CUSTOM(assistant-autonomy)`.
  - **Attempts and history:** each start, feedback continuation and auto-fix is an attempt
    (`data.assistant.attempts`). Events go to `<PASEO_HOME>/plugin-data/power-workboard/history/`
    (one JSONL per day, 90 days).
  - **Projects Dashboard** (the Dashboard tab of Power Workboard): Needs you first (Merge now, Continue
    with feedback, Mark done, Dismiss, Open conversation), running now, numbers and per-day /
    per-project / per-orchestrator bars for 7/14/30 days, filterable history. No badge.
  - **Told in the chat** (`assistant.settings.chat.wakeOnNeedsYou`, default on, a switch in the
    Projects Assistant profile): tasks entering Needs you are batched for 12 s
    (`assistant.settings.chat.wakeDelaySeconds`, 3-300 s, in Settings > Bruno's Customizations >
    Project Manager > Chat) and sent as one `[Board]` message to the assistant chat agent
    (`assistant.chatAgentId`). The Dashboard's Needs you card counts down to that wake and then
    says since when the Project Manager knows about the task. Each line carries
    the reason and the project's review policy (`review: self` or `fresh-agent`). The message
    tells the assistant to handle the tasks first, as its instructions say: review and merge,
    answer an agent's question or give the ok when it can do so with no real risk, fix small
    reversible blockers, and leave to the user only what is theirs, then report in 2-4 lines what
    it did and what is left. Its reply raises Paseo's usual "finished" notification. A busy chat
    is retried every 10 s, never interrupted; without a chat nothing is sent. History records "Told
    the assistant". The queue lives in memory, so each delivery stores `toldAt` (cleared on every
    entry to Needs you): on start and on each refresh the board puts back every Needs you task
    without it, so a `plugin reload` or daemon restart does not drop the message, and a task
    already told is not told again until the 10-minute reminder. A failed send also goes back on
    the next refresh. Every wake carries the whole list, not only the new tasks; see
    [assistant-needs-you](#assistant-needs-you-every-wake-carries-the-needs-you-list).
  - **Projects Conversations** (the Conversations tab): orchestrator > task > the
    agents it started (never their subagents), the selected agent's conversation read through the
    timeline API (plugins cannot embed the real chat), report card, attempts, the orchestrator's
    log for the task, a composer and quick actions; Open in Desk opens the real chat.
  - **Projects Assistant chat** (surface `projects-assistant-chat`): a real Paseo agent (model,
    thinking and mode from the page's Chat section, default `claude/claude-opus-5-5`, `high`,
    `bypassPermissions`) that uses the board's tools (`board_*`, attached on `agent.session_open`
    to agents labeled `pwb/assistant-chat`; they reach the agent through Paseo's injected MCP, so
    the host needs **Enable Paseo tools** on, or the agent finds no board tools). The tools return
    plain text only: Claude Code shows the model only `structuredContent` when a result has it,
    which hid the overview's projects and orchestrators. The tools are `board_overview`,
    `board_list_tasks`, `board_get_task`, `board_task_diff`, `board_create_task`,
    `board_update_task`, `board_move_task`, `board_task_action` (with `wait`, `merge-now` waits up
    to 120 s and returns the final stage, reason and detail), `board_run_orchestrator`,
    `board_set_project_policy` (merges the given fields into a project's policy, creating it from
    the default action; it refuses to change a review from `fresh-agent` to `self`, which only
    the user does in Settings), `board_set_default_action`, `board_history`, `board_read_agent`,
    `board_ack` and `board_reload_plugin` (defers the plugin reload to the end of the turn; see
    [assistant-needs-you](#assistant-needs-you-every-wake-carries-the-needs-you-list)). Projects
    and orchestrators can be given
    by id or name; an unknown one is an error that lists the valid ones. `board_get_task` also shows
    the task's worktree (path, branch, base, commits ahead, diffstat with new untracked files) and
    the read-only `board_task_diff` returns its diff, cut at `maxBytes` with a notice, so the
    assistant reviews a task without guessing paths. The base is the project's `baseBranch` policy,
    else the `baseRef` the daemon stored in `<git dir>/paseo/worktree.json`, the same order
    `checkout_merge` uses. The git calls run with `GIT_OPTIONAL_LOCKS=0` and never stage (no
    `add -N`), so a review never touches the worktree or its index. Its Assistant tab calls an RPC and then
    `navigation.openAgent`, which shows the chat in the Projects Assistant Desk
    and leaves the board for the Desks (see
    [assistant-desk](#assistant-desk-the-projects-assistant-chat-is-its-own-desk);
    until 2026-11-19 it opened as a tab of the Desk, then until 2026-11-20 in the right sidebar).
  - **Where:** the pages are tabs inside Power Workboard (see
    [workboard-inner-pages](#workboard-inner-pages-the-projects-assistant-pages-are-tabs-inside-power-workboard));
    they were Desk chips until 2026-11-19.
- **Files:** plugin `custom/plugins/power-workboard/`: contract `shared/assistant.ts` and
  `shared/assistant-rpc.ts` (`workboard.assistant.*` RPCs), engine in `server/workboard.ts`
  (`assistantFinished`, `advance`, actions) with `server/assistant/{report,delivery}.ts`, read side
  `server/assistant/{history,views}.ts`, chat tools `server/assistant/{chat,task-git}.ts`, pages
  in `client/assistant/`, tests `tests/assistant-*.test.ts`. App: `screens/settings/bruno-customizations/projects-assistant-page.tsx`
  and `projects-assistant-model.ts` (zod mirror of the plugin's settings schemas; keep in step).
- **Core files touched:** `screens/settings-screen.tsx` (`CUSTOM(projects-assistant)`: sidebar
  item and route; the Bruno page switch moved into `renderBrunoSection` to stay under the
  complexity limit), `utils/host-routes.ts` (slug `customizations-projects-assistant`),
  `screens/settings/settings-search-index.ts` (search terms), the desk-workboard files, and
  `header-shortcuts/{fit.ts,strip.tsx,layout.tsx}` (a `leftReservePx` the Desk header passes from
  its chips' estimated width, so shortcut hints drop out before they overlap the surface chips).
- **Re-apply:** plugin-only except the Settings page and the Desk chips; for those add the slug,
  the `BRUNO_SECTION_ITEMS` entry and the `renderBrunoSection` case, and follow desk-workboard's
  Re-apply.
- **Verify:** `(cd custom/plugins/power-workboard && npx tsc --noEmit && npx vitest run)` and
  `(cd packages/app && npx vitest run src/task-navigation/desk-workboard.test.ts src/screens/settings/bruno-customizations/projects-assistant-model.test.ts --bail=1)`
  (both in the update script). In the app: Settings > Bruno's Customizations > Projects Assistant
  lists the board's projects and keeps a saved rule after reload; the Power Workboard tab bar
  has Assistant, Dashboard and Conversations; a task finished by an orchestrator shows in Needs
  you with its report.

## board-turn-end: a turn that waits on a background subagent is not the end

- **Added:** 2026-11-17
- **Commit:** `custom: Power Workboard waits for background subagents before reading the report`
- **Why:** Task agents hand code to a background subagent and end their turn waiting for it. The
  board read that waiting reply as the final one, found no `<report>`, and settled the task as
  `no-report`; the real report came a turn later and was never read. The daemon already knew
  (`hasPendingWakeWork`, `monitor-quiet-finish`), but plugins could not see it.
- **What:** the agent snapshot gets an optional `awaitingBackgroundWork: true` while live
  background subagents, workflows or monitors will wake the agent. Power Workboard's `activity()`
  counts it as running, finishes a task only after its agent stayed idle 20 s (a one-shot timer
  re-runs the check), and delivers a late valid report of a `no-report` task (see
  [projects-assistant](#projects-assistant-a-delivery-manager-for-power-workboard-tasks-in-tasks-mode)).
- **Core files touched:** `packages/protocol/src/messages.ts` (`AgentSnapshotPayloadSchema`),
  `packages/server/src/server/agent/agent-projections.ts` (`awaitingWorkFields`). The plugin types
  the field locally in `server/host.ts` because it compiles against its own pinned
  `@getpaseo/*`.
- **Re-apply:** add the optional field next to `backgroundTasks` in the snapshot schema and spread
  `awaitingWorkFields(agent)` in `toAgentPayload`. The broadcast needs nothing: a wake-count change
  comes with `background_tasks_changed`, which already emits the agent state.
- **Verify:** `(cd packages/server && npx vitest run src/server/agent/agent-projections.test.ts --bail=1)`
  and the plugin suite (both in the update script). Needs a daemon restart. In the app: a board
  task whose agent delegates to a background subagent stays In progress until the agent's final
  turn, then shows its report.

## assistant-needs-you: every wake carries the Needs you list

- **Added:** 2026-11-20
- **Commit:** `custom: Projects Assistant gets the Needs you list on every wake`; follow-up
  `custom: fix the Needs you wake edge cases`; follow-up
  `custom: tell the Project Manager about Needs you sooner`; follow-up
  `custom: board_reload_plugin reloads once the turn ends, and the PM hears a failed reload`
- **Why:** A task finished at 14:29 with `needs_input` and the `[Board]` notice did not reach the
  assistant while it answered two quick messages; the user had to ask why nothing moved. The
  notice was not lost or deduplicated: the board retried every 90 s while the chat was busy, so
  the batch landed about six minutes late, and a quick message never mentioned the parked task.
  Separately, running `plugin reload` in the middle of the assistant's own turn retired the
  attached `board_*` tools for the rest of that turn (`MCP error -32602: Tool ... not found`).
  The post-delivery review found edge cases around compaction, quick messages, the reminder and
  the deferred reload.
- **What:**
  - `assistantNeedsYouBrief()` renders every task on Needs you (id, title, project, reason and
    detail, review policy, `waiting since <ISO> (<age>)`). The `[Board]` wake lists all of them,
    not only the new ones; a quick message appends the same list and marks those tasks `toldAt`;
    a user message's turn gets it steered in by `chatTurnStarted` (once per minute at most,
    `activeTurnBehavior: "steer"` so the user's turn is never interrupted). A new chat (restart,
    compaction) clears every `toldAt`, so it hears the whole list again.
  - While the chat is busy the wake looks again every 10 s instead of 90 s, so the batch lands on
    the first idle moment. `requeueUntold` sends one reminder for a task told 10 minutes ago with
    no `board_report` or action since (`delivery.remindedAt`), and `board_report` now stamps
    `delivery.reportedAt`, which suppresses it.
  - The first wake waits 12 s instead of 90 s (`assistant.settings.chat.wakeDelaySeconds`, 3-300 s,
    edited in Settings > Bruno's Customizations > Project Manager > Chat). Tasks that arrive close
    together still share one message; the busy retry and the 10-minute reminder are unchanged.
    While a wake is armed the Dashboard's Needs you card shows "Notifying the PM in N s"; once the
    chat is told it shows "With the PM since HH:MM", so a waiting card never looks stalled. The
    board exposes the deadline as `notifyAt` and the telling as `toldAt` on each Needs you item.
  - `board_reload_plugin` defers the reload to the chat's `agent.turn_ended`
    (`Workboard.requestPluginReload` / `chatTurnEnded`), so board tools stay attached for the whole
    turn. A direct `plugin reload` still retires them until the next message: the daemon rebuilds
    the MCP tool catalog per request from the attached plugin instance, and only reopens the stale
    session at the start of the next prompt (`reloadStalePluginSession`). The role text now says
    to use the tool and not a direct reload while the turn still needs the board.
  - Compaction now clears the same state `openChat` does: `toldAt`/`firstToldAt`, the usage-limit
    wait and a deferred reload. The new chat only has the summary, so it hears the Needs you list
    again and the old chat's deferred reload does not run on its turn end.
  - A quick message holds an in-flight guard (`markAssistantSending`) across its send, so the
    `turn_started` that arrives while the message is on its way does not steer the same list into
    that turn. The tasks are marked told only after the send resolves; a failed send releases the
    guard without marking them.
  - `delivery.firstToldAt` records the first telling of the current wait. A quick message or a
    steer may rewrite `toldAt`, but a `board_report` (or an assistant action that leaves the task
    in Needs you) after `firstToldAt` still counts as handled, so the 10-minute reminder does not
    fire for a task already treated.
  - The deferred reload is held only while `agentActivity(chatId)` is `running` or `waiting`, so an
    interrupted turn's `turn_ended` does not retire the tools in the middle of the turn that
    replaces it. A finished turn the user has not read reads `attention`, not `idle`: requiring
    `idle` kept every reload on 2026-11-22 from running while the PM worked on its own. The
    daemon also sends `agent.turn.after` before it marks the chat idle, so a busy chat is looked at
    again every second, ten times, before the flag waits for the next turn end.
  - The reload request's timeout counts as success, and so does its rejection once the board is
    disposed: the daemon stops the plugin to reload it, which closes the bridge under the request.
    Any other failure is steered into the chat's next turn as `[Plugin reload] ...` (once), so the
    PM retries or tells the user.
  - A wake whose send fails restores the previous `lastToldAt`, so the user's turns in the next
    60 s still steer the list in.
- **Files:** `server/workboard.ts`, `server/assistant/{chat,quick}.ts`, `server/host.ts`,
  `shared/{assistant,quick}.ts`, `index.server.ts`,
  `tests/assistant-{engine,quick,chat,reports}.test.ts`, `tests/host.test.ts`.
- **Core files touched:** none. A full fix for a direct reload would need a daemon RPC that
  reattaches plugin tools without interrupting a turn (follow-up; the current next-prompt reopen
  is what the transcript shows working).
- **Re-apply:** plugin-only. The live profile's `system-prompt.md` keeps its old reload sentence
  until the user copies the new role text there (the seed only writes a missing file); new chats
  and profiles get it.
- **Verify:** `(cd custom/plugins/power-workboard && npx tsc --noEmit && npx vitest run --bail=1)`.
  In the app: with a task in Needs you, send a quick message from the status bar and the reply
  should handle that task too; leave another waiting 10 minutes and the board reminds the chat
  once.

## agent-profiles: orchestrators and the Projects Assistant get their own prompt, skills and memory

- **Added:** 2026-11-17
- **Commit:** `custom: Power Workboard agent profiles (system prompt, skills, memory)`
- **Why:** Every orchestrator agent and the Projects Assistant chat ran with the same global
  setup. Their memory was keyed by cwd, and task agents run in a new worktree each time, so
  nothing they learned reached the next task. The assistant's role was a first chat message, not
  a system prompt.
- **What:**
  - Daemon: Claude's `providerOptions` accept `plugins` (`[{type:"local", path}]`), `skills` (an
    allowlist, or `"all"`) and `settings.autoMemoryDirectory`, passed to the Agent SDK as is.
  - Plugin: settings (skills mode and names, memory on/off) live in the board store, on each
    orchestrator and on `assistant.settings.chat`. Content lives in
    `<PASEO_HOME>/plugin-data/power-workboard/profiles/<orchestrator id | assistant>/`, a Claude
    Code plugin folder: `.claude-plugin/plugin.json` (name fixed at creation), `skills/` (own
    skills, `<plugin-name>:<skill>`), `memory/` (auto-memory) and `system-prompt.md` (appended to
    the system prompt). Folders are created lazily and never deleted by the plugin, not even with
    their orchestrator. The assistant's file is seeded with its role; its first message
    (`CHAT_INSTRUCTIONS`) only asks it to call `board_overview` and reply in one line: ready, plus
    what is in Needs you.
  - The assistant's role (`ASSISTANT_ROLE` in `server/assistant/chat.ts`): it manages tasks only
    through the board and never edits, commits or merges outside `board_task_action`, but reads
    freely to review (git log/diff/show, files, the task's tests in its worktree) and may use a
    read-only reviewer subagent. It acts for the user: it answers an agent's question or gives the
    ok when it can do so with no real risk, fixes small reversible blockers (its own settings, a
    worktree's stored base, a stale lock, with a backup in `~/uprojects/tmp`), and reports the
    decisions it took. Reviews are sized by risk: low risk is reviewed and merged with
    `merge-now` and `wait=true` without asking, then reported; critical (projects whose review
    policy is `fresh-agent`, see `assistant-review-policy`, and big or risky changes) gets a
    review task for a fresh agent and the user's ok before merge. After `merge-now` it checks the
    commit on the base branch, and it does the default next step instead of asking. In the paseo
    project it reloads the plugin after merging plugin changes and, for changes under `packages/`,
    creates one Paseo agent that only builds, installs and reopens the clients, never restarting a
    daemon. Changing the
    seed does not touch an existing `system-prompt.md`: copy the new text there by hand (the
    live one is `~/.paseo/plugin-data/power-workboard/profiles/assistant/system-prompt.md`).
  - A new agent of the profile (task start, a continuation that starts a new agent, the assistant
    chat) gets the prompt, the plugin folder, the skill allowlist (selected skills plus the
    profile's own) and the memory folder. Other providers get the prompt only. A profile change
    affects new agents only.
  - UI: the orchestrator editor picks provider/model, mode and thinking from the daemon's catalog,
    has a Skills chip in the style of the composer's Skills/MCPs pill (All skills, or a selection
    from the profile's, personal and installed-plugin skills), the system prompt, a memory switch
    and the folder paths. A fixed **Projects Assistant** entry at the top of the Orchestrators
    list opens the same editor for the assistant (no project or schedule).
- **Core files touched:** `packages/server/src/server/agent/providers/claude/options.ts`
  (`ClaudeProviderOptionsSchema`, `CUSTOM(agent-profiles)`). App:
  `projects-assistant-model.ts` mirrors the two new chat fields.
- **Gotcha:** the skill list does not include a project's own `.claude/skills`; with a selection,
  those are hidden from the agent unless named.
- **Re-apply:** add the three fields to the Claude provider options schema; the SDK option builder
  already spreads `providerOptions`. The rest is plugin-only.
- **Verify:** `(cd packages/server && npx vitest run src/server/agent/provider-options.test.ts --bail=1)`
  and the plugin suite (`tests/profiles.test.ts`), both in the update script. Needs a daemon
  restart. In the app: Power Workboard > Orchestrators shows Projects Assistant first; an edited
  system prompt lands in `profiles/<id>/system-prompt.md`; a new task agent lists the profile
  plugin's skills.

## assistant-restart-pill: a Restart chat pill on the Projects Assistant chat

- **Added:** 2026-11-17
- **Commit:** `custom: Restart chat pill for the Projects Assistant`
- **Why:** The Desk chip always reopens the current assistant chat, so there was no way to start
  over, for example to pick up a changed profile.
- **What:** Power Workboard registers a composer pill `restart-chat` only on agents labeled
  `pwb/assistant-chat`. Its popover asks for confirmation; Restart creates a new chat
  (`assistantChatOpenRpc` with `fresh` and `archivePrevious`), archives the old one and opens the
  new one. In the row above the composer, the pill and the reading-mode pill sit together on the
  right, the pill first. Changed 2026-11-24: on the Project Manager chat the pill leads the row
  instead (see `pm-composer-pills` below). Plugin popover and menu content now get the host `navigation` that
  surfaces get.
- **Core files touched:** `packages/plugin/src/client/buttons.ts` (`PluginButtonContentProps`
  gains optional `navigation`), `packages/app/src/plugins/buttons/view.tsx`
  (`usePluginHostNavigation` into button props), `panels/agent-tracks.tsx`
  (`RIGHT_ALIGNED_KEYS` wrapper), `composer/chat-options.ts` and `chat-options-page.tsx` (the
  key, before `reading`, with its icon).
- **Re-apply:** pass `usePluginHostNavigation(serverId)` into `createButtonView`'s props; in
  `AgentTracks`, render the right-aligned keys in one `marginLeft: "auto"` row after the others;
  add the chat option key before `reading`.
- **Verify:** `(cd packages/app && npx vitest run src/plugins/buttons/model.test.ts --bail=1)` and
  the plugin suite. In the app: the assistant chat shows Restart chat left of Columns/Compact;
  other agents don't; Restart opens a new chat and the old one is archived.

## appearance-plugin-tabs: plugin settings as tabs in Settings > Appearance

- **Added:** 2026-11-17
- **Commit:** `custom: Backgrounds plugin as a tab in Settings > Appearance`
- **Why:** The Backgrounds plugin (`paseo-background`) put a link in the left sidebar footer. The
  appearance options should live together in Settings > Appearance instead.
- **What:** Settings > Appearance shows tabs when a listed plugin is installed: "General" (the
  stock content) and one tab per plugin, rendering that plugin's settings screen. The plugin's
  sidebar footer link is hidden in the sidebar and in Settings > Sidebar. With no listed plugin
  installed there is no tab bar. The list is `APPEARANCE_PLUGIN_TABS`.
- **Core files touched:** `packages/app/src/sidebar-nav/use-sidebar-nav-items.ts` (wraps
  `groupPluginSidebarItems`), `packages/app/src/screens/settings-screen.tsx` (the `appearance`
  item's `Content`). New files: `packages/app/src/plugins/relocated-settings.ts` (+ test),
  `packages/app/src/screens/settings/appearance/appearance-tabs.tsx`.
- **Re-apply:** in `use-sidebar-nav-items.ts`, wrap the `groupPluginSidebarItems(plugins, section)`
  result in `withoutRelocatedSidebarGroups(..., section)`; in `settings-screen.tsx`, set the
  `appearance` item's `Content` to `AppearanceTabs` (a `SegmentedControl` over
  `resolveAppearancePluginTabs(useInstalledPlugins())`, showing `AppearanceSection` or
  `PluginSettingsContent` with `showBackToPlugins={false}`).
- **Verify:** `(cd packages/app && npx vitest run src/plugins/relocated-settings.test.ts --bail=1)`.
  In the desktop app with the plugin installed: Settings > Appearance shows General/Backgrounds
  tabs; the sidebar footer has no Backgrounds link; uninstalling the plugin removes the tab bar.

## power-workboard-orchestrator-editor: sub-tabs and an Enabled switch

- **Added:** 2026-11-17
- **Commit:** `custom: Power Workboard orchestrator editor in sub-tabs, with an Enabled switch`
- **Why:** The orchestrator editor was one long column of fields, and "Enabled" was an odd chip in
  the Schedule row that still let Run now through.
- **What:** An orchestrator tab has a header (name, status pill, Enabled switch, Run, Save, "Unsaved
  changes") and sub-tabs: Overview (stats, running now, log), General, Schedule, Agent, Prompts.
  Settings tabs sit in a centered column of bordered sections; Delete is in a "Danger zone".
  The Enabled switch saves at once (`orchestrator-enable`) and also sits on each list row. A
  disabled orchestrator takes no tasks: no schedule, Run now is refused, a run in progress ends;
  running agents keep going. `ProfileFields` is split into `ProfileSkillsMemory` and
  `ProfilePromptField` (the Projects Assistant tab still uses the wrapper).
- **Core files touched:** none (plugin only).
- **Re-apply:** nothing to re-apply; the plugin is self-contained.
- **Verify:** `(cd custom/plugins/power-workboard && npx tsc --noEmit && npx vitest run --bail=1)`.
  In the app: open an orchestrator, flip Enabled off (Run greys out, pill says Disabled), switch
  through the sub-tabs, edit a field and Save.

## workboard-ticket-numbers-and-panel: `#42` on every ticket, and a ticket beside the board

- **Added:** 2026-11-20. Changed 2026-11-20: long-press on native, the menu stays on screen, and
  the tools document the short number. Changed 2026-11-21: resize and an Agent view, see
  `task-panel-agent, archived-agent-open`.
- **Commit:** `custom: Workboard tickets get a short number and open in a side panel`, then
  `custom: Workboard panel opens by touch and its menu stays on screen`
- **Why:** Tickets only had UUIDs, which are impossible to say in conversation, and reading a
  ticket meant leaving the board.
- **What:** Every ticket gets `number`, a sequential id global to the board (one board per plugin
  storage, across projects), shown as `#42` on the card before the details arrow, in the editor
  title, in the new side panel and in Projects Reports. New tickets take `data.nextTaskNumber`,
  which only moves forward, so a removed ticket's number is never handed out again. The v9→v10
  migration assigns numbers to existing tickets in `createdAt` order (ties by id) and sets the
  counter past the highest. `board_get_task`, `board_task_diff`, `board_update_task`,
  `board_move_task`, `board_task_action` and `board_report` resolve `42` or `#42` as well as the
  UUID; `board_list_tasks` and `board_overview` print the number, and every tool's `taskId`
  parameter says so. Middle-click on a card, right-click → **Open in panel**, or a long press on
  a phone or tablet, opens the ticket in a right-hand panel; one panel at a time, closed by its
  X or Esc, with Open workspace, Open agent, Edit and Move inside. The context menu is clamped to
  the board's viewport, and the panel's ScrollView scrolls a long description. Left click keeps
  its behavior. The panel is the board's own because the SDK workspace panel cannot carry a
  ticket id and the board is a surface.
- **Core files touched:** none (plugin only).
- **Re-apply:** the plugin is self-contained. When upstream data changes, keep `number` on
  `taskSchema`, `nextTaskNumber` on `dataSchema`, the v9→v10 migration, the creation paths that
  read/increment the counter, `shared/task-reference.ts`, and the `CUSTOM(task-numbers)` /
  `CUSTOM(task-panel)` call sites. On the card, keep the native `Pressable` long-press wrapper
  (a plain `View` on web) and the title's long press; `client/task-panel-state.ts` holds the menu
  clamp and the one-panel selection.
- **Verify:** `(cd custom/plugins/power-workboard && npx tsc --noEmit && npx vitest run --bail=1)`.
  In the app: the cards show `#N` (most tickets are archived, so the visible numbers are high);
  middle-click one and the panel opens on the right; open another and it replaces the first;
  close it with Esc; right-click a card and choose **Open in panel**; on a phone or tablet,
  long-press a card and choose **Open in panel**; open a card near the right or bottom edge and
  check the menu stays on screen; ask the Project Manager for `board_get_task` with `#42` or the
  UUID.

## paseo-background-local-image: Backgrounds plugin vendored, with a file picker

- **Added:** 2026-11-17
- **Commit:** `custom: Backgrounds plugin vendored, with a local image picker`
- **Why:** The upstream Backgrounds plugin only takes a preset or an HTTPS image URL. We want to
  pick an image from this computer.
- **What:** `custom/plugins/paseo-background/` is upstream v0.1.5 (commit 77cf7a0) with a third
  source kind, `file`. "Choose local image…" opens a file dialog (web/desktop), shrinks big images
  to 2560 px JPEG, saves them on the daemon host under `<home>/plugin-data/paseo-background/images/`
  and previews them like a preset; Save keeps them. The plugin id is unchanged, so saved settings
  carry over. The update script switches a home's existing `paseo-background` from the git
  checkout to this folder (only on homes that already have it).
- **Core files touched:** `.oxlintrc.json` and `.oxfmtrc.json` (ignore the folder),
  `custom/update-paseo-source-and-apply-customization.sh` (tests + source switch).
- **Re-apply:** to take a newer upstream, copy its tracked files over the folder (skip
  `verification/`, `scripts/`, `.github/`, screenshots), then re-add what is marked
  `CUSTOM(background-local-image)`: `shared/images.ts`, `shared/file-cache.ts`, `shared/rpc.ts`,
  `server/images.ts`, the `file` kind and `sourceUri` branch in `shared/settings.ts`, the RPC
  handlers in `index.server.ts`, the loader in `client/controller.ts`, the empty-uri case and
  `pickImage` in `client/web.ts`, and the button in `client/settings-screen.tsx`.
  Run `npm install --ignore-scripts` in the folder.
- **Verify:** `(cd custom/plugins/paseo-background && npx tsc --noEmit && npm test)`. In the app:
  Settings > Appearance > Backgrounds > Choose local image…, pick a photo, see the preview, Save,
  reload the app and the background is still there.

## assistant-review-policy: who reviews each project's tasks is a Projects Assistant setting

- **Removed:** 2026-11-22 by [factory-review-policy-refine](#factory-review-policy-refine-pipelines-replace-the-review-policy-and-refine-runs-the-spec-stage):
  the project's pipeline (`critical` or `default`) replaces the policy. What follows is history;
  only the stored map survives, read only, until the factory cutover.
- **Added:** 2026-11-17
- **Commit:** `custom: Projects Assistant review policy per project (self or fresh-agent)`
- **Why:** The rule "DreamMMO and DreamMMO-android get a fresh agent's review, the assistant
  reviews the rest" lived only in the assistant's prompt and memory. As a setting the user sees and
  edits it, and the assistant reads it from the board.
- **What:** `settings.reviews` in the plugin's `shared/assistant.ts`: project id →
  `self | fresh-agent`; a project without an entry is `self` (`reviewPolicyFor`). It is kept apart
  from `settings.projects` so setting a review never gives a project its own delivery action.
  Settings stored without the field get `SEEDED_REVIEW_POLICIES` (DreamMMO `prj_1b497e9066c32377`
  and DreamMMO-android `prj_dc85fecbbf8a290e` as `fresh-agent`); a zod field default, so it runs
  once and the user's edits stay. `board_overview` adds `review: <policy>` to each project line and
  `review per project: …, the rest self` to the Assistant line. The seed role (`ASSISTANT_ROLE`)
  tells the assistant to follow the policy and still treat a big or risky change as
  `fresh-agent`. Settings > Bruno's Customizations > Projects Assistant shows a Review select on
  each project card ("The assistant" / "A fresh agent"), independent of the project's rule and of
  Reset to default. Nothing runs the review automatically.
- **Core files touched:** `packages/app/src/screens/settings/bruno-customizations/projects-assistant-model.ts`
  (mirror `reviews`, `projectReview`, `setProjectReview`) and `projects-assistant-page.tsx`
  (the Review select).
- **Re-apply:** add `reviews` to the app's mirror of `assistantSettingsSchema` and the Review
  `SettingsSelect` under the action select in `ProjectCard`. The live assistant prompt is
  `~/.paseo/plugin-data/power-workboard/profiles/assistant/system-prompt.md`: a seed change does
  not reach it, so copy the review lines of `ASSISTANT_ROLE` there by hand.
- **Verify:** the plugin suite and
  `(cd packages/app && npx vitest run src/screens/settings/bruno-customizations/projects-assistant-model.test.ts --bail=1)`.
  After a plugin reload and an app build: Settings > Bruno's Customizations > Projects Assistant
  shows Review = A fresh agent on DreamMMO and DreamMMO-android and The assistant elsewhere;
  change one, Save, reopen the page and it stuck; ask the assistant for `board_overview` and the
  project lines say `review: …`.

## assistant-quick: talk to the Projects Assistant from any screen, with a clickable ack status row

- **Added:** 2026-11-17
- **Commit:** `custom: Projects Assistant quick messages with an ack status row`
- **Why:** The Projects Assistant could only be reached from its chat in Tasks mode. The user
  wants to send it a line from anywhere (a workspace, another agent, a desktop button) and see at
  a glance whether it took the job, needs something, or failed. The OpenDeck voice button
  (gnome-custom) uses the same contract.
- **What:**
  - **Ack:** a quick message reaches the assistant chat as `[Quick message <id> from <source>]`
    plus an instruction to call the new `board_ack` tool first (status `ok`, `needs-input` or
    `error`, one short sentence). If the turn ends without it, the reply's first sentence is
    classified (a question is `needs-input`, failure words are `error`, else `ok`) and marked
    `inferred`. An errored or vanished chat settles it as `error`. Messages live in memory
    (`server/assistant/quick.ts`, last 30); a daemon restart empties the row.
  - **Status row:** a sidebar footer item, "Projects Assistant status", in both sidebar modes:
    the newest message's icon (green check, yellow warning, red X, grey clock while pending) and
    its sentence. Pressing it opens the assistant chat scrolled to that message (`openAgent` with
    `turnStartedAt`, see [turn-jump](#turn-jump-plugins-can-open-an-agent-at-one-of-its-turns));
    its + opens a popover to write a message and lists the last five. Since
    [status-bar](#status-bar-an-ide-style-status-bar-at-the-bottom-of-the-window-starting-with-the-projects-assistant)
    this lives in the app's status bar; the sidebar row is only the fallback for app builds
    without one.
  - **`/assistant <message>`** in any agent's composer sends without leaving that chat.
  - **External contract:** RPCs `workboard.assistant.ask` (waits up to 25 s, the daemon's plugin
    RPC limit is 30 s), `workboard.assistant.quick.get` and `workboard.assistant.quick.list`,
    reachable through the new generic CLI command `paseo plugin rpc <id> <method> [json|-]`.
    `custom/plugins/power-workboard/bin/ask-assistant` wraps them: it polls until the ack or
    `--timeout` (90 s), prints `{id, status, message, agentId, sentAt, link}` and exits 0 / 2 / 1
    for ok / needs-input / error. `link` is the app's `paseo://h/<server>/agent/<agent>` deep link.
    Documented in the plugin README, "Quick messages and the ack contract".
- **Core files touched** (marked `CUSTOM(assistant-quick)`): `packages/plugin/src/client/contracts.ts`
  (`PluginSidebarItemProps` and `PluginPopoverProps` get the optional `navigation`),
  `packages/app/src/plugins/sidebar-items/index.tsx` and `plugins/host-navigation-model.ts`
  (`withBeforeNavigate`: navigating from a sidebar item closes its popover and the mobile
  sidebar), `packages/cli/src/commands/plugin/index.ts` (`plugin rpc`) and `cli-surface.test.ts`.
- **Re-apply:** give sidebar items and their popovers `usePluginHostNavigation(plugin.serverId)`
  wrapped so it first closes the popover and calls `onBeforeNavigate`; add the `rpc` subcommand
  calling `DaemonClient.invokePluginRpc`. The rest is plugin-only.
- **Verify:** the plugin suite (`tests/assistant-quick.test.ts`),
  `(cd packages/app && npx vitest run src/plugins/host-navigation.test.ts --bail=1)` and
  `(cd packages/cli && npx vitest run src/commands/plugin/index.test.ts src/cli-surface.test.ts --bail=1)`,
  all in the update script. Needs an app build and install (sidebar navigation, CLI) and a plugin reload.
  In the app: the sidebar footer shows "Projects Assistant"; + > type "list my tasks" > Send: the
  row turns green with a short sentence; click it and the assistant chat opens at that message.
  From a terminal: `custom/plugins/power-workboard/bin/ask-assistant "what needs me?"`.

## night-tasks: Power Workboard night tasks, tasks with a start time, and power-off when done

- **Added:** 2026-11-17
- **Commit:** `custom: Power Workboard night tasks, scheduled tasks and power-off when done`
- **Why:** Tasks should run while the user is away: at night, or at a time the user picks, and
  the computer can turn itself off when the night's work is done.
- **What:**
  - A new draft group kind, **Scheduled** (`scheduled`, label `pwb:scheduled`), between Backlog and
    Ready to start. Boards saved before it get it on load, right before Ready to start (same
    mechanism as Ready to start). It holds drafts only.
  - A task's `timing` is `{kind:"night"}` or `{kind:"at", at}`. The task editor's **When** row
    (Not scheduled / Night / At a time, with a local `YYYY-MM-DD HH:MM` field) sets it and moves
    the draft into Scheduled; Not scheduled moves it back to Backlog. Dropping a draft into
    Scheduled makes it a night task; dragging it out clears the timing. Starting work by hand
    clears it too.
  - **At a time:** each orchestrator pass moves due tasks to Ready to start. Passes run every
    minute, and a timer wakes the board at the exact time when it is sooner, so the tolerance is
    well under a minute. A time missed while the daemon was down moves on the next pass.
  - **Night:** the night window (Orchestrators tab, **Night tasks** section; default 22:00–06:00,
    daemon host's local time, an end before the start crosses midnight). While it is open, every
    enabled orchestrator takes its night tasks from Scheduled, column order, up to its limit,
    whatever its own schedule, without using its run's batch. The orchestration record carries
    `night: true`; the card keeps a moon chip.
  - **Power off when done** (off by default) and an optional command (empty: `systemctl poweroff`
    on Linux). When a night that started tasks has none running and none an enabled orchestrator
    could still start (or its window closed), no delivery step is running, and no agent on the
    daemon is running or waiting on a permission, a 5-minute countdown starts: a desktop
    notification (`notify-send`) and a banner with **Cancel** on every board tab. Anything that
    starts meanwhile cancels it; Cancel drops that night's power-off. A countdown arms only up
    to 15 minutes after the night was last active (window open or a night task running), so
    turning the option on by day does nothing, and a countdown that ended while Paseo was off
    is dropped instead of run. The last 30 events are in `nightRuntime.log`, shown in the section.
  - Paseo's own schedules (`create_schedule`) were not used: they start agent runs on a cron, and
    the board already owns a minute tick for orchestrator windows.
- **Core files touched:** none (plugin only).
- **Re-apply:** nothing to re-apply; the plugin is self-contained.
- **Tests:** `tests/night-tasks.test.ts` (fake clock: start time, timer wake-up with Vitest fake
  timers, night window only, disabled orchestrator, Scheduled drag and edit, power-off off/on,
  agent during the countdown, Cancel, option turned on by day, stale countdown),
  `tests/schedule.test.ts` (night window start), `tests/timing.test.ts` (date-time field).
- **Verify:** `(cd custom/plugins/power-workboard && npx tsc --noEmit && npx vitest run --bail=1)`.
  After `plugin reload power-workboard`: the board shows a Scheduled column; New task > When >
  Night puts the card there with a moon chip; At a time shows a clock chip and the card moves to
  Ready to start at that time. Orchestrators tab > Night tasks: set the window and Save.

## claude-block-dedupe: a message's second thinking block shows once

- **Added:** 2026-11-17
- **Commit:** `custom: show each Claude thinking block once in the timeline`
- **Why:** The Projects Assistant chat showed the same thinking text twice. The Claude SDK sends
  one `assistant` message per content block. The timeline assembler had already added that
  block's text from the stream deltas, appended to the first block's text. The block's own
  message is not a prefix of that total, so the assembler reset and emitted it again.
- **What:** `mergeAbsoluteText` in the assembler: a snapshot already in the accumulated text adds
  nothing, a snapshot that extends it replaces it, and any other snapshot is appended. The same
  applies to assistant text.
- **Core files touched:** `packages/server/src/server/agent/providers/claude/agent.ts`
  (`CUSTOM(claude-block-dedupe)`, `TimelineAssembler.applyAbsoluteFragments`), test in
  `agent.redesign.test.ts`.
- **Re-apply:** if upstream still resets `emittedReasoningLength`/`emittedAssistantLength` on a
  non-prefix snapshot in `applyAbsoluteFragments`, replace both branches with `mergeAbsoluteText`.
- **Verify:** `(cd packages/server && npx vitest run src/server/agent/providers/claude/agent.redesign.test.ts -t "thinking block once" --bail=1)`
  (in the update script). In the app: a Claude agent with thinking on whose reply has two thinking
  blocks shows each block once while it streams.

## worktree-base: a task's worktree starts from the project's base branch

- **Added:** 2026-11-17
- **Commit:** `custom: task worktrees start from the project's base branch`
- **Why:** Power Workboard created task worktrees from the repository's default branch (`main` in
  paseo, the upstream mirror), so the daemon stored `baseRef: refs/heads/main` in the worktree's
  `paseo/worktree.json`. With the paseo policy at `baseBranch: custom`, the assistant's merge hit
  `checkout_merge`'s base check ("Base ref mismatch: stored refs/heads/main, requested custom"),
  and every agent had to fast-forward onto `custom` by hand.
- **What:** when the board creates a worktree workspace for a task (orchestrator start or manual
  start, `Workboard.bind`), it picks the base: the project's Projects Assistant policy
  `baseBranch`, else the branch the project checkout is on (`Host.currentBranch`, `git symbolic-ref`),
  else nothing. `PaseoHost.create` sends it as the worktree source's `refName`, which the daemon
  branches off and records as the worktree's base. Nothing sent (detached checkout, unreadable
  repo) keeps the daemon's default branch. A merge without a policy branch targets the stored base,
  which is now the branch the worktree came from. Worktrees created before this keep their base.
- **Core files touched:** none (plugin only: `server/host.ts`, `server/workboard.ts`).
- **Re-apply:** in `Workboard.bind`, pass `worktreeBase(source)` as the 4th argument of
  `host.create`; `PaseoHost.create` spreads it into a `kind: "worktree"` source as `refName`.
- **Verify:** the plugin suite (`tests/host.test.ts`, `tests/assistant-engine.test.ts`). After a
  plugin reload: a new paseo task's worktree is on `custom`'s tip and its
  `<git dir>/paseo/worktree.json` has `"baseRef": "refs/heads/custom"`; its Merge delivery merges
  into `custom` with no manual step.

## worktree-shared-deps: worktrees share the main checkout's node_modules through hardlinks

- **Added:** 2026-11-17
- **Commit:** `custom: worktrees hardlink the main checkout's node_modules instead of npm ci`
- **Why:** every worktree's setup ran `npm ci`, about 5 GB each (the disk is ext4, so no
  copy-on-write). With Power Workboard tasks and subagents, 13 worktrees held 59 GB with the disk at
  92%. Symlinking `node_modules` doesn't work: git sees the symlink as an untracked file, and the
  `@getpaseo/*` links inside it would resolve to the main checkout's `packages/`.
- **What:** `paseo.json`'s first setup step runs `custom/scripts/worktree-deps.sh` in place of
  `npm ci`. When `package-lock.json`, `package.json`, `patches/` and
  `scripts/postinstall-patches.mjs` match the source checkout (`PASEO_SOURCE_CHECKOUT_PATH`), and
  the source's install matches its own lockfile (`node-modules-in-sync.cjs` compares the contents of
  `node_modules/.package-lock.json`; mtimes don't work because git touches the lockfile on every
  merge), it runs `cp -al` on the root and each workspace's `node_modules`. The directories are
  real and the files are hardlinks: about 4 s and 175 MB, against 29 s and 5 GB. Files that tools
  rewrite in place are not shared: the hidden lockfile is copied, and `.cache` and `.vite` are
  dropped. Custom plugins whose lockfile matches get their `node_modules` linked too. Anything else
  (deps changed, patches changed, stale source install, other filesystem, no source,
  `PASEO_WORKTREE_DEPS=install`) runs `npm ci` as before. Power Workboard's delivery section tells
  the task agent not to edit files inside `node_modules` in place, since that would change the
  main checkout too.
- **Core files touched:** `paseo.json` (one setup step).
- **Re-apply:** replace the `"npm ci"` setup step in `paseo.json` with
  `"bash ./custom/scripts/worktree-deps.sh"`. The script and its test live in `custom/scripts/`.
- **Verify:** `bash custom/scripts/worktree-deps.test.sh`. Create a paseo worktree from Paseo: the
  setup log says `[worktree-deps] linked node_modules`, `stat -c %h node_modules/react/package.json`
  is 2 or more, and `npm run typecheck` passes there.

## done-auto-archive: a Done task's worktree is archived as soon as it is safe

- **Added:** 2026-11-17
- **Commit:** `custom: Power Workboard archives a Done task's workspace once its branch is merged`
- **Why:** worktrees of finished tasks piled up at about 5 GB each. The automatic archive existed
  but was off, waited 30 days, and its git check only accepted a branch pushed to an upstream. Task
  branches here are merged locally into the project's base branch and have no upstream, so nothing
  was ever archived.
- **What:** when a card is in a Done or Canceled group, Power Workboard archives its workspace
  right away if it is safe. Only worktree workspaces: `scan()` skips a task bound to a local
  checkout or directory, since that workspace holds your other chats and its branch always counts
  as merged into itself. The git check (`server/git-safety.ts`) now accepts a clean branch whose
  HEAD is already contained in the task's base branch (`git merge-base --is-ancestor`), with or
  without an upstream. The base is the project policy's base branch, else the `baseRef` in
  `<git dir>/paseo/worktree.json`. A branch with commits not in the base returns `git-unmerged`;
  with no base and no upstream it still returns `git-no-upstream`. Uncommitted or untracked files,
  a detached HEAD, busy agents, open terminals and running scripts still defer the archive. The
  delay setting now accepts 0 (archive as soon as the task is Done or Canceled) and defaults to 0,
  and automatic archive is on by default. Schema version 9 migrates existing data to automatic
  archive on with a 0-day delay, once. Two cases used to leave a card in Done for good. An
  archive left `uncertain` (the daemon restarted mid-archive, or the call timed out) resolves to
  archived once its workspace is no longer in Paseo's active list; while the workspace is still
  listed it keeps asking for "Confirm archived". And a recorded provider child that vanished
  without an observed time no longer blocks the archive gate when its parent can't list children
  (archived parent, or the listing failed) and no agent of the workspace is running or waiting:
  the parent's activity time bounds it, since a child lives inside its parent's turn.
- **Core files touched:** none (plugin only).
- **Re-apply:** re-apply the plugin changes in `custom/plugins/power-workboard`: `checkGitSafety`
  takes the policy base, `PaseoHost.safety` passes it, `scan()` supplies it from the task's
  project policy, the settings defaults and range change, and `migrateV8` in
  `shared/migrations.ts` sets the new values.
- **Verify:** `cd custom/plugins/power-workboard && npm run check`. Merge a task into the base
  branch from its Done card: its workspace is archived within a scan. A Done task with an unmerged
  commit stays, with the issue "Its branch has work that is not merged into the base branch yet".
  The tests "resolves an uncertain archive whose workspace is gone…" and "gates on the parent when
  its vanished children can't be listed…" in `tests/power-workboard.test.ts` cover the two stuck
  cases.

## auto-archive-worktrees: a worktree whose chats are all archived and whose branch is merged is archived

- **Added:** 2026-11-17
- **Commit:** `custom: daemon archives a Paseo worktree once its chats are archived and its branch is merged`
- **Why:** manual worktrees in ~/projetos/worktrees pile up at up to 5 GB each, and Power Workboard's
  done-auto-archive only covers board tasks (see `## done-auto-archive`).
- **What:** the `auto-archive-closed` sweep gets a second pass after the agent pass (same schedule,
  `sweepSoon` included, same `autoArchiveClosedDays` gate, no new setting). A workspace is archived
  when it is active, `kind === "worktree"`, `isPaseoOwnedWorktree`, has at least one agent and all
  are archived (internal counts as archived), none is live or open in a tab, no terminal is open in
  it and no script or service is running, the worktree directory exists, `git status --porcelain
--untracked-files=all` is empty, and `HEAD` is an ancestor of the base (`baseBranch` on the
  workspace record, else `baseRef`/`baseRefName` from the worktree metadata). No base, an
  unresolvable base or a non-ancestor skips it. Everything is re-checked right before archiving
  through `archiveScheduleWorkspaceExternal` (folder removed, branch kept), one workspace at a time;
  each archive and failure is logged. Because it rides on auto-archive-closed, a worktree goes about
  2 days after its last chat closes with the default setting.
- **Core files touched:** `packages/server/src/server/bootstrap.ts` (facts collector and the
  `workspaces` option), `docs/agent-lifecycle.md`. In
  `packages/server/src/server/agent/auto-archive-closed/`: `index.ts` (selector and sweep pass),
  new `worktree-safety.ts`, and `auto-archive-closed.test.ts`.
- **Re-apply:** add the optional `workspaces` option and `selectWorktreesToAutoArchive` to
  `createAutoArchiveClosed`, run it after the agent loop, and pass `workspaces` from bootstrap
  (records from `workspaceRegistry.list()`, `agentStorage.listByWorkspace`, `terminalManager`,
  `scriptRuntimeStore`; archive with `archiveScheduleWorkspaceExternal`). Grep
  `CUSTOM(auto-archive-worktrees)`.
- **Verify:** `cd packages/server && npx vitest run src/server/agent/auto-archive-closed/`. Needs a
  daemon restart; the log then shows "Auto-archived merged worktree" for qualifying worktrees.

## header-shortcuts: a toggle for the shortcut hints in the workspace header

- **Added:** 2026-11-17
- **Commit:** `custom: Header shortcuts toggle in Bruno's Customizations > Tabs, off by default`
- **Why:** the user finds the hint strip (Model, Next Desk, New tab, Search, Bottom panel) noisy.
- **What:** app setting `headerShortcuts` (off by default). Off, `HeaderShortcutsStrip` renders
  nothing. The row lives in Settings > Bruno's Customizations > Tabs, it is searchable as "Header
  shortcuts", and the Bruno config file saves and loads it.
- **Core files touched (app):** each marked `CUSTOM(header-shortcuts)`:
  `hooks/use-settings/storage.ts` (type, default, schema), `header-shortcuts/strip.tsx`. Plus
  `screens/settings/bruno-customizations/section.tsx` (`HeaderShortcutsRow`),
  `screens/settings/settings-search-index.ts`, `bruno-config/config-file.ts` and
  `bruno-config/use-bruno-config-file.ts` (`APP_KEYS`).
- **Re-apply:** add `headerShortcuts: boolean` next to `recentTabsSkipPinned` in the settings
  storage, read it with `useSettings` in `HeaderShortcutsStrip` and return null when off, and add the
  toggle row to `BrunoTabsPage`.
- **Verify:** on desktop, the header shows no shortcut hints; turn on Settings > Bruno's
  Customizations > Tabs > Header shortcuts and they come back. No daemon restart.

## do-not-disturb: one toggle silences system notifications and toasts

- **Added:** 2026-11-18
- **Commit:** `custom: Do Not Disturb silences system notifications and toasts, from the sidebar, Command Center, Ctrl+Alt+N or paseo dnd`
- **Why:** the user presents the screen with many agents running and wants nothing to pop up
  until they turn it back on.
- **What:** Do Not Disturb (DND) is desktop-only state in `$PASEO_HOME/do-not-disturb.json`
  (`{enabled, until}`), so each launcher profile (personal, TELUS) has its own and a script can
  flip it without the app or the daemon. While it is on:
  - the Electron main process sends no system (GNOME) notification and so no sound;
  - the app's toast host drops every toast except errors (errors report a failure of something
    the user just did). Plugin toasts, Power Workboard's included, go through the same host.
  - Nothing else changes: badges, counters, the Needs you column, history and sidebar callouts
    keep updating.

  It turns on "until turned off", for 1 hour, or until 8:00 tomorrow, and an expired end reads
  as off everywhere (main gate, app, CLI). Ways to flip it: the bell in the sidebar footer (one
  click toggles; a red crossed bell while on, tooltip says until when), the
  Command Center ("Turn on Do Not Disturb", "... for 1 hour", "... until tomorrow (8:00)", "Turn
  off Do Not Disturb"; also found by "não perturbe"), the shortcut Toggle Do Not Disturb
  (Ctrl+Alt+N; Cmd+Alt+Shift+N on macOS, because upstream retired Cmd+Alt+N; rebindable in
  Settings > Shortcuts), and
  `paseo dnd on [--for indefinite|1h|tomorrow] | off | toggle | status [--home <path>]`. The
  main process polls the file every 2 s and sends `do-not-disturb-changed` to every window, so
  a CLI change reaches the app.

  Not silenced on purpose: Power Workboard's night power-off warning (`server/night.ts`,
  `notify-send` from the daemon), a safety prompt that lets the user cancel a shutdown; and push
  notifications on the phone.

- **Core files touched:** each marked `CUSTOM(do-not-disturb)`.
  - protocol (new): `src/do-not-disturb.ts` (state, expiry, durations; safe for the app) and
    `src/do-not-disturb-file.ts` (Node-only file read/write).
  - desktop: `src/features/do-not-disturb.ts` (new: controller, `get_do_not_disturb` /
    `set_do_not_disturb` commands, file poll and broadcast), `src/features/notifications.ts`
    (gate in `paseo:notification:send`), `src/daemon/daemon-manager.ts` (command handlers),
    `src/main.ts` (`watchDoNotDisturbFile()` after `registerNotificationHandlers()`).
  - cli: `src/commands/dnd.ts` (new), `src/cli.ts` (`createDndCommand()`).
  - app: `src/do-not-disturb/` (new: store, toast gate, tooltip labels, `DoNotDisturbRuntime`
    with the state sync, expiry timer and Command Center entries),
    `components/toast-host.tsx` (gate in `useToastHost().show`), `components/left-sidebar.tsx`
    (`DoNotDisturbButton`, `iconColor` on `FooterIconButton`), `app/_layout.tsx` (mounts the
    runtime, passes the shortcut callback), `hooks/use-keyboard-shortcuts.ts`,
    `keyboard/actions.ts`, `keyboard/route-shortcut.ts`, `keyboard/keyboard-shortcuts.ts`, plus
    cases in `keyboard/route-shortcut.test.ts` and `keyboard/keyboard-shortcuts.test.ts`.
- **Re-apply:** the protocol, desktop feature, CLI command and `packages/app/src/do-not-disturb/`
  are new files. Then: in `notifications.ts` return false from the send handler when
  `isDoNotDisturbActiveNow()`; spread `createDoNotDisturbCommandHandlers()` into
  `createDaemonCommandHandlers`; call `watchDoNotDisturbFile()` in `bootstrap`; add the `dnd`
  command to `createCli`; in `useToastHost().show` return `noopDismiss` when
  `shouldSuppressToast(variant, isDoNotDisturbActiveNow())`; mount `DoNotDisturbRuntime` next
  to `CommandCenterRootActions`; wire `do-not-disturb.toggle` like `theme.cycle` (action id,
  `SIMPLE_CALLBACKS`, `useKeyboardShortcuts` option, two bindings, `general` help section); add
  the bell next to the bottom panel toggle in `SidebarFooter`.
- **Verify:** `cd packages/protocol && npx vitest run src/do-not-disturb.test.ts`,
  `cd packages/desktop && npx vitest run src/features/do-not-disturb.test.ts`,
  `cd packages/cli && npx vitest run src/commands/dnd.test.ts`,
  `cd packages/app && npx vitest run src/do-not-disturb src/keyboard/route-shortcut.test.ts src/keyboard/keyboard-shortcuts.test.ts`.
  Needs a desktop build and install; no daemon restart. In the app, click the bell in the
  sidebar footer: it turns into a crossed bell; finishing an agent then shows no GNOME
  notification and no toast; click again and the next one notifies. `paseo dnd on` flips the
  bell within 2 seconds.

## dictation-ctrl-enter-sends: Ctrl+Enter during dictation sends the transcript

- **Added:** 2026-11-18, replaced 2026-11-21 (first shipped as holding Enter to send)
- **Commit:** `custom: Ctrl+Enter during dictation sends the transcript`
- **Why:** a short Enter during dictation only puts the transcript in the box
  (`dictation-enter-inserts`), so sending took a second Enter. The first version sent on a held
  Enter, but the user's keyboard firmware turns a held Enter into a layer switch, so the hold never
  reached the app. It was replaced by a chord.
- **What:** while dictation records (Ctrl+D), on web and desktop:
  - A plain Enter still confirms immediately on keydown and puts the transcript in the box.
  - Ctrl+Enter (Cmd+Enter on mac) confirms with auto-send: `markTranscriptForSend` sets
    `sendAfterTranscriptRef`, so the transcript goes through `applyDictationTranscript` with
    `autoSend` and sends or queues by `defaultSendBehavior`. An empty transcript sends nothing.
  - Outside dictation the shortcut reports unhandled (no preventDefault), so Ctrl+Enter keeps its
    normal text-box behavior (alternate send / queue).
  - The hold controller (`dictation-hold-enter.ts`) is gone.
- **Core files touched (app):** `keyboard/actions.ts`, `keyboard/keyboard-action-dispatcher.ts`,
  `keyboard/route-shortcut.ts`, `keyboard/keyboard-shortcuts.ts` (two bindings),
  `composer/index.tsx` (passthrough map, handler list, result returned),
  `composer/input/state.ts` (branch in `runMessageInputKeyboardAction`), plus tests in
  `composer/input/state.test.ts`, `keyboard/keyboard-shortcuts.test.ts`,
  `keyboard/route-shortcut.test.ts`. Each marked `CUSTOM(dictation-ctrl-enter-sends)`.
- **Re-apply:** add the kind `"dictation-confirm-send"` wherever `"dictation-confirm"` is wired
  (`MessageInputKeyboardActionKind`, action id `message-input.dictation-confirm-send` in the
  dispatcher union, the `route-shortcut.ts` map, the composer's passthrough switch and
  `useKeyboardActionHandler` list; return the handler's result for it, like `send`). Add two
  bindings next to `message-input-dictation-confirm-enter`: `Ctrl+Enter` (`mac: false`) and
  `Cmd+Enter` (`mac: true`), both `commandCenter: false, terminal: false`, payload
  `{ type: "message-input", kind: "dictation-confirm-send" }`. In `runMessageInputKeyboardAction`:
  if `dictation-confirm-send` and not recording return false; else `markTranscriptForSend()`,
  `void confirmDictation()`, return true. Delete the hold controller and its `holdDictationEnter`
  wiring in `input.tsx` and `state.ts`.
- **Verify:** `(cd packages/app && npx vitest run src/composer/input/state.test.ts src/keyboard/keyboard-shortcuts.test.ts src/keyboard/route-shortcut.test.ts)`
  (all in the update script). In the app, Ctrl+D, speak, tap Enter: the text lands in the box.
  Ctrl+D, speak, Ctrl+Enter: the message is sent. Outside dictation Ctrl+Enter keeps its normal
  behavior. Needs an app build, no daemon restart.

## assistant-reports: a Projects Reports page per ticket, fed by one `board_report` record per action

- **Added:** 2026-11-18
- **Commit:** `custom: Projects Reports page and the board_report protocol`
- **Why:** the user could not see at a glance what the Projects Assistant did on each ticket, and
  the assistant wrote the same thing in several places (chat reply, quick-message ack). One record
  per action now feeds the page, the status row and the chat reply.
- **What:**
  - **Protocol:** `shared/assistant-reports.ts` defines the entry (`taskId`, `kind`, a one-line
    `summary`, `detail`, `decisions`, `orchestrator {agentId, prompt, reply}`, `quickMessageId`,
    `quickStatus`). The chat tool `board_report` (`server/assistant/chat.ts`) refuses an invalid
    entry or an unknown task with the zod reason, fills the project and time, stores the task
    agent's last reply when `reply` is left out, and parses its `<report>` with
    `server/assistant/report.ts`. With `quickMessageId` it acks that quick message with the summary.
    Entries live in `plugin-data/power-workboard/reports/YYYY-MM-DD.jsonl`; `server/assistant/history.ts`
    now has a generic day-file store (`DayJsonlStore`) that the history and the reports share.
  - **Automatic items:** the history gets `task-created` and `task-moved` (create and move
    mutations, while the assistant is on). `server/assistant/reports.ts` merges the history with the
    entries: an event folds into the nearest entry up to 2 min before it or up to 15 min after it
    (2 min for `task-created`/`task-moved`, which the user also does by hand), an entry of the
    event's own kind first (`AFFINITY`: a continue goes to a `feedback` entry); the rest stand
    alone, a `report` event carrying the delivery's parsed report. Folded events keep the agent's
    side too (`orchestrator`: the continue's prompt, the report's reply and `<report>`).
    `DayJsonlStore` caches each parsed day file by mtime and size, and `since()` takes a filter, so
    the ticket RPC reads only that ticket's records.
  - **Page:** the Reports tab of Power Workboard (`client/assistant/ReportsScreen.tsx`, `reports-timeline.tsx`,
    `reports-format.ts`, `reports-strings.ts`) over RPCs `workboard.assistant.reports.tasks` and
    `workboard.assistant.reports.task`. Sidebar of tickets (search, project chips), header with what
    was asked, one collapsed toggle per action, an inner toggle for the agent interaction with an
    Open conversation link. Compact layouts show the list, then the ticket. Folded events show
    their detail and their own interaction toggle. Other ways in: a global Command Center item
    "Projects Reports" (opens the Power Workboard page on its Reports tab), "Open report" on a
    Dashboard Needs you card and "Report" in a Conversations thread header (both through
    `showReport` in `client/assistant/nav.ts`, which switches the board to Reports at that ticket).
    A row of status chips (one per board column, name and color from the board settings, sent by
    the tasks RPC as `columns`) filters the list with the project chips and the search. Backlog
    (the `todo` kind) starts off; the viewer's choice is saved in `localStorage`
    (`power-workboard:reports-hidden-columns:<host>`, `client/assistant/reports-preferences.ts`).
    Tickets off the board always show. Wide layouts move the selection to the first visible
    ticket when the filters hide the selected one, and clear it when no ticket is visible. Strings in en and
    pt-BR: `client/paseo-language.ts` gets `readPaseoLocale`/`usePaseoLocale`, which tell pt-BR
    apart (the rest of the plugin still maps it to en).
  - **Instructions:** `ASSISTANT_ROLE` (the profile seed), `CHAT_INSTRUCTIONS` and the tool
    description ask for one `board_report` per action and the summary reused as the chat reply.
- **Core files touched:** none since
  [workboard-inner-pages](#workboard-inner-pages-the-projects-assistant-pages-are-tabs-inside-power-workboard)
  (the "Projects Reports" Desk chip became a tab of the board).
- **Re-apply:** plugin-only.
  An existing assistant profile keeps its own `system-prompt.md`; add the `board_report` paragraph
  of `ASSISTANT_ROLE` to it by hand (Settings > the assistant's profile) if it predates this.
- **Verify:** the plugin suite (`tests/assistant-reports.test.ts`,
  `tests/assistant-reports-format.test.ts`, `tests/paseo-language.test.ts`) and
  `(cd packages/app && npx vitest run src/task-navigation/desk-workboard.test.ts --bail=1)`, both
  already in the update script. Needs a plugin reload. In Power Workboard, click the Reports tab:
  tickets the board touched are listed;
  open one and expand a row; in a row with automatic events, an agent's report shows its own
  "Interaction with the agent" toggle. Backlog tickets are hidden until you turn on the Backlog
  chip, and the chips keep their state after a reload. Command Center: "Projects Reports" opens
  the page; on the Dashboard, "Open report" on a Needs you card opens that ticket. Send a quick message that makes the assistant act: its
  `board_report` summary shows in the status row and as a row on that ticket.

## sidebar-agent-tabs: User Agents, Orchestrators and Workers tabs

- **Added:** 2026-11-20
- **Commit:** `custom: split the Tasks sidebar into User Agents, Orchestrators and Workers tabs`
- **Why:** [hidden-board-agents](#hidden-board-agents-board-agents-never-auto-open-notify-or-light-the-badges)
  hid every agent the board starts, so the user could not see or open them from the sidebar. The
  board now has enough kinds of agents to give each its own place instead of hiding them.
- **What:**
  - The "Tasks & crews" title is gone. A three-tab bar opens on **User Agents** (the old list) and
    offers **Orchestrators** and **Workers**. The chosen tab persists in `custom-task-navigation`
    (`tab`, optional in the schema so older state loads).
  - Classification (`classifySidebarAgent`, `board-agents/classify.ts`): the assistant chat
    (`pwb/assistant-chat`), the refinement chat (`pwb/refinement-chat`, or the old `Refine: ` title)
    and a root board agent (`paseo.board-agent` with no parent) are **Orchestrators**. An agent
    below an orchestrator is a **Worker**, including the ship agent (child of the assistant chat),
    a `create_agent` subagent, and a board-labeled agent whose parent is no longer loaded. Every
    other agent, and its subagents, is a **User Agent**.
  - Every agent shows again: the **Show board agents** toggle and its persisted store are gone.
    The search, Projects picker, sort, status filters and their counts apply inside the chosen tab,
    and the Archived filter splits by the same tab (every archived agent is kept and tagged).
  - Paseo child agents are classified into their own tab, so a worker whose parent orchestrator is
    in another tab is a root in Workers. Provider subagents (the "3 subagents" toggle) still nest
    under their parent row, in the parent's tab.
  - The filters arrow stays beside the tabs and still folds the controls away. The
    [hidden-board-agents](#hidden-board-agents-board-agents-never-auto-open-notify-or-light-the-badges)
    rules are unchanged: board agents do not auto-open, do not send OS notifications and do not
    count for the dock badge or favicon.
  - The refinement chat now carries a label so the app can classify it. The label is not part of
    `isBoardAgent`, so the chat keeps opening and notifying like before.
- **Core files touched:** each marked `CUSTOM(sidebar-agent-tabs)`.
  - protocol: `src/board-agents.ts` (`REFINEMENT_CHAT_LABEL`).
  - app (new): `src/board-agents/classify.ts` and its test.
  - app: `task-navigation/model.ts` (`sidebarTab` on `TaskAgent`), `task-navigation/sidebar.tsx`
    (`collectAgents` classifies every agent; the per-tab `tabAgents` tree; `TaskTabsHeader` /
    `SidebarTab`; per-tab counts and archived list), `task-navigation/store.ts` (`tab`),
    `task-navigation/use-archived-tasks.ts` (`sidebarTab` on each entry; `mergeArchivedAgents` no
    longer takes `includeBoardAgents`), with tests.
  - app removed: `src/board-agents/store.ts` and its test (the Show board agents toggle).
  - plugin power-workboard: `shared/model.ts` (`REFINEMENT_CHAT_LABEL`), `server/workboard.ts`
    (`refine` labels the chat), `tests/power-workboard.test.ts`.
- **Re-apply:** add `REFINEMENT_CHAT_LABEL` and label the refinement chat in `refine()`. Add
  `sidebarTab` to `TaskAgent` and `classifySidebarAgent` (board label with a parent is a worker,
  without one an orchestrator; the two chats are orchestrators; a descendant of either is a
  worker; the rest is the user's). In the Tasks sidebar collect every agent, filter the tree by the
  persisted tab before `buildTaskTree`, compute the status counts from that tree, and filter the
  archived roots by the same tab. Replace the header title with the three tabs and keep the
  collapse arrow. Delete the Show board agents store and menu item.
- **Verify:** `(cd packages/app && npx vitest run src/board-agents/classify.test.ts src/task-navigation/use-archived-tasks.test.ts src/task-navigation/store.test.ts src/task-navigation/model.test.ts)`
  and the plugin suite. Needs a desktop build and install plus `plugin reload power-workboard`.
  In the app: open the Tasks sidebar, switch to Orchestrators; the Projects Assistant chat and the
  board's task agents are there. Switch to Workers; the ship agent and `create_agent` subagents are
  there. User Agents keeps the agents you create, with their subagents nested. Start a board task:
  no tab opens and finishing sends no notification, and it is in Orchestrators. Search, Projects,
  sort and the status filters (Archived included) count only the chosen tab. Reopen the app: the
  tab you chose is still selected.

## hidden-board-agents: board agents never auto-open, notify, or light the badges

- **Added:** 2026-11-18
- **Commit:** `custom: board agents stay hidden and silent by default`
- **Why:** the agents that Power Workboard and the Projects Assistant start and watch (orchestrator
  runs, reviews, auto-fixes, the ship agent) opened as tabs and sent GNOME notifications. The
  Projects Assistant already reports on them in its chat, its bar and the Needs you column, so the
  extra noise only interrupted the user. The sidebar hiding this entry introduced was replaced by
  the Orchestrators and Workers tabs in [sidebar-agent-tabs](#sidebar-agent-tabs-user-agents-orchestrators-and-workers-tabs).
- **What:**
  - Label `paseo.board-agent: "true"` (`BOARD_AGENT_LABEL`, in `@getpaseo/protocol/board-agents`
    and, as the same string, in the plugin's `shared/model.ts`). The board puts it on every agent
    it starts through `startAgent` (orchestrator runs, continuations, review tasks; auto-fixes reuse
    the same agent). The assistant chat stays unlabeled and the refinement chat carries
    `pwb/refinement-chat` (see [sidebar-agent-tabs](#sidebar-agent-tabs-user-agents-orchestrators-and-workers-tabs)):
    neither label makes them board agents, so the user still talks to them and they keep opening
    and notifying.
  - The assistant's seed prompt (`ASSISTANT_ROLE`) and its first message (`CHAT_INSTRUCTIONS`) tell
    it to pass the label to every agent it creates with `create_agent` (the ship agent).
  - `isBoardAgent` also counts an agent whose parent chain reaches a board agent or the assistant
    chat (`pwb/assistant-chat`), so the ship agent is treated as a board agent even if the
    assistant forgets the label.
  - App: board agents never auto-open as a workspace tab (`deriveWorkspaceAgentVisibility` keeps
    them out of `autoOpenAgentIds` but in `activeAgentIds`, so a tab the user opens stays);
    `notifyAgentAttention` never sends an OS notification for them. Command Center search and the
    board card link still open them. The Tasks sidebar no longer hides them: since
    [sidebar-agent-tabs](#sidebar-agent-tabs-user-agents-orchestrators-and-workers-tabs) every
    agent shows in its own tab, and the Archived filter splits by the same tab.
  - Dock badge and favicon ignore board agents. The daemon's workspace
    status counts every agent, so `workspaceStatusesWithoutBoardAgents` (`board-agents/badges.ts`)
    drops a workspace whose live agents are all board agents and derives a shared workspace's
    status again from its other agents, with the daemon's rule (roots give their bucket,
    same-workspace children only `running`). The favicon filters the aggregated agents by
    `selectBoardAgentKeys`.
  - Daemon: `broadcastAgentAttention` sends no push and `shouldNotify: false` for board agents.
    This part needs a daemon restart; the app gate works without it.
- **Core files touched:** each marked `CUSTOM(hidden-board-agents)`.
  - protocol (new): `src/board-agents.ts` (`BOARD_AGENT_LABEL`, `ASSISTANT_CHAT_LABEL`,
    `isBoardAgent`) and its test.
  - app (new): `src/board-agents/visibility.ts` (`isBoardAgentInSession`) with a test. The
    persisted `showBoardAgents` store is gone: [sidebar-agent-tabs](#sidebar-agent-tabs-user-agents-orchestrators-and-workers-tabs)
    lists board agents instead of hiding them.
  - app (new): `src/board-agents/badges.ts` (`workspaceStatusesWithoutBoardAgents`,
    `selectBoardAgentKeys`, `withoutBoardAgents`) with a test;
    `task-navigation/use-archived-tasks.test.ts`.
  - app: `stores/session-store-hooks/selectors.ts` (`selectWorkspaceStatusesForBadges` calls
    `workspaceStatusesWithoutBoardAgents`; `SessionsSnapshot` gets optional `agents` and
    `agentDetails`); `hooks/use-favicon-status.ts` (filters the agents with
    `withoutBoardAgents`); `task-navigation/use-archived-tasks.ts` (`sidebarTab` on each entry;
    every archived agent is kept).
  - app: `workspace-tabs/agent-visibility.ts` (`isAutoOpenAgent`) and a case in its test;
    `contexts/session-context.tsx` (`isBoardAgentAttention` at the top of
    `notifyAgentAttention`).
  - server: `src/server/websocket-server.ts` (`broadcastAgentAttention`) and two cases in
    `websocket-server.notifications.test.ts`.
  - plugin power-workboard: `shared/model.ts` (`BOARD_AGENT_LABELS`), `server/host.ts`
    (`startAgent` forwards `labels`), `server/workboard.ts` (both orchestrator `startAgent`
    calls), `server/assistant/chat.ts` (prompt text), tests in `host`, `power-workboard` and
    `assistant-chat`.
- **Re-apply:** the protocol file and `packages/app/src/board-agents/` are new. Then: in
  `deriveWorkspaceAgentVisibility` add an agent to `autoOpenAgentIds` only when it is a workspace
  root and not `isBoardAgentInSession(agent, sessionAgents, agentDetails)`; return early from
  `notifyAgentAttention` for a board agent; in `broadcastAgentAttention` skip the push and send
  `shouldNotify: false` when `isBoardAgent(agent.labels, id => agentManager.getAgent(id)?.labels)`.
  Route `selectWorkspaceStatusesForBadges` through `workspaceStatusesWithoutBoardAgents` and filter
  the favicon's agents with `withoutBoardAgents(agents, selectBoardAgentKeys(state))`. The Tasks
  sidebar keeps every agent and tags its tab (see
  [sidebar-agent-tabs](#sidebar-agent-tabs-user-agents-orchestrators-and-workers-tabs)); do not
  add a show/hide toggle back.
- **Verify:** `(cd packages/protocol && npx vitest run src/board-agents.test.ts)`,
  `(cd packages/app && npx vitest run src/board-agents src/workspace-tabs/agent-visibility.test.ts src/task-navigation/use-archived-tasks.test.ts)`,
  `(cd packages/server && npx vitest run src/server/websocket-server.notifications.test.ts)`
  (all in the update script), and the plugin suite. Needs a desktop build and install plus
  `plugin reload power-workboard`; the app part needs no daemon restart. The push gate
  runs from the next daemon restart. In the app: start a board task; no tab opens and finishing
  sends no GNOME notification. It shows under Orchestrators, and its subagents under Workers. A
  board agent waiting for input lights neither the favicon nor the dock badge. The card's agent
  link and Command Center still open it. The Projects Assistant chat still shows and notifies.

## status-bar: an IDE-style status bar at the bottom of the window, starting with the Projects Assistant

- **Added:** 2026-11-18
- **Commit:** `custom: IDE-style status bar with plugin items, Projects Assistant moved there`
- **Why:** The Projects Assistant status row from [assistant-quick](#assistant-quick-talk-to-the-projects-assistant-from-any-screen-with-a-clickable-ack-status-row)
  was squeezed into the left sidebar's footer. The user wants it in a bar of its own, like an
  IDE's status bar, which other items (git, tokens, network) can join later.
- **What:**
  - **The bar:** 24 px, at the bottom of the window on wide layouts. It starts at the left
    sidebar's right edge and runs to the window's right edge, under the route (content, bottom
    panel, right sidebar), which shrinks for it; the left sidebar still reaches the window bottom.
    Sidebar background with a top border, both themes. It renders only when some plugin has an
    item. Compact layouts have no bar (the phone keyboard and safe-area code assume the content
    reaches the screen bottom); the same items render as a row at the top of the mobile sidebar's
    footer (`placement: "drawer"`).
  - **Plugin API:** `client.addStatusBarItem({ id, title, side?, priority?, agentLabel?, Component })`.
    `side` is `left` (default) or `right`; a higher `priority` sits nearer the outer edge of its
    side. The `Component` gets the sidebar item props (`openScreen`, `openPopover`, `navigation`,
    `currentScreen`) plus `placement`, and renders one or more `StatusBarItem` kit entries
    (`@getpaseo/plugin/client/ui`: icon, icon color, label, tooltip, onPress, max label width).
    A popover opens above the pressed entry (a sheet on compact layouts). Like sidebar items, one
    contribution from several hosts shows once, from the current route's host.
  - **`agentLabel`:** agents carrying that label show their status in the item, so the status line
    under their composer ([agent-status-summary](#agent-status-summary-what-each-agent-was-asked-and-where-it-stands-under-the-composer))
    is hidden for them.
  - **Power Workboard:** the Projects Assistant item, leftmost (priority 100): a colored
    `MessageSquarePlus` that opens the quick message popover (the old **+**), the newest message's
    ack icon and sentence (press: the conversation at that message), and the assistant chat's
    status summary topic (press: the chat; hover: its status). It reads the chat agent through an
    agent subscription filtered by the `pwb/assistant-chat` label and claims that label, so the
    line under the assistant chat's composer is gone. On an app without `addStatusBarItem` the
    plugin still registers the old sidebar footer row.
- **Core files touched** (marked `CUSTOM(status-bar)`): `packages/plugin/src/client/contracts.ts`,
  `client/index.ts`, `client/ui.ts` (types); `packages/app/src/plugins/types.ts`, `evaluate.ts`,
  `react-native/ui.ts`, `sidebar-items/index.tsx` (two helpers exported); new
  `packages/app/src/plugins/status-bar/` (`model.ts`, `frame.ts`, `kit.tsx`, `index.tsx`);
  `packages/app/src/app/_layout.tsx` (`WorkspaceContentColumn`), `components/left-sidebar.tsx`
  (`statusBarInDrawer` on `SidebarFooter`), `composer/agent-status-line.tsx`; `.oxlintrc.json`
  (`status-bar/kit.tsx` on the `no-raw-pressable` allow-list, like `sidebar-header-row.tsx`).
- **Re-apply:** restore the SDK types and `addStatusBarItem` in `evaluate.ts` next to
  `addSidebarFooterItem`; copy `plugins/status-bar/` back (it mirrors `plugins/sidebar-items/`:
  environment, error boundary, popover root and anchor, host navigation); in `_layout.tsx` wrap
  the content `View` of `workspaceChrome` in a column with `<PluginStatusBar placement="bar" />`
  under it on wide layouts; render `<PluginStatusBar placement="drawer" />` at the top of the
  mobile sidebar's footer; make `AgentStatusLine` return null when
  `statusBarOwnsAgentStatusLine(plugins, labels)`.
- **Verify:** `(cd packages/app && npx vitest run src/plugins/evaluate.test.ts src/plugins/status-bar/model.test.ts --bail=1)`
  (in the update script) and the plugin suite (`tests/assistant-quick.test.ts`). Needs an app
  build and install, then a `plugin reload power-workboard`. In the app: a thin bar runs along the
  bottom right of the left sidebar, in light and dark themes, with or without the right sidebar
  and the bottom panel; the sidebar footer no longer has "Projects Assistant status". In the bar:
  the colored message icon opens the message box; after Send the check/warning/X and the sentence
  appear; pressing the sentence opens the assistant chat at that message; the topic after it opens
  the chat, and that chat has no line under its composer.

## plugin-sync: install the fork's plugins on every update

- **Added:** 2026-11-18 (based on upstream 0.11.0-beta.2, `b5b43edd6`)
- **Commit:** `custom: install the fork's plugins on every update`
- **Why:** Only Power Workboard was installed automatically; the rest was a manual README list that
  drifted from what the daemons actually run.
- **What:** `custom/plugins.json` lists every plugin with its source (directory, registry, npm
  version, or git `ref`). `custom/scripts/sync-plugins.mjs --home <home>` installs what a home
  lacks, and the update script runs it for each home in `PASEO_HOMES`. A running daemon installs
  through the CLI; a stopped one gets directory plugins written into `config.json`, and npm, registry,
  and git sources wait for a run with the daemon up. Plugins already in `config.json` are left as
  they are, enabled or not. A plugin the user removed stays removed through
  `<home>/custom-plugins-applied.json`. `warp` installs only where the Warp web checkout exists.
  Turns `pluginsEnabled` on (and reloads a running daemon) when it was off.
- **Core files touched:** none.
- **Re-apply:** Re-add the "Installing the fork's plugins on each daemon" loop in
  `custom/update-paseo-source-and-apply-customization.sh` and the sync test in its customization
  tests step.
- **Verify:** `node --test custom/scripts/sync-plugins.test.mjs`, then
  `node custom/scripts/sync-plugins.mjs --home ~/.paseo --dry-run`.

## auto-archive-skip-pinned: pinned sessions are never auto-archived

- **Added:** 2026-11-18
- **Commit:** `custom: auto-archive skips sessions pinned in the Tasks sidebar`
- **Why:** [auto-archive-closed](#auto-archive-closed-archive-sessions-that-stay-closed-for-days)
  and [auto-archive-worktrees](#auto-archive-worktrees-a-worktree-whose-chats-are-all-archived-and-whose-branch-is-merged-is-archived)
  archived sessions the user pinned on purpose. The pins lived only in the app, so the daemon
  could not tell.
- **What:**
  - Each app reports its [task-pins](#task-pins-pinned-sessions-under-the-tasks-filters) to every
    host as the agent label `paseo.pinned.<clientId>` (`true`/`false`), the same way
    `idle-open-tab` reports open tabs. Per-client labels let desktop and phone keep their own pins
    on one daemon; each host only gets labels for its own agents (Personal and TELUS stay apart).
    An archived agent still marked `true` gets `false`, so a pinned chat the user archives by hand
    releases its worktree; unarchiving writes `true` again. Gated on the `autoArchiveSkipPinned`
    server_info feature.
  - The daemon skips an agent while any pin label is `true` (also in the pre-archive re-check),
    and a pinned child keeps its parent out of the cascade. The worktree pass keeps a worktree
    while any of its chats, archived or not, has a pin label `true`.
  - Pin-only label patches don't bump `updatedAt`, so pinning doesn't move the session in Tasks.
    When a patch removes the last pin, `applyLabelPatch` stamps `paseo.unpinned-at` (ISO), and the
    sweep waits a full threshold from it, unprompted agents included.
  - Manual archive ignores pins.
- **Core files touched:** `packages/protocol/src/agent-labels.ts` (label helpers, `stampUnpin`),
  `packages/protocol/src/messages.ts` (feature flag), `packages/server/src/server/websocket-server.ts`
  (feature flag), `agent/agent-manager.ts` (`applyLabelPatch`, `isIdleTabLabelOnlyPatch`),
  `agent/auto-archive-closed/index.ts`, `bootstrap.ts` (facts), `packages/app/src/app/_layout.tsx`
  (`PinnedTaskLabelsReporter`), `docs/agent-lifecycle.md`. New files:
  `packages/app/src/task-navigation/pinned-task-labels.ts` (+ test), `use-pinned-task-labels.ts`.
- **Re-apply:** add the pin label helpers next to `IDLE_TAB_LABEL_PREFIX`, call `stampUnpin` at the
  end of `applyLabelPatch`, accept the pin prefix in `isIdleTabLabelOnlyPatch`, add `pinned` and
  `unpinnedAt` to `AutoArchiveRecord` and `pinned` to `AutoArchiveWorkspaceAgent` and fill them from
  the labels in bootstrap. In the app, copy the idle-open-tab reporter with the pinned-tasks store
  as input. Grep `CUSTOM(auto-archive-skip-pinned)`.
- **Verify:** `(cd packages/server && npx vitest run
src/server/agent/auto-archive-closed/auto-archive-closed.test.ts --bail=1)`,
  `(cd packages/server && npx vitest run src/server/agent/agent-manager.test.ts -t "pin label")`,
  `(cd packages/app && npx vitest run src/task-navigation/pinned-task-labels.test.ts)`. Needs an
  app build and a daemon restart. Then pin a session and run
  `paseo inspect <id>`: its labels show `paseo.pinned.<clientId>: true`; unpin and
  `paseo.unpinned-at` appears.

## history-subagents-toggle: History hides delegated sub-agents unless asked

- **Added:** 2026-11-18
- **Commit:** `custom: History "Include sub-agents" checkbox, off by default`
- **Why:** Delegated sub-agents (labels carrying `paseo.parent-agent-id`) appeared in History as
  their own rows, mixed with top-level sessions and drowning them.
- **What:** An "Include sub-agents" checkbox under the History search field, off by default
  (English only, state per History screen). Off hides sub-agents on the Active and Archived tabs,
  in name/content search results, and from the "Ask AI" candidates; on shows them. The app sends
  `includeSubagents` on `fetch_agent_history_request` (part of the query key, so toggling
  refetches) and on `history.ai_search.request`. The daemon drops delegated agents only when the
  field is explicitly `false`, before the cursor and page limit (pages are never sparse) and
  before the AI candidate collection; CLI, MCP and older clients that omit it keep today's
  behaviour. A host that predates the field ignores it and still lists sub-agents.
- **Core files touched:** `packages/protocol/src/messages.ts` (`includeSubagents` on
  `FetchAgentHistoryRequestMessageSchema` and `HistoryAiSearchRequestSchema`),
  `packages/server/src/server/session.ts` (`listFetchAgentsEntries`, `handleHistoryAiSearch`,
  `isDelegatedAgent` import), `packages/client/src/daemon-client.ts` (`fetchAgentHistory`,
  `searchHistoryWithAi` forward it), `packages/app/src/hooks/use-agent-history.ts`,
  `hooks/use-history-ai-search.ts`, `history-search-tabs/use-history-search-tabs.ts`,
  `screens/sessions-screen.tsx`. New file: `components/history-include-subagents.tsx`.
  Tests: `session.workspaces.test.ts`, `use-agent-history.test.ts`.
- **Re-apply:** Add the optional boolean to both request schemas and forward it in the client. In
  `listFetchAgentsEntries`, right after the `archivedOnly` filter, drop
  `isDelegatedAgent(agent)` when `request.includeSubagents === false`; do the same on the agents
  list in `handleHistoryAiSearch`. In `useAgentHistory` / `useHistoryAiSearch` take
  `includeSubagents` (default false), add it to the query keys and requests, and keep a
  `useState(false)` in `SessionsScreenContent` feeding both plus the checkbox. Grep
  `CUSTOM(history-subagents-toggle)`.
- **Verify:** `cd packages/app && npx vitest run src/hooks/use-agent-history.test.ts` and
  `cd packages/server && npx vitest run src/server/session.workspaces.test.ts -t
"fetch_agent_history_request"`. Needs a daemon restart: then History lists no sub-agents on either
  tab until the box is ticked, and Ask AI never cites one while it is off.

## tasks-mode-hide-workspace: in Tasks mode, search results lead with the session, not the workspace

- **Added:** 2026-11-18
- **Commit:** `custom: Tasks mode drops the workspace from History rows and Ctrl+K`
- **Why:** Tasks mode navigates by session, not by workspace, so the workspace name in front of
  every History row ("Set git origin remote › …") was noise, often the same name on every row.
- **What:** With Tasks mode on (`useTaskNavigationStore().enabled`), History rows (Active,
  Archived, search tabs and Ask AI results, all `AgentList`) drop the workspace name and the `›`,
  and start with the provider icon and session title; project, branch and time columns stay. In the
  Command Center (Ctrl+K), the Workspaces section is gone and a session row's subtitle names its
  project instead of its workspace.
  Workspaces mode is unchanged.
- **Core files touched:** `packages/app/src/components/agent-list.tsx` (`SessionRow` reads the
  store; new `SessionRowLead`), `packages/app/src/command-center/command-center.tsx`
  (`useBuiltInRows`: `workspaceTitleByKey` maps to the project name in Tasks mode).
- **Re-apply:** In `SessionRow`, wrap the workspace `HighlightedText` + `ChevronRight` + title in a
  component that renders only the title when Tasks mode is on, and don't render the phone's second
  title line then. In `useBuiltInRows`, read `tasksMode` and use `workspace.project.name` instead
  of `workspace.title` for the agent subtitle map (add it to the memo deps); in
  `useBuiltInSections`, leave out the `workspaces` section when Tasks mode is on. Grep
  `CUSTOM(tasks-mode-hide-workspace)`.
- **Verify:** `cd packages/app && npx vitest run src/command-center`. In the app, turn Tasks mode
  on: History rows begin with the session title; Ctrl+K has no Workspaces section and its session
  rows show the project under the title.

## shell-row-loading: a background shell's row keeps loading while the shell runs

- **Added:** 2026-11-18
- **Commit:** `custom: a background shell's timeline row keeps loading while the shell runs`
- **Why:** A Bash with `run_in_background: true` (and a long command Claude Code moves to the
  background) returns its tool result at once ("Command running in background with ID …"), so the
  `Shell <command>` row went static while the build still ran; only the `1 shell` chip said
  otherwise. A foreground Shell already arrives `running` and shimmers like any tool; the
  probe that showed it: Claude Code sends `task_started` (`local_bash`, `tool_use_id`) for both,
  and the tool result only at the end for the foreground one.
- **What:** Each background tool in `backgroundTasks` (see
  [background-tools](#background-tools-a-chip-for-background-shells-and-monitors-and-the-tab-stays-working))
  carries the optional `toolCallId` of the call that started it, read from `task_started`. In the
  app, a tool row whose `callId` is in the agent's live list shows the loading shimmer after the
  call completed, and stops when the task leaves the list (it ends or is stopped). The X of
  [tool-cancel](#tool-cancel-x-on-a-running-tool-stops-the-agents-run) stays only on a row whose
  own call runs: it interrupts the agent's run, which would not stop the background shell. A
  `Monitor` row gets the same treatment, since it is listed the same way. Inside a collapsed
  overview group only the group's own status counts.
- **Core files touched** (marked `CUSTOM(shell-row-loading)`): protocol `messages.ts`
  (`AgentBackgroundTaskPayloadSchema.toolCallId`), server `agent-sdk-types.ts`,
  `providers/claude/wake-tasks.ts` (`mapClaudeBackgroundTools` third argument),
  `providers/claude/agent.ts` (`backgroundTaskToolCallIds`, filled in `observeBackgroundToolStart`,
  pruned and cleared with the commands); app `tool-calls/presentation.ts`
  (`resolveToolCallActivity`), `components/message.tsx` (`ToolCall` `isBackgroundActive`),
  `agent-stream/view.tsx` (`ToolCallSlot` subscribes through `useIsBackgroundToolCallActive`),
  `background-tools/presentation.ts` (`isBackgroundToolCallActive`); new
  `background-tools/use-active-tool-call.ts`.
- **Re-apply:** Add the optional field to the background task schema and type, keep a task id →
  `tool_use_id` map beside `backgroundTaskCommands` and pass it to `mapClaudeBackgroundTools`. In
  the app, give `ToolCallSlot` `agentId` and `backgroundCallId` (the agent tool call's `callId`),
  read the boolean with the store hook, and let `ToolCall` take `isLoading` and the cancel gate
  from `resolveToolCallActivity`.
- **Verify:** Needs a daemon restart (the daemon sends the new field) and an app build. Tests:
  `tool-calls/presentation.test.ts` (in the update script), `background-tools/presentation.test.ts`,
  `wake-tasks.test.ts`, `agent.background-stop.test.ts`. In the app: ask an agent to run
  `python3 -c "import time; time.sleep(60)"` in the background; its `Shell` row shimmers until the
  shell exits (or until you stop it from the chip), then turns static. A foreground run of the same
  command shimmers until its result arrives, with the X on hover.

## resource-pools: Power Workboard project orchestrators first, shared pools and a RAM floor

- **Added:** 2026-11-18
- **Commits:** `custom: Power Workboard project orchestrators come first, with shared resource pools and a RAM floor`,
  then `custom: Power Workboard pools wait for the RAM to settle, queue delivery fixes and give slots in column order`,
  then `custom: Power Workboard pools flag a stuck fix, reorder orchestrators and translate the fix wait`.
- **Why:** One orchestrator per project stays the model, but some projects compete for the same
  machine resource (two Unity checkouts can't both open an Editor; each one eats 10–17 GB of
  RAM). Limits shared between orchestrators cover that without an orchestrator per group. The
  Default ("All projects") orchestrator can then stay on for projects that have none of their own.
- **What:**
  - **Ownership:** a task with no orchestrator chosen goes to its project's orchestrator (the
    first of that project in the list), even when it is disabled, outside its schedule or held
    by its pool. A second orchestrator of the same project takes only the tasks chosen for it,
    so it can't get around the first one's pool. The list order decides who is first:
    `orchestrator-move` swaps an orchestrator with its neighbour (arrows on each row). With 2+
    orchestrators in a project, the row says which takes the unassigned tasks, and a disabled
    first one with tasks waiting gets a warning. Only a project with no orchestrator of its own
    leaves its tasks to the All projects ones; among those, a task the first can't take now goes
    to the next, so put every All projects orchestrator that shares a resource in the same pool
    (`owns()` in `server/workboard.ts`).
  - **Pools:** `settings.pools[{id, name, maxConcurrent, minFreeRamPercent}]` and `poolId` on the
    orchestrator, both optional with defaults, so stored v9 data loads as is (no schema bump).
    A task starts only with a free slot in its orchestrator and in its pool; the pass counts the
    pool's slots across all its orchestrators, night tasks included. Each pass first sets up
    every orchestrator's run and window, then goes down the columns, so a pool's free slot goes
    to the top card of any of its orchestrators, not to the first orchestrator in the list.
    Pools are saved with their own `pools-save` mutation; the board settings save keeps them,
    removing a pool takes its orchestrators out of it, and saving an orchestrator with an
    unknown pool fails.
  - **Slots:** an orchestrator's slots are its starting and running tasks plus any agent of its
    finished tasks that is in a turn again (woken by the Projects Assistant's direct message or
    by the user in the chat), so no new task starts beside it. An agent waiting on a permission,
    or `running` only because it awaits background work (`turnActive: false` from the host),
    doesn't count: it could hold a limit of 1 for hours. The assistant's direct message itself
    is not held back.
  - **Delivery fixes and pools:** without a pool a failed check or a merge conflict goes back to
    the task's agent at once, as before; the finished task's slot already went to the next
    card. In a pool, a finished task keeps its pool slot while its delivery is `verifying`,
    `committing`, `merging` or `fixing`, so its fix never loses its turn to a new task (a merge
    waiting for a clean base checkout keeps it too, up to an hour). The fix then waits only for
    the pool's RAM floor or settle time: the delivery stays in `fixing` with `queuedFix` (the
    prompt, `since`, and the structured `hold`) and the hold's English text as its detail (for
    the Projects Assistant), and each pass sends the waiting fixes, oldest delivery first, before
    it starts new tasks. After `FIX_WAIT_LIMIT_MS` (30 minutes) the delivery goes to Needs you
    with reason `fix-waiting`, which wakes the assistant; the fix stays queued there, keeps the
    task's pool slot and, when the pool lets it, goes out and puts the delivery back in `fixing`. A fix the user overtook (another
    delivery action, or the task running again) is dropped and its open auto-fix attempt closed
    with outcome `dropped` (`agent-error` when the agent can't be reached). The Dashboard shows
    why a fix waits in its Running row and in the `fix-waiting` card, in English or pt-BR
    (`client/assistant/dashboard-strings.ts`; the hold templates are in `client/hold-format.ts`).
  - **RAM floor:** `server/resources.ts` reads `MemAvailable`/`MemTotal` from `/proc/meminfo` once
    per pass when some pool has a floor. Under the floor nothing of the pool starts. An unreadable
    reading (no `/proc/meminfo`) never holds a pool. The agent opens Unity minutes after it starts,
    so after each start (or fix sent) in a pool with a floor nothing else of the pool starts for
    `RAM_SETTLE_MS` (5 minutes): at most one start per pass, and the next one sees the RAM the
    first agent took. A pool without a floor starts all its free slots at once.
  - **Why it waits:** `orchestratorStatus[id].hold` (`pool` full, `ram` with the numbers, or
    `settle` with the time it ends) when the orchestrator would take its waiting tasks now
    (enabled, with a run or an open window) and has room of its own; a Manual orchestrator
    without a run shows none. The snapshot RPC rereads the RAM on each board poll (1.5 s), so
    the RAM shown is current, not the last pass's. The list row and the orchestrator's Overview
    show it, and the log gets one line when a `pool` or `ram` hold starts ("Waiting: pool "Unity"
    is full (1/1)", "Waiting for RAM: 10% free, pool "Unity" needs 20%"); the routine `settle`
    wait is not logged.
  - **Night power-off:** a night task held by its pool (full or under the RAM floor) still counts
    as waiting, so the power-off waits until it starts or the night window closes. A fix waiting
    in `queuedFix` (in `fixing` or on Needs you as `fix-waiting`) also blocks the power-off.
  - **UI:** Orchestrators tab, **Resource pools** section (name, at a time, min. free RAM %, Save
    pools); the orchestrator's General tab gets a **Pool** chip row once a pool exists.
- **Core files touched:** none (plugin only).
- **Re-apply:** nothing to re-apply; the plugin is self-contained.
- **Tests:** `tests/resource-pools.test.ts` (project orchestrator before Default, disabled project
  orchestrator, a pool of 1 across two orchestrators, the RAM floor with a fake reader, an
  unreadable RAM, removing a pool, settings save keeps pools, v9 data without pools,
  `/proc/meminfo` parsing, hold text; RAM settle with a fake clock, a pool without a floor, no
  hold for a Manual orchestrator and the RAM reread, the slot going to the top card, a second
  orchestrator of the project, a fix sent at once without a pool, a fix waiting for the RAM on
  the slot its task kept, a new task kept off the slot of a task whose check runs, an agent in a
  turn taking a slot and one waiting on a permission or background work not; a fix waiting 30
  minutes going to Needs you and still going out, a dropped or unreachable queued fix closing its
  attempt, moving orchestrators, the fix wait texts in en/pt).
- **Verify:** `(cd custom/plugins/power-workboard && npx tsc --noEmit && npx vitest run --bail=1)`.
  After `plugin reload power-workboard`: Orchestrators tab > Resource pools > New pool, set At a
  time 1, Save pools; put two orchestrators in it (General > Pool); with a task Ready to start in
  each project only one starts (the one higher in the column) and the other's row says the pool
  is full. With a min. free RAM % set and At a time 2, a second task waits about 5 minutes after
  the first starts, and the row says it waits for the RAM to settle. With two orchestrators of
  one project, the first row says it takes the unassigned tasks; disable it with a task Ready to
  start and its row warns; the up arrow on the second makes it first, and it takes the task.

## report-card: a task agent's `<report>` block shows as a card in the agent chat

- **Added:** 2026-11-18
- **Commit:** `custom: show task agents' <report> block as a card in the chat`
- **Why:** Board task agents end every final reply with `<report>{json}</report>`. The chat showed
  it as a paragraph of raw JSON with the tags stripped and loose path links, at the end of every
  final reply and again after a TLDR.
- **What:** The Power Workboard plugin registers a timeline transformer on `assistant_message`.
  When a reply's last `<report>` block parses against `reportSchema` (and is not quoted in a code
  fence or inline code), the reply becomes up to three plugin rows: the text before the block
  (host `Markdown`, same engine and file links as the chat), a card, and any text after. The card
  has a status badge with its own icon (done green, needs_input amber, blocked and failed red), the
  summary, the question highlighted, checks with ✓/✗, changed files collapsed with the count in the
  title (paths as inline code, so the chat links them), and risks with a warning icon. Labels come
  from the Reports page strings (English, pt-BR). An invalid or missing block keeps the reply as it
  was. Any agent qualifies when the block parses, not only board agents. The rows carry no `id`
  (since timeline-transformer-agent): fixed ids (`before`, `card`, `after`) collided when a chat
  had two cards; the host now keys them by the source message.
- **Core files touched:** none. Plugin files: `shared/task-report.ts` (block finder, parser,
  mapping to rows; `server/assistant/report.ts` now uses its finder),
  `client/assistant/TaskReportCard.tsx`, `index.client.tsx` (registration),
  `client/assistant/reports-strings.ts` (`filesChanged`), `tests/task-report.test.ts`.
- **Re-apply:** Plugin-only. The pinned SDK types lack `Markdown` in `@getpaseo/plugin/client/ui`,
  so the card reaches it with a cast and falls back to plain text. Grep `CUSTOM(report-card)`.
- **Verify:** `cd custom/plugins/power-workboard && npx tsc --noEmit && npx vitest run
tests/task-report.test.ts`. Needs only `paseo plugin reload power-workboard`: then open a board
  task agent's chat; its final reply ends in the card instead of JSON. Switch theme to check both.

## board-desk-links: Dashboard, Conversations and Reports links in the Power Workboard

- **Added:** 2026-11-18. **Replaced** on 2026-11-19 by
  [workboard-inner-pages](#workboard-inner-pages-the-projects-assistant-pages-are-tabs-inside-power-workboard):
  the pages are tabs of the board, so the links and their files (`client/assistant/desk-links.ts`,
  `DeskLinks.tsx`, `tests/board-desk-links.test.ts`) are gone. Nothing to re-apply.

## workboard-inner-pages: the Projects Assistant pages are tabs inside Power Workboard

- **Added:** 2026-11-19
- **Commit:** `custom: Projects Assistant pages become tabs inside the Power Workboard`
- **Why:** The Desk header had five plugin chips (Power Workboard, Projects Assistant, Projects
  Dashboard, Projects Conversations, Projects Reports) beside the Desks. The user wants only Power
  Workboard there, with the other four in its own tab bar.
- **What:** The board's tab bar reads Board | Orchestrators | Assistant | Dashboard |
  Conversations | Reports, then any orchestrator tabs (pt-BR: Assistente, Painel, Conversas,
  Relatórios). Each tab renders the screen the chip used to show (`ChatLauncher`,
  `DashboardScreen`, `ConversationsScreen`, `ReportsScreen`), in every host of the board: the Desk
  chip, the workspace tab from + / "Open Power Workboard tab", and the sidebar route. The four
  are no longer plugin surfaces.
  - **Links between pages** (`showReport`, `showConversation` in `client/assistant/nav.ts`) call
    `navigation.openDeskSurface(<page surface id>)`; the board hands its pages a wrapped navigation
    (`withPageNavigation` in `client/assistant/workboard-pages.ts`) that switches its own tab
    instead, so they work in every host.
  - **Assistant** opens the chat agent like the chip did; once it is open the board goes back to
    the tab it came from, so returning to Power Workboard does not reopen the chat. For the same
    reason nothing asks for this tab: `requestedTab` refuses it, and the migration and
    `openDeskSurface("projects-assistant-chat")` select Power Workboard with no tab. A stored
    `assistant-chat` would reopen the chat on every click of the chip, because the Desk unmounts
    the board before it can report another tab.
  - **The Desk remembers the tab:** the board reports Board, Orchestrators, Dashboard,
    Conversations and Reports through `navigation.setDeskWorkboardTab`, and the Desk passes it back
    as `params.tab`. The stored state migrates (version 3): a selected page chip becomes Power
    Workboard on that tab; the page chips' open flags are dropped.
  - **Command Center** "Projects Reports" opens the Power Workboard page with the params
    `tab: "reports"` and a fresh `request` (`openScreen`, cast: the pinned plugin types predate
    it). The board switches tabs whenever the tab or `request` changes (`tabRequestKey`), so
    running the item again on a board already on that route goes back to Reports. The
    assistant's status bar entries open agents, not pages, so they did not change.
- **Core files touched:** `packages/app/src/task-navigation/desk-workboard-model.ts`
  (`DESK_SURFACES` down to Power Workboard, `WORKBOARD_INNER_PAGES`, the version-3 schema and
  migration, `resolveDeskSurfaceTarget`), `desk-workboard.tsx` (store `tab`, `openSurface`,
  `setTab`, the two navigation extras, `params`), `desk-workboard.test.ts`; marked
  `CUSTOM(workboard-inner-pages)`. Plugin: `client/assistant/workboard-pages.ts`,
  `client/Orchestrators.tsx` (`WorkboardTabs`), `client/WorkboardScreen.tsx`,
  `client/assistant/ChatLauncher.tsx` (`onOpened`), `client/assistant/nav.ts`, `index.client.tsx`,
  `tests/workboard-pages.test.ts`.
- **Re-apply:** In the app, keep only the Power Workboard entry in `DESK_SURFACES`, map the old page
  ids in `WORKBOARD_INNER_PAGES`, add `tab` to the persisted store with a version bump and pass it
  to the surface as `params.tab`. In the plugin, grep `CUSTOM(workboard-inner-pages)`.
- **Verify:** the app's `src/task-navigation/desk-workboard.test.ts` and the plugin suite
  (`tests/workboard-pages.test.ts`), both in the update script.
  Needs `paseo plugin reload power-workboard` and an app build and install. In Tasks mode the
  header shows only Power Workboard beside the Desks; its tab bar has the four pages; Dashboard >
  "Open report" switches to Reports at that ticket; Assistant opens the chat agent; switch to
  Reports, leave to a Desk and come back: Reports is still selected. The Power Workboard
  workspace tab has the same tabs. Command Center > "Projects Reports" opens the board on Reports.

## task-checkpoints: long Power Workboard tasks save progress and resume on their own

- **Added:** 2026-11-18
- **Commit:** `custom: Power Workboard long tasks save checkpoints and resume on their own`
- **Why:** A ticket that does not fit in one agent session either ended as a fake `done` or
  held its orchestrator slot while waiting for CI. Question 2 of the orchestration proposal
  (Notion, 2026-11) picked checkpoints first, before epics with subtasks.
- **What:** A new report status `checkpoint` with `progress {done[], next[]}`, `resumeAfter?` and
  `waitingFor?`. The engine stores the checklist in `assistant.progress[taskId]`, commits the
  partial work only when the task runs in its own worktree (never a merge into the base; a task
  in the project checkout logs "not committed"), and sets the orchestration to `queued` (next
  pass) or `waiting` with `resumeAt`. Neither holds a slot unless its agent runs a turn anyway. A
  checkpoint during an auto-fix ends that fix's delivery and brings the card back to In progress. The task stays in In
  progress; each pass resumes due tasks before Ready to start ones, whatever the schedule window,
  inside the orchestrator and pool limits. The live agent gets the checklist; a gone agent is
  replaced by one whose prompt carries a handoff (ticket, checklist, last summary, branch).
  A resume whose agent can't be reached goes to Needs you as `agent-error`.
  `maxCheckpoints` per orchestrator (default 5): the 6th checkpoint, or two in a row without a new
  done item (one with `waitingFor` doesn't count), goes to Needs you as `stalled`; Continue task
  resets the count. A waiting task dragged out of In progress stops waiting. A night task waiting
  at a checkpoint keeps the night power-off waiting and stays a night task when it resumes. UI: card badge and expandable checklist and log, Dashboard
  Running split into running and waiting, the report card's checklist, the orchestrator field.
- **Core files touched:** none. Plugin files: `shared/assistant.ts`, `shared/model.ts`,
  `shared/task-report.ts`, `server/workboard.ts` (`checkpointReached`, `startReady` resumes,
  `continueTask` handoff), `server/orchestrator.ts` (report instructions, resume and handoff
  prompts), `server/assistant/views.ts`, `server/assistant/chat.ts` (`board_get_task`),
  `client/checkpoint-format.ts`, `client/WorkboardScreen.tsx`, `client/Orchestrators.tsx`,
  `client/assistant/DashboardScreen.tsx`, `client/assistant/TaskReportCard.tsx`, strings, and
  tests (`assistant-engine`, `assistant-report`, `task-report`, `checkpoint-format`).
- **Re-apply:** Plugin-only. Grep `CUSTOM(task-checkpoints)`. **Rollback:** an older plugin's
  schema rejects the board file while a task is `waiting`, or an attempt/delivery holds a
  `checkpoint` value (status, outcome, trigger, reason `stalled`, history kind). Before you
  reinstall an older plugin, let the waiting tasks resume and finish, or edit
  `plugin-settings/power-workboard` (after a backup) to turn `waiting` into `queued` and drop
  `checkpoint`/`stalled` values.
- **Verify:** `cd custom/plugins/power-workboard && npx tsc --noEmit && npx vitest run
tests/assistant-engine.test.ts tests/checkpoint-format.test.ts`. Needs only `paseo plugin reload
  power-workboard`. Then give an orchestrator a task the agent ends with a `checkpoint` report:
  the card stays in In progress with "1/3 · checkpoint 1" and the same agent continues; with
  `resumeAfter` the card says "waiting until HH:MM" and the Dashboard lists it under Waiting.

## question-click-to-answer: a single-select option answers on click

- **Added:** 2026-11-18 (based on `custom` at `c44169a7e`)
- **Commit:** `custom: single-select questions answer on the option click`
- **Why:** In the agent's question card (AskUserQuestion) the user picked an option and then had to
  click Submit too. In sequences of questions that doubled the clicks on every one.
- **What:** A click (or Enter on the focused option) on a single-select option is the answer. On a
  question that isn't the last it moves to the next one, as before. On the last (or only) question
  it sends every answer; if an earlier question is still unanswered (the user jumped ahead with
  the tabs), it opens that one instead. Clicking the picked option again keeps it selected (it used
  to clear it) and moves on or sends. Multi-select, the "Other" text answer and Dismiss still
  use Submit/Next and Dismiss, which stay on screen (Submit also shows the sending spinner).
  Enter on a focused option used to throw: react-native-web passes the raw `KeyboardEvent` to
  `onPress`, without `nativeEvent`.
- **Core files touched:** `packages/app/src/components/question-form-card.tsx` (`toggleOption`,
  `submitAnswers`, `isNonAnsweringClick`), `packages/app/src/components/question-form-card-core.ts`
  (`resolveSingleSelectAnswerStep`), plus tests in `question-form-card-core.test.ts` and
  `question-form-card.browser.test.tsx`.
- **Re-apply:** Grep `CUSTOM(question-click-to-answer)`. In the card's option handler, a
  single-select click always selects (no toggle-off), then calls `resolveSingleSelectAnswerStep`
  with the new selections: `show` sets the active question, `submit` sends the answers built from
  those new selections (not from state, which hasn't re-rendered yet). In `isNonAnsweringClick`,
  return false when `event.nativeEvent` is missing.
- **Verify:** `cd packages/app && npx vitest run src/components/question-form-card-core.test.ts
src/components/question-form-card.browser.test.tsx`. App-only: needs a desktop build and install,
  no daemon restart. In the app, ask an agent a one-question AskUserQuestion: one click on an
  option sends it. With several questions, each click moves on and the last one sends.

## card-title-area: Power Workboard card titles open the description and show their area as a label

- **Added:** 2026-11-18 (based on `custom` at `1c82b8533`)
- **Commit:** `custom: Power Workboard card titles open the description and show their area`
- **Why:** Outside Draft the card title opened the workspace (hint "Open workspace"), which the
  user never wanted from the title. Titles were clipped to two lines, and most start with an area
  prefix ("Power Workboard: …", "Assets-board: …") that used up the visible part.
- **What:** Clicking the title opens the task modal (the same one as the card's Notes action) in
  every column; Open agent, the attention line and the workspace row still open the workspace.
  The title's hint is the whole saved title, in every column. `splitTitleArea` reads a leading
  `Area: rest` (first colon only, followed by a space; area of at most 4 words and 40 characters,
  without sentence punctuation, brackets, quotes or slashes, so URLs, times and long sentences
  stay whole): the card shows `rest` as the title and the area after the project (`paseo · Power Workboard`). Display only: the saved title, the task modal, search
  and filters keep the whole title.
- **Core files touched:** none. Plugin files: `client/board-utils.ts` (`splitTitleArea`),
  `client/WorkboardScreen.tsx` (`TaskCard` title and project line), `tests/card-title-area.test.ts`.
- **Re-apply:** Plugin-only. Grep `CUSTOM(card-title-area)`.
- **Verify:** `cd custom/plugins/power-workboard && npx tsc --noEmit && npx vitest run
tests/card-title-area.test.ts`. Needs only `paseo plugin reload power-workboard`. On the board, a
  card titled "Power Workboard: something" shows "something" with "paseo · Power Workboard"
  below; hovering the title shows the full title; clicking it opens the description, in Draft and
  in In progress.

## usage-limit: Power Workboard tasks and the Projects Assistant resume after the plan's usage limit resets

- **Added:** 2026-11-19 (based on `custom` at `763ec569c`)
- **Commit:** `custom: Power Workboard tasks and the assistant wake resume after the usage limit resets`,
  then `custom: Power Workboard usage-limit notices are read only at the start of a reply`, then
  `custom: Projects Assistant wake waits are scoped to the chat that hit the usage limit`
- **Why:** On 2026-11-18 three tasks ended with "You've hit your 5-hour limit · resets 11:30pm
  (America/Sao_Paulo)". The board took the reply as `no-report` and sent them to Needs you. The
  wake reached the assistant chat, which was on the same limit and did nothing, but `toldAt` was
  already stored, so nobody told it again and the tasks sat until the user wrote.
- **What:** `shared/usage-limit.ts` reads a limit notice: a reply (or the agent's `lastError`,
  never a valid `<report>`) of at most 400 characters that **starts** with it ("You've hit your …
  limit", "You're out of … usage", "Weekly limit reached", "Claude AI usage limit reached|<epoch>").
  A reply that only quotes one (a summary, the assistant telling about a task) is not a notice;
  matching anywhere in the text paused tasks on summaries and looped the assistant wake. The reset
  is a time or a date and time in the notice's IANA zone (else the local one), "resets in 2h 30m",
  or the epoch, read relative to when the notice was written (the agent's `updatedAt`, the wake's
  `toldAt`), so a notice read hours late keeps its own day. A task whose turn ends on it waits
  like a checkpoint (`status: waiting`, `checkpoint: true`, new `limited: true`, `resumeAt` =
  reset + 2 min, or notice + 1 h when unreadable): it stays in In progress, holds no slot, and is
  not in Needs you. It resumes through the checkpoint path (`dueTimer`/the periodic pass, and
  `start()` for a pause already due after a reload or a machine that was off), with "the usage
  limit has reset; continue" to the same agent (a new agent gets the handoff). Each pause counts in
  `limitPauses`; a turn that ends any other way, a failed or gone agent, a review continue and a
  card moved out of In progress reset it; a 4th pause in a row (`MAX_LIMIT_PAUSES` = 3) goes to
  Needs you as `usage-limit`. An agent in error on the limit pauses the same way instead of
  getting the "continue" nudges. While one of its tasks is paused, an orchestrator starts no new
  Ready to start task (it would hit the limit too; its log says so once); resumes still go.
  Assistant wake: each wake stores `wakeTurn {agentId, toldAt, taskIds}`; once that turn ends
  (checked on the refreshes and at start 30 s after the send, and by the next wake before it
  sends, so it never overwrites an unread turn), a reply that is a limit notice clears those
  tasks' `toldAt` and stores `wakeAt` plus `wakeAgentId`, the chat that hit it. Both the wait and
  the turn belong to that chat: Restart chat drops them, and the tasks that chat never read go
  back to the queue and are told to the new chat on the normal ~90 s wake, not at the old reset.
  A replaced chat's turn is never read as the current chat's. Data from before `wakeAgentId`
  existed (`null`) still holds the current chat, as before. Tasks told before a plugin reload are
  not told again:
  with `wakeTurn` stored, that case is covered without re-telling the chat on every reload. No new
  polling. UI: the card says "paused by
  the usage limit until HH:MM"; the Dashboard's Waiting rows say the same; new history kind,
  attempt outcome/trigger and Needs you reason `usage-limit`.
- **Core files touched:** none. Plugin files: `shared/usage-limit.ts`, `shared/model.ts`
  (`limited`, `limitPauses`), `shared/assistant.ts` (enums, `wakeAt`, `wakeAgentId`, `wakeTurn`,
  `runningItem.limited`), `server/workboard.ts` (`usageLimitReached`, `orchestrate`,
  `continueTask`, `armWake`/`wakeAssistant`/`checkWakeTurn`, `openChat`), `server/orchestrator.ts`
  (`usageLimitResumePrompt`), `server/host.ts` (`Agent.lastError`), `server/assistant/views.ts`,
  `server/assistant/chat.ts`, `client/checkpoint-format.ts` (`limitLine`),
  `client/WorkboardScreen.tsx`, `client/assistant/DashboardScreen.tsx`, strings, and tests
  (`usage-limit`, `assistant-engine`, `checkpoint-format`).
- **Re-apply:** Plugin-only. Grep `CUSTOM(usage-limit)`. **Rollback:** an older plugin rejects the
  `usage-limit` enum values in attempts, deliveries and history; let paused tasks resume first.
- **Verify:** `cd custom/plugins/power-workboard && npx tsc --noEmit && npx vitest run
tests/usage-limit.test.ts tests/assistant-engine.test.ts tests/checkpoint-format.test.ts`. Needs
  only `paseo plugin reload power-workboard`. Next time the plan's limit stops a task, its card
  stays in In progress with "paused by the usage limit until HH:MM", the Dashboard lists it under
  Waiting, and after that time the same agent continues.

## assistant-reply-protocol: the Projects Assistant ends replies with a `pwb` block the chat draws

- **Added:** 2026-11-19 (based on `custom` at `f9439fa66`)
- **Commit:** `custom: Projects Assistant replies end with a pwb block drawn as icons in its chat`;
  follow-up `custom: the próximo chip explains its values and keeps its controls beside the text`
- **Why:** The user (ADHD) wants to scan the assistant's chat fast: what was done, who moves next
  and whether they have to do anything, with the rest one click away. The format will keep
  changing, so it lives in one versioned doc.
- **What:** Protocol v1 in `custom/plugins/power-workboard/docs/assistant-reply-protocol.md`: a
  ` ```pwb ` block with `feito` (closed verb list, optional `[task id]`), `aviso`,
  `bloqueio`, `próximo` (closed enum) and `seu` (always last), details after `---`. The parser
  (`shared/reply-protocol.ts`) reads the last closed block, matches words without case or
  accents, and shows unknown keys and values as text. A timeline transformer turns a reply with a
  block into one plugin item that keeps the whole text, only when the chat's agent carries the
  `pwb/assistant-chat` label (the host passes the agent since
  [timeline-transformer-agent](#timeline-transformer-agent-plugin-timeline-transformers-see-the-chats-agent);
  before it, the renderer checked the label and other agents' replies lost the copy button). Other
  agents' replies stay untouched. A reply that also has a valid `<report>` keeps the report card. The card: an icon per verb, ⚠ warnings, red
  blockers, a `próximo`
  chip colored by value, `seu` highlighted when it is not `nada` (a small seal when it is), and a
  details expander (click pins it; resting the pointer opens it on desktop web; open from the
  start when there is a blocker) holding the `---` part and any text after the block. Text
  before the block stays visible as Markdown. A line with a task id is a link: it opens the Power
  Workboard on Reports with that ticket (the client's `openScreen` plus `requestReportTask`;
  Reports now also matches a short id prefix). The assistant's seed prompt (`ASSISTANT_ROLE`) and
  `CHAT_INSTRUCTIONS` ask for the block; the rule text is built from the parser's enums.
  **Follow-up (2026-11-20):** the `próximo` chip carries its legend — hovering it on desktop web,
  focusing it, or a long press on touch opens a compact panel with the six values, each with the
  chip's icon and color and a one-line description, the current one highlighted. The `seu` seal
  sits right after the chip instead of at the card's right edge, and each line's comment button
  follows its text, after the open (↗) link. The one-liners live in `NEXT_DESCRIPTIONS` next to
  `NEXT_VALUES`, and the protocol test compares them with the doc's `next-values` list.
- **Core files touched:** none. Plugin files: `shared/reply-protocol.ts`,
  `client/assistant/AssistantReplyCard.tsx`, `client/assistant/card-parts.tsx` (`inline`
  comment button), `client/assistant/nav.ts` (`openTaskReport`),
  `client/assistant/ReportsScreen.tsx` (short id), `client/assistant/TaskReportCard.tsx` (exports
  `MarkdownText` and `wash`), `index.client.tsx` (registration, before the report card's),
  `server/assistant/chat.ts`, `docs/assistant-reply-protocol.md`, `README.md`,
  `tests/reply-protocol.test.ts`. Outside the repo: the live
  `~/.paseo/plugin-data/power-workboard/profiles/assistant/system-prompt.md` got the same rule
  (it wins over the seed once it exists).
- **Re-apply:** Plugin-only. The agent check lives in the transformer and needs the host's
  `agent` input (timeline-transformer-agent); without it no reply becomes a card. Leave the item
  without an `id`: the host keys plugin items by that id as is, and a
  fixed one collides across replies. Changing the protocol means editing the doc and
  `shared/reply-protocol.ts` together and bumping the version; the test compares their lists.
  The chip legend's one-liners are `NEXT_DESCRIPTIONS`, next to `NEXT_VALUES`, and `nextLegend`
  pairs each value with `NEXT_LOOK`'s icon and tone; change them with the doc's `next-values`
  list. Grep `CUSTOM(assistant-reply-protocol)`.
- **Verify:** `cd custom/plugins/power-workboard && npx tsc --noEmit && npx vitest run
tests/reply-protocol.test.ts`. Needs only `paseo plugin reload power-workboard` (and a new
  assistant chat, or the next reply, to pick up the prompt). In the assistant's chat a reply ends
  in the card; hover the `próximo` chip to see the six values with the current one highlighted,
  then move the mouse away (on a phone, long press the chip); the `seu` seal sits next to the
  chip; the comment icon of a `feito` line sits right after its text and still opens the field.
  Hover or click "detalhes"; click a `feito` line with an id to land on that ticket in Reports. A
  task agent's chat still shows a `pwb` block as a code block (as Markdown). Check light and dark.

## workboard-chip-only: Power Workboard always opens on its Desk chip, with a status icon

- **Added:** 2026-11-19 (based on `custom` at `36f050171`)
- **Commit:** `custom: Power Workboard always opens on its Desk chip, which shows running and review status`
- **Why:** In Tasks mode the board had two homes: the fixed chip in the Desk header and a
  workspace tab inside a Desk (the sidebar row and the Command Center even opened a third, the
  plugin page). The user wants one place, and wants to see from any Desk whether board tasks are
  running or waiting for them.
- **What:**
  - **One place.** In Tasks mode, opening Power Workboard from the sidebar row, the Command
    Center ("Power Workboard", "Open Power Workboard tab", "Projects Reports"), a plugin
    `openScreen` (the assistant chat's `pwb` links, status bar and sidebar items) or the Desk's
    **+** menu reopens and selects the chip and shows the Desk (the last workspace's route, or the
    calling workspace's when none was shown yet). A
    screen `tab` param (or an old inner page id) picks the board's inner tab. The **+** entry and
    the "Open Power Workboard tab" command stay, as ways to reach the chip: from **+** the
    launching New tab closes and no board tab is created. Outside Tasks mode nothing changed: the
    sidebar row opens the plugin page and the panel opens as a workspace tab. Board tabs left open
    in a Desk from before stay until closed.
  - **Status icon.** The chip now has the plugin's Workflow icon with the agent tabs'
    `StatusIcon` overlay: the running ring while an orchestrator has a running task, the
    attention dot (the agent tab's "finished, look at it") when a task is in a review group, and
    the amber needs-input alert when a task is in the Projects Assistant's Needs you. One corner,
    so Needs you wins over Ready to review, which wins over running: the states that want the
    user hide the one that doesn't. A task still running keeps the blue ring turning under the
    mark that wins, so Needs you (or Ready to review) with something else running is amber (or
    green) and animated, not still. Nothing to show leaves the icon clean.
  - **Data.** The plugin answers `workboard.desk-status` with three counts
    (`shared/desk-status.ts`, computed from the snapshot and the assistant deliveries). Plugins
    have no server-to-client push and the board's own snapshot (300 KB+) is too heavy to poll with
    the board closed, so the chip asks for the counts every 3 s, only while the Desk is the
    focused screen and the app is visible (`useAppVisible`: `AppState` on iOS and Android, page
    visibility on web). After a failed ask (plugin not reloaded yet, reloading, board still
    starting) it waits 60 s: each failure logs an error on the daemon. It never stops, so a
    `plugin reload` heals the chip without remounting it. The app repeats the contract in
    `desk-workboard-model.ts`; a plugin without the RPC leaves the chip clean.
  - A select now bumps `revision` in the chip store; a Desk tab change in the same update (the
    **+** launcher closing, a route change) no longer deselects it.
- **Core files touched** (`CUSTOM(workboard-chip-only)` / `CUSTOM(workboard-chip-status)`):
  `packages/app/src/plugins/navigation.ts` (`openSurface`, `openWorkspacePanel`),
  `plugins/sidebar-items/legacy.tsx`, `plugins/sidebar-items/index.tsx` and
  `plugins/status-bar/index.tsx` (`openScreen`), `task-navigation/new-tab-menu.tsx`
  (`launchDeskTarget`), `task-navigation/desk-screen.tsx` (the chip's icon). Customization
  files: `task-navigation/desk-workboard-store.ts` (new; `openWorkboardInDesk`),
  `desk-workboard-model.ts`, `desk-workboard.tsx` (`DeskWorkboardChipIcon`). Plugin:
  `shared/desk-status.ts`, `shared/rpc.ts`, `server/workboard.ts` (`deskStatus()`),
  `index.server.ts`, `tests/desk-status.test.ts`.
- **Re-apply:** Every place that pushes a plugin surface route or opens a workspace panel calls
  `openWorkboardInDesk` / `openWorkboardPanelInDesk` first and returns when it answers true; find
  new ones with `rg "buildPluginSurfaceRoute\(|openWorkspacePanel\("` in `packages/app/src/plugins`.
  The store stays out of `desk-workboard.tsx` so `plugins/navigation.ts` can import it without a
  cycle through the plugin registry. In the chip, render `DeskWorkboardChipIcon` before the label.
- **Tests:** `packages/app/src/task-navigation/desk-workboard.test.ts` (open resolution, status
  rule: running, review, needs you, both, none; the mark's colour and ring for the four cases;
  poll interval and failure backoff),
  `desk-workboard-navigation.test.ts` (Command Center, screen with a tab, panel, no workspace
  shown yet, Desk +, outside Tasks mode), plugin
  `tests/desk-status.test.ts` (the counts).
- **Verify:** Needs `paseo plugin reload power-workboard` and an app build and install. In Tasks
  mode: click Power Workboard in the sidebar, in the Command Center, and in a Desk's **+**: each
  selects the chip, no tab appears in the Desk. Close the chip (×) and click the sidebar row: it
  comes back selected. With a task running, the chip's icon has the blue ring; with a task in
  Ready to review, a green dot; with one in Needs you, the amber alert. With a task running and
  another in Needs you, the amber alert keeps the blue ring turning around it. Light and dark.

## assistant-compact: the Projects Assistant chat restarts with a summary once its context is full

- **Added:** 2026-11-19 (based on `custom` at `36f050171`)
- **Commit:** `custom: Projects Assistant chat compacts itself into a new chat at 180k tokens`
- **Why:** The assistant chat runs for days and its context grows past 200k tokens, where it gets
  slow and expensive. The board and the assistant's memory already hold the durable state, so a
  new chat only needs the thread of the last few exchanges.
- **What:** New chat setting `compactAtTokens` (default 180 000, 0 turns it off), edited in
  Settings > Bruno's Customizations > Projects Assistant > Chat as "Compact at (tokens)". The
  chat's `agent_update`s (the host's unfiltered agent subscription already gets them; it now
  passes the agent id to `Workboard.agentUpdated`) arm a 15 s settle timer; the periodic pass re-arms it only while the last reading was at the limit or unknown, so
  there is no new polling. When it fires, `host.agentContext` reads the chat's activity,
  `lastUsage.contextWindowUsedTokens`, `lastUserMessageAt` and steer queue in one refresh. It goes
  ahead only when the chat is idle (not running, waiting on a permission or in error), nothing is
  queued, no board wake is pending, sending or unread (`wakeTurn` is read first), the chat is not
  waiting for the usage limit, and no quick message to it is pending (`QuickInbox.pending`). The
  summary comes from `askAgent` (a side question on a fork of the chat, so it stays out of its
  history and needs no second model setup), asking for open requests, decisions, tasks with ids
  and promises from the last three replies; if that fails, the last three replies and the user's
  messages between them are read from the timeline instead. Either is cut to 8 000 characters
  (about 2k tokens). Then, as Restart chat does, a new chat starts (`createChat`, shared with
  `openChat`) and the old one is archived, inside `serial`. The chat is checked again (quiet,
  same `lastUserMessageAt`) right before the new chat starts, which cancels the round, and right
  after, which archives the new chat (it only said "ok") and keeps the old one; either way the
  next idle tries again. A round that fails (no summary at all, the new chat does not start, or
  the archive fails) stores `compactRetryAt` 30 minutes out and records `chat-compact-failed`
  with the error; until then nothing summarizes the chat again, so a broken start cannot spend
  an Opus fork on ~180k tokens every minute. A compaction that works, and any new chat
  `openChat` starts (Restart chat, New conversation), clear it. The new chat's first message is `CHAT_RULES` (the instructions
  without the greeting) plus the summary in `<inherited-context>`, marked as background, with
  "reply only ok". `assistant.compact` stores the new chat and, after its first turn, its size
  (`bornTokens`): a chat born at or above the limit is never compacted again, and one born below
  it is compacted only after growing 10% of the limit since then, so a chat born just under the
  limit does not restart on every turn. History kind `chat-compacted` ("Chat compacted: N tokens → new chat", the summary
  as detail) is filed under task id `assistant-chat` (`CHAT_HISTORY_TASK_ID`), so Reports shows
  one "Projects Assistant chat" row. The chat shows nothing about it. Board wakes read
  `chatAgentId` when they send, so they reach the new chat.
- **Core files touched:** `packages/app/src/screens/settings/bruno-customizations/projects-assistant-model.ts`
  (`compactAtTokens` in the mirror schema, `patchChatSettings` parses it as text),
  `projects-assistant-page.tsx` (the input), `projects-assistant-model.test.ts`,
  `packages/app/src/screens/settings/settings-search-index.ts` (search term). Plugin files:
  `shared/assistant.ts`, `server/assistant/compact.ts` (new), `server/assistant/chat.ts`
  (`CHAT_RULES`), `server/assistant/quick.ts`, `server/host.ts` (`agentContext`, and the agent id
  of an `agent_update`),
  `server/workboard.ts`, `index.server.ts`, `client/Profiles.tsx` (its save keeps the limit),
  history strings and icons, `README.md`, tests (`assistant-engine`, `assistant-quick`, `host`,
  `fixtures`).
- **Re-apply:** Plugin side: grep `CUSTOM(assistant-compact)`. App side: keep the mirror schema
  in step with the plugin's `assistantChatSettingsSchema`, or saving from Settings drops the
  field back to its default. **Rollback:** an older plugin skips `chat-compacted` and
  `chat-compact-failed` events when it reads the history (it parses each line on its own).
- **Verify:** `cd custom/plugins/power-workboard && npx tsc --noEmit && npx vitest run
tests/assistant-engine.test.ts -t compaction` and `(cd packages/app && npx vitest run
src/screens/settings/bruno-customizations/projects-assistant-model.test.ts)`. The plugin side
  needs `paseo plugin reload power-workboard`; the setting in Settings needs an app build. In
  Settings > Bruno's Customizations > Projects Assistant > Chat, "Compact at (tokens)" shows 180000. To see it work, save a low limit (say 20000), send the chat a message, wait for its
  reply and 15 s: a new Projects Assistant chat appears whose first message has the inherited
  context, the old one is archived, and Reports shows "Projects Assistant chat" with "Chat
  compacted". Put the limit back afterwards.

## timeline-transformer-agent: plugin timeline transformers see the chat's agent

- **Added:** 2026-11-19 (based on `custom` at `36f050171`)
- **Commit:** `custom: plugin timeline transformers get the chat's agent; replaced replies keep the copy button`
- **Why:** The `pwb` reply card (assistant-reply-protocol) couldn't tell agents apart in its
  transformer, so every agent's reply with a closed `pwb` block became a plugin row and lost the
  turn's copy button and paced reveal, the assistant's included. The report card's fixed row ids
  also collided when one chat had two cards.
- **What:** The app passes `agent: { id, labels }` to each client timeline transformer (optional
  field on `PluginTimelineTransformerContribution`'s input, new `PluginTimelineAgentContext` type;
  older plugins ignore it, older hosts pass none). `AgentStreamView` selects the agent's labels as
  a JSON string so a store update that keeps them doesn't reproject the timeline. A plugin row that
  replaces an `assistant_message` keeps the reply's text in `sourceAssistantText` on its last row;
  the turn footer hosts on that row, copies that text and gets the turn's timing
  (`getAssistantResponseText` in `types/stream.ts`, used by the footer source search, the copy
  collector, the turn timing and the footer row's `compactBottom` spacing). That row also offers
  fork from its `timelineCursor` (`turn-boundary.ts`); it has no provider message id, so a host
  without cursor support offers no fork there. This brings the copy button back to every
  transformed reply, report cards included. Power Workboard: the `assistant-reply` transformer emits the card only
  for agents labeled `pwb/assistant-chat` (the renderer's `useAgent` check is gone), and the
  report rows carry no `id`, so the host keys them `<source message id>/<index>`.
- **Core files touched:** `packages/plugin/src/client/contracts.ts`, `packages/plugin/src/client/index.ts`,
  `packages/app/src/plugins/timeline/{model,index,projection}.ts`,
  `packages/app/src/agent-stream/{view.tsx,layout.ts,strategy.ts,turn-footer.tsx,turn-boundary.ts,spacing.ts}`,
  `packages/app/src/timeline/turn-time.ts`, `packages/app/src/types/stream.ts`, `docs/plugins.md`
  (the `agent` input and the fixed-`id` gotcha). Tests:
  `plugins/timeline/{model,projection}.test.ts`,
  `agent-stream/{render-strategy,layout,turn-boundary,spacing}.test.ts`.
  Plugin files: `index.client.tsx`, `shared/reply-protocol.ts`, `shared/task-report.ts`,
  `client/assistant/{AssistantReplyCard,RestartChatPill}.tsx`, `docs/assistant-reply-protocol.md`,
  `tests/{reply-protocol,task-report}.test.ts`.
- **Re-apply:** Grep `CUSTOM(timeline-transformer-agent)`. In `transformTimelineItem` pass
  `agent` through to `transformer.transform`; `useInstalledTimelineTransform(serverId, agent)`
  closes over it, and the agent object must stay stable (the projection cache is keyed by the
  transform). In `transformSourceItem` set `sourceAssistantText` on the last projected row of an
  `assistant_message` only, so the copy collector doesn't repeat it; wherever the footer code tests
  `kind === "assistant_message"` to find or copy the reply or to compact its bottom spacing, use
  `getAssistantResponseText`; `resolveAssistantTurnForkBoundary` takes such a plugin row's
  `timelineCursor` (cursor only). The
  PWB plugin pins SDK types without `agent`, hence the cast in `index.client.tsx`.
- **Verify:** `cd packages/app && npx vitest run src/plugins/timeline/model.test.ts
src/plugins/timeline/projection.test.ts src/agent-stream/render-strategy.test.ts
src/agent-stream/layout.test.ts src/agent-stream/turn-boundary.test.ts
src/agent-stream/spacing.test.ts`, and the power-workboard checks. Needs an app build and install
  plus `paseo plugin reload power-workboard`. In the Projects Assistant's chat a reply with a
  `pwb` block shows the card and its turn footer has the copy button, which copies the raw reply,
  and the fork button, which forks the chat up to that reply;
  in a task agent's chat the same block stays a code block with the normal copy and reveal. Two
  report cards in one chat both render.

## command-outcome: a command that only exited nonzero is not counted as failed

- **Added:** 2026-11-19 (based on `custom` at `b2b2f2ec4`)
- **Commit:** `custom: vendor paseo-chat-polish 0.14.2 into custom/plugins` (unchanged baseline of
  `lthieu96/paseo-chat-polish` at `4e68486`, MIT; diff against it), then
  `custom: chat-polish tells failed commands from harmless nonzero exits`
- **Why:** The turn recap ("22 commands · ● 2 failed") and the merged steps row counted every
  command with a nonzero exit as failed, in red. Many are harmless: a `grep` with no match,
  `[ -n "$f" ] && …` with `$f` empty at the end, a loop reading a `/proc/<pid>` that vanished after
  printing its output (session `c7675891`, 2026-11-19). Both renderers belong to Chat Polish, a
  third-party plugin pinned by git ref, so the change needed our own copy, as with token-ledger.
- **What:** `shared/command-outcome.ts` is the one place that judges a settled shell call:
  `failed` (red) when the harness reported its own error (no `Exit code N`: timeout, denial,
  interruption), exit ≥ 124 (timeout, not found, killed), the output matches an error pattern
  (`command not found`, `Permission denied`, `Traceback`, `error:`/`fatal:` at a line start,
  `SomethingError:`, `error TS…`, vitest/jest `FAIL`, `npm ERR!`), or exit 1 printed nothing;
  `nonzero` (neutral) for exit 1 with output, or exit 1 with `grep`/`rg`/`test`/`[`/`diff`… in the
  last statement. Claude's failed Bash calls carry the exit code and the output only in the error
  text (`Exit code 1\n…`); Codex's carry `exitCode` and `output` in the detail.
  - Recap: `failed` holds real failures, new optional `nonzero` holds the rest; each entry may
    carry the last 3 lines of output. The row shows `● 1 failed` in red and `● 2 exit≠0` in muted
    text; opened, it lists each command with its exit code and output tail. A turn whose only news
    is a nonzero exit still gets a recap, neutral. Old recap rows still parse.
  - Command rows: a nonzero exit reads `Ran <command>` with a muted `exit 1` and its output on
    expand; a real failure keeps the red icon and `exit N`. A Codex command reported completed
    with a failing exit code turns red.
  - The merged steps row counts only real failures (`isRealFailure`).
  - "Copy last turn" Markdown lists `- ·` nonzero exits after the `- ✗` failures.
- **Files:** plugin-only, `custom/plugins/paseo-chat-polish/`: `shared/command-outcome.ts` (new),
  `shared/recap.ts`, `shared/i18n.ts` (`chat.nonzeroCount`, `markdown.nonzero`), `client/model.ts`,
  `client/views.tsx` (`StepsItem`, `RecapItem`), `test/command-outcome.test.mjs` (new; the two real
  commands are fixtures) and two expectations in `test/model.test.mjs`. Marked
  `CUSTOM(command-outcome)`. `custom/plugins.json` installs the fork from the folder. Excluded from
  the root oxlint/oxfmt; it has its own `tsc` and `node --test` suite. Left out of the copy:
  `design/`, README screenshots, the upstream release workflow.
- **Setup (once per home, `~/.paseo` and `~/.paseo-telus`):** the sync leaves an installed plugin
  alone, so switch from the git install by hand. `paseo plugin remove` resets the plugin's
  settings, so keep them: `(cd custom/plugins/paseo-chat-polish && npm ci)`, copy
  `<home>/plugin-settings/paseo-chat-polish/` aside, `paseo plugin remove paseo-chat-polish --home
<home>`, `paseo plugin install "$PWD/custom/plugins/paseo-chat-polish" --home <home>`, copy the
  settings back, `paseo plugin reload paseo-chat-polish --home <home>`. The icon cache in
  `<home>/plugin-cache/paseo-chat-polish/` survives the remove.
- **Re-apply:** Plugin-only; an upstream Paseo merge can't conflict. To take a new Chat Polish
  release, diff it against the vendor commit and replay the `CUSTOM(command-outcome)` sites: the
  recap's `changeSummary` asks `commandOutcome` instead of `status === "failed" || exit`,
  `toolData` returns the neutral row before its failed branch, `StepsItem` counts `isRealFailure`.
  Its dashboard **Update** button no longer applies upstream releases to the fork.
- **Verify:** `(cd custom/plugins/paseo-chat-polish && npx tsc --noEmit && npm test)`. After the
  setup above, in a Claude chat run a turn with `grep -q nomatch /etc/hostname` and
  `ls /nonexistent`: the recap shows `● 1 failed · ● 1 exit≠0`, the
  grep row has a muted `exit 1`, and opening the recap lists both with their exit codes.

## assistant-compact-follow: after a compaction, the open chat tab moves to the new chat

- **Added:** 2026-11-19 (based on `custom` at `d67c8acaf`)
- **Commit:** `custom: open tabs and the draft of a compacted assistant chat move to the new chat`
- **Why:** [assistant-compact](#assistant-compact-the-projects-assistant-chat-restarts-with-a-summary-once-its-context-is-full)
  archives the full chat, but the tab that showed it kept showing the archived callout. Writing
  there (after unarchiving) talked to the full chat while board wakes went to the new one.
- **What:** Generic app side, `CUSTOM(agent-successor)`: an agent created with the label
  `paseo.replaces-agent=<id>` takes over from that agent. `useAgentSuccessorTabs` (mounted once
  in `app/_layout.tsx`) watches the session store's agent maps; when an agent goes from live to
  archived while the app watches and a live agent names it, its Desk tabs
  (`desks-store.followAgentTabs`) and workspace tabs (`replaceTab`, then `unpinAgent`, or the
  next reconcile reopens a pinned archived agent) switch in place to the successor, and the
  composer draft moves to the successor's draft key unless that one has text. It runs in the
  store subscription, before React renders the archive, so the composer has not unmounted yet
  and the successor's composer finds the draft when it hydrates. The Desk's archive-close
  (`DeskArchivedAgentTabs`) skips agents with a successor. A Desk or workspace that already shows
  the successor closes the old tab instead. A successor in another workspace leaves the
  workspace tab alone (it would be pruned there). An agent already archived when the app first
  sees it keeps its tab, so opening an old chat from Conversations still shows the old chat.
  Plugin side, `CUSTOM(assistant-compact-follow)`: `compactChat` passes the old chat id to
  `createChat`, which adds the label. If the round gives up after the new chat started, it
  archives the new chat and keeps the old one, and the app sees no live successor. "Restart
  chat" is unchanged: its pill already opens the new chat.
- **Core files touched:** `packages/app/src/task-navigation/agent-successor.ts` (new),
  `use-agent-successor-tabs.ts` (new), `agent-successor.test.ts` (new), `desks-store.ts`
  (`followAgentTabs`), `desk-screen.tsx` (archive-close skips followed agents), `store.test.ts`,
  `packages/app/src/app/_layout.tsx`. Plugin files: `server/workboard.ts`,
  `shared/reply-protocol.ts` (`AGENT_REPLACES_LABEL`, same string as the app's),
  `tests/assistant-engine.test.ts`.
- **Re-apply:** grep `CUSTOM(agent-successor)` (app) and `CUSTOM(assistant-compact-follow)`
  (plugin). Keep the label string the same on both sides.
- **Verify:** `(cd packages/app && npx vitest run src/task-navigation/agent-successor.test.ts
src/task-navigation/store.test.ts)` and `cd custom/plugins/power-workboard && npx vitest run
tests/assistant-engine.test.ts -t compaction`. Needs an app build and `paseo plugin reload
power-workboard`. In the app, open the Projects Assistant chat, set "Compact at (tokens)" low
  (say 20000), send a message, wait for the reply, type a few words in the composer without
  sending, and wait 15 s: the same tab now shows the new chat with your words in its composer,
  and other agents' tabs are unchanged. Put the limit back afterwards.

## assistant-desk: the Projects Assistant chat is its own Desk

> Since `pm-sidebar` (2026-11-21) the chat opens in the right sidebar by default and this Desk only
> opens from the tab's **Open in main area**; the Desk has no chip and closes when the chat goes
> back to the sidebar. See that entry.

- **Added:** 2026-11-20 (replaces `assistant-sidebar`, 2026-11-19, which put the chat in a
  `projects_assistant` tab of the right sidebar)
- **Commit:** `custom: Projects Assistant chat gets its own Desk`
- **Why:** The sidebar tab did not show from the board: clicking Assistant in Power Workboard tried
  to open it in the Desk and nothing appeared. The user wants one Desk (a chip beside "Desk
  Principal") that always reuses the same tab for the chat.
- **What:**
  - In Tasks mode the chat lives in the Desk `projects-assistant` (`ASSISTANT_DESK_ID`, named
    "Projects Assistant"). `useDesksStore.showAssistantChat` creates it when missing (the user may
    have deleted it; it comes back on the next open), focuses the tab that already shows the chat,
    else retargets an older chat tab in place (after a restart or compaction) and closes any other
    chat tab there, else opens the chat as a kept tab, and selects the Desk. The layout rule is
    the pure `showAssistantChatInDesk`.
  - Which chat: the one last opened (`custom-assistant-sidebar` store, key unchanged); once
    archived, the agent that replaces it (`paseo.replaces-agent`); else the newest live agent
    labeled `pwb/assistant-chat`; else the archived chat (rules in `assistant-sidebar/model.ts`).
  - Every way to the chat ends in `openAssistantDesk` (`assistant-sidebar/open.ts`):
    `navigateToAgent` sends any **live** agent the session knows by the label there, the plugin
    passes `assistantSidebar: true` (flag name kept) for a chat too new for the session, and the
    Tasks sidebar row calls it. It remembers the chat, selects the Desk, deselects the board chip,
    shows the last workspace's route and, on web, focuses the composer. With Tasks mode off it
    returns `null` and `navigateToAgent` continues with ordinary navigation. A chat whose agent the
    session does not list yet is stored as `pending` (not persisted); `useAssistantTabSweep`
    finishes the open when the session lists it, and only selects the Desk if it is still the
    active one.
  - The Explorer sidebar has a `projects_assistant` tab again, beside Files and Changes, opened
    from its **+** (follow-up commit `custom: Projects Assistant mirror tab in the Explorer`). It
    is a view of the Desk, not a second chat: `assistant-sidebar/mirror.ts` reads the Desk's
    focused agent tab (`desk.agentTabId` when a terminal or file is in front, then any agent tab),
    and the panel renders that agent with the ordinary agent panel. The Desk stays the owner, so
    opening the Explorer tab creates no Desk tab; a new chat, a compaction successor or a restart
    swaps the chat in the same Explorer tab. With no Desk or no agent tab, the panel says so and
    offers **Open Projects Assistant Desk** (`openAssistantDesk`). The panel never retargets its
    own tab, so it cannot turn into an agent tab. The **+** entry only appears in the Explorer and
    only with Tasks mode on.
  - `useAssistantTabSweep` (mounted in `app/_layout.tsx`): a live chat's agent tabs in any other
    Desk and in workspace layouts are closed (restored ones silently; a tab opened later closes
    and asks `openAssistantDesk`); tabs inside the assistant Desk are never swept; the Explorer's
    `projects_assistant` mirror tab is not a chat tab and is never swept; an archived chat is never
    swept (Conversations' "Open in Desk"). Outside Tasks mode chat tabs are left alone (there is
    no assistant Desk). Workspaces do not auto-open the chat (`agent-visibility.ts`).
  - The `projects_assistant` target kind is offered in the Explorer's **+** only, stays in the
    model, storage schema, manifest and tab labels, and is closable like Docs. `/exit` and
    `/clear` in the chat close the panel's own tab through the pane context, as before.
- **Files:** `packages/app/src/assistant-sidebar/` (`model.ts`, `store.ts`, `open.ts`, `sweep.ts`,
  `use-assistant-tab-sweep.ts`, `session-agent-maps.ts`, `mirror.ts`, `panel.tsx`, tests
  `model.test.ts`, `desk.test.ts`, `mirror.test.ts`, `sweep.test.ts`, `launch.test.ts`,
  `open.test.ts`, `panel.test.tsx`, `use-assistant-tab-sweep.test.ts`,
  `session-agent-maps.test.ts`; `reveal.ts` is gone). Plugin comments only:
  `client/assistant/nav.ts`, `ChatLauncher.tsx`, `RestartChatPill.tsx`, `QuickStatus.tsx`.
- **Core files touched** (`CUSTOM(assistant-desk)`): `task-navigation/desks-store.ts`
  (`ASSISTANT_DESK_ID`, `showAssistantChat`, `selectAssistantDesk`, `showAssistantChatInDesk`);
  `utils/navigate-to-agent/index.ts` and `resolve.ts`; `plugins/host-navigation-model.ts`;
  `task-navigation/sidebar.tsx` (`openTask`); `task-navigation/new-tab-menu.tsx` (Explorer-only
  launch), `workspace-tabs/launcher/index.tsx` and `internal/catalog.ts` (`projectsAssistant` in
  the supporting order, hidden outside Tasks mode); `workspace-tabs/agent-visibility.ts`;
  `panels/agent-panel.tsx`; `client-slash-commands/execute.ts`; `app/_layout.tsx`; and
  `workspace-tabs/model.ts`, `identity.ts`, `stores/workspace-layout-storage.ts`,
  `panels/panel-manifest.ts`, `register-panels.ts`, the tab labels and `workspace-tab-menu.ts`.
- **Re-apply:** Add the store action and constant to `desks-store.ts`, call `openAssistantDesk`
  from the `navigateToAgent` intercept (fall through on `null`), mount the sweep once, and keep the
  label string equal to the plugin's `ASSISTANT_CHAT_AGENT_LABEL`. Keep the Explorer mirror in
  `assistant-sidebar/mirror.ts` reading the assistant Desk (not the session) and make its
  `retargetCurrentTab` a no-op. Add `projectsAssistant` to the supporting launch order and to
  `launchDeskTarget`'s Explorer branch; do not add it to a main pane's **+**.
- **Verify:** `(cd packages/app && npx vitest run src/assistant-sidebar
src/utils/navigate-to-agent/index.test.ts src/plugins/host-navigation.test.ts
src/workspace-tabs/agent-visibility.test.ts src/workspace-tabs/launcher/internal/catalog.test.ts
src/task-navigation/store.test.ts src/client-slash-commands/execute.test.ts)` (in the update
  script). Needs an app build and `paseo plugin reload power-workboard`; no daemon restart.
  In Tasks mode: click the status bar's topic, Power Workboard's Assistant tab, a notification of
  the chat, and the chat in the Command Center: each selects the **Projects Assistant** Desk with
  the chat open and the composer focused. Click again: still one tab. Restart the chat with the
  pill: the same tab shows the new chat. Delete the Desk, open the chat again: it comes back.
  Open the Explorer's **+** and pick Projects Assistant: the tab shows the same chat as the Desk
  and a message sent there appears in both; Restart chat swaps both to the new chat; close the
  Desk's tab (or delete the Desk) and the Explorer tab shows **Open Projects Assistant Desk**.
  `/exit` in the chat closes its tab; an old conversation from Projects Conversations on **Open in
  Desk** stays in an ordinary tab. The Desk's **+** has no Projects Assistant entry.

## assistant-desk-newest: the Projects Assistant Desk follows the newest chat

- **Added:** 2026-11-20
- **Commit:** `custom: Projects Assistant Desk always follows the newest chat`
- **Why:** After an automatic compaction the Desk kept showing the archived chat ("This agent is
  archived / Unarchive"). The tab only moved when the app saw the archive happen
  (`useAgentSuccessorTabs`), so a missed transition (app closed or reopened, a late session
  update) left it on the old chat, and clicking the Desk chip only selected the Desk.
- **What:**
  - State-based refresh (`refreshAssistantDesk` in `assistant-sidebar/open.ts`, rule
    `planAssistantDeskRefresh` in `model.ts`): when the Desk has a chat tab and none shows the
    current chat (`resolveAssistantChat`), the chat tab is retargeted to it without selecting the
    Desk (`showAssistantChat({ select: false })`), and the remembered chat is updated. An old chat
    opened next to the current one is left alone.
  - While the user looks at the Desk (`isAssistantDeskInView`: Tasks mode, Desk active, board chip
    not selected) nothing swaps under them, the successor follow included (`followAgentTabs`
    `exceptDeskIds`). When the Desk comes into view (chip click, board deselected, app start) the
    refresh is forced before it paints. `useAssistantTabSweep` runs it after each sweep.
  - The archived callout of an assistant chat with a different live chat says "A sessão foi
    finalizada e compactada automaticamente." (or "Esta conversa do Projects Assistant foi
    encerrada." without a `paseo.replaces-agent` successor) and shows **Ir para a nova sessão**
    (`navigateToAgent`) instead of Unarchive. Strings live in `assistant-sidebar/strings.ts`
    (en and pt-BR), outside the locale files. The Explorer mirror shows the same callout.
- **Core files touched** (`CUSTOM(assistant-desk-newest)`): `task-navigation/desks-store.ts`
  (`showAssistantChat` `select`, `followAgentTabs` `exceptDeskIds`),
  `task-navigation/use-agent-successor-tabs.ts`, `components/archived-agent-callout.tsx`. The rest
  is in `packages/app/src/assistant-sidebar/` (`newer-chat.ts`, `strings.ts` new).
- **Re-apply:** add the two optional inputs to the Desks store, pass `exceptDeskIds` from
  `followAgentSuccessor`, and in `ArchivedAgentCallout` return the new-session branch when
  `useNewerAssistantChat` is non-null, before the Unarchive callout.
- **Verify:** `(cd packages/app && npx vitest run src/assistant-sidebar --bail=1)` (in the update
  script). App build only, no daemon restart. In Tasks mode, with the Desk not selected, let the
  chat compact (or use Restart chat): opening the Desk shows the new chat. Stay on the Desk during
  a compaction: the old chat stays with the message and **Ir para a nova sessão**, which opens the
  new chat in the same tab.

## card-open-agent: Power Workboard cards link their agent in every column; pin and move sit in the action row; wider column-resize strip

- **Added:** 2026-11-19 (based on `custom` at `60bc73d0d`)
- **Commit:** `custom: Power Workboard cards always link their agent, pin and move join the action row`
- **Why:** Open agent only showed on the orchestration line, so Ready to review cards and tasks
  started by hand had no link. The pin and the drag handle sat right of the title and wrapped it
  ("hook lefthook do / prepare-commit-…"). The column-resize strip was easy to miss: its inner
  Pressable showed the pointer cursor and only a 22 px bar lit up on hover.
- **What:** `cardAgentId` picks the card's agent: the orchestration record's agent (current or
  last attempt, archived or not), else the workspace's agents, a live one first; a draft with no
  workspace has none. The orchestration line links it when it shows; in Ready to review, or
  with no record, the card shows its own `Open agent` line. The pin and the drag handle moved to
  the end of the bottom action row (after ⌄, notes and status): `BoardView` hands the handle to
  `renderCard(card, dragHandle)` and `TaskDragShell` takes a render function, so the drag still
  starts only on the handle. The resize strip is 16 px wide, centred on the column's right
  border and full height (`right: -9`, inside the 8 px padding and half the 10 px gap, so it
  covers no card, scrollbar or neighbour column); the whole strip shows `col-resize` and, hovered
  or focused, a full-height accent line. Keyboard, double-click reset and saved widths are
  unchanged.
- **Core files touched:** none. Plugin files: `client/board-utils.ts` (`cardAgentId`),
  `client/WorkboardScreen.tsx` (`TaskCard`, `OrchestrationLine`, `OpenAgentLink`),
  `client/BoardView.tsx` (`TaskDragShell`, `renderCard`, resize strip),
  `tests/card-open-agent.test.ts`.
- **Re-apply:** Plugin-only. Grep `CUSTOM(card-open-agent)`.
- **Verify:** `cd custom/plugins/power-workboard && npx tsc --noEmit && npx vitest run
tests/card-open-agent.test.ts`. Needs only `paseo plugin reload power-workboard`. On the board,
  every card whose task ran an agent shows Open agent (Backlog after an attempt, In progress,
  Ready to review, Done); the title uses the card's full width; the pin and ⋮⋮ sit at the right
  of the ⌄ 📄 ⇄ row and dragging ⋮⋮ still moves the card. Hover the gap right of a column: the
  cursor turns to `col-resize` along the whole border and an accent line appears; dragging
  resizes, double-click resets.

## telus-sync: keep Telus-only credentials and narrow the credential rules

- **Added:** 2026-11-19 (based on `custom` at `e30e10550`)
- **Commit:** `custom: telus-sync keeps Telus-only credentials and narrows the credential rules`
- **Why:** Follow-up to [telus-sync](#telus-sync-copy-ux-and-plugin-configuration-from-paseo-personal-to-paseo-telus).
  Applying the `features` block replaced each subkey whole, so an `apiKey` that existed only on
  the Telus side (`features.dictation.stt`, `features.voiceMode.tts`) was deleted. The credential
  patterns were also broad enough to discard legitimate settings such as `maxTokens`,
  `tokenCount` and `tokenizerPath` (and the file `tokenizer.json`).
- **What:**
  - Applying `features` still starts from the scrubbed Personal value, then restores every
    credential key the Telus `config.json` already has at that path. A branch only Telus has is
    kept whole when it holds a credential, so the credential keeps the settings next to it. The
    preview item's detail lists the kept paths. A Personal credential is still never written.
  - Credential keys are an explicit list (`apiKey`, `token`, `password`, `authorization`,
    `credential`, …), a suffix rule for credential words (`githubToken`, `jwtSecret`,
    `dbPassword`) and `key` only behind a qualifier (`openaiApiKey`, `sshKey` but not
    `sortKey`/`hotkey`). `maxTokens`, `max_tokens`, `tokenCount`, `tokenizerPath` and
    `cachedKeys` travel. Credential file names are decided by the last word before the extension
    (`tokens.json`, `apiToken.json`, `oauth.json`, `*.key`), so `tokenizer.json`,
    `token-usage.json` and `password-policy.json` copy.
- **Core files touched:** none. Plugin files: `shared/model.ts`, `server/sync.ts`,
  `tests/sync.test.ts`, `README.md`.
- **Re-apply:** Plugin-only; an upstream merge cannot conflict. Grep `CUSTOM(telus-sync)`.
- **Verify:** `(cd custom/plugins/telus-sync && { [ -d node_modules ] || npm ci --no-audit --no-fund; } && npx tsc --noEmit && npx vitest run --bail=1)`.
  In Personal, put an `apiKey` under `features.dictation.stt` in `~/.paseo-telus/config.json` by
  hand, open Settings > Plugins > telus-sync and check the preview says it was kept, sync UX, then
  confirm the key is still there and the Personal one is not.

## telus-sync: copy UX and plugin configuration from Paseo Personal to Paseo Telus

- **Added:** 2026-11-19 (based on `custom` at `0a83c9e42`)
- **Commit:** `custom: sync Paseo Personal UX and plugin settings into Paseo Telus`
- **Why:** The user tests almost everything on Paseo Personal, and reconfiguring the same theme,
  features and plugins by hand on Paseo Telus is slow and error-prone. Both installs run the same
  build with separate homes (`~/.paseo`, `~/.paseo-telus`) and separate daemons.
- **What:** New plugin `custom/plugins/telus-sync`, marked `CUSTOM(telus-sync)`. Settings >
  Plugins > telus-sync > **Sincronizar com Paseo Telus** shows a checklist of four categories, all
  checked by default, and a live preview of what each would change (per file and per key) versus
  what is already the same. The sync only runs from the Personal daemon (`PASEO_HOME` basename
  `.paseo`); on Telus the screen explains why it is unavailable. Before writing, it copies every
  Telus file it will overwrite to `~/.paseo-backups/telus-sync/<timestamp>/files/...` and writes a
  `manifest.json`; files it creates are recorded so a rollback removes them. The screen keeps the
  five newest backups, shows their date, categories and result, and offers a confirmed rollback
  per entry. It says what Telus needs next (reopen the window, restart the daemon, or
  `paseo plugin reload`) and never restarts the Telus daemon or touches its agents.
  - Categories and files: `ux` (`config.json` `features.dictation`, `features.voiceMode`,
    `features.webUi`); `desktop` (`desktop-settings.json` `notifications.playSound`,
    `tabs.flexibleMovement`); `plugins` (`config.json` `pluginsEnabled` and `plugins` with paths
    rewritten from the source home, `plugins/` managed sources referenced by those entries with
    `.git`, `.npmrc` and dotenv files removed, `custom-plugins-applied.json`, `plugins/sources.json` with
    `user:token@` stripped from remotes); `pluginSettings`
    (`plugin-settings/<id>/*.json`).
  - Never copied: credentials (`local-credential`, `daemon-keypair.json`, `push-tokens.json`,
    `server-id`, `cli-client-id`), agents/providers/profiles, `agents/`, `projects/`, `schedules/`,
    `runtime/`, `plugin-data/`, and any `config.json` key outside the allowlist. Credential-looking
    keys are dropped from plugin settings and from the copied `features` block (an `apiKey` under
    `dictation.stt` or `voiceMode.tts`), credential-looking and non-JSON settings files are
    skipped, and `power-workboard`, `delegation` and `jev-router` settings are excluded by id
    because they hold execution state, model picks or keys. A Telus `config.json` that is not a
    JSON object is left untouched and the run fails instead of overwriting it.
  - Left out on purpose: theme, fonts, sidebar layout and keyboard shortcuts, which live in the
    Electron client's localStorage. Decision recorded on the screen ("Theme and visuals stay on the
    Telus side") and in the README: Chromium locks and caches the profile, writing it while Telus
    runs can lose the change or corrupt the store, and there is no supported export/import.
  - The desktop category is written only while Paseo Telus is closed. The preview reads the Telus
    Electron profile's `SingletonLock`; when its process is alive the category is shown unavailable
    with the reason instead of being written, and the preview and the run say to quit the app
    first and reopen it after. A rollback of a backup that touched `desktop` is refused while the
    app runs. This covers the app's cached whole-file write, which would otherwise undo the sync.
  - The plugins preview lists each plugin separately with its enabled state and, when changed, the
    path that moved into the Telus home, instead of one aggregate line.
  - The UI is English like the rest of Settings; the screen title is the one the ticket asked for.
- **Core files touched:** none. Plugin files: `paseo-plugin.json`, `package.json`, `tsconfig.json`,
  `vitest.config.ts`, `index.client.tsx`, `index.server.ts`, `client/SettingsScreen.tsx`,
  `server/sync.ts`, `shared/model.ts`, `shared/rpc.ts`, `tests/sync.test.ts`, `README.md`.
  `custom/plugins.json` installs it on both homes; the test line is in the update script.
- **Re-apply:** Plugin-only; an upstream merge cannot conflict. Grep `CUSTOM(telus-sync)`.
- **Verify:** `(cd custom/plugins/telus-sync && { [ -d node_modules ] || npm ci --no-audit --no-fund; } && npx tsc --noEmit && npx vitest run --bail=1)`.
  The suite uses temporary homes only; it never touches `~/.paseo-telus`. Needs the plugin installed
  on both daemons and `paseo plugin reload telus-sync --home ~/.paseo` (and `~/.paseo-telus`). In
  Personal: Settings > Plugins > telus-sync, check the preview, sync a small category (for example
  App preferences), then roll it back and confirm the Telus file returned to its previous content.

## assistant-cards: Projects Assistant cards show the review map and answer in one tap

- **Added:** 2026-11-19 (based on `custom` at `60bc73d0d`)
- **Commit:** `custom: Projects Assistant cards show the review map and answer questions in one tap`
- **Why:** The user wants to react, not write: a question should come with its options, what each
  gains and costs and a recommendation, answered in one tap; a review should show what they asked
  for with the evidence per item. Ideas from jelly ("agents show, people react", its review and
  plan recipes), which is only inspiration and is not installed. The Reports page also guessed by
  time who created or moved a ticket, and joined the user's own moves to assistant entries.
- **What:** Protocol v2 in `custom/plugins/power-workboard/docs/assistant-reply-protocol.md`. The
  `pwb` block gains `pedido` (evidence `seen`/`tested`/`unverified`, Portuguese aliases, the quoted
  ask and its proof), `fora` (changed outside the ask), `pergunta`, `opção` (`id | label | ganha: |
custa:`) and `recomendo` (`id | why`); v1 blocks parse as before. The task `<report>` gains
  optional `options`, `recommend`, `why`, `outcomes` and `notDone`; a malformed one falls back to
  empty and never costs the report. Shared card pieces (`client/assistant/card-parts.tsx`): the
  question with option buttons and the outcome map with evidence pills and a comment button per
  item. The chat card sends a tap or a comment to the chat as a message
  (`shared/card-answers.ts` builds the text). The report card in the agent's chat and in Reports
  (newest report only) send it through a new `answer` action: the board task whose agent it is
  continues with it like Continue task; an agent outside the board gets a message. The action
  refuses a card from an older agent of the task, a question the task no longer asks, a closed
  task (Done column, delivery delivered or dismissed) and a running delivery step, and never moves
  those. The current question is the orchestration's `ask`, written on every finish with the
  assistant on or off. In the chat, only the newest card takes taps and comments, and not while
  the chat works (`client/assistant/newest-reply.ts`). The Ready to review card shows the options as buttons from the
  orchestration's new `ask` field. Every history event records `by` (`user`, `assistant`,
  `orchestrator`; the chat's tools pass `assistant` to `mutate` and `assistantAction`, the
  feedback's author rides on the orchestration's `feedbackBy`), and Reports keeps the user's own
  events apart instead of the 2-minute window, which stays only for events without `by`
  (`COMPAT(history-by)`). Small visual pass on both cards: more spacing, a divider before the
  question and the footer, uppercase section titles, a bigger summary. The chat's and the task
  agents' prompts ask for the new parts.
- **Core files touched:** none. Plugin files: `shared/assistant.ts`, `shared/model.ts`,
  `shared/reply-protocol.ts`, `shared/task-report.ts`, `shared/assistant-reports.ts`,
  `shared/card-answers.ts` (new), `server/workboard.ts`, `server/assistant/chat.ts`,
  `server/assistant/history.ts`, `server/assistant/reports.ts`, `server/orchestrator.ts`,
  `client/assistant/card-parts.tsx` (new), `client/assistant/newest-reply.ts` (new),
  `client/assistant/AssistantReplyCard.tsx`,
  `client/assistant/TaskReportCard.tsx` (`wash` moved to card-parts, re-exported),
  `client/assistant/reports-timeline.tsx`, `client/assistant/reports-strings.ts`,
  `client/WorkboardScreen.tsx` (`ReviewPrompt`), `client/strings.ts`,
  `docs/assistant-reply-protocol.md`, `README.md`, tests (`reply-protocol`, `task-report`,
  `assistant-report`, `assistant-reports`, `assistant-engine`, `assistant-views`,
  `newest-reply`).
- **Re-apply:** Plugin-only. Grep `CUSTOM(assistant-cards)` and `COMPAT(history-by)`. Change the
  doc and `shared/reply-protocol.ts` together and bump the version; the test compares keys, verbs,
  next values and evidence values. Keep new report fields lenient (`.catch` / `lenientList`): the
  delivery reads the same schema and a strict field would turn a good report into `no-report`.
- **Verify:** `cd custom/plugins/power-workboard && npx tsc --noEmit && npx vitest run
tests/reply-protocol.test.ts tests/task-report.test.ts tests/assistant-reports.test.ts
tests/assistant-engine.test.ts`. Needs only `paseo plugin reload power-workboard`. The live
  assistant's `~/.paseo/plugin-data/power-workboard/profiles/assistant/system-prompt.md` still
  says "protocol v1"; change it to v2 (or add the new lines) so the assistant writes the new keys.
  In the app: ask the assistant something with options and tap one (the chat gets "Resposta a
  ..."); open a task agent's report with options in its chat or in Reports and tap one (the task
  goes back to Ready to start with that answer); comment on an outcome; in Reports, a ticket you
  moved by hand shows "you" and stays its own row. Check light and dark, desktop and phone width.

## unattended-automation: automatic agents get full permission on every provider, and the scratch folder is cleaned hourly

- **Added:** 2026-11-19 (based on `custom` at `e30e10550`)
- **Commit:** `custom: automatic agents run with full permission on every provider` and
  `custom: keep ACP choosers and board subagents out of silent permissions`
- **Why:** On 2026-11-19 the board's OpenCode/DeepSeek agent for task `35ee60d0`
  (`8e8a998b`) sat for a long time on OpenCode's "Access external directory"
  prompt, for a `cd` into another worktree and for a `npx vitest ... >
/home/bruno/uprojects/tmp/...`, and nobody was told. The board sent Claude's
  fixed `modeId: "bypassPermissions"`, which OpenCode does not have, so the
  agent ran without `auto_accept`; the OpenCode provider also only
  auto-approved `kind === "tool"`. A provider or mode added later could repeat
  the same silent stop.
- **What:** Three layers, one setting.
  - A: one resolver in `packages/server/src/server/agent/unattended-mode.ts`.
    Claude -> `bypassPermissions`, Codex -> `full-access`, OpenCode -> the
    `auto_accept` feature plus a mode that exists in the user's config, other
    providers -> the mode marked `isUnattended` or a heuristic on mode id/label
    (`bypass`, `full`, `yolo`, `danger`, `never ask`, `allow-all`...). The
    daemon applies it to every create it treats as unattended
    (`ProviderSnapshotManager.resolveCreateConfig`), replaces a requested mode
    the provider does not have, and re-resolves on a model change
    (`AgentManager.setAgentModel`). `create_agent_request`/`agent.create.request`
    gain an optional `unattended` field; `create_agent` gains
    `settings.unattended`. The Power Workboard passes it for the orchestrator,
    the Projects Assistant, refinement and the ship role, and the delegation
    policy asks for it for the Paseo implementer. A stated `false` opts a child
    out even under an unattended parent and drops a full-access mode the caller
    carried over from another provider.
  - B: `AgentManager.onStreamPermissionRequested` auto-approves any permission
    (except a question, and except a request that offers two alternatives of one
    `allow` kind, the ACP chooser shape) for an agent whose config is already
    unattended, logs it and writes a `notification` timeline item. ACP's
    chooser keeps `kind: "tool"` (the app's question card needs a `questions`
    input it does not have), so the manager's duplicate-allow-kind guard is what
    stops it from picking the first option. OpenCode's provider-level
    auto-approval covers every kind, not only `tool`, and records the same
    timeline item; ACP does too.
  - C: the board tick sees `waitingPermission` on its agents and on hidden board
    subagents (`paseo.board-agent`) created by the task's agent. After 90 s it
    puts the task on Needs you with reason `permission`, wakes the Projects
    Assistant, and drops that Needs you when the agent runs again.
  - Settings: a **Permissions** field in each orchestrator's Agent tab and on the Projects
    Assistant page, defaulting to the maximum (2026-11-20: replaced the global
    `autoPermission` toggle, which is gone). For mode providers (Claude, Codex, Copilot, OMP...)
    the mode is the permission and an empty `modeId` means full access; for OpenCode, Cursor,
    Kimi, Kiro and Trae (`shared/permission.ts`) the mode stays the agent and a second select sets
    `autoAccept`. The board sends `unattended: runsUnattended(config)`; a lowered permission makes
    the agent ask and layer C still warns. Refinement chats and the ship agent have no form and
    stay unattended. Delegation gains `implementerUnattended`, on by default. Search stays a
    native Agent-tool subagent, so it has no unattended flag.
  - Scratch folder: the board's existing tick calls a background pass at most
    once an hour (once at start) that removes first-level entries of
    `/home/bruno/uprojects/tmp` whose newest mtime is older than 24 h. It never
    removes the folder itself, unlinks symlinks instead of following them and
    reports errors without failing the tick. Path and hours are board settings.
- **Core files touched:** all marked `CUSTOM(unattended-automation)`:
  `packages/protocol/src/messages.ts`, `packages/protocol/src/delegation.ts`,
  `packages/client/src/daemon-client.ts`, `packages/server/src/server/session.ts`,
  `packages/server/src/server/agent/unattended-mode.ts` (new),
  `provider-snapshot-manager.ts`, `create-agent/create.ts`, `agent-manager.ts`,
  `tools/paseo-tools.ts`, `providers/opencode-agent.ts`,
  `providers/acp-agent.ts`, `packages/app/src/delegation/sheet.tsx`. Plugin
  files: `custom/plugins/power-workboard/shared/model.ts`, `shared/assistant.ts`, `shared/permission.ts` (new),
  `client/Profiles.tsx`, `server/host.ts`, `server/workboard.ts`, `server/tmp-cleanup.ts` (new),
  `client/WorkboardScreen.tsx`, `client/strings.ts`,
  `client/assistant/dashboard-strings.ts`, `custom/plugins/delegation/shared/policy.ts`.
- **Re-apply:** grep `CUSTOM(unattended-automation)`. Keep the protocol field
  optional and the wire schemas pure; keep `auto_accept` out of the mode list
  (OpenCode users can rename/delete agents). Add a provider to
  `PROVIDER_UNATTENDED_MODES` only when its mode id is stable; otherwise rely on
  the `isUnattended` mode marker or the heuristic. Keep the ACP chooser as
  `kind: "tool"` with one action per option; do not map it to `question` (the
  app renders questions from a Claude-shaped `questions` input). The manager's
  `hasDuplicateAllowOptions` is the guard that keeps it from being auto-approved.
  The cleanup test needs `lutimes` for the symlink mtime. Register the new tests
  in
  `custom/update-paseo-source-and-apply-customization.sh`.
- **Verify:** `cd custom/plugins/power-workboard && npx tsc --noEmit && npx
vitest run --bail=1`; `(cd packages/server && npx vitest run
src/server/agent/unattended-mode.test.ts
src/server/agent/providers/opencode-agent.full-access.test.ts
src/server/agent/provider-snapshot-manager.test.ts
src/server/agent/providers/acp-agent.test.ts -t "chooser")`; `(cd packages/server
&& npx vitest run src/server/agent/agent-manager.test.ts -t
"unattended|never auto-approves a question|chooser-shaped")`; `(cd packages/server && npx
vitest run src/server/agent/mcp-server.test.ts -t unattended)`; `(cd
custom/plugins/delegation && npx vitest run --bail=1)`; `npm run typecheck`. Needs `paseo plugin reload power-workboard` and
  `paseo plugin reload delegation`, plus a daemon restart for the protocol and
  permission-manager changes. In the app: start a task with an OpenCode or
  DeepSeek orchestrator and watch it `cd` outside the worktree and write under
  `/home/bruno/uprojects/tmp` without a prompt; set the orchestrator's Permissions to
  Always ask (or OpenCode's to "Ask before tools") and confirm the prompt appears and the task reaches Needs you
  with "Waiting for a permission" after about a minute and a half.

## board-drag-selection: Power Workboard drag handles never start a text selection

- **Added:** 2026-11-19 (based on `custom` at `e30e10550`)
- **Commit:** `custom: Power Workboard drag handles never start a text selection`
- **Why:** A mousedown on a card grip, a column title or the resize strip began a native text
  selection. Once a selection exists, react-native-web's responder system terminates the Pressable
  that grabbed the gesture, resets its tracked pointers and then ignores every mousemove, so the
  column and resize handles (which only take over after 6 px) never start and the browser keeps
  extending the selection across the column. `duringDrag`'s `user-select: none` on `body` only ran
  after a drag had started, and never cleared a selection that already existed.
- **What:** `dragAreaProps(disabled)` cancels the web `mousedown` default, clears the current
  selection and focuses the area again (preventDefault would otherwise stop the browser from
  focusing it, which breaks the resize strip's arrow keys and the title's keyboard reorder). It
  cancels `mousedown`, not `pointerdown`: cancelling `pointerdown` also drops the compatibility
  `mousedown` that react-native-web uses to grant the gesture. `noSelectText()` adds
  `user-select: none` to the drag area only, so text elsewhere stays selectable. Both are no-ops on
  native. The card grip, the column title and the resize strip apply them, and `duringDrag` clears
  any selection when a drag actually begins.
- **Core files touched:** none. Plugin files: `client/web.ts` (`dragAreaProps`, `noSelectText`,
  `duringDrag`), `client/BoardView.tsx` (`TaskDragShell`, the column title `Pressable`, the resize
  strip), `tests/react-native.ts` (`Platform.OS` is mutable so a test can enter web mode),
  `tests/drag-area.test.ts` (new, jsdom).
- **Re-apply:** Plugin-only. Grep `CUSTOM(board-drag-selection)`.
- **Verify:** `cd custom/plugins/power-workboard && npx tsc --noEmit && npx vitest run
tests/drag-area.test.ts`. Needs only `paseo plugin reload power-workboard`. In the app, select some
  text on the board first (drag over a card's summary), then drag a card grip, a column title and
  the resize strip: each drag starts, the old selection is gone and no new one appears. A plain
  click on the column title still opens its menu, a double-click on the resize strip still resets
  the width, and text outside the grips is still selectable.

## assistant-dirty-checkout: the Projects Assistant frees a dirty checkout unless an agent is working in it

- **Added:** 2026-11-20 (based on `custom` at `1e3310424`)
- **Updated:** 2026-11-20: the assistant checks for a live agent in the checkout before stashing,
  and otherwise acts on the first "Waiting for a clean checkout" instead of waiting for the
  board's twelve retries.
- **Commit:** `custom: Projects Assistant checks for a live agent before stashing a dirty checkout`
- **Why:** On 2026-11-20 the board gave up on five paseo merges after twelve retries each because
  the base checkout had uncommitted edits from other sessions. The assistant escalated with
  "commit or stash?". That decision is obvious, so it must take it every time instead of spending
  the user's attention on it. Waiting for the retries also costs up to an hour per delivery for a
  decision that is the same on the first try.
- **What:** The "Fix small blockers yourself" paragraph of `ASSISTANT_ROLE` splits the two
  blockers. Merge conflicts stay with the board; the assistant steps in only when it gives up. A
  dirty base checkout may be another agent's live work, so the assistant checks it before touching
  anything: when a task in `merging` shows "Waiting for a clean checkout" in `board_get_task` or
  in Needs you, it calls `list_agents` and looks for any agent, of any origin, whose cwd is that
  checkout and that is running or touched it recently. If one is there, it does not stash and does
  not touch the checkout: the board keeps retrying the merge, and if it gives up the assistant
  tells the user which agent is in the checkout and which tasks are waiting on it. If no agent is
  working there, it saves `git diff` and the untracked files in
  `/home/bruno/uprojects/tmp/<project>-dirty-backup-<YYYY-MM-DD>/`; runs
  `git stash push -u -m "assistant: <origin>, reapply after merges"` in that checkout; runs the
  tests of each approved task that was waiting; runs `merge-now` with `wait=true` on them, one at
  a time, checking `git log` for the commits on the base branch and Done on the cards; then
  `git stash pop` right after and tells the user what merged, where the backup is and that the
  edits are back. It escalates only when the pop conflicts, leaving the stash intact and naming
  it, and never discards the edits (no `checkout --`, `reset --hard` or `stash drop` without a
  pop). The "Ask before anything destructive or hard to undo" rule stays for everything else.
- **Core files touched:** none. Plugin files: `server/assistant/chat.ts`,
  `tests/profiles.test.ts`.
- **Re-apply:** Plugin-only. In `ASSISTANT_ROLE`, find "A dirty base checkout may be another
  agent's live work" and keep: the trigger (`merging` plus "Waiting for a clean checkout" in
  `board_get_task` or Needs you), the `list_agents` check (any origin, cwd in the checkout,
  running or recently touched), the no-stash path where the board keeps retrying and a give-up
  names the agent and the waiting tasks, then the backup path, the stash command with `-u`, the
  tests of the waiting tasks, one merge-now at a time with `wait=true`, the git-log/Done check,
  the immediate pop and the report, escalation only on a conflicting pop, and the never-discard
  list. Keep "Ask before anything destructive or hard to undo" for the rest.
- **Verify:** `cd custom/plugins/power-workboard && npx tsc --noEmit && npx vitest run
tests/profiles.test.ts --bail=1`. Needs only `paseo plugin reload power-workboard`. A seed change
  does not touch an existing `system-prompt.md`: the live assistant keeps the old text in
  `~/.paseo/plugin-data/power-workboard/profiles/assistant/system-prompt.md` until the same
  paragraph is copied there by hand.

## bulk-orchestrator-agent: change the agent of several orchestrators at once

- **Added:** 2026-11-20 (based on `custom` at `cddcd9cf9`)
- **Commit:** `custom: Power Workboard changes the agent of several orchestrators at once`
- **Why:** Moving the board to another provider or model meant opening each orchestrator's tab and
  saving its agent fields one by one. The edit was stashed on 2026-11-19 to free the checkout for a
  merge and never came back; this recovers it against the current `custom`.
- **What:** In the Orchestrators tab each row has a checkbox. Selecting one or more shows a bar with
  **Select all**, **Clear** and **Change agent**. The modal reuses the same `AgentFields` as the
  orchestrator form, starting from the first selected orchestrator's provider/model, mode and
  thinking. **Apply** sends `orchestrators-set-agent` with the selected ids; the server validates
  `provider/model` (both parts, `provider-model-invalid` otherwise), stores mode and thinking
  through the same `orchestratorConfigSchema.parse` as `orchestrator-save`, writes
  `Agent changed to <provider>` to each selected orchestrator's log, leaves every other
  orchestrator alone, and refuses an empty selection (`No orchestrators selected`). The stored
  `modeId` is the form's; when an agent starts, the daemon resolves the provider's full-access mode
  from `unattended` (`autoPermissionFor`), as for a single orchestrator save.
- **Core files touched:** none. Plugin files: `client/Orchestrators.tsx`, `client/strings.ts`,
  `server/workboard.ts`, `shared/rpc.ts`, `shared/model.ts`, `tests/power-workboard.test.ts`,
  `README.md`.
- **Re-apply:** Plugin-only. Grep `CUSTOM(bulk-orchestrator-agent)`. Keep the new
  `providerModelSchema` in `shared/model.ts` for the mutation input only; the stored
  `orchestratorConfigSchema` stays looser so old boards load.
- **Verify:** `cd custom/plugins/power-workboard && npx tsc --noEmit && npx vitest run
tests/power-workboard.test.ts --bail=1`. Needs only `paseo plugin reload power-workboard`. In the
  app: Orchestrators tab, tick two orchestrators, **Change agent**, pick a provider/model, mode and
  thinking, **Apply**; both rows change and each one's log says "Agent changed to …" while the other
  rows keep theirs.

## redeploy-button: Build and redeploy Paseo from the Power Workboard

- **Added:** 2026-11-20 (based on `custom` at `0d7a45f6b`)
- **Commit:** `custom: Power Workboard button builds and redeploys Paseo`
- **Why:** Restarting the daemons after a change meant typing `!kill-paseos-and-daemons.sh` in a
  chat, and the restart ran an installed build that could be older than the committed source.
- **What:** The board toolbar has a **Build and redeploy Paseo** button before the Settings gear
  (icon only on compact). It asks for confirmation (every running agent stops), then the
  `workboard.redeploy-paseo` RPC runs `build-paseo-if-needed-and-kill-daemons.sh` with `execFile`
  and shows the line the script prints (build or restart, and the log path) under the toolbar.
  The script hands its work to a systemd user service and returns in a second or two, so the RPC
  answers before the daemon goes down. The daemon evaluates the plugin as a bundled string with no
  plugin directory, so `server/redeploy.ts` finds the script through the `~/.local/bin` link (the
  repo path only where `__dirname` exists, as in tests). Also: the bulk agent change
  (`orchestrators-set-agent`) carries the Permissions choice (`autoAccept`) of OpenCode-like
  providers.
- **Core files touched:** none. Plugin files: `server/redeploy.ts`, `index.server.ts`,
  `shared/rpc.ts`, `client/WorkboardScreen.tsx`, `client/strings.ts`, `client/Orchestrators.tsx`,
  `server/workboard.ts`, `tests/redeploy.test.ts`, `tests/power-workboard.test.ts`, `README.md`.
- **Re-apply:** Plugin-only. Grep `CUSTOM(redeploy-button)`. The scripts live in `custom/bin/`
  (`build-paseo-if-needed-and-kill-daemons.sh`, `paseo-build.sh`, see `custom/README.md`).
- **Verify:** `cd custom/plugins/power-workboard && npx tsc --noEmit && npx vitest run
tests/redeploy.test.ts tests/power-workboard.test.ts --bail=1`. Needs only
  `paseo plugin reload power-workboard`. Pressing the button restarts the daemons.

## bruno-plugin-groups: Settings groups Bruno's plugins apart from third-party ones

- **Added:** 2026-11-20
- **Commit:** `custom: Settings groups Bruno's plugins apart from third-party ones`
- **Why:** The Plugins list mixed the plugins in `custom/plugins/` with third-party ones, so it was
  hard to tell which were mine.
- **What:** Settings > Plugins shows two groups, "Bruno's plugins" and "Third-party plugins". A
  plugin is Bruno's when its installation identity is a directory ending in `/custom/plugins/<name>`;
  its row label becomes `Bruno/<id>`. If only one group has plugins, no headings are shown. Ids in
  testIDs, accessibility labels and actions are unchanged.
- **Core files touched:** `packages/app/src/screens/settings/plugins-page.tsx`, new
  `bruno-plugins.ts` (+ test), new `i18n/resources/custom-bruno-plugins.ts` wired into every locale file.
- **Re-apply:** Grep `CUSTOM(bruno-plugin-groups)`.
- **Verify:** `cd packages/app && npx vitest run src/screens/settings/bruno-plugins.test.ts
src/screens/settings/plugins-page.test.tsx --bail=1`.

## restart-resume: resume agents interrupted by a Paseo daemon restart

- **Added:** 2026-11-20 (based on `custom` at `901b203aa`)
- **Commit:** `custom: resume interrupted agents after a Paseo daemon restart` (follow-up:
  `custom: harden restart resume across script and board`)
- **Why:** `build-paseo-if-needed-and-kill-daemons.sh` stops every running agent, and nothing
  brought them back: normal agents, Paseo subagents, board workers and the Projects Assistant chat
  stayed idle with the last turn cut. A board task whose agent went idle then fell into Needs you
  as `no-report` after the 20 s settle.
- **What:**
  - The restart script records every agent whose stored `lastStatus` is `running` or
    `initializing` for each daemon home it is about to stop, in
    `~/.local/state/paseo-restart-resume.tsv`. Agents waiting for permission or in `error` are not
    recorded; the board's permission wait and error retry own those. As each daemon comes back, it
    waits up to 60 s for the daemon to answer (`paseo agent ls`), then every recorded agent of that
    home gets one message: the daemon restarted, continue where you stopped, the restart was
    intentional, do not restart it again. An agent that no longer exists, is already running, or
    already got a message after the restart is skipped; a failed send is logged and the rest go
    on. The agent that ran the script (`PASEO_AGENT_ID`) is skipped, and `--skip-agent <id>` adds
    another. Provider subagents that die with their parent process are not resumed; the parent's
    continue is enough.
  - The skip is structural on both sides: the script writes those ids and the restart time to
    `~/.local/state/paseo-restart-skip.json` (`{"at":"<iso>","agents":[...]}`). The Power
    Workboard reads that file when the file belongs to the current daemon start and never sends
    those agents a continue; their task follows the normal `no-report` path. If the state folder
    cannot be written the restart goes on without a resume, and an unreadable agent id logs a
    warning instead of disappearing.
  - The snapshot/resume logic lives in `custom/bin/paseo-restart-resume.sh`, which never stops or
    starts anything and is covered by `custom/scripts/restart-resume.test.sh` with fake homes and
    a fake `paseo`.
  - Power Workboard: `daemon.get_status.response` carries `startedAt`; the board reads it and
    treats a running task whose agent is idle and whose last activity is before that start as
    interrupted. Without `startedAt` the rule is off, so a plugin reload never invents an
    interrupted task. The board does not resume a task already in its 20 s settle (`idleSince`
    before the start), one never seen running (`sawRunning`), or one whose `lastUserMessageAt` is
    after the start (the script already messaged it). It sends one continue instead of settling
    `no-report`, and keeps a 90 s grace for the turn to start. `restartResumeAt` in the stored
    orchestration stops a second continue for the same restart. This closes the race when the
    script's continue is late (long build, slow daemon).
- **Core files touched:** none. Plugin files: `server/workboard.ts`, `server/host.ts`,
  `server/paseo-compat.ts`, `server/redeploy.ts`, `shared/model.ts`, `tests/fixtures.ts`,
  `tests/power-workboard.test.ts`. Scripts: `custom/bin/build-paseo-if-needed-and-kill-daemons.sh`,
  new `custom/bin/paseo-restart-resume.sh`, new `custom/scripts/restart-resume.test.sh`, and the
  test line in `custom/update-paseo-source-and-apply-customization.sh`. Docs: `custom/README.md`,
  `.agents/skills/paseo-customizations/SKILL.md`.
- **Re-apply:** Plugin-only plus scripts. Grep `CUSTOM(restart-resume)`. Keep `startedAt` optional
  in `PaseoCompat.identity()` and in `Host["identity"]`; when it is missing the board leaves
  `restartCutoff` at 0 and does not apply the rule (no plugin-start fallback). Keep
  `restartResumeAt` with a null default so old boards load, and keep the skip file path and JSON
  shape in sync between the script and `defaultRestartSkipFile()`. Keep the resume message's last
  sentence: it stops an agent that was restarting Paseo from doing it again in a loop.
- **Verify:** `cd custom/plugins/power-workboard && npx tsc --noEmit && npx vitest run
tests/power-workboard.test.ts --bail=1`, `bash custom/scripts/restart-resume.test.sh`. Needs only
  `paseo plugin reload power-workboard` for the board; the script change applies to the next
  restart. To check the whole flow, start a normal agent, a board task and the Projects Assistant
  chat, run `kill-paseos-and-daemons.sh`, and watch all three continue; the board task must not
  land in Needs you.

## workboard-project-accent: rail color in the column header, project color and icon on the card

- **Added:** 2026-11-20 (based on `custom` at `0dc28e5c3`)
- **Commit:** `custom: Workboard colors column headers by rail and cards by project`
- **Why:** The card's left border repeated the rail color, which the column already says. The
  project is the identity a card carries across rails, so the border belongs to it, and the
  project's icon makes the name easier to pick out in a narrow card.
- **What:** Each column header gets a 3 px top filete in the rail color, and the old dot next to
  the title is gone (compact tabs carry the same filete instead of a dot). The card's 3 px left
  border now uses `projectColor(card.projectId)`, the same stable palette `projectColor` already
  uses for project chips: two cards of the same project share the color in any rail, and different
  projects spread across the palette. The card's project line starts with a generated project icon
  (the last name segment's initial on that same color, 14 px, surface-colored letter) before
  `projectName · area · labels`. Unassigned cards keep the neutral border and show no icon.
- **Core files touched:** none. Plugin files: `client/BoardView.tsx`, `client/WorkboardScreen.tsx`,
  new `client/ProjectIcon.tsx`, new `tests/colors.test.ts`.
- **Re-apply:** Plugin-only. In `BoardColumn`, put `borderTopWidth: 3` on `columnHeader` and pass
  the rail `color` as `borderTopColor`; do the same with `borderTopWidth: 2` on compact `tab`.
  In `TaskCard`, set `borderLeftColor` from `projectColor(card.projectId, theme)` and wrap the
  project meta `Text` in a row with `ProjectIcon`.
- **Verify:** `cd custom/plugins/power-workboard && npx tsc --noEmit && npx vitest run
tests/colors.test.ts --bail=1`. Needs only `paseo plugin reload power-workboard`; no app build.
  In the app, two cards of the same project in different rails have the same left border, the
  project initial shows before the name, and each column header has its rail-colored top filete
  in the light and dark themes.

## project-manager-rename: Projects Assistant becomes Project Manager, Power Workboard becomes Workboard

- **Added:** 2026-11-20
- **Commit:** `custom: rename Projects Assistant to Project Manager and Power Workboard to Workboard`
- **Why:** The two names read as separate products: "Power Workboard" looked different from the
  Workboard, and "Projects Assistant" looked like a generic assistant rather than the manager of
  the board. Shorter names are easier to find in the sidebar, the Command Center and Settings.
- **What:** Every user-visible name is now **Project Manager** (the chat, its Desk, status row,
  tab, Explorer mirror, settings page and report labels) and **Workboard** (the plugin, tab,
  sidebar, Command Center, notifications and prompts). Covered: plugin UI strings (en, pt-BR and
  zh), `paseo-plugin.json`'s description, the assistant's system prompt and MCP tool descriptions,
  the orchestrator, fix, continuation and refinement prompts, README and
  `docs/assistant-reply-protocol.md`, `bin/ask-assistant` output, and the core labels in
  `packages/app`. An assistant Desk saved under the old default name is renamed on load; a Desk the
  user renamed is left alone. Internal identifiers stay: the plugin id `power-workboard`, the
  folder and `plugin-data/power-workboard/`, settings keys, the `board_*` tools, the
  `paseo.board-agent` label, the `assistant` profile id and the route/RPC ids.
- **Core files touched:** `packages/app/src/task-navigation/desk-workboard-model.ts` (chip label),
  `desks-store.ts` (Desk name and the one-time rename in `migrateLegacyDesk`),
  `assistant-sidebar/panel.tsx`, `assistant-sidebar/strings.ts`, `screens/settings-screen.tsx`,
  `screens/settings/settings-search-index.ts`,
  `screens/settings/bruno-customizations/projects-assistant-page.tsx`,
  `screens/workspace/workspace-desktop-tabs-row.tsx`,
  `screens/workspace/compact-workspace-header/tab-switcher.tsx`, `composer/chat-options.ts`, plus
  the assertions in `assistant-sidebar/desk.test.ts` and `task-navigation/store.test.ts`. Plugin
  files: the client, server, shared, test, README and docs files listed in the commit.
- **Re-apply:** Plugin-only plus the core labels. Grep `Projects Assistant` and `Power Workboard`;
  replace them with "Project Manager" and "Workboard" in user-visible text, keeping the ids above.
  The Desk rename is the `CUSTOM(project-manager-rename)` block in `migrateLegacyDesk`.
- **Verify:** `cd custom/plugins/power-workboard && npx tsc --noEmit && npx vitest run`;
  `npm run typecheck`; `(cd packages/app && npx vitest run src/task-navigation/store.test.ts
src/assistant-sidebar/desk.test.ts)`. Needs `paseo plugin reload power-workboard` and an app
  build/install. In the app: the sidebar and Command Center say **Workboard**; the status row, chat
  tab, Explorer mirror and Settings item say **Project Manager**; the existing assistant Desk shows
  **Project Manager**. A live `system-prompt.md` keeps the old names until the new `ASSISTANT_ROLE`
  text is copied there by hand.

## subagent-track-open-tab: a subagent row opens its tab in the current Desk

- **Added:** 2026-11-20 (based on `custom` at `fcfa4b6aa`)
- **Commit:** `custom: a subagent row opens its tab in the current Desk`
- **Why:** With Tasks mode (Desks) on, clicking a subagent in the composer's chip opened a tab in
  the workspace layout store, which the Desk screen never renders: the chip closed and nothing
  else happened. The same click works when Desks are off, which is why the upstream e2e test
  (no Desks) stayed green.
- **What:** `openSubagentTab` opens the row's target through `openDeskTargetInMainContent` first,
  the same bridge `open-supporting-view.ts` uses for Changes and pull requests (and never the
  focused bottom-panel terminal), and falls back to
  `openPreferredWorkspaceTarget` (workspace panes, with the "open in side pane" preference) when
  Tasks mode is off. Covers provider subagents (OpenCode, Claude Task/Agent, Codex) and Paseo
  subagents in the same workspace; a Paseo subagent in another workspace still goes through
  `navigateToAgent`, which was already Desk-aware. An already-open target is focused, not
  duplicated, because the Desk reuses the tab with the same owner and target.
- **Core files touched:** `packages/app/src/panels/agent-tracks.tsx` (the target callback), new
  `packages/app/src/subagents/open-tab.ts`, plus new `open-tab.test.ts` and
  `track.browser.test.tsx`; the tests are wired into the update script. `docs/agent-lifecycle.md`
  (the subagents track section) records where the click opens.
- **Re-apply:** Grep `CUSTOM(desks)` in `open-tab.ts`. Wherever the subagents track opens a row's
  target, call `openDeskTargetInMainContent` first and keep `openPreferredWorkspaceTarget` as the
  fallback.
- **Verify:** `(cd packages/app && npx vitest run src/subagents/open-tab.test.ts
src/subagents/track.browser.test.tsx --bail=1)`. Needs an app build/install. With Tasks mode on,
  click a provider subagent row in the composer's "N working" chip: its tab opens and takes focus in
  the current Desk, and the chip closes. Repeat for a Paseo subagent; a second click focuses the same
  tab instead of adding one.

## model-picker-workboard: OpenCode provider first, then a searchable model modal

- **Added:** 2026-11-20
- **Commit:** `custom: Workboard model picker chooses the OpenCode provider and searches in a modal`
- **Why:** OpenCode exposes every model of every internal provider (DeepSeek, DeepInfra…) in one
  list, and the old dropdown made that list hard to use. The provider of a model was only visible
  in its id prefix.
- **What:**
  - When the agent provider is `opencode`, the editor has an **OpenCode provider** select before
    the model. Its options come from the models the daemon returned, which already excludes
    providers that are not connected or API-managed. Changing it keeps the current model when it
    belongs to that provider and otherwise picks that provider's default model.
  - The model dropdown is now a modal in the style of the chat's model picker: search box with
    autofocus, models grouped by internal provider (OpenCode) and every row showing its provider
    name, arrow keys/Enter/Escape plus mouse. Other providers use the same modal with their model
    list.
  - The internal provider comes from `metadata.providerId` / `metadata.providerName` on the model
    definition, with the `provider/model` prefix as fallback for a saved model that is no longer in
    the catalog. A saved `provider/model` still opens with both steps filled in.
  - The shared `AgentFields` is used by the orchestrator editor, the bulk agent change and the
    Project Manager's profile tab, so all three get the new picker.
- **Files:** `client/Profiles.tsx`, `client/model-catalog.ts` (new), `client/profiles-strings.ts`,
  `tests/model-catalog.test.ts` (new).
- **Core files touched:** none.
- **Re-apply:** Plugin-only. The picker logic is the `CUSTOM(model-picker-workboard)` block in
  `client/Profiles.tsx` and the helpers in `client/model-catalog.ts`; the grouping/filtering rules
  live there, not in the modal.
- **Verify:** `cd custom/plugins/power-workboard && npx tsc --noEmit && npx vitest run --bail=1`.
  Needs only `paseo plugin reload power-workboard`. In the app: Workboard > Orchestrators > open an
  orchestrator > **Agent** tab, pick **opencode**, choose an **OpenCode provider** and press the
  **Model** row; the modal should find `flash` and show `DeepSeek`/`DeepInfra` on each result. The
  same fields appear in the bulk agent change and in Settings > Bruno's Customizations > Project
  Manager.

## orchestrator-in-place: orchestrators can run tasks directly in the project folder

- **Added:** 2026-11-20
- **Commit:** `custom: Orchestrators can run tasks directly in the project folder`
- **Why:** A worktree per task is the right default, but some projects cannot afford one: huge
  checkouts, LFS, or a tool that only works in the real folder. Those tasks need to run in place,
  one at a time, without the board trying to merge the folder's branch into itself.
- **What:**
  - **Workspace choice.** An orchestrator's **Workspace** row in the General tab now says
    **Worktree per task (default)** or **Directly in the project folder (no worktree)**, with a
    one-line explanation under it. New orchestrators still default to worktree. A project that is
    not a git repository keeps falling back to its folder as before; the one-at-a-time rule and
    the no-merge delivery are for the explicit folder mode.
  - **One task per folder.** A folder-mode task starts only when no other task the board runs in
    that `project.directory` is using it (folder mode or an orchestrated non-git project task),
    whichever orchestrator owns it. The second task stays in Ready to start; the orchestrator's
    log says `Waiting: "<task>" is not delivered yet in <folder>` once and its status shows a
    `folder` hold, and the next pass starts it after the first frees the folder. The folder stays
    busy from the start until the delivery is `delivered` or `dismissed`, or until the task goes
    back to Backlog/Ready or to Done without a pending delivery. In progress, Ready to review,
    Needs you, a checkpoint and every delivery stage (including `reported`) keep it, so the commit
    can never run while another task is still using the folder. Folder mode also caps
    `maxConcurrent` at 1: the server uses 1 and the form shows the field locked at 1 with the
    reason.
  - **Dirty folder at start.** The task starts anyway. The orchestration stores `inPlace`,
    `baseHead` (the folder's HEAD) and `initialDirty` (the `git status --porcelain` lines), and
    the board logs a `folder-dirty` history event plus a warning in the orchestrator's log with
    the count.
  - **Delivery without merge.** The delivery's `committing` step commits in the folder (under the
    project's `mergeLock`, with the same `dependencyRefusal` protection) and then skips
    `merging`: it marks the delivery delivered and moves the task to Done.
  - **Only the task's files.** The folder is the user's checkout and often has their own
    uncommitted work (an open Unity Editor, for one). The delivery commit (and the `preparing-pr`
    one) takes the paths dirty now minus the `initialDirty` paths, untracked included, and commits
    them by path through the daemon's commit-selection (`paths` on `checkout_commit`), never
    `add -A`. The commit message is the task title plus the report's `summary`
    (`inPlaceCommitMessage`), passed as `message` on `checkout_commit`: the daemon would otherwise
    generate one from the whole folder's diff and could describe the user's left-out files. An
    untracked directory listed at the start covers the files under it, and a line
    with any path dirty at the start (one side of a rename) stays out. With nothing left (only the
    old dirt, or the agent already committed) there is no commit and the delivery still ends; the
    history gets `committed` or `folder-dirty` with how many paths were left out and which. When
    the agent's report lists in `filesChanged` a path that was dirty at the start and still is, the
    two people's changes can't be told apart: nothing is committed and the delivery goes to Needs
    you (`dirty-checkout`) naming those paths; the user commits or reverts them and delivers again
    or marks the task done. Files the user dirties during the task are not in `initialDirty` and
    still go in. Before committing, it
    checks whether another board task's agent is still running in the folder; if one is, the
    delivery stays in `committing` (or `preparing-pr`) with a visible
    `Waiting: "<task>" is still running in <folder>` detail and log line, and retries on the next
    pass instead of failing. A manual start has no orchestration record and is not in the folder
    queue, so only
    this commit check protects against it. Approving a folder task from Ready to review (Done)
    also commits it on the current branch through the delivery pipeline, so the folder stays busy
    until the commit ends and a real failure goes to Needs you. A task whose agent already
    committed is not committed again. The Done card offers Commit and PR description, not Merge
    into project, and the server refuses a Merge for an in-place task.
  - **Review and diff.** `board_get_task` and `board_task_diff` diff an in-place task from
    `baseHead` (source `task start`) instead of a base branch, then add the uncommitted work. The
    header says `Mode: project folder (no worktree)` and lists the files that were already dirty
    when the task started, apart from the diff. `canMerge` is false for these tasks.
  - **Safety.** The project folder's workspace is never archived (the auto-archive already only
    touches worktrees) and the task never switches the folder's branch. Worktree orchestrators
    behave exactly as before.
- **Core files touched:** none. The path-limited commit depends on the `commit-selection`
  customization's `paths` field on `checkout_commit`; a daemon without it would commit everything.
- **Re-apply:** Plugin-only. The server side is `CUSTOM(orchestrator-in-place)` in
  `server/workboard.ts` (`inPlaceFolder`, `inPlaceDirectories`, `folderHold`, `logFolderWait`,
  the `startCard` start state, `commitInPlace` and `completeInPlace`), in
  `server/assistant/delivery.ts` (`porcelainPaths`, `inPlaceCommitPlan`, `inPlaceCommitMessage`),
  in `server/host.ts` (`commit(directory, paths, message)`) and in
  `server/assistant/task-git.ts` (`baseHead` / `initialDirty`). The model fields are in
  `shared/model.ts` (`Orchestration.inPlace/baseHead/initialDirty`, `Card.inPlace`), the hold kind
  in `shared/hold.ts`, the history kind in `shared/assistant.ts`. The form is the Workspace chips
  and the locked `At a time` field in `client/Orchestrators.tsx`.
- **Verify:** `cd custom/plugins/power-workboard && npx tsc --noEmit && npx vitest run --bail=1`.
  Needs only `paseo plugin reload power-workboard`. In the app: open an orchestrator > General,
  choose **Directly in the project folder (no worktree)**, Save; the `At a time` field shows 1
  locked. Create two Ready to start tasks of that project: one runs, the other stays with
  `Waiting: another task is running in <folder>` in the orchestrator's log. Approve the first
  task; it gets a commit on the folder's current branch and no merge, and the second starts. The
  Done card has no **Merge into project**.
- **Tests:** `tests/orchestrator-in-place.test.ts` (one task per folder across orchestrators; B
  waits while A is not delivered and only starts after A's commit; Needs you dismiss and mark-done
  release B; a nothing-policy task keeps the folder until approved; `committing`, `preparing-pr`
  and the approval commit wait while another task's agent runs in the folder; a failed approval
  commit goes to Needs you; dirty folder recorded; delivery commits without `mergeToBase`; diff
  from the starting HEAD; worktree unchanged; the commit takes only the task's paths and leaves
  the earlier dirt, with the task's title and summary as the message; only earlier dirt delivers
  without a commit; a reported file that was dirty before goes to Needs you with nothing
  committed), `tests/assistant-delivery.test.ts` (porcelain path parsing, the commit plan and message, a plan from real `git status` with spaces and
  non-ASCII names), `tests/host.test.ts` (`commit` sends `paths` and `message` only when given) and
  `tests/finish-buttons.test.ts` (no Merge for a folder-mode Done card).

## pm-board: a Project Manager board for investigations, proposals and decisions

- **Added:** 2026-11-20 (based on upstream 0.11.2, on `custom`)
- **Commit:** `custom: a Project Manager board for investigations, proposals and decisions`
- **Why:** Everything the user and the Project Manager settle in conversation was spread over the
  chat, the `seu:` line of the `pwb` block and the same board as code tasks. An open question had
  no place to live until it was answered, and reviews and investigations turned into task cards
  beside real code work.
- **What:**
  - **A separate board.** The **Decisões** tab, right after Board: investigations, proposals and
    decisions between the user and the PM, in four columns (Investigando, Esperando você,
    Decidido, Arquivado). Cards have a kind (`investigation`, `proposal`, `decision`, `notice`) and
    a status (the column); a "pending decision" is a proposal in Esperando você, and a decided card
    records `decidedBy` (`user` or `pm`) and `decidedAt`. The tab shows a count of what waits for
    the user.
  - **What stays on the task board.** Code tasks, orchestrators and their deliveries, and code
    reviews (including the fresh-agent review of a critical change) are unchanged. A PM card never
    starts an agent or a workspace, so it cannot do code work.
  - **The PM writes.** `pm_card_create`, `pm_card_update`, `pm_card_decide` and `pm_card_archive`
    join the chat's MCP beside the `board_*` tools; `board_overview` gains a `Project Manager board`
    section with the counts and the waiting cards. The PM creates a proposal when the user must
    choose (question, options with gains and costs, a recommendation), records a decision it took
    alone with `decidedBy: pm`, and uses a notice sparingly.
  - **The user answers.** On a proposal, each option is a button and there is a free-text field.
    One tap moves the card to Decidido with `decidedBy: user` and sends the answer to the PM chat as
    a message. **Reabrir** sends a decided card back to Esperando você and tells the PM. A card can
    link to tasks and Reports tickets by id: a task chip shows `#N` and opens the ticket in the
    board's side panel, a report chip opens Reports.
  - **Deciding and limits.** `decidedBy`/`decidedAt` are recorded only when an update moves a card
    into Decidido or when the kind is `decision`, so updating a notice never labels it "decided by
    the Project Manager". `pm_card_decide` on a proposal needs an answer or one of its options
    (on a decision, a decision or an answer); `pm_card_update` with status `decided` needs one of
    the two. The 500-card limit is soft: creating past it drops only the oldest **Archived**
    cards, and with nothing archived the board passes the limit and logs it.
  - **Reply protocol v3.** A trailing `[pm:<card id>]` on a line links to that card; a bare
    `[<task id>]` still opens the ticket in Reports. `docs/assistant-reply-protocol.md` and
    `docs/pm-board.md` describe it.
  - **Storage and polling.** Cards live in `data.assistant.pmBoard`, so an old board loads with an
    empty PM board. The page reads them through `workboard.assistant.pm.cards` at its own poll;
    the task board's 1.5 s snapshot does not grow.
- **Core files touched:** none.
- **Re-apply:** Plugin-only, marked `CUSTOM(pm-board)`:
  - `shared/pm-board.ts` (schema, columns, helpers), `shared/assistant.ts`
    (`assistantDataSchema.pmBoard`, `overviewSchema.pm`), `shared/assistant-rpc.ts` (the three PM
    RPCs).
  - `server/workboard.ts` (`pmCards`, `pmCardCreate/Update/Decide/Reopen/Archive`),
    `server/assistant/pm-board.ts` (answer and reopen, which also message the chat),
    `server/assistant/chat.ts` (the four tools, the `board_overview` section and the PM prompt),
    `server/assistant/views.ts` (`buildOverview`), `index.server.ts` (RPC handlers).
  - `shared/reply-protocol.ts` (`splitReplyIds`, `pmCardIds`, v3) and
    `client/assistant/nav.ts` (`openPmCard`, `openTaskPanel`), `AssistantReplyCard.tsx` (the
    `[pm:id]` link), `client/assistant/pm-board/`, `client/assistant/workboard-pages.ts`,
    `client/WorkboardScreen.tsx` (the `params.task` panel request), `client/Orchestrators.tsx`
    (the tab badge).
- **Verify:** `cd custom/plugins/power-workboard && npx tsc --noEmit && npx vitest run --bail=1`.
  Needs only `paseo plugin reload power-workboard`. In the app: the **Decisões** tab appears right
  after Board; ask the PM for a decision (or let it create a proposal); the card waits in
  **Esperando você** with its options; click one: the card moves to **Decidido** with "decidido por
  você", and the PM chat gets `Resposta a "..." no card pm-...`; press **Reabrir**: the card returns
  to Esperando você and the chat gets a message. A code task still starts an agent from the Board.
- **Tests:** `tests/pm-board.test.ts` (kind/column defaults, create/update/archive, a user's answer
  with the message to the PM, a written answer, Reabrir, the overview section, a notice keeping no
  decider, the 500-card limit keeping active cards, deciding without an answer, the link labels),
  `tests/reply-protocol.test.ts` (v3 `[pm:<id>]`, mixed task and card ids, the doc's version, a
  task link opening the side panel) and `tests/assistant-chat.test.ts` (the tools share the chat's
  MCP, decide a card and refuse one without a decision or answer); `tests/workboard-pages.test.ts`
  (the new tab).

## packages: group tickets after creation and run the full suite once per package

- **Added:** 2026-11-20 (based on upstream 0.11.2, on `custom`)
- **Commit:** `custom: group tickets into packages with one gate per package`
- **Follow-up:** `custom: harden packages on untracked diffs and gate cancellation` (untracked
  paths, root globs, risk-scan failure, 60-minute gate timeout, worktree cleanup and cancellation).
- **Follow-up 2:** `custom: complete packages with branch, marquee and PM suggestions` (the
  integration branch, the marquee, drag to a rail, the PM's select-tasks suggestion, Needs you and
  the Decisões filter by package, the gate fields in Settings, the close proposal and the review
  #120's three non-blocking items).
- **Follow-up 3:** `custom: fix package branch locks and rail drag` (review #123: a branch after a
  base merge, the package-level branch lock and ticket removal, the click-versus-drag threshold and
  the same-package guard, the remaining `board_list_tasks` snapshot, the merge commit read inside
  the lock, a vanished branch, branch-name validation and the dead `PmCardUpdateInput.action`).
- **Follow-up 4:** `custom: package detail as a large modal with sub-tabs and hinted actions`.
- **Follow-up 5:** `custom: workboard gates live beside the project's worktrees and go away when the package closes`.
- **Why:** Every ticket paid for the full suite in its own agent turn, and the fixed "run everything"
  line in the orchestrator's instructions could not tell a migration from a one-file change. The
  analysis in `docs/improvements/workboard-test-tiers.html` found three layers run per ticket, two
  of them redundant, and suites that skipped silently when a database URL was missing. A package
  groups tickets that already exist, runs the full suite once for the package by script, and gives
  each ticket only the suites of its area.
- **What:**
  - **A Package is a label with a gate, not a board column.** `Group` stays the column; the code
    uses `Package`/`pkg` because `package` is reserved in an ES module. It is created after the
    tickets exist, per project, with a name; everything else has a default. A ticket belongs to at
    most one package.
  - **Selection.** Ctrl/Cmd+click and Shift+click (interval in the column) on the web, and
    long-press on a card for touch. The selection bar has
    **Add to package** and **Clear**. The menu searches the project's open packages and creates one
    from the typed name; Enter chooses the first item. The toast banner offers **Undo** (restores
    the previous package ids and deletes a package this action created) and **Adjust**.
  - **Cards and views.** A package chip and a test-level chip on the card; a **Columns | Packages**
    toggle; one rail per open package plus a last **No package** rail with progress, the last gate
    and the suspect; a package filter; a package detail, a large modal (`size: "large"`, from
    [plugin-modal-size](#plugin-modal-size-plugin-modals-at-80-of-the-window)) with three sub-tabs:
    **Summary** (status, progress, last gate, the gate setup and the actions), **Tickets** (merge
    order) and **Gate history** (the runs, with the suspect ticket by number). The tab is local
    state of the modal, so a board refresh keeps it. Actions are grouped by role and colored by
    intent from theme tokens: **Run gate now** (accent fill) and **Adjust** (neutral) under Gate;
    **Propose closing** (accent outline) and **Close package** (danger outline, pushed to the
    right) under Closing. Each shows a short hint on hover, focus or long press; the modal has its
    own `HintProvider` because the board's draws under the modal overlay.
  - **Test levels.** `full` is the ticket without a package (today's prompt, unchanged);
    `restricted` is the default in a package (the suites of its area, plus the project's verify
    command runs in the delivery, never twice); `gate` runs the package gate for that ticket. The
    engine appends a `## Tests — …` section after the orchestrator's `instructions` and states that
    it replaces any earlier test line, so no orchestrator has to change. The risk rule raises a
    ticket to `gate` when its diff touches a project risk glob (migrations, auth, security and
    protocol by default), records a decision card on the PM board and runs the gate in the ticket's
    worktree before the merge.
  - **The gate.** `tests.gateCommand` (else `verifyCommand`) runs by script in a dedicated git
    worktree under `<project-parent>/worktrees/workboard-package-gate-<packageId>`, never by an agent.
    Root-level repositories and naming collisions use `<PASEO_HOME>/plugin-data/power-workboard/gates/`.
    Closing a package removes its worktrees after any running gate finishes; startup and closing
    sweep closed, missing and legacy gates, while leaving active runs alone.
    Triggers: nightly (the existing night window, once per window), on close, manually and every N
    merges. `tests.gateRequiredEnv` missing fails the run (`missing-deps`) instead of letting
    suites skip; `tests.gateEnv` sets the strict flags. `gateRunIn: "checkout"` runs the setup
    and the gate in the live checkout and skips the bisect. A failed run bisects the package's merge
    commits (`finish.mergeCommit`, recorded at merge) and opens exactly one investigation card on
    the PM board with the suspect ticket. The history is capped at 50 runs per package; the board
    snapshot carries only the last run summary.
  - **PM tools.** `board_package_create/update/assign/remove/close`, `board_run_package_gate`,
    `board_package_history` and `board_set_test_tier`, plus a `Packages` section in
    `board_overview` and package/tests fields in `board_list_tasks`. The PM creates or moves tickets
    only when the user asks; on its own it suggests.
  - **Integration branch (2b).** A package may have its own `branch`. Already merged tickets stay
    in the base; the branch is created from the base when it is set, and the next merges of the
    package's tickets go to it (`finish.mergeTarget` records where each merge landed). Closing the
    package merges the branch into the base through the daemon's merge, in a temporary worktree,
    under the project's merge lock; a failed integration keeps the package open. A branch that
    already has merges cannot be replaced or cleared, so its work is never stranded: the count
    lives on the package (`branchMergeCount`), so moving a ticket out does not unlock it, and a
    ticket merged into an open package's branch cannot leave the package until it closes. If the
    branch vanishes after merges, the merge/close fails with a clear message instead of recreating
    it from the base, and the branch name is validated with `git check-ref-format --branch`.
  - **Selection and drag (2b).** A marquee drag on an empty part of a column selects the cards it
    touches on the web; Ctrl/Cmd adds to the selection. In the Packages view, a card drags onto a
    rail with the pointer (web/desktop) and its menu does the same on a phone; **No package**
    removes it. A plain tap on a rail card opens its panel; long-press selects.
  - **PM suggestions (2b).** A proposal card with `action: "select-tasks"` shows **Select these
    tickets** and **Ignore**. Selecting marks the tickets and opens the package menu on the task
    board; it creates nothing. `board_package_propose_close` creates one open "Close package?"
    proposal per package with close/keep options. The Decisões page filters cards by package, and
    Needs you is grouped by package.
  - **Settings (2b).** Settings > Bruno's Customizations > Project Manager edits
    `tests.gateCommand`, `gateRequiredEnv`, `gateEnv`, `gateRiskPaths` and `gateRunIn` per project,
    so the PM is no longer the only way to set them. The Settings model keeps the `tests` block
    instead of dropping it on save.
  - **Review #120 (2b).** `board_list_tasks` reads the snapshot once instead of once per card; the
    package detail shows the gate run that covered each merge; a plain tap on a rail card opens its
    panel instead of selecting.
- **Core files touched:** `packages/app/src/screens/settings/bruno-customizations/`
  `projects-assistant-model.ts` (the mirrored `projectTestsSchema`, list/env parsers) and
  `projects-assistant-page.tsx` (the gate fields), marked `CUSTOM(packages)`; both already carried
  the Project Manager settings page. No core file outside that customization.
- **Re-apply:** Plugin-only, marked `CUSTOM(packages)`:
  - `shared/model.ts` (test tiers, package/gate/run/view schemas, `task.packageId`/`testTier`,
    `finish.mergeCommit`, `data.packages`/`data.packageRuns`, `board.packages`), `shared/packages.ts`
    (tiers, gate resolution, risk globs, progress, views, merge order, bisect, prompt section),
    `shared/assistant.ts` (`projectTestsSchema`, default risk paths, `projectPolicy.tests`),
    `shared/pm-board.ts` (`links.packageIds`, `pmOverview.packages`), `shared/rpc.ts` (package
    mutations, `workboard.package.runs`).
  - `server/package-gate.ts` (worktree, env guard, runner, bisect), `server/package-git.ts`
    (branch/worktree primitives), `server/workboard.ts` (mutations, branch validation and
    integration, merge target, snapshot views, tick triggers, escalation in `verifying`,
    `mergeCommit`, test section in every prompt), `server/orchestrator.ts` (`tests` argument on the
    prompt builders),
    `server/assistant/delivery.ts` (`VerifyOptions`), `server/assistant/views.ts`,
    `server/assistant/chat.ts` (tools, overview, package line), `index.server.ts`.
  - `client/selection.ts` (marquee geometry and selection), `client/web.ts` (marquee and rail
    pointer gestures), `client/BoardView.tsx` (marquee), `client/PackageMenu.tsx`,
    `client/PackagesView.tsx` (rail drag, tap opens the panel), `client/PackageDetail.tsx` (sub-tabs,
    grouped actions with hints, gate per merge, propose close), `client/PackageAdjust.tsx`
    (branch), `client/WorkboardScreen.tsx`,
    `client/assistant/nav.ts` (`openBoardSelection`), `client/assistant/pm-board/PmBoardScreen.tsx`
    (select-tasks, package filter), `client/assistant/DashboardScreen.tsx` and
    `client/assistant/dashboard-format.ts` (Needs you by package), `client/TaskPanel` menu via
    `client/card-menu.ts`, `client/FilterPanel.tsx`, `client/filters.ts`, `client/board-utils.ts`,
    `client/strings.ts`, `client/assistant/pm-board/pm-board-strings.ts`.
  - Core: the Project Manager settings page and its model, in the bullet above.
  - Docs: the plugin README and `docs/pm-board.md`.
- **Verify:** `cd custom/plugins/power-workboard && npx tsc --noEmit && npx vitest run --bail=1`.
  The plugin half needs only `paseo plugin reload power-workboard` (or the PM's
  `board_reload_plugin`); no daemon restart. The new gate fields in Settings > Bruno's
  Customizations > Project Manager are a core app change: build and install the app to see them. In the app: create three tickets, Ctrl+click them, **Add to package**, type a name and
  Enter; the three cards get the chip, **Undo** removes it, the **Packages** view shows the rail
  with "0 of 3 merged", and **Run gate now** in the detail starts a run (configure
  `tests.gateCommand` first). A project with `tests.gateRiskPaths` matching a ticket's diff raises
  it to gate and the PM board gets a decision card; a failing gate opens one investigation card with
  the suspect.
  For 2b: in **Packages**, drag a card onto a rail (web/desktop) and onto **No package**; drag on
  an empty column area in **Columns** to select; a plain click on a rail card opens its panel.
  Set a branch in **Adjust**, let a ticket merge, then close the package and check the base has the
  branch's commits. In **Decisões**, a select-tasks proposal marks the tickets and opens the
  package menu; the package filter narrows the columns; **Propose closing** in the package detail
  asks the PM for the close card. Open a package: the modal fills most of the window, Summary,
  Tickets and Gate history switch, hovering each action shows its hint, and Close package is the
  red one on the right. In Settings > Bruno's Customizations > Project Manager, set the
  gate fields, save, reopen the page and check they survived.
- **Tests:** `tests/packages.test.ts` (tiers, prompt section, gate resolution, required env, risk
  globs, progress/views, bisect, colors, merge target, the gate run per merge),
  `tests/package-detail.test.ts` (tabs survive a re-render, the four hints, intent colors, closed
  package), `tests/package-gate.test.ts` (missing env, no command, pass, bisect to the suspect,
  merge order, bisect error), `tests/package-git.test.ts` (branch creation/validation, worktree merge, abort,
  missing ref), `tests/package-drag.test.ts` (a click is not a drag, the threshold, another rail, the
  same-package guard),
  `tests/workboard-packages.test.ts` (create/assign/remove/delete, project guard, tier override,
  close, one investigation card, branch creation/refusal/close integration, a branch after a
  base merge, the package-level branch lock and ticket removal, a vanished branch),
  `tests/selection.test.ts` (toggle, range, plain press, long-press, marquee geometry),
  `tests/assistant-engine.test.ts` (a package ticket merges into the package branch),
  `tests/assistant-chat.test.ts` (select-tasks suggestion, close proposal),
  `tests/assistant-dashboard.test.ts` (Needs you by package), `tests/pm-board.test.ts`
  (select-tasks action, package filter helpers), `tests/mutation-errors.test.ts` (branch errors),
  `packages/app/src/screens/settings/bruno-customizations/projects-assistant-model.test.ts`
  (gate defaults, the tests patch, env/list parsing).

## explorer-lock, pm-sidebar: the right sidebar keeps its state across views; Project Manager opens there

- **Added:** 2026-11-21
- **Commit:** `custom: lock the right sidebar across views and open the Project Manager in it`;
  follow-up `custom: keep one Project Manager, in the right sidebar, across Desks and workspaces`; the width: `custom: the Project Manager composer stops stealing the caret; Esc Esc spares it; the right sidebar lock keeps the width`
- **Why:** The right sidebar (Explorer) opened and closed as the user moved between tabs, agents and
  Desks, because its state belonged to each Desk tab (Tasks mode) or each workspace. The Project
  Manager was a Desk that took over the main area; the user wants it beside the work, one click
  away, and the main area only on request.
- **What:**
  - `explorer-lock`: Settings > Bruno's Customizations > Tabs > **Right sidebar** has two switches
    (en and pt-BR strings in `explorer-lock/strings.ts`): **Keep the right sidebar open or closed
    in Tasks mode** (on by default) and **… in workspaces** (off by default). On, one saved
    open/closed state (`custom-explorer-lock` store, persisted) replaces the per-Desk-tab state
    (`useDeskExplorer`, rule `resolveDeskExplorerOpen`) or the per-workspace state
    (`useWorkspaceExplorerLock`, rule `planWorkspaceExplorerLock`: a workspace coming into view is
    shown or hidden to match, an open or close made there becomes the saved state). Turning a
    switch on keeps what is on screen. Compact overlays keep their own state. Off, nothing changes.
    The settings load after the first render with the defaults, so the switch coming on with the
    saved settings is not a toggle: `lockSwitchTurnedOn` and `planWorkspaceExplorerLock` only
    record what is on screen when the switch changes after the settings loaded
    (`useExplorerLockSetting` gives `settingsLoaded`); before that the saved state is applied.
  - The lock holds the width too (2026-11-21). Each Explorer frame stores its width per workspace
    (`explorerSidebarWidthByWorkspace`), so every central content had its own. Locked, one saved
    width (`width` in the same store, shared by both modes) replaces it
    (`resolveExplorerLockWidth`), and resizing writes the saved width, never the per-workspace
    one, so turning the lock off brings each content's own width back. With no saved width yet,
    the width on screen becomes the saved one (`shouldSeedLockedWidth`), so turning the lock on
    does not jump to the default. `ExplorerFrame` takes `lockMode` ("tasks" from the Desk's
    `split-container.tsx`, "workspaces" from `workspace-screen.tsx`); a frame without it reads no
    settings, so it still renders outside the app's providers (`frame.browser.test.tsx`).
  - `pm-sidebar`: the Desk header has a **Project Manager** button where the Project Manager Desk
    chip was; the Desk has no chip any more (`chipDesks`) and Next Desk skips it. The button, and
    every other way to the chat (`navigateToAgent` for a live chat, the Tasks sidebar row, a chat
    tab swept from another Desk), call `openAssistantSidebar`: it opens the right sidebar of the
    Desk's current workspace (saved state on with the lock, else the focused Desk tab's) and
    focuses its Project Manager tab, or opens one (`planAssistantSidebarOpen`). It falls back to
    `openAssistantDesk` on compact layouts or with no workspace to dock beside. The button shows
    once a chat is known (`useHasAssistantChat`) and is highlighted while the Project Manager Desk
    is active.
  - The sidebar wins over the Desk. The Project Manager tab shows the chat it was asked for:
    `openAssistantSidebar({chat})` remembers it, and a chat the session does not list yet (just
    created) is kept in `requested` (not persisted) until the session lists it; else the current
    chat (remembered, successor, newest live); the Desk's chat only when there is none
    (`assistantSidebarChat`). Before, a Desk left over from the old chip decided the chat and
    rewrote the remembered one, so a chat opened from the Tasks sidebar row showed another.
  - The Desk opens only from the tab's **Open in main area** link (`openAssistantDesk`) and closes
    when the chat goes back to the sidebar: `openAssistantSidebar` deletes the Project Manager Desk
    (`closeAssistantDesk`), in view or hidden, so the header button pressed on the Desk is its
    close. While the Desk is on screen the sidebar tab shows "open in the main area" and **Show
    here** instead of the chat, so the same chat never has two composers on screen.
  - One Project Manager tab. Revealing it closes every other `projects_assistant` tab, in any
    workspace (`planAssistantTabCleanup`). The tab lives in a workspace's Explorer, so when the
    locked, open sidebar moves to another workspace (a task of another workspace, another Desk)
    while showing it, `useAssistantTabFollow` (called from `useDeskExplorer`) moves it there
    (`shouldFollowAssistantTab`, `followAssistantTab`).
  - The tab registers its chat with the session's `viewedTimelineSync` itself
    (`useViewedSidebarChat` in `panel.tsx`), while it shows the chat. The workspace and the Desk
    only publish their panes' `agent` tabs, and this is a `projects_assistant` tab, so without it
    the chat's timeline stayed `cold` and the tab showed a spinner forever after the app opened.
- **Files:** `packages/app/src/explorer-lock/` (`model.ts`, `store.ts`, `settings.ts`,
  `strings.ts`, `use-workspace-explorer-lock.ts`, `use-explorer-lock-width.ts`, `model.test.ts`,
  `store.test.ts`);
  `assistant-sidebar/use-has-assistant-chat.ts`, `use-assistant-tab-follow.ts` (and its test); `task-navigation/desk-explorer-target.ts`
  (`deskExplorerTarget`, `ensureExplorerPane` moved out of `desk-explorer.tsx`).
- **Core files touched** (`CUSTOM(explorer-lock)`, `CUSTOM(pm-sidebar)`):
  `hooks/use-settings/storage.ts` (two settings), `bruno-config/config-file.ts` and
  `use-bruno-config-file.ts`, `screens/settings/bruno-customizations/section.tsx`,
  `screens/settings/settings-search-index.ts`, `screens/workspace/workspace-screen.tsx` (one hook
  call, `lockMode="workspaces"` on its `ExplorerFrame`), `components/split-container.tsx`
  (`lockMode="tasks"`), `screens/workspace/explorer-sidebar/frame.tsx` and `frame-props.ts`
  (`lockMode`, the `LockedExplorerFrame` wrapper), `task-navigation/desk-explorer.tsx`, `task-navigation/desk-screen.tsx` (button, chip
  filter, Next Desk), `task-navigation/sidebar.tsx`, `utils/navigate-to-agent/index.ts`,
  `assistant-sidebar/open.ts`, `model.ts`, `mirror.ts`, `panel.tsx`, `strings.ts`,
  `use-assistant-tab-sweep.ts`; `packages/desktop/e2e/task-navigation.spec.ts` turns the Tasks
  lock off for the per-tab Explorer test.
- **Re-apply:** Add the two settings with their defaults. In `useDeskExplorer` read the open state
  through `resolveDeskExplorerOpen` and write the saved state instead of the tab's when locked
  (toggle and the workspace-reveal follow). Call `useWorkspaceExplorerLock` right after the
  workspace screen computes its Explorer visibility. In the Desk header filter the assistant Desk
  out of the chips and render `ProjectManagerButton` after them. Point `navigateToAgent`'s
  assistant intercept, the Tasks sidebar row and the sweep's `reveal` at `openAssistantSidebar`.
  In `useDeskExplorer`, after the `ensureExplorerPane` effect, call
  `useAssistantTabFollow({ workspaceKey, lockedOpen: locked && isTabOpen })`. Width: give
  `ExplorerFrame` an optional `lockMode`; with it, a wrapper calls `useExplorerLockWidth` and hands
  the frame the width to request and the resize callback; without it the frame is upstream's.
- **Verify:** `(cd packages/app && npx vitest run src/explorer-lock src/assistant-sidebar
src/utils/navigate-to-agent/index.test.ts)` (in the update script). Needs an app build; no daemon
  restart. In Tasks mode: open the right sidebar, click other tabs, agents and Desks: it stays
  open; close it and switch again: it stays closed; reload: same state. Settings > Bruno's
  Customizations > Tabs: turn the Tasks mode switch off and each tab remembers its own again.
  Reopen the app with the Project Manager tab in front: the chat loads (no endless spinner).
  Click **Project Manager** in the header: the right sidebar opens on the Project Manager tab with
  the chat, and no Desk opens; click Files, then the button again: the same tab comes back (one
  tab). **Open in main area** in that tab selects the Project Manager Desk (the button lights up)
  and the sidebar tab says it is open in the main area; **Show here** (or the button) closes the
  Desk and shows the chat in the sidebar again. Clicking the status bar topic or the Workboard's
  Assistant tab also opens the sidebar tab. With the Project Manager tab in front, open a task of
  another workspace from the Tasks sidebar: the tab moves to that workspace's sidebar, and only
  one Project Manager tab exists. Open an archived Project Manager chat from its Tasks sidebar
  row: the sidebar shows that chat. Workspaces switch on, sidebar closed in the saved state:
  reload a workspace with its sidebar open: it closes (the saved state wins on load).
  Width: in Tasks mode with the lock on, drag the right sidebar's edge, then switch tasks, Desks
  and agents of other workspaces: the width stays; reload: same width. Turn the lock off: each
  workspace shows its own width again.

## pm-focus: the Project Manager composer takes the caret only when the user opens it

- **Added:** 2026-11-21
- **Commit:** `custom: the Project Manager composer stops stealing the caret; Esc Esc spares it; the right sidebar lock keeps the width`
- **Why:** Switching the project in the central composer moved the caret to the Project Manager
  composer in the right sidebar. The agent panel's composer has `autoFocus`, and the Explorer dock
  is always "pane focused", so every mount of the Project Manager tab took the caret: the tab
  following the locked sidebar to another workspace (a project switch moves the Desk tab there),
  the chat restarting, the tab sweep revealing it.
- **What:** The composer in the Project Manager tab never focuses itself on mount
  (`SecondaryComposerProvider autoFocus={false}` in `assistant-sidebar/panel.tsx`,
  `useComposerAutoFocus` in `composer/esc-focus-target.tsx`). A later focus request on that
  composer (a file attached to it, which bumps `autoFocusKey`) still focuses it. The caret goes
  there only from explicit opens: `openAssistantSidebar` (header **Project Manager** button,
  Shift+Tab cycle, Tasks sidebar row, **Show here**, links through `navigateToAgent` such as the
  status bar topic) and `useDeskExplorer`'s toggle when it opens the right sidebar with the
  Project Manager tab in front (`focusAssistantComposer`). The tab sweep reveals the chat with
  `focusComposer: false`, and following the sidebar to another workspace never focuses. The
  Project Manager Desk (main area) is a primary composer and keeps its autofocus.
- **Files:** `packages/app/src/composer/esc-focus-target.tsx` (`autoFocus` option,
  `useComposerAutoFocus`), `assistant-sidebar/open.ts` (`focusAssistantComposer`),
  `assistant-sidebar/panel.tsx`, `assistant-sidebar/use-assistant-tab-sweep.ts`; tests in
  `composer/esc-focus-target.test.tsx`, `assistant-sidebar/open.test.ts`, `panel.test.tsx`,
  `use-assistant-tab-follow.test.ts`, `use-assistant-tab-sweep.test.ts`.
- **Core files touched** (`CUSTOM(pm-focus)`): `composer/index.tsx` passes its `autoFocus` and
  `autoFocusKey` through `useComposerAutoFocus` before `messageInputAutoFocus`;
  `task-navigation/desk-explorer.tsx` (toggle).
- **Re-apply:** Wherever the composer turns its `autoFocus` prop into the input's autofocus, gate
  it with `useComposerAutoFocus(autoFocus, autoFocusKey)`. Give the Project Manager tab's
  `SecondaryComposerProvider` `autoFocus={false}`. Keep `openAssistantSidebar` focusing the
  composer (`focusComposerSoon`), and pass `focusComposer: false` from automatic callers.
- **Verify:** `(cd packages/app && npx vitest run src/composer/esc-focus-target.test.tsx
src/assistant-sidebar)` (in the update script). Needs an app build; no daemon restart. In Tasks
  mode, with the Project Manager tab in the right sidebar (lock on, sidebar open): type in a draft's
  composer, switch its project in the project picker: the caret stays in that composer and the
  Project Manager tab moves to the new workspace's sidebar. Click another task, another Desk:
  the caret does not jump to the Project Manager. Click the **Project Manager** header button:
  the caret is in its composer. Close the right sidebar and open it again with the toolbar
  button: the caret is in its composer.

## assistant-draft-carry: the Project Manager's composer text survives a chat restart

- **Added:** 2026-11-21 (on `custom` at `d11a17ec4`)
- **Commit:** `custom: carry the Project Manager composer draft to the restarted chat`
- **Why:** When the Project Manager chat restarted on the context limit, the text in its
  composer, typed or dictated, was gone in the new chat. `CUSTOM(agent-successor)` already
  carried drafts, but only for an archive the app sees in place (an agent whose `archivedAt` turns
  on). A daemon-side archive reaches the app as a `remove` from the active agent list, and
  `removeFromDirectory` (`runtime/directory-sync/internal/agent-store.ts`) deletes the agent's
  draft, so that carry never ran for the plugin's compaction or Restart chat.
- **What:**
  - `assistant-sidebar/draft-carry.ts` subscribes to the session store (from
    `useAssistantTabSweep`, before its own subscriptions). When a live chat labeled
    `pwb/assistant-chat` leaves the agents map or is archived, its draft (text and attachments)
    moves to the chat that takes over: its `paseo.replaces-agent` successor, else the newest live
    assistant chat on that server. The listener fires inside `setAgents`, before
    `removeFromDirectory` deletes the draft and before React mounts the new chat's composer, so
    the composer hydrates with the text, and the cursor ends after it. Dictated text is already in
    the draft (`CUSTOM(dictation-live-text)` writes partials there), so it moves too.
  - New chat composer already has text: both are kept, its text first, a blank line, then the
    carried text; attachments are joined without duplicates. Nothing is discarded.
  - Empty composer: nothing changes. Other agents' drafts are untouched.
  - No chat has taken over yet when the old one leaves: a copy waits 60 s for one. If the old
    chat comes back instead (a transient removal), its draft is put back.
  - Dictation: the old composer unmounts on the swap, which already stopped the microphone. It now
    also cancels the daemon's dictation stream (`hooks/use-dictation.ts` unmount cleanup), which
    used to stay open. This applies to every composer that unmounts mid-dictation. The text
    dictated so far moves with the draft; dictation does not continue in the new chat.
- **Core files touched:** `packages/app/src/hooks/use-dictation.ts` (one line in the unmount
  cleanup, `CUSTOM(assistant-draft-carry)`). The rest is in `packages/app/src/assistant-sidebar/`:
  `draft-carry.ts` and `draft-carry.test.ts` (new), one line in `use-assistant-tab-sweep.ts`.
- **Re-apply:** keep `startAssistantDraftCarry()` subscribed to the session store before anything
  that swaps the chat, and check that `removeFromDirectory` still updates `agents` before it
  deletes the draft (the test drives the real `AgentStoreProjection.removeFromDirectory`). In
  `useDictation`'s unmount cleanup, call `senderRef.current?.cancel()` before `dispose()`.
- **Verify:** `(cd packages/app && npx vitest run src/assistant-sidebar/draft-carry.test.ts
--bail=1)` (in the update script). App build only, no daemon restart. Set "Compact at (tokens)"
  low (say 20000), send the Project Manager a message, and once it answers type a few words in
  its composer without sending (or dictate a sentence and leave the microphone on). After the
  compaction the new chat shows your words with the cursor at the end (if you stayed on the Desk,
  after **Ir para a nova sessão**), and the microphone is off. Put the limit back afterwards.

## task-panel-agent, archived-agent-open: the Workboard panel resizes and shows the agent; a Done task's Open agent opens its agent

- **Added:** 2026-11-21
- **Commit:** `custom: Workboard panel resizes and shows the task agent; Open agent of a Done task opens its agent`
- **Why:** The board's side panel (see `workboard-ticket-numbers-and-panel`) had a fixed width and
  only showed the ticket. Open agent on a Done task opened the Project Manager instead of the
  task's agent.
- **What:**
  - Bug cause (`archived-agent-open`): a Done task's workspace is archived, and the session lists
    only live workspaces. In Tasks mode `navigateToWorkspace` hands the tab to `openDeskTarget`,
    which matched the workspace against `session.workspaces`, found nothing and returned `null`,
    so no Desk tab opened. The Desk Workboard's `openAgent` then deselects the board, and the Desk
    kept showing what it had: the Project Manager when the board was opened from there.
    `openDeskTarget` now opens an **agent** tab for a workspace the session does not list, on a
    host whose session exists, the way the Tasks sidebar's Archived filter already does. Other
    targets (file, terminal) of an unknown workspace still return `null`.
  - Panel width (web, wide layout): a handle on the panel's left edge drags its width between
    320 and 960 px, always leaving the board 360 px (`clampPanelWidth`, `resizedPanelWidth`).
    The width is saved per viewer and host in `localStorage`
    (`power-workboard:panel-width:<host>`). Native has no handle: its compact panel is full
    screen.
  - Panel views: a **Ticket** / **Agent** tab row under the panel's title says which one is on
    screen and switches back. Agent shows the task agent's conversation with the Projects
    Conversations reader (`ConversationThread`, new `readOnly` prop), read-only: no composer, no
    Mark done / Merge. It reads archived agents too. Its **Open in Desk** button is the way to
    talk to the agent. Read-only because a composer beside the board would be a second way to
    send to a task agent the orchestrator is watching, with Merge and Mark done one click away.
  - Middle click on a card's **Open agent** link opens the panel in the Agent view on that agent
    (`useMiddleClick` on the link stops the event, so the card's own middle click, which opens the
    Ticket view, does not also fire). Left click on Open agent is unchanged.
  - Open agent on a Done or archived task whose agent is not in the card's agents (the server
    lists the workspace's agents, archived ones included) shows "This task's agent no longer
    exists." instead of navigating (`agentGone`).
- **Core files touched:** `packages/app/src/task-navigation/open-desk-target.ts`
  (`openArchivedWorkspaceAgent`, `CUSTOM(archived-agent-open)`; the file is itself a
  customization of `desks`) and its test in `task-navigation/store.test.ts`. Plugin:
  `client/TaskPanel.tsx`, `client/task-panel-state.ts`, `client/WorkboardScreen.tsx`,
  `client/board-utils.ts`, `client/strings.ts`, `client/assistant/conversations-thread.tsx`,
  `README.md`, tests `task-panel-state.test.ts` and `card-open-agent.test.ts`.
- **Re-apply:** in `openDeskTarget`, after the loop over the session's workspaces, fall back to
  opening the Desk tab for an `agent` target whose `workspaceKey` starts with a known session's
  `serverId:`. In the plugin, the panel state is `PanelState` (`taskId`, `view`, `agentId`); the
  card passes `onOpenAgentInPanel` down to both `OpenAgentLink`s.
- **Verify:** `(cd custom/plugins/power-workboard && npx tsc --noEmit && npx vitest run --bail=1)`
  and `(cd packages/app && npx vitest run src/task-navigation/store.test.ts --bail=1)` (both in
  the update script). Needs an app build (core change) and a plugin reload; no daemon restart.
  In the app, with Tasks mode on: open the Workboard, click Open agent on a Done card: the
  task's archived chat opens, never the Project Manager. Middle-click a card: the panel opens on
  the Ticket tab. Middle-click a card's Open agent link: the panel opens on the Agent tab with
  the conversation and no composer; click Ticket to go back. Drag the panel's left edge, close
  the panel, open it again: same width.

## header-cycle: Shift+Tab in Tasks mode steps through the Workboard, the Desks and the Project Manager

- **Added:** 2026-11-21
- **Commit:** `custom: Shift+Tab in Tasks mode cycles the Workboard, the Desks and the Project Manager`
- **Why:** Shift+Tab (Next Desk) only went through the Desk chips. The user wants it to reach every
  item of the Desk header, so the board and the Project Manager are one key away too.
- **What:**
  - Shift+Tab (`task.desk.next`) goes through the header in its order: the open surface chips
    (Workboard), the Desk chips, the Project Manager button, then back to the start
    (`task-navigation/header-cycle.ts`, `stepHeaderCycle` in `desk-screen.tsx`). Each step does
    what a click does: the Workboard step selects the chip; a Desk step deselects it and selects
    the Desk; the Project Manager step calls `openAssistantSidebar` (one tab, no Desk, opens a
    closed sidebar, focuses the composer on web).
  - Where the cycle stands: the selected surface chip, else the Project Manager when the keyboard
    focus is in its sidebar tab (`assistant-sidebar/focus.ts`, the panel's roots carry
    `testID="projects-assistant-panel"`) or its Desk is active, else the active Desk. Any step
    away from the Project Manager blurs its tab, or the next Shift+Tab would stand on it again.
    Native has no DOM focus to read, so there the step after the Project Manager is the next one
    after the active Desk.
  - No Workboard chip (plugin not loaded, chip closed) or no Project Manager button: those items
    are skipped. The binding and its precedence are unchanged. The help label reads "Next Desk /
    Workboard / Project Manager"; the header shortcut strip keeps the short "Next Desk".
- **Core files touched** (`CUSTOM(header-cycle)`): `task-navigation/desk-screen.tsx` (the
  handler, replaces `nextChipDeskId`), `assistant-sidebar/panel.tsx` (testIDs),
  `keyboard/keyboard-shortcuts.ts` (help label). New: `task-navigation/header-cycle.ts` and its
  test, `assistant-sidebar/focus.ts`.
- **Re-apply:** In the Desk screen's `task.desk.next` handler call `stepHeaderCycle` with the open
  surface ids and whether the Project Manager button shows. Keep the testID on every root the
  Project Manager panel returns.
- **Verify:** `(cd packages/app && npx vitest run src/task-navigation/header-cycle.test.ts
--bail=1)` (in the update script). App build only, no daemon restart. In Tasks mode with two Desks
  and the Workboard chip: on the first Desk press Shift+Tab: the second Desk; again: the right
  sidebar opens on the Project Manager tab with the cursor in its composer (no Desk opens); again:
  the Workboard chip; again: the first Desk. Close the Workboard chip: the cycle skips it.

## pm-chat-sync: the Project Manager chat follows the Decisões board

- **Added:** 2026-11-21 (on `custom`)
- **Commit:** `custom: the Project Manager chat follows its Decisões cards`
- **Why:** A reply whose `seu` line cited a PM card (`[pm:<id>]`) stayed amber, with its question
  open, after the decision was made on the board, by the PM or in the chat. The user wants the chat
  and the board in step: a decided card reads green in the chat, with the chosen option.
- **What:**
  - **The block reads the card.** A `pwb` block that cites `[pm:<id>]` (on `seu`, else on
    `pergunta`) reads the card through the Decisões page's own query (`pm-cards-query.ts`, one key
    per host, 5 s poll), so old replies follow it too. Decided: green edge and `seu`, the chosen
    option marked and the others faded, "decidido por você/pelo PM em <hora>". Archived: neutral,
    "arquivado". Reopened: pending again. A missing card, or a host whose query fails, draws as
    before.
  - **A tap decides the card.** On a block whose card waits in Esperando você, an option button
    calls `workboard.assistant.pm.card.decide` (the card's option with the same id, else the same
    label, else the label as the answer), so the card moves to Decidido with `decidedBy: user` and
    the PM gets the usual `Resposta a "..." no card <id>` message. While the cards load, the block
    takes no taps.
  - **The PM keeps the card in step.** `PM_CHAT_SYNC_RULE` (seed prompt, `CHAT_RULES`, the
    `pm_card_decide` description): a typed answer is recorded with `pm_card_decide` and
    `decidedBy: "user"` in the same turn; a question the PM settles in the chat with
    `decidedBy: "pm"` in the same turn; a `Resposta a ... no card` message is already recorded.
    `pm_card_decide` takes `decidedBy` (default `pm`) and refuses a card the user already decided.
  - Docs: `docs/pm-board.md` ("The chat follows the card", the four ways a decision lands) and a
    pointer in `docs/assistant-reply-protocol.md`. The protocol format is unchanged (still v3).
- **Core files touched:** none.
- **Re-apply:** Plugin-only, marked `CUSTOM(pm-chat-sync)`: `shared/reply-card-sync.ts` (the
  mapping and the chat → card input), `client/assistant/pm-board/pm-cards-query.ts` (shared query,
  also used by `PmBoardScreen.tsx`), `client/assistant/AssistantReplyCard.tsx` (`YoursBox`,
  `Resolution`, the tap path), `client/assistant/card-parts.tsx` (`QuestionBlock`'s `resolved`),
  `client/assistant/reports-strings.ts` (labels), `server/assistant/chat.ts` (`PM_CHAT_SYNC_RULE`,
  `pm_card_decide`'s `decidedBy` and guard).
- **Verify:** `cd custom/plugins/power-workboard && npx tsc --noEmit && npx vitest run --bail=1`.
  Needs only `paseo plugin reload power-workboard`; a chat opened before the reload gets the rule
  only in its tool description until it is compacted or restarted. In the app: get the PM to ask
  a decision with `seu: decidir ... [pm:<id>]`; decide the card on the Decisões tab: within 5 s
  the chat block turns green with the option marked and "decidido por você em <hora>"; press
  Reabrir: it turns amber again; tap an option in the chat block: the card moves to Decidido
  (decidedBy user) and the PM gets `Resposta a "..." no card <id>`.
- **Tests:** `tests/reply-card-sync.test.ts` (card state → block state: none, missing, pending,
  decided by user/pm, notice, archived, reopen; option matching; chat → card on a real board with
  the PM message), `tests/reply-protocol.test.ts` (the prompts carry the rule),
  `tests/assistant-chat.test.ts` (`pm_card_decide` with `decidedBy: "user"` and the refusal).

## pm-chat-task-sync: a `seu` that cites a task leaves amber once the task moves on

- **Added:** 2026-11-21 (on `custom`)
- **Commit:** `custom: the PM chat's seu line follows the tasks it cites`
- **Why:** A `seu` line that cites only tasks (`seu: testar #138 [10b1b0d7]`) stayed amber forever,
  even after the task left Needs you or reached Done. pm-chat-sync covered `[pm:<id>]` only: the
  board snapshot is too big to poll every 5 s, so the tasks needed a small RPC.
- **What:**
  - **RPC `workboard.assistant.tasks.state`** (`ids`: task ids, 8 hex characters or the whole
    UUID, at most 200). For each id the board knows it answers the column, the phase
    (`needs-you`, `running`, `done`, `canceled`, `archived`, `other`), `needsYou` and the last
    change (task, delivery or agent run). It reads the stored data and resolves the column with
    `Workboard.taskStage` (extracted from `snapshot`), not the snapshot.
  - **One query per host.** Every reply on screen registers its `seu` ids
    (`client/assistant/task-states-query.ts`); one query asks for the union every 5 s and keeps the
    last answer while a reply scrolls in or out.
  - **The `seu` line.** Amber while a cited task waits in Needs you. Once none does: green when
    every cited task is in Done, neutral otherwise, with "#138 Done · #140 em andamento · <hora>".
    A task leaves Needs you when its delivery does, when it moves to Done or Canceled, or when its
    agent runs again. A `[pm:<id>]` in the block wins (pm-chat-sync). No id, unknown task, not
    loaded or a failed call: drawn as before.
  - Docs: `docs/pm-board.md` ("A `seu` that cites only tasks") and a pointer in
    `docs/assistant-reply-protocol.md`. The pwb protocol is unchanged.
- **Core files touched:** none.
- **Re-apply:** Plugin-only, marked `CUSTOM(pm-chat-task-sync)`: `shared/reply-task-sync.ts` (phase,
  state builder, `replyTaskView`, label), `shared/assistant-rpc.ts` (`assistantTaskStatesRpc`),
  `server/workboard.ts` (`taskStage`, `replyTaskStates`), `index.server.ts` (handler),
  `client/assistant/task-states-query.ts` (shared query), `client/assistant/AssistantReplyCard.tsx`
  (`yoursTaskIds`, edge colour, `YoursBox`'s `taskView`, `TaskResolution`),
  `client/assistant/reports-strings.ts` (`taskRunning`).
- **Verify:** `cd custom/plugins/power-workboard && npx tsc --noEmit && npx vitest run --bail=1`.
  Needs only `paseo plugin reload power-workboard`. In the app: find a PM reply whose `seu` cites a
  task in Needs you (amber); dismiss it, merge it or move it to Done on the board: within 5 s the
  `seu` turns neutral (or green for Done) with the task's state, in old replies too.
- **Tests:** `tests/reply-task-sync.test.ts` (task → phase, ref lookup, the `seu` view for none,
  pending, green and neutral, labels, the RPC's input bounds and its answer on a real board before
  and after a dismiss, the per-host id union).

## pm-cards-look: the Project Manager's chat card as a rail, its decisions as tiles

- **Added:** 2026-11-21 (on `custom`)
- **Commit:** `custom: Project Manager cards as a rail and decision tiles`
- **Why:** The report part of the PM's chat card was a column of pills with the proof always
  showing, under a thick colored edge, and the decision options were a stack of boxes. Picked from
  mocks: "R1 Trilho" for the report, "D1 Blocos" for the decision.
- **What:**
  - **Report (Trilho).** `OutcomeMap` draws a vertical rail: a dot per "pedido" in the evidence
    color, the quoted ask on one line with the evidence word (mono) after it, and the comment
    button at the right. The proof and the full ask show while the pointer is over the row (desktop
    web, `hoverable`), on keyboard focus, or after a tap; the comment button is invisible (still
    laid out) until then, and an open comment field keeps the row open. Not-done rows join the
    rail. The "WHAT YOU ASKED" title is now the list's accessibility label. Done lines show the
    verb in mono with a fixed width and the title on one line.
  - **Card.** A plain rounded card (no colored left edge); a dashed divider; the footer is one
    wrapping row with the `próximo` chip on the left and the `seu` as a pill on the right (the
    "seu: nada" seal too, in gray). `YoursBox` keeps its states.
  - **Decision (Blocos).** `OptionTiles` (card-parts.tsx) draws the options as tiles with the id,
    label, `+ gains`, `− costs`, a "recomendado" tag, a green chosen tile and faded others. The chat
    card and the PM board's waiting card share it. The chat's question is no longer a washed box,
    and a pending one ends with "Recomendo **<option>**: <why>." (`labels.recommend`). The board's
    card has no `why` in its data, so it shows no such line.
  - `reports-timeline` has no layout/platform, so its rows keep the default (tap to reveal).
- **Core files touched:** none.
- **Re-apply:** Plugin-only, marked `CUSTOM(pm-cards-look)`: `shared/option-tiles.ts`,
  `client/assistant/card-parts.tsx` (`OptionTiles`, `QuestionBlock`, `RailRow`, `OutcomeMap`,
  `Commentable`'s `hoverable`), `client/assistant/AssistantReplyCard.tsx` (card, footer,
  `YoursBox`, `IconLine`), `client/assistant/TaskReportCard.tsx`, `pm-board/PmBoardScreen.tsx`,
  `client/assistant/reports-strings.ts` (`recommend`).
- **Verify:** `cd custom/plugins/power-workboard && npx tsc --noEmit && npx vitest run --bail=1`,
  then `paseo plugin reload power-workboard`. In a PM reply on desktop: hover a "pedido" row to see
  the proof and the comment button; tap it on a narrow window; pick a tile on a waiting decision.
- **Tests:** `tests/option-tiles.test.ts` (recommended, chosen, faded, archived, sending, locked).

## pending-open-keeps-sidebar: opening a task from the phone sidebar keeps that sidebar open while the workspace loads

- **Added:** 2026-11-21 (based on upstream 0.17.0, `ed786e799`)
- **Commit:** `custom: a pending workspace open leaves an open phone sidebar alone`
- **Why:** On a phone, opening an agent route and then the sidebar right away lost the sidebar: once
  the workspace hydrated (a few hundred ms later), the pending open revealed its tab through
  `revealWorkspaceTab`, which calls `showMobileAgent()` and closed the sidebar the user had just
  opened. Found by desktop `e2e/task-navigation.spec.ts` "Phone sidebar lists tasks…" after the
  v0.17.0 merge.
- **What:** The pending open still focuses its tab, but when the compact panel shows the agent list
  it leaves the panel alone. Every other caller keeps `revealWorkspaceTab`.
- **Core files touched** (marked `CUSTOM(pending-open-keeps-sidebar)`):
  - `packages/app/src/workspace-tabs/navigation.ts`: `revealPendingWorkspaceTab`.
  - `packages/app/src/screens/workspace/workspace-screen.tsx`: `usePendingWorkspaceOpen` gets
    `onOpened: revealPendingWorkspaceTab`.
- **Re-apply:** Find where the workspace screen consumes a pending open (`usePendingWorkspaceOpen`
  or its successor). Before it reveals the tab, check the compact panel target; if it is the agent
  list, focus the tab in the layout store without switching the mobile panel.
- **Verify:** desktop `e2e/task-navigation.spec.ts` "Phone sidebar lists tasks, opens one in its
  workspace and switches to Workspaces" (in the update script).

## pm-sidebar-decisions: a Decisões view in the right sidebar's Project Manager tab

- **Added:** 2026-11-21 (on `custom`)
- **Commit:** `custom: Decisões view in the Project Manager sidebar tab`
- **Why:** The open decisions lived only on the Workboard's Decisões tab in the main area. The user
  wants them next to the PM chat in the right sidebar, as a sub-view of the tab, without touching
  the central content.
- **What:**
  - **Plugin API:** `client.addAssistantSidebarView({ id, title, Component, Badge? })`. The PM
    tab's header gets a ghost button per view (`ListChecks` icon, the title, then the `Badge`)
    beside "Open in main area". Pressing it covers the chat with the view; the header then shows a
    ← arrow with the view's title on the left, which goes back. `Component` gets the host props
    plus `close()`; `Badge` gets the host props. Both render in the plugin's runtime (installation
    query client, RPC, client state, toast) under their own error boundary, like status bar items.
    Only views of plugins on the chat's host show; a view whose plugin unloads falls back to the
    chat.
  - **The chat is kept, not swapped.** The view is an absolute overlay over the chat, which stays
    mounted (hidden from accessibility), so the composer draft and the scroll position survive.
    Opening a view blurs the focused element of the tab (web) and the arrow gives the focus back to
    it. The view state is local to the panel: switching the Explorer tab returns to the chat.
  - **Power Workboard's view** (`pm-decisions`, title "Decisões"/"Decisions" from the Paseo
    locale at plugin load): one scrollable column of compact cards, investigations in progress on
    top, then the proposals waiting for the user; newest on top inside each group, so the one
    waiting longest is at the bottom, and the list opens scrolled to the end and stays there while
    the user is near the end. Card: kind and age, an image only when the findings or the question
    carry a Markdown image (`http(s)` or `data:image/`; `PmCard` has no image field), the title
    (2 lines) and a summary (2 lines: the question, else the findings as plain text). A waiting
    card decides like the board: `OptionTiles`, the select-tasks pair, or a one-line answer when
    there are no options. Empty: "Nada esperando você". The badge is the count of waiting cards,
    hidden at 0. It reads `usePmCards` in the host's installation query client, the one the chat's
    reply cards use, so a decision here turns the chat block green at once; the Workboard page
    (its own query client) follows on its 5 s poll.
  - `kindColor` and the decide mutation moved to `pm-board/pm-card-shared.ts`, shared with the
    Decisões page.
- **Core files touched** (marked `CUSTOM(pm-sidebar-decisions)`): `packages/plugin/src/client/contracts.ts`,
  `client/index.ts` (types); `packages/app/src/plugins/types.ts`, `evaluate.ts`;
  `packages/app/src/assistant-sidebar/panel.tsx`, `strings.ts` (`backToChat`), `focus.ts`
  (`parkAssistantPanelFocus`), new `plugin-views.tsx`.
- **Re-apply:** restore the SDK types and `addAssistantSidebarView` in `evaluate.ts` next to
  `addStatusBarItem` (validated id, title, Component, optional Badge component; returned as
  `assistantSidebarViews`). Copy `assistant-sidebar/plugin-views.tsx` (it mirrors the status bar
  host's environment and error boundary). In `panel.tsx`: `useOpenSidebarView` over
  `useAssistantSidebarViews(chat.serverId)`, the arrow and the view buttons in the header bar, and
  the view as an absolute overlay inside the chat's container, after the chat. Plugin side:
  `client/assistant/pm-board/PmSidebarDecisions.tsx`, `pm-sidebar-list.ts`, `pm-card-shared.ts`,
  the `sidebarTitle`/`sidebarEmpty` strings and the cast registration in `index.client.tsx`.
- **Verify:** `(cd packages/app && npx vitest run src/assistant-sidebar/panel.test.tsx src/plugins/evaluate.test.ts --bail=1)`
  (both in the update script) and the plugin suite. Needs an app build and install, then a
  `plugin reload power-workboard`. In the app: the PM tab of the right sidebar shows "Decisões N"
  next to "Abrir no conteúdo central"; pressing it shows the list (the central tabs don't change),
  scrolled to the oldest proposal at the bottom; ← goes back to the chat with the draft and scroll
  as they were; picking a tile removes the card within a moment and the chat's block turns green.
- **Tests:** `panel.test.tsx` ("Projects Assistant sidebar panel views": button and badge, open
  over the chat and back with the chat node kept, the view's own close, plugin gone),
  `evaluate.test.ts` (registration and malformed views), plugin `tests/pm-sidebar-list.test.ts`
  (order, count, empty list, image, summary).

## turn-footer-wrap: "Worked for" stays on one line and the usage row wraps beside it

- **Added:** 2026-11-21 (based on upstream 0.17.0, `ed786e799`)
- **Commit:** `custom: the turn footer keeps "Worked for" on one line and wraps the usage row`
- **Why:** Upstream v0.17.0 (#9007) gave the footer's timing button `flex: 1, minWidth: 0` so its
  labels wrap at the chat width. With the token-ledger usage row drawn after it
  (turn-usage-inline), the row kept its full one-line width and squeezed the button to zero:
  "Worked for 25s" painted one letter per line and the figures ran past the edge.
- **What:** The timing button takes its content's width and never shrinks; its two labels (duration
  and end time) stack in a column, one line each, so the hover swap keeps the width. The usage row
  sits in a `flex: 1, minWidth: 0` box after it and wraps. The token-ledger row glues each figure's
  words with no-break spaces (`shared/segments.ts`), so a line breaks after a `·` or after the
  model's `/`, never between "cache" and its number. On a compact layout (the phone) the room
  beside the controls is too narrow, so the usage row takes its own full-width line below them
  (2026-11-29; before that it wrapped one word per line).
- **Core files touched** (marked `CUSTOM(turn-footer-wrap)`):
  - `packages/app/src/components/message.tsx`: `assistantTurnFooterStylesheet` (`labelButton`,
    `label`, `hiddenLabel`, `trailing`) and the label markup in `AssistantTurnFooter`.
  - `packages/app/e2e/browser/agent-turn-end.spec.ts`: the narrowest footer width goes from 140px
    to 220px, since one line of controls plus "Worked for 26s" needs about 200px.
- **Plugin files:** `custom/plugins/token-ledger/client/timeline.tsx`, `shared/segments.ts` (+ test).
- **Re-apply:** In `AssistantTurnFooter`, keep the timing button at its content width
  (`flexShrink: 0`, no `flex: 1`), render each label with `numberOfLines={1}`, and reserve the
  hidden label's width with `height: 0` instead of overlapping columns. Wrap `trailing` in a view
  with `flex: 1, minWidth: 0`; on compact, give the footer `flexWrap: "wrap"` and that view
  `flexBasis: "100%"` (`TurnFooterTrailing`).
- **Verify:** `(cd packages/app && npx vitest run src/agent-stream/turn-footer.browser.test.tsx)`
  (in the update script) and the token-ledger `npm test`. In the app, finish a turn and narrow the
  window or open the PM sidebar: "Worked for" stays on one line next to the copy and fork icons, and
  the model and token figures wrap below each other to its right.

## task-description-files: Workboard task descriptions live in one file per task

- **Added:** 2026-11-21 (on `custom`)
- **Commit:** `custom: Workboard task descriptions move out of the board JSON into one file per task`
- **Why:** Ticket 1 of `custom/plugins/power-workboard/docs/factory.md`. Descriptions were about
  430 KB of the 870 KB `workboard-data.json`; every board save rewrote them, every `store.current`
  cloned them, and the snapshot the board polls every 1.5 s carried them all.
- **What:**
  - `server/descriptions.ts`: `plugin-data/power-workboard/tasks/<taskId>.md`, written to a
    temporary file that is fsynced, then renamed; `flush()` fsyncs the folder, and the Store calls
    it before saving the JSON (ext4 delays writes: without it a power loss could keep the cleared
    JSON and 0-byte files). Ids that are not `[A-Za-z0-9_-]+` are refused. Reading never throws:
    an unreadable file or bad id is logged and left out, so the board always opens.
  - `server/store.ts`: the Store keeps every text in memory (`description(taskId)` is the one
    accessor) and the task in the JSON keeps `description: ""`, `descriptionLength` and
    `descriptionRevision`. `update((data, descriptions) => …)` gets an editor (`get`/`set`); a save
    writes the changed files first, then the JSON, and deletes the files of tasks that left the
    board. A text set straight on `task.description` is moved to its file too. A text whose file
    fails (or whose folder sync fails) stays in the JSON's `description` and is read from there.
  - Migration (no schema version bump: the new fields default): `Store.load` reads a JSON
    `description` as the text and marks the task legacy; `Workboard.load` calls
    `moveDescriptions()`, which first copies the JSON once to
    `plugin-settings/power-workboard/workboard-data.pre-descriptions.json` (backing `backup()`, only
    if it does not exist; a failed copy postpones the move), then writes the files and clears the
    JSON copy. Only a move rewrites legacy texts; an ordinary save keeps their JSON copy. Interrupted
    between the two, the JSON copy wins on the next load and the move runs again. A failed move is
    logged and the board starts anyway.
  - Readers: orchestrator and refinement prompts (`Ticket { title, body }`, so a `Task` with its
    empty field no longer fits), `/write-ticket`, draft merges and detach, the PM tools
    (`board_list_tasks` search, `board_get_task`, `board_update_task` keeps the text when omitted,
    `board_create_task`), and the Reports page (`ViewSource.description`).
  - Wire: `cardSchema` omits `description`; new `workboard.task-descriptions` RPC
    (`taskDescriptionsRpc`, `{ taskIds }` → `{ taskId, revision, text }[]`). Client:
    `client/task-description.ts` caches per revision; the ticket panel loads it (with loading and
    error text), the editor opens only after `fetchQuery` returns it, and the board search fetches
    the visible cards' texts only while it has text.
- **Core files touched:** none (plugin only).
- **Re-apply:** plugin files only: `server/descriptions.ts`, `server/store.ts`, the
  `descriptions` editor uses in `server/workboard.ts` (create, edit, detach-draft, bind, write
  ticket, prompts via `ticket()`, snapshot without `description`, `taskDescriptions`, the move in
  `load`), `index.server.ts` (files passed to the Store, the RPC), `shared/model.ts`,
  `shared/rpc.ts`, `client/task-description.ts`, `TaskPanel.tsx`, `WorkboardScreen.tsx`,
  `board-utils.ts`.
- **Verify:** the plugin suite (`tests/task-descriptions.test.ts`: files, accessor, revision,
  removal, migration with an interrupted run, a failed file write, a failed folder sync and a
  failed backup, the write → fsync → JSON order, the one-time backup, a board that opens with an
  unreadable file and a bad id, start-up migration, the start prompt, search;
  `tests/assistant-chat.test.ts`: `board_get_task` shows the description). Needs only `plugin reload power-workboard`. Then `workboard-data.json`
  drops by about 430 KB, `~/.paseo/plugin-settings/power-workboard/workboard-data.pre-descriptions.json`
  holds the old copy, and `~/.paseo/plugin-data/power-workboard/tasks/` holds one `.md` per task
  with a description. In the app: open a card in the panel (the description shows), Edit a card
  (the text is there; save a change), search the board for a word only in a description, create a
  task and start one.

## factory-schema: factory schemas, loader, compiler and `bin/factory validate`

- **Added:** 2026-11-21 (on `custom`)
- **Commit:** `custom: factory schemas, loader, compiler and bin/factory for the Power Workboard`
- **Why:** Ticket 2 of the factory-as-code design (`custom/plugins/power-workboard/docs/factory.md`):
  the board's configuration will come from a git repository of YAML and Markdown files. This is
  the pure code the later tickets (export, shadow, active mode) build on. Nothing reads a factory
  yet: no behavior change.
- **What:**
  - `shared/factory/schema.ts`: strict Zod schemas with no defaults for `factory.yaml`,
    `board.yaml`, `projects/<id>.yaml`, the frontmatter of `workers/<id>/worker.md` and
    `pm/worker.md`, and SKILL.md (only `name`/`description` checked). Issue kinds: `missing-file`,
    `parse`, `schema`, `invalid-id`, `unknown-file`, `unsupported` (`scorers/`, `automations/`),
    `reference`, `inactive-project` (warning), `compile`.
  - `shared/factory/frontmatter.ts`: splits `---` frontmatter from the body.
  - `server/factory/loader.ts` + `yaml-source.ts`: reads the directory with the `yaml` package
    (new plugin dependency), reports each issue with file and line (the key's line, including
    unknown keys; frontmatter lines count from the file's top), resolves project paths with
    realpath (`~/` and factory-relative), and checks worker → project, worker/default → pool,
    duplicate checkouts and `templates.spec`. Any error leaves the factory null.
  - `shared/factory/compile.ts`: turns the factory into today's `orchestrator`,
    `orchestrators` (by `priority`, then id), `settings`, `night`, and the config part of
    `assistant.settings` (`enabled`, `defaultAction`, `projects` keyed by the Paseo project id,
    `chat`), each parsed by today's schema. Worker fields inherit `defaults.worker`, then today's
    defaults; `permission: full` is `modeId: null`; `workspace` is `useWorktree`; the PM's
    `interactivePermission` is `refineModeId`. Paseo project ids come from a caller's
    `projectIdForPath`.
  - `bin/factory validate [dir]` and `bin/factory schema [dir]` (`server/factory/cli.ts`, run
    through the checkout's tsx): print `file:line: message [kind]`, exit 1 on errors; write
    `.schema/*.json` with `z.toJSONSchema`.
  - Left for ticket 6: `pipelines/*.yaml` and `roles/*.md` are checked by name only; `pipeline:`
    is not resolved. Worker `role` and an optional `name` are already in the worker schema.
- **Core files touched:** none.
- **Plugin files:** `shared/factory/*`, `server/factory/*`, `bin/factory`, `docs/factory.md`,
  `package.json` (+ lock: `yaml`), `tests/factory.test.ts`, `tests/factory-fixtures.ts`.
- **Re-apply:** Plugin-only; nothing to re-apply on an upstream update.
- **Verify:** `(cd custom/plugins/power-workboard && npx vitest run tests/factory.test.ts)` (part of
  the plugin suite in the update script). By hand: `custom/plugins/power-workboard/bin/factory
validate <dir>` on a folder with a `factory.yaml` (`schemaVersion: pwb/v1alpha1`, `name: x`).

## factory-export: `bin/factory export` and the round trip

- **Added:** 2026-11-21 (on `custom`)
- **Commit:** `custom: bin/factory export writes the Power Workboard factory from the board data`
- **Why:** Ticket 4 of the factory-as-code design (`custom/plugins/power-workboard/docs/factory.md`,
  "Migration"): the first factory is written from today's config instead of by hand, and a round
  trip test proves the factory holds the same config. Nothing reads a factory yet: no behavior
  change.
- **What:**
  - `server/factory/export.ts`: `exportFactory` writes `factory.yaml` (`defaults.worker` from
    `data.orchestrator`), `board.yaml` (columns in screen order, pools, night, housekeeping),
    `pm/worker.md` (chat settings + the `assistant` profile's prompt and skills),
    `workers/<slug>/worker.md` (every field explicit, `priority` in steps of 10 in today's order,
    `role: implement`, the profile's prompt), `task-prompt.md` (the orchestrator's `instructions`),
    profile skills with a valid SKILL.md (others are warned about and left out; memory is never
    copied), and `projects/<slug>.yaml` for every project a worker, a delivery policy or a
    `fresh-agent` review names (`~/` paths; `fresh-agent` → `pipeline: critical`). Then the
    built-in pipelines and roles, `README.md`, `.gitignore`, `.schema/*.json` and
    `.factory-ids.json` (orchestrator UUID → slug, Paseo project id → slug, pool id → slug;
    git-ignored, for the cutover). It validates with the loader and compiler and only then runs
    `git init -b main` and commits (hooks off, a fallback identity when git has none). It refuses a
    target that is not empty.
  - The built-in files (pipelines, role prompts, spec template, README, `.gitignore`) come from
    `readBuiltinFactoryFiles()` (`server/factory/builtin.ts`, entry `factory-pipelines`); the
    export's first minimal copies in `server/factory/builtins.ts` were removed there.
  - `bin/factory export <dir> [--data] [--profiles] [--projects]`: the inputs default to the live
    files under `$PASEO_HOME` (read only, `workboard-data.json` migrated in memory when old); the
    target has no default, so no call writes `~/.paseo/factory` by accident.
  - Left out with a warning: orchestrators and policies of a project Paseo no longer has, the
    default task prompt of new orchestrators, `defaultDraftGroup`/`defaultStartGroup`/
    `defaultStartWorkGroup` (they stay in the JSON).
- **Core files touched:** none.
- **Plugin files:** `server/factory/export.ts`, `server/factory/cli.ts`, `bin/factory`, `docs/factory.md`, `tests/factory-export.test.ts`,
  `tests/factory.test.ts` (its "unknown command" case used `export`).
- **Re-apply:** Plugin-only; nothing to re-apply on an upstream update.
- **Verify:** `(cd custom/plugins/power-workboard && npx vitest run tests/factory-export.test.ts)`
  (part of the plugin suite in the update script). By hand, read-only on the live data:
  `custom/plugins/power-workboard/bin/factory export /home/bruno/uprojects/tmp/factory-try`, then
  `bin/factory validate` on the same folder.

## factory-stamps: revision stamps on runs and history

- **Added:** 2026-11-21 (on `custom`)
- **Commit:** `custom: revision stamps on Power Workboard runs and history events`
- **Why:** Ticket 5 of the factory-as-code design (`custom/plugins/power-workboard/docs/factory.md`):
  metrics need to compare runs before and after a prompt or model change, so each run and history
  event records which worker config it ran with.
- **What:**
  - `orchestrationSchema` and `historyEventSchema` get optional `factoryRevision`, `workerId` and
    `workerConfigHash` (nullable, default null, so old data parses).
  - `server/factory/stamp.ts`: `workerConfigHash` (16 hex of a sha256 over canonical JSON of the
    agent-facing config fields, the trimmed system prompt, the task prompt and the role) and
    `compiledWorkerConfigHash` for a compiled factory worker.
  - `Workboard.startCard` stamps the new run; `continueTask` re-stamps only when it starts a new
    agent. `record()` copies the run's stamp onto each history event; chat events stay null.
  - With the factory off (the only mode until tickets 7 and 9) the revision is null and the hash
    comes from the live orchestrator config plus its profile's `system-prompt.md`.
- **Core files touched:** none.
- **Plugin files:** `server/factory/stamp.ts`, `server/workboard.ts`, `server/assistant/history.ts`,
  `shared/model.ts`, `shared/assistant.ts`, `docs/factory.md`, `tests/factory-stamp.test.ts`,
  `tests/assistant-engine.test.ts` (+ fixture fields in `tests/assistant-reports.test.ts`,
  `tests/assistant-views.test.ts`).
- **Re-apply:** Plugin-only; nothing to re-apply on an upstream update.
- **Verify:** in `custom/plugins/power-workboard`, `npx vitest run tests/factory-stamp.test.ts` and
  `npx vitest run tests/assistant-engine.test.ts` (part of the plugin suite in the update script).
  After a `plugin reload`, start a task: its entry in `workboard-data.json` `orchestrations` and its
  `task-started` line in `plugin-data/power-workboard/history/` carry `workerId` and
  `workerConfigHash`, with `factoryRevision: null`.

## factory-pipelines: worker roles, pipeline schema and built-in pipelines and role prompts

- **Added:** 2026-11-21 (on `custom`)
- **Commit:** `custom: factory pipelines, worker roles and built-in role prompts for the Power Workboard`
- **Why:** Ticket 6 of the factory-as-code design (`custom/plugins/power-workboard/docs/factory.md`):
  projects declare a pipeline of stages run by worker roles. This adds the files and their checks;
  no engine change, nothing reads a factory yet.
- **What:**
  - `shared/factory/schema.ts`: `pipelineFileSchema` (`start`, `stages` with `role`, `worker`,
    `prompt`/`file`, `session`, `gate`, `to`, `maxVisits`, and `layout`), `STAGE_ROLES` (the five
    worker roles plus `pm`), `pipeline.json` in `.schema/`. `LoadedFactory` gains `pipelines`
    (with each stage's resolved prompt) and `roles`.
  - `shared/factory/pipeline.ts`: built-in stages `deliver`/`end`/`cancel`, the in-file checks
    run by the schema (unknown stage in `start`/`to`/`when`/gate option/`layout`, built-in used as
    `start` or stage id, gate option without `to`, unreachable stage, `to`+`gate` or neither,
    `prompt`+`file`, duplicate gate option), and `projectWorkers`/`stageRunner` (pinned worker,
    else the project's worker with the role, else its implement worker; `pm` needs none).
  - `server/factory/loader.ts`: reads `pipelines/*.yaml` and `roles/<role>.md` (only the stage
    roles), and checks across files: pinned worker, stage `file`, missing `roles/<role>.md`,
    project and `defaults.pipeline` references, and a role with no worker and no implement
    fallback (projects no worker takes are skipped).
  - `shared/factory/compile.ts`: `pipelines` (stages with defaults filled: `session: continue`,
    `maxVisits: 3`), and a worker with no `role` compiles as `implement`.
  - `server/factory/stamp.ts` (from `factory-stamps`): the hash treats `role: implement` as no
    role, so a factory implement worker hashes like the same live orchestrator and the hashes
    recorded before roles existed stay valid; another role still changes the hash.
  - `server/factory/builtin/`: the `default` and `critical` pipelines, `roles/{triage,spec,
implement,verify,review}.md`, `templates/spec.md` and the factory `README.md`.
    `readBuiltinFactoryFiles()` (`server/factory/builtin.ts`) returns them plus the `.gitignore`
    (a constant: a real one in `builtin/` would apply to this repository) and is the only source
    `bin/factory export` (`export.ts`) writes them from. It replaces ticket 4's
    `server/factory/builtins.ts`, deleted here.
- **Core files touched:** none.
- **Plugin files:** `shared/factory/{schema,pipeline,compile}.ts`, `server/factory/loader.ts`,
  `server/factory/builtin.ts`, `server/factory/builtin/**`, `server/factory/export.ts`,
  `server/factory/stamp.ts`, `docs/factory.md`, `tests/factory-pipelines.test.ts`,
  `tests/factory.test.ts`, `tests/factory-fixtures.ts`, `tests/factory-export.test.ts` (the export
  copies the built-in files as they are), `tests/factory-stamp.test.ts` (implement hashes as none).
- **Re-apply:** Plugin-only; nothing to re-apply on an upstream update.
- **Verify:** `(cd custom/plugins/power-workboard && npx vitest run tests/factory-pipelines.test.ts
tests/factory.test.ts tests/factory-export.test.ts)` (part of the plugin suite in the update script). By hand: copy
  `server/factory/builtin/` into a folder with a `factory.yaml`, a worker and a project using
  `pipeline: critical`, then `custom/plugins/power-workboard/bin/factory validate <dir>`; break a
  `to:` and it prints the file, line and the stages it made unreachable.

## factory-shadow: shadow mode loads the factory and diffs it against the live config

- **Added:** 2026-11-21 (on `custom`)
- **Commit:** `custom: factory shadow mode watches, compiles and diffs the Power Workboard factory`
- **Why:** Ticket 7 of the factory-as-code design (`custom/plugins/power-workboard/docs/factory.md`,
  "Loading and revisions"): before the factory becomes the configuration (ticket 9), the board
  loads it on every change and shows where it disagrees with today's settings, applying nothing.
- **What:**
  - Setting `factory: { root, mode: off | shadow | active }` in `assistant.settings` (default
    `off`; empty root is `$PASEO_HOME/factory`, `~/` is the home), edited in Settings > Bruno's
    Customizations > Project Manager > Factory. `active` runs as shadow, with a note, until
    ticket 9; the page only offers it when it is the saved value.
  - `server/factory/shadow.ts` (`FactoryShadow`, created in `index.server.ts`): watches the
    folders the loader reads (no `memory/`, no dot folders but `.git`, non-recursive `fs.watch`),
    loads 500 ms after the last change (trailing debounce), compiles with the board's Paseo
    projects (realpath; a shared checkout resolves to the project the data names), and diffs
    against the live data and profile prompts. An invalid factory keeps the last valid compile
    for the diff and reports its errors. A missing folder is looked for again every 30 s.
  - `shared/factory/diff.ts`: field-level diff with factory ids (`.factory-ids.json`, or name
    slugs without it): `defaults`, `workers.<id>.*` (+ `systemPrompt`, `order`), `board.columns`,
    `board.pools`, housekeeping, `night`, `pm.enabled`, `pm.chat`, `pm.systemPrompt`,
    `delivery.defaultAction`, `projects.<paseo id>.*`. The default task prompt of new
    orchestrators is left out (the factory has no place for it).
  - `server/factory/revision.ts`: git `HEAD` plus `+dirty.<hash>` (`--no-optional-locks`, so git
    never rewrites the watched `.git/index`).
  - RPC `workboard.factory.status` (mode, root, revision, errors, warnings, diff, at most 200
    differences + the count). The snapshot carries `factory` (summary or null); `FactoryLine`
    shows "factory: shadow, N differences" and the first error under the board toolbar and the
    Orchestrators tab intro.
- **Core files touched:** `packages/app/src/screens/settings/bruno-customizations/projects-assistant-model.ts`
  (+ test) and `projects-assistant-page.tsx` (`CUSTOM(factory)`: the mirror schema keeps
  `factory`, so saving from Settings no longer drops it; the Factory card).
- **Plugin files:** `shared/factory/status.ts`, `shared/factory/diff.ts`,
  `server/factory/shadow.ts`, `server/factory/revision.ts`, `server/factory/export.ts` (exports
  `slugger`), `server/store.ts` (`peek`), `server/workboard.ts` (`inventoryProjects`),
  `shared/assistant.ts`, `shared/model.ts`, `shared/rpc.ts`, `index.server.ts`,
  `client/FactoryLine.tsx`, `client/strings.ts`, `client/WorkboardScreen.tsx`,
  `client/Orchestrators.tsx`, `docs/factory.md`, `tests/factory-shadow.test.ts`.
- **Re-apply:** The two app files are custom pages; nothing else in core.
- **Verify:** `(cd custom/plugins/power-workboard && npx vitest run tests/factory-shadow.test.ts)`
  and the app model test (both already in the update script). By hand: export a factory to a
  scratch folder (`bin/factory export /home/bruno/uprojects/tmp/factory-try`), set Settings >
  Bruno's Customizations > Project Manager > Factory to Shadow with that folder, and the board
  shows "factory: shadow, 0 differences"; change `maxConcurrent` in a `worker.md` and it shows 1
  within a second; break the YAML and the error line appears while the count stays.

## factory-pipeline-graph: the read-only Pipelines tab

- **Added:** 2026-11-21 (on `custom`)
- **Commit:** `custom: read-only Pipelines tab with the pipeline graph in the Power Workboard`
- **Why:** Ticket 8 of the factory-as-code design (`custom/plugins/power-workboard/docs/factory.md`,
  "Pipeline editor"): see a project's pipeline as a graph before the editor and the engine exist.
- **What:**
  - Spike result, written in `docs/factory.md`: the plugin client has no SVG and cannot bundle
    `react-native-svg` (native module), so the graph is plain Views with orthogonal edges.
  - `client/pipeline-layout.ts`: pure layered layout (rows by longest path from `start`; next-row
    edges straight down, skips in right lanes, back edges in left lanes, self loops), `layout`
    used when it places every node, and the segment rectangles the view draws.
  - `shared/factory/builtin-pipelines.ts`: the `default` and `critical` pipelines as data for the
    bundle (the daemon cannot read `server/factory/builtin/`), `builtinPipelineFor` (the
    `fresh-agent` → `critical` mapping, now also used by `bin/factory export`) and
    `builtinPipelinesView`.
  - RPC `workboard.factory.pipelines.get` (`shared/rpc.ts`, `index.server.ts`): the built-in
    pipelines and each project's pipeline from its review policy.
  - **Pipelines** tab after Orchestrators (`client/Orchestrators.tsx`, `client/WorkboardScreen.tsx`,
    restorable in `client/assistant/workboard-pages.ts`): project chips, the graph (role, worker,
    start/gate/fresh tags, `when` and gate labels on edges) and a read-only stage panel. Phones get
    a list of stage cards. `client/PipelinesView.tsx`, `client/pipeline-view.ts`,
    `client/pipeline-strings.ts` (en/pt/zh).
- **Core files touched:** none.
- **Plugin files:** the files above, `server/factory/export.ts`, `docs/factory.md`,
  `tests/pipeline-layout.test.ts`, `tests/pipeline-view.test.ts`, `tests/workboard-pages.test.ts`.
- **Re-apply:** Plugin-only; nothing to re-apply on an upstream update.
- **Verify:** `(cd custom/plugins/power-workboard && npx vitest run tests/pipeline-layout.test.ts
tests/pipeline-view.test.ts)` (part of the plugin suite in the update script). In the app:
  Workboard → **Pipelines** tab → pick DreamMMO (`critical`) or another project (`default`), click a
  node to see the stage in the right panel.

## factory-active: active mode makes the factory the board's configuration

- **Added:** 2026-11-21 (on `custom`)
- **Commit:** `custom: factory active mode applies the compiled factory as the Power Workboard config`
- **Why:** Ticket 9 of the factory-as-code design (`custom/plugins/power-workboard/docs/factory.md`,
  "Active mode" and "Cutover"): after shadow mode proved the factory matches the board, `active`
  makes the files the configuration, with the cutover steps the PM runs once the user approves.
- **What:**
  - `shared/factory/active.ts` + `Store.setView` (`server/store.ts`, wired by `factoryStoreView`
    in `server/factory/shadow.ts` and `index.server.ts`): every read gets the compiled factory in
    the config fields (orchestrators under their live ids, defaults but the default task prompt,
    columns, pools, housekeeping, night, PM `enabled`/`defaultAction`/`projects`/`chat`); every
    write puts the JSON's own values back, so `workboard-data.json` keeps its config.
  - `data.factoryIds` (live id → factory id, `shared/model.ts`): filled from `.factory-ids.json` on
    each active load (`Workboard.factoryChanged`).
  - `FactoryShadow`: `applied()`, `mode()`, `ready()` (the board waits for it in `start` before
    the first orchestration) and an `applied` callback; no compile yet holds new starts with a
    note. The summary carries `revision` in active mode.
  - Profiles in active mode (`server/profiles.ts`, `Workboard.profileRef`): `workers/<id>/` and
    `pm/`, prompt from `worker.md`, plugin `pwb-<id>`; the board writes only the git-ignored
    `.claude-plugin/` (added to the factory `.gitignore`) and `memory/`. Run stamps record the
    factory revision, worker id and compiled hash.
  - Read only until ticket 10: the server refuses factory-owned edits
    (`FACTORY_READ_ONLY_ERROR`, `FACTORY_PROMPT_READ_ONLY`); the Orchestrators tab, column and
    housekeeping settings, the PM profile tab and the core PM settings page disable them and say
    "edit in the factory". The core page now offers `active`.
  - `bin/factory memory <dir>` (`server/factory/cutover.ts`) copies the profiles' memory into the
    factory. The Pipelines tab reads the factory's pipelines in active mode.
  - Review follow-ups (`custom: factory active mode review follow-ups`, 2026-11-22): `FactoryIds`
    lets the data's live id win when two map to the same worker; leaving active moves tasks out of
    factory-only columns to the JSON's default column (`moveOffUnknownColumns`, warning in
    `daemon.log`); `setAssistantSettings` calls `FactoryAccess.sync()` instead of `mode()`; a test
    pins that a running task goes back to its worker when the worker returns to the factory.
- **Core files touched:**
  `packages/app/src/screens/settings/bruno-customizations/projects-assistant-page.tsx`,
  `projects-assistant-model.ts` (+ test) (`CUSTOM(factory)`: `active` offered, owned fields
  disabled while the saved mode is active) and `packages/app/src/components/settings-textarea.tsx`
  (`CUSTOM(factory)`: optional `disabled`).
- **Plugin files:** `shared/factory/active.ts`, `shared/factory/status.ts`, `shared/model.ts`,
  `shared/rpc.ts`, `server/store.ts`, `server/workboard.ts`, `server/profiles.ts`,
  `server/factory/shadow.ts`, `server/factory/builtin.ts`, `server/factory/cli.ts`,
  `server/factory/cutover.ts`, `bin/factory`, `index.server.ts`, `client/FactoryLine.tsx`,
  `client/strings.ts`, `client/Orchestrators.tsx`, `client/WorkboardScreen.tsx`,
  `client/GroupSettings.tsx`, `client/Profiles.tsx`, `docs/factory.md`,
  `tests/factory-active.test.ts`, `tests/factory-shadow.test.ts`.
- **Re-apply:** `settings-textarea.tsx`: add `disabled?: boolean` and pass `editable={!disabled}`
  to its input. The two settings files are custom pages.
- **Verify:** `(cd custom/plugins/power-workboard && npx vitest run tests/factory-active.test.ts)`
  (plugin suite in the update script) and the app model test. By hand, only after the user approves
  the cutover: follow "Cutover" in `docs/factory.md`; with the mode on Active the board shows
  "factory: active, revision …", and a new task's run records the factory revision. (Ticket 10
  made the settings editable again; see factory-ui-writes.)

## factory-ui-writes: the UI writes the factory in active mode

- **Added:** 2026-11-22 (on `custom`)
- **Commit:** `custom: Power Workboard UI edits write the factory files in active mode`
- **Why:** Ticket 10 of the factory-as-code design (`custom/plugins/power-workboard/docs/factory.md`,
  "Active mode"): ticket 9 made the factory-owned settings read only; editing them from the board
  again, with the files and their comments kept as the source of truth and a commit per change.
- **What:**
  - `server/factory/writer.ts`: edits YAML and Markdown frontmatter through the `yaml` Document API
    (comments, quotes and key order kept; a scalar keeps its node), replaces a `worker.md` body,
    creates and removes files, commits exactly the touched files as `ui: <file> <keys>`.
    `writeFactoryKeys` / `FactoryShadow.writeKeys` set any top-level key (null removes it), so a new
    field such as `autonomy` needs no writer code.
  - `shared/factory/to-files.ts`: the config → file projections, now shared by `bin/factory export`
    (which moved its mapping and `slugOf` there). `shared/factory/edits.ts`: diffs the projections
    before and after and plans the file edits (new and removed workers, `priority` on moves, new
    pools and project files, project policies, factory defaults, board, PM).
  - `Store.update(change, { factory: true })` (`server/store.ts`): the view may return work the
    save awaits; `factoryStoreView` sends a marked config edit to `FactoryShadow.writeConfig`
    (checks the loaded revision is current, else reloads and refuses; validates the result and
    undoes an invalid one; commits; reloads before the reply). Unmarked writes still drop config
    changes, as in ticket 9. A removed worker's `memory/` moves to
    `plugin-data/power-workboard/factory-removed/`.
  - `server/workboard.ts`: the read-only refusal is gone; the config mutations, `saveSettings` and
    `setAssistantSettings` (so `board_set_project_policy` and `board_set_default_action`) mark
    their writes, and `setProfilePrompt` writes the `worker.md` body in active mode.
  - UI (`client/Orchestrators.tsx`, `GroupSettings.tsx`, `Profiles.tsx`, `WorkboardScreen.tsx`,
    `strings.ts`): the settings are editable again, with a note that saves go to the factory; new
    error strings for a changed, broken or rejecting factory.
- **Core files touched:**
  `packages/app/src/screens/settings/bruno-customizations/projects-assistant-page.tsx`
  (`CUSTOM(factory)`: fields editable again, the hint says saves go to the factory).
  `packages/app/src/components/settings-textarea.tsx` is back to upstream (ticket 9's `disabled`
  prop is gone).
- **Plugin files:** the files above, `shared/factory/compile.ts` (`CompiledWorker.priority`),
  `shared/factory/active.ts` (unused `changed*Keys` removed), `server/factory/shadow.ts`,
  `server/factory/export.ts`, `docs/factory.md`, `tests/factory-writer.test.ts`,
  `tests/factory-active.test.ts`, `tests/factory-stamp.test.ts`.
- **Re-apply:** The settings page is a custom page; nothing else in core.
- **Verify:** `(cd custom/plugins/power-workboard && npx vitest run tests/factory-writer.test.ts
tests/factory-active.test.ts)` (plugin suite in the update script). By hand, in active mode:
  change an orchestrator's model in the Orchestrators tab; `git -C ~/.paseo/factory log -1` shows
  `ui: workers/<id> model` and the `worker.md` keeps its comments.

## task-records-jsonl: Workboard attempts and orchestrator logs move to JSONL files

- **Added:** 2026-11-22 (on `custom`)
- **Commit:** `custom: Workboard attempts and orchestrator logs move out of the board JSON into JSONL files`
- **Why:** Ticket 3 of `custom/plugins/power-workboard/docs/factory.md`. `assistant.attempts`
  (about 116 KB) and `orchestratorLogs` (about 49 KB) were rewritten on every board save, and a log
  line meant a full JSON write.
- **What:**
  - `server/records.ts`: append-only `plugin-data/power-workboard/attempts/YYYY-MM-DD.jsonl` (lines
    `{ at, taskId, attempt }` upsert by index, `{ at, taskId, reset: true }` clears a task) and
    `orchestrator-logs/<orchestratorId>.jsonl` (one entry per line). Each append is fsynced, and the
    folder too when the file is new; a file that ends in a line cut by a crash gets a newline
    first, so the cut line does not swallow the next record. Folders created on the way
    (`attempts/`, `orchestrator-logs/`, `plugin-data/power-workboard/`) get their parent fsynced.
    Reading attempts folds every day file and throws on an
    unreadable file (a partial fold could reuse an index); a line cut by a crash is skipped. Logs
    read only the file's last 512 KB. Orchestrator ids that are not `[A-Za-z0-9_-]+` are refused.
  - `server/store.ts`: attempts and logs stay in `Data` in memory, so every reader (snapshot
    `orchestratorLogs`, delivery retries, Reports views, `board_get_task`, `isManagedAgent`) is
    unchanged; the JSON saves them as `{}`. The Store keeps what the files hold (`attemptsOnDisk`,
    `logsOnDisk`) and each save appends the difference (`attemptRecords`, `newLogEntries`) before
    the JSON. The plan is synchronous and the save awaits only when something is appended (the
    usage-limit wake test counts ticks). In memory: the last `ORCHESTRATOR_LOG_LIMIT` (100) lines
    per orchestrator, and the attempts of tasks on the board or started in the last 30 days.
    Deleting an orchestrator removes its log file. A failed append keeps that kind in the JSON
    (legacy) until the next start; unreadable attempt files keep new attempts in the JSON.
  - Migration (no schema bump): on load a JSON copy is merged into the files' attempts by index
    (the JSON wins on the same index) and replaces an orchestrator's file tail, and marks the kind
    legacy; ordinary saves keep it in the JSON. `Workboard.load` calls
    `moveRecords()`, which copies the JSON once to
    `plugin-settings/power-workboard/workboard-data.pre-records.json` (backing `backup("records")`;
    a failed copy postpones the move), appends the difference against the files and clears the JSON
    copy. Interrupted between the two, the next move appends only what the files lack.
- **Core files touched:** none (plugin only).
- **Re-apply:** plugin files only: `server/records.ts`, `server/store.ts` (`loadRecords`,
  `planRecords`, `writeRecords`, `moveRecords`, the stored copy without the records),
  `server/workboard.ts` (the move in `load`), `index.server.ts` (record files and the backup kind),
  `README.md`, `docs/factory.md`.
- **Verify:** the plugin suite (`tests/task-records.test.ts`: diff and fold helpers, day files, a
  cut line, log tail and removal, the in-memory cap, recent attempts of removed tasks, a failed
  append, unreadable attempt files, migration with backup, an interrupted run and a failed backup,
  start-up migration and a restart). Needs only `plugin reload power-workboard`. Then
  `workboard-data.json` has `"attempts": {}` and `"orchestratorLogs": {}`,
  `~/.paseo/plugin-settings/power-workboard/workboard-data.pre-records.json` holds the old copy, and
  `~/.paseo/plugin-data/power-workboard/attempts/` and `orchestrator-logs/` hold the JSONL files. In
  the app: the Orchestrators tab shows the same log, a task's conversation in Projects Reports
  still lists its attempts, and a new task's attempt shows up after a reload.

## factory-engine: the pipeline engine runs each task through its project's pipeline

- **Added:** 2026-11-22 (on `custom`)
- **Commit:** `custom: pipeline engine runs Power Workboard tasks through their project's pipeline`
- **Why:** Ticket 11 of the factory-as-code design (`custom/plugins/power-workboard/docs/factory.md`,
  "pipelines/<id>.yaml" and "Pipeline engine"): in active mode a task walks its project's
  pipeline (stages on their role's worker, gates, a loop guard) instead of one run and a review.
- **What:**
  - `shared/factory/engine.ts`: the task's pipeline state (`task.pipeline`: id, stage, visits,
    the last agent per role, `pending`, open gate, history) and pure transitions (`startPipeline`,
    `enterStage` with the `maxVisits` guard, `stageExit`, `reworkStage`, `reviewRework`,
    `loopContinued`, `stageChip`, `stageSection`).
  - `server/workboard.ts` (`CUSTOM(factory)`, "the pipeline engine" block): leaving Ready starts
    the pipeline; `owns()` gives a pending stage (and a non-implement `start`) to its worker by
    role; `continueTask` runs a pending stage (`session: continue` reuses the role's agent,
    `fresh` starts one); `assistantFinished` follows a single `to` with no PM turn, opens a
    Decisões proposal for a gate or a `when` list (reason `gate`), and stops a loop (reason
    `loop`); `pmCardDecide` on a gate card advances to the option's stage; `pm` stages and
    `deliver` hand off to today's delivery; `end` and `cancel` close the task. Reviewer feedback
    on a task in a `pm` stage or `deliver` returns it to its last implement stage and agent
    (`reworkStage`). A worker stage entered from Review (a gate, a late report) moves the card
    back to In progress.
  - A gate is the user's: the PM is not woken for it (`userGate`), and its card refuses a PM
    decision (`GATE_USER_ONLY_ERROR`) and an archive while the task waits (`GATE_ARCHIVE_ERROR`).
  - Needs-you reasons `gate` and `loop`, history kind `stage-entered`, card field `stageChip`
    shown next to `#42` on the card.
  - Review follow-up (`custom: pipeline engine follow-up: visit budget on rework, the user's orchestrator, gates closed off active`): reviewer feedback that would pass
    the rework stage's `maxVisits` starts a new budget there (`reviewRework`, chip `implement 1/3`
    instead of `4/3`); Continue out of a `loop` counts the stage the task runs again as visit 1
    (`loopContinued`); the orchestrator the user chose for a task takes every stage the implement
    worker would run (`stageOwner`); leaving active mode closes each open gate and archives its
    proposal with `GATE_CLOSED_NOTE` (`closePipelineGates`), and `gateTask`/`userGate` hold no
    gate outside active mode.
- **Core files touched:** none.
- **Plugin files:** `shared/factory/engine.ts`, `shared/model.ts`, `shared/assistant.ts`,
  `server/workboard.ts`, `server/orchestrator.ts`, `client/WorkboardScreen.tsx`,
  `client/strings.ts`, `client/assistant/dashboard-strings.ts`,
  `client/assistant/reports-strings.ts`, `client/assistant/reports-format.ts`,
  `docs/factory.md`, `tests/pipeline-engine.test.ts`, `tests/factory-boot.ts` (the active-mode
  boot harness, moved out of `tests/factory-active.test.ts`).
- **Re-apply:** plugin only; re-run the hooks named above in `server/workboard.ts` if upstream
  plugin code moved (search `CUSTOM(factory)`).
- **Verify:** `cd custom/plugins/power-workboard && npx vitest run tests/pipeline-engine.test.ts`,
  then `tests/factory-active.test.ts` (both in the plugin suite of the update script). Live only
  after the cutover to active mode: a task of a project on `critical` shows `triage 1/3` on its
  card, and its gate shows up in Decisões.

## factory-pm-transitions: the Project Manager picks a pipeline's `when` transitions, under an autonomy preset

- **Added:** 2026-11-22 (on `custom`)
- **Commit:** `custom: Project Manager picks pipeline transitions under factory autonomy presets`
- **Why:** Ticket 12 of the factory-as-code design (`custom/plugins/power-workboard/docs/factory.md`,
  "Pipeline engine" and "Autonomy presets"): a stage whose `to` is a list of `when` conditions
  is the PM's choice, and what the PM decides alone versus what goes to the user becomes factory
  config (`autonomy`: Autônomo, Padrão, Cauteloso) instead of loose prompt text.
- **What:**
  - `shared/autonomy.ts`: the presets as data (what the user decides, the breaker's deadline),
    `userOnlyRefusal`, `mergeNeedsUser`, and the prompt texts generated from them
    (`autonomyRulesText`, `autonomyProjectRule`).
  - `autonomy` in `pm/worker.md`, `pipelines/<id>.yaml` and `projects/<id>.yaml`
    (`shared/factory/schema.ts`); the compiler resolves project > pipeline > pm > `standard`
    (`CompiledProject.autonomy`, `CompiledFactory.autonomy`, `CompiledWorker.autonomy`) and the
    worker hash carries it except at `standard` (`server/factory/stamp.ts`).
  - `server/workboard.ts`: a `when` list puts the task in Needs you (`gate`) with no card and
    wakes the PM with the stage's report and the candidates; `pipelineAdvance` (refuses a stage
    outside the candidates) and `pipelineAsk` (a Decisões proposal over candidate stages, only
    the user answers it); `projectAutonomy`, `criticalProject`, `requiresUserMergeOk`,
    `autonomyRule` and `userOnlyRefusal`; each Needs you line names the project's preset; the
    wake's closing text (`WAKE_INSTRUCTIONS`) drops "anything risky or hard to undo". Leaving
    active mode (`closePipelineGates`) also closes a `when` choice, and archives an open
    board_pipeline_ask card with `GATE_CLOSED_NOTE`; `userGate` and `gateTask` hold only in active.
  - `server/assistant/chat.ts`: tools `board_pipeline_advance` (records a `moved` report) and
    `board_pipeline_ask`; `pm_card_create` takes `userOnlyReason` and refuses one the preset
    leaves to the PM (stored on the card, `shared/pm-board.ts`); the seed prompt, `CHAT_RULES`
    and the tool descriptions carry `AUTONOMY_RULE` and `PIPELINE_CHOICE_RULE`; board_overview
    shows each project's preset.
- **Core files touched:** none.
- **Plugin files:** `shared/autonomy.ts`, `shared/factory/schema.ts`, `shared/factory/compile.ts`,
  `shared/factory/engine.ts`, `shared/pm-board.ts`, `server/factory/stamp.ts`,
  `server/workboard.ts`, `server/assistant/chat.ts`, `index.server.ts`, `docs/factory.md`,
  `tests/factory-autonomy.test.ts`, `tests/pipeline-engine.test.ts` and the fixtures of
  `tests/factory*.test.ts` and `tests/assistant-engine.test.ts`.
- **Re-apply:** plugin only; search `CUSTOM(factory)` and `ticket 12` in the files above.
- **Verify:** `cd custom/plugins/power-workboard && npx vitest run tests/factory-autonomy.test.ts
tests/pipeline-engine.test.ts` (both in the plugin suite of the update script). Needs a
  `plugin reload`. Live only after the cutover to active mode: a `critical` task leaving triage
  shows up in the PM's wake with its candidates, and the PM moves it with board_pipeline_advance.
  The live PM's `system-prompt.md` keeps its old text; the new rules reach it through
  `CHAT_RULES` and the tool descriptions.

## factory-pipeline-overlay: the Pipelines tab shows the tasks in each stage

- **Added:** 2026-11-22 (on `custom`)
- **Commit:** `custom: live task overlay on the Power Workboard Pipelines tab`
- **Why:** Ticket 15 of the factory-as-code design (`custom/plugins/power-workboard/docs/factory.md`,
  "Pipeline editor"): see where the project's tasks are in its pipeline, and open one from there.
- **What:**
  - `client/pipeline-view.ts`: `pipelineOverlay` groups the project's cards by the stage of the
    pipeline shown (`task.pipeline`), split into tasks in the stage and tasks waiting on its gate
    or `when` choice. A card counts only while it shows the stage chip, and never from a draft
    column or archived.
  - `client/PipelinesView.tsx`: count badges over each node's top-right corner (accent for the
    stage, amber outline for "waiting"), and a **Tasks** list in the stage panel and in each
    phone card. A task in the list calls `onOpenCard`.
  - `client/WorkboardScreen.tsx`: `onOpenCard` opens the ticket in the side panel and switches to
    the Board tab, the only tab that renders the panel.
  - `client/pipeline-strings.ts`: the new words in en/pt/zh.
- **Core files touched:** none.
- **Plugin files:** the files above, `docs/factory.md`, `tests/pipeline-view.test.ts`.
- **Re-apply:** plugin only; nothing to re-apply on an upstream update.
- **Verify:** `cd custom/plugins/power-workboard && npx vitest run tests/pipeline-view.test.ts`
  (part of the plugin suite in the update script). Live only in active mode: Workboard →
  **Pipelines** → a project with running tasks shows a number on the node of each task's stage
  and "N waiting" on a stage whose gate is open; click the node, then a task in the panel, and its
  ticket opens beside the board.

## factory-review-policy-refine: pipelines replace the review policy, and Refine runs the spec stage

- **Added:** 2026-11-22
- **Commit:** `custom: factory pipelines replace the review policy and Refine runs the spec stage`
- **Why:** Ticket 13 of the factory-as-code design (`custom/plugins/power-workboard/docs/factory.md`,
  "pipelines/<id>.yaml" and "Autonomy presets"): a project's pipeline (`critical` or `default`)
  says what the review policy said, and the separate refinement flow becomes the spec stage run
  with the user.
- **What:**
  - Review policy removed: `REVIEW_POLICIES`, `SEEDED_REVIEW_POLICIES`, `reviewPolicyFor`, the
    `review` input of `board_set_project_policy` and the Review select in Settings. The stored map
    `assistant.settings.reviews` stays as a read-only legacy field (`COMPAT(factory-pipelines)`):
    `legacyPipelineFor` (`shared/factory/builtin-pipelines.ts`) maps `fresh-agent` to `critical`
    for the export and, outside active mode, for `Workboard.projectPipelineId`, so DreamMMO and
    DreamMMO-android stay critical until the cutover. A settings save keeps the stored map.
  - `criticalProject` reads only the project's pipeline; board_overview and each Needs you line
    say `pipeline: <id>` instead of `review: …`; `CHAT_RULES` sizes the review by pipeline and the
    autonomy line.
  - Autonomy reason `fresh-agent` renamed `critical-merge`; `storedUserOnlyReasonSchema` reads the
    old name from stored PM cards and from `pm_card_create` / `board_pipeline_ask`
    (`COMPAT(factory-pipelines)`).
  - Export: `pm/worker.md` gets `autonomy: standard`, no project gets an override. With DreamMMO =
    fresh-agent and paseo = self: DreamMMO is `critical` (merge ok is the user's), paseo `default`
    (merge is the PM's).
  - Refine: `refineStage` in `server/workboard.ts` gives the chat the project's `spec` stage
    (stage prompt + spec template, on that stage's worker) in active mode, with the PM on or off
    (`factoryPipeline`; the chat needs no PM). The stage is the first `spec` stage reached from
    `start`, breadth first (`refineSpecStage` in `shared/factory/engine.ts`), else the first in
    the file, so an edited pipeline out of file order still gets the right one. The factory's
    `roles/spec.md` and template when the pipeline has none; the built-in ones
    (`shared/factory/builtin-spec.ts`, kept equal to `server/factory/builtin/` by a test) off
    active mode. `specChatPrompt` replaces `refinementPrompt`; `/write-ticket` asks for the spec
    with every template section. `data.refinements` and the chat label stay.
- **Core files touched:** `packages/app/src/screens/settings/bruno-customizations/projects-assistant-model.ts`
  (no `reviews`, no `projectReview`/`setProjectReview`), `projects-assistant-page.tsx` (Review
  select removed, Factory hint), `projects-assistant-model.test.ts`.
- **Plugin files:** `shared/assistant.ts`, `shared/autonomy.ts`, `shared/pm-board.ts`,
  `shared/rpc.ts`, `shared/factory/{builtin-pipelines,builtin-spec,active,compile}.ts`,
  `server/workboard.ts`, `server/orchestrator.ts`, `server/assistant/chat.ts`,
  `server/factory/export.ts`, `index.server.ts`, `index.client.tsx`, `client/strings.ts`, README,
  `docs/factory.md`, `docs/pm-board.md` and the tests listed under Verify.
- **Re-apply:** plugin code needs nothing on an upstream update. In the app, drop `reviews` from
  the settings mirror again if an update brings it back. After the cutover (the tags say remove
  after 2027-02-20), delete every `rg "COMPAT\(factory-pipelines\)"` site.
- **Verify:** in `custom/plugins/power-workboard`, `npx vitest run <file>` for
  `tests/factory-export.test.ts`, `tests/pipeline-engine.test.ts`, `tests/power-workboard.test.ts`,
  `tests/assistant-chat.test.ts`, `tests/assistant-engine.test.ts` and
  `tests/pipeline-layout.test.ts` (plugin suite), and
  `(cd packages/app && npx vitest run src/screens/settings/bruno-customizations/projects-assistant-model.test.ts)`.
  Needs a `plugin reload` and an app build. In the app: Settings > Bruno's Customizations >
  Project Manager has no Review select on project cards; a draft's Refine opens a chat whose first
  message has "## Pipeline stage: spec (spec)" and the spec template; `/write-ticket` writes a
  spec into the ticket; `board_overview` says `pipeline: critical` on DreamMMO.

## factory-pipeline-editor: the Pipelines tab edits the factory's pipelines and autonomy presets

- **Added:** 2026-11-22 (on `custom`)
- **Commit:** `custom: pipeline editor edits stages, transitions, layout and autonomy in the factory`
- **Why:** Ticket 14 of the factory-as-code design (`custom/plugins/power-workboard/docs/factory.md`,
  "Pipeline editor"), plus the 2026-11-22 addition: an autonomy combobox per pipeline and per
  project, so the presets of ticket 12 are set from the board instead of by hand in YAML.
- **What:**
  - `shared/factory/pipeline-edit.ts`: the pure edit model. A draft keeps the loaded pipeline and
    the stage renames; add, remove (drops the transitions to it), rename (every reference),
    update fields, set start, connect/disconnect (a single `to` becomes `when` conditions, a gate
    gets an option), gate on/off keeping the targets, move (the first move saves every node's
    place); `pipelineIssues` is live validation with `pipelineFileSchema`.
  - Writer (`server/factory/writer.ts`, `shared/factory/edits.ts`): a `FieldEdit` can `rename` a
    key in place, all renames at once, so a renamed stage keeps its comments and place.
  - `FactoryShadow.writePipeline` and `setAutonomy` (`server/factory/shadow.ts`): Save refuses a
    file changed since it was loaded or renames that would leave one id twice (`renameCollides`;
    the draft also keeps a base stage's id taken until it is renamed away), writes the diff (never
    `autonomy`) and commits `ui: pipelines/<id> …`; the comboboxes set or remove `autonomy` in
    `pipelines/<id>.yaml` or `projects/<id>.yaml` (a project with no file gets one with its
    `path`). RPCs `workboard.factory.pipelines.save` and `workboard.factory.autonomy.set` (`shared/rpc.ts`,
    `index.server.ts`); the pipelines view gains `pmAutonomy`, `projectAutonomy` and `workers`
    (`shared/factory/active.ts`).
  - `client/PipelinesView.tsx`: in active mode on wide screens, drag nodes to move them, drag
    from a node's handle onto another to connect, a stage panel that edits every field, Add
    stage, Save (disabled while invalid) and Discard; autonomy comboboxes with "Herdar (<preset>)"
    and the preset's summary line (`client/pipeline-view.ts`, `client/pipeline-layout.ts`,
    `client/pipeline-strings.ts`). The built-in view and phones stay read only.
- **Core files touched:** none.
- **Plugin files:** the files above, `client/strings.ts`, `client/WorkboardScreen.tsx` (error
  toast prop), `docs/factory.md`, `tests/pipeline-edit.test.ts`,
  `tests/factory-pipeline-editor.test.ts`, `tests/factory-writer.test.ts`.
- **Re-apply:** plugin only; search `CUSTOM(factory)` and `ticket 14` in the files above.
- **Verify:** `cd custom/plugins/power-workboard && npx vitest run tests/pipeline-edit.test.ts
tests/factory-pipeline-editor.test.ts tests/factory-writer.test.ts` (all in the plugin suite of
  the update script). Needs a `plugin reload`. Live only in factory active mode: Workboard →
  **Pipelines** → pick a project, drag a node, change a stage in the right panel, Save; the
  factory gets a `ui: pipelines/<id> …` commit. Change "Autonomia do pipeline" or "Autonomia do
  projeto": one commit each; "Herdar (…)" removes the key.

## pm-decides-its-own: pm_card_create refuses the PM's own merge, and a proposal left waiting expires

- **Added:** 2026-11-22 (on `custom`)
- **Commit:** `custom: Project Manager decides its own merges: pm_card_create refusal, proposal breaker, seu wins over próximo`
- **Why:** Task #165. Three times (2026-11-18, -19, -21) the PM asked the user for a decision that
  was its own and the queue stopped: on 2026-11-21 card pm-c70a91a2 held an approved,
  self-review merge for 33 min while the board woke the PM three times and it wrote
  `próximo: espera` next to `seu: aprovar merge`. Prompt and memory had already failed; this puts
  the rule in code, on top of the autonomy presets of ticket 12 (`factory-pm-transitions`).
- **What:**
  - `pm_card_create` (`Workboard.pmCardCreate(input, "pm")`) refuses a proposal with no
    `userOnlyReason` and no action linked to a task whose review approved, on a project where
    `requiresUserMergeOk` is false. "Approved" is the newest of the task's `board_report`
    entries of kind `reviewed`, `feedback` and `merged` being `reviewed` (a review task the PM
    closed as approved counts on that task the same way); the board gets the `ReportStore`
    through `AssistantOptions.reports`. The text is `approvedMergeRefusal()` in
    `shared/autonomy.ts`. The board's own cards pass no source and are not checked.
  - Breaker: `Workboard.checkPmBreaker()`, on every tick. A proposal waiting with a `recommend`,
    no `userOnlyReason`, no action and older than its linked projects' shortest
    `breakerMinutes` (15 in Padrão and Autônomo; none in Cauteloso) wakes the PM once with
    `breakerWakeText()`; the card's new `breakerAt` (`shared/pm-board.ts`) keeps it from waking
    again. It skips pipeline gate/choice cards, cards the user reopened (reopen sets
    `breakerAt`), a busy chat and a chat on its usage limit (tried on the next tick).
  - `autonomyRulesText()` now also states the refusal and each preset's breaker, from the data,
    so it reaches the live PM through `CHAT_RULES` and the tool descriptions. The seed's
    dirty-checkout paragraph no longer says "Ask before anything destructive or hard to undo".
  - `parseReplyBlock` (`shared/reply-protocol.ts`): a `seu` other than `nada` reads `próximo`
    as `você`.
- **Core files touched:** none.
- **Plugin files:** `shared/autonomy.ts`, `shared/pm-board.ts`, `shared/reply-protocol.ts`,
  `server/workboard.ts`, `server/assistant/chat.ts`, `index.server.ts`, `docs/factory.md`,
  `docs/assistant-reply-protocol.md`, `tests/pm-decides.test.ts`, and expectations in
  `tests/reply-protocol.test.ts`, `tests/profiles.test.ts`, `tests/pipeline-engine.test.ts`.
- **Re-apply:** plugin only; search `#165` and `checkPmBreaker` in the files above. When the
  review policy source changes again, only `requiresUserMergeOk` and `projectAutonomy` move.
- **Verify:** `cd custom/plugins/power-workboard && npx vitest run tests/pm-decides.test.ts`
  (in the plugin suite of the update script). Needs a `plugin reload`. In the app: the PM's
  proposal asking to merge an approved task of a non-critical project comes back refused; a
  proposal with a recommendation left in "Esperando você" for 15 min gets a `[Board] These
Decisões proposals waited…` message in the PM chat, once. The live PM's `system-prompt.md`
  and `~/.paseo/factory/pm/worker.md` keep the old "destructive or hard to undo" sentence.

## delete-task: the card menu deletes a task, after a confirmation

- **Added:** 2026-11-22 (on `custom`)
- **Commit:** `custom: Power Workboard deletes a task from the card menu, after a confirmation`
- **Why:** On 2026-11-22 the user wanted to delete a task in progress (#181) and could not: the
  only way off the board was `archive-draft`, which takes canceled, unbound drafts only.
- **What:**
  - `workboard.mutate` action `delete-task` (`shared/rpc.ts`, `Workboard.deleteTask` in
    `server/workboard.ts`): archives the task's orchestration and refinement agents, clears its
    timers and in-memory waits (`retryAt`, `dirtyTimers`, `folderTimers`, late-report and
    archive-deferral maps, `wakePending`), records a `task-deleted` history event (new
    `HISTORY_EVENT_KINDS` entry) while the task still exists, then removes the task and its
    `orchestrations`, `refinements`, `finishes`, `deliveries`, `progress` and card-order
    entries. The store deletes the description file of a task that left the board. Attempts
    stay. Archived tasks can be deleted too. An unknown id fails with "Task no longer exists".
    No git or workspace change.
  - `cardMenuItems` (`client/card-menu.ts`) ends with a destructive **Delete task** item when
    the board passes `onDelete`; `CardContextMenu` (`client/TaskPanel.tsx`) draws destructive
    items in the danger color. `WorkboardScreen` opens a `ConfirmationModal` with the number
    and title ("Delete task #42 “Title”? This can't be undone."); Esc or a click outside cancels.
  - Strings in `client/strings.ts` (zh, en; that file has no pt) and the history kind's label in
    the Reports and dashboard strings (en, pt).
- **Core files touched:** none.
- **Plugin files:** `shared/rpc.ts`, `shared/assistant.ts`, `server/workboard.ts`,
  `client/card-menu.ts`, `client/TaskPanel.tsx`, `client/WorkboardScreen.tsx`,
  `client/strings.ts`, `client/assistant/{dashboard-strings,reports-strings,reports-format}.ts`,
  `README.md`, `tests/delete-task.test.ts`, `tests/card-menu.test.ts`.
- **Re-apply:** plugin only; search `CUSTOM(delete-task)`.
- **Verify:** `cd custom/plugins/power-workboard && npx vitest run tests/delete-task.test.ts
tests/card-menu.test.ts` (in the plugin suite of the update script). Needs a `plugin reload`.
  In the app: right-click any card → **Delete task** → Cancel leaves it; Delete removes it at
  once, and it stays gone after a plugin reload.

## no-orchestrator-warning: a Ready to start card nobody will take turns amber and says why

- **Added:** 2026-11-22 (on `custom`)
- **Commit:** `custom: Power Workboard warns on a Ready to start card that no orchestrator takes`
- **Why:** A task in Ready to start whose project has no enabled orchestrator sat there with no
  explanation: nobody picked it up and the board said nothing.
- **What:**
  - `Workboard.taken(task, data)` (`server/workboard.ts`): some enabled orchestrator `owns()` the
    task. It reads `store.current`, which in factory active mode already holds the factory's
    workers. The night power-off check uses it too, instead of its own copy of the rule.
  - Each card in the snapshot gets `noOrchestrator` (optional in `cardSchema`): not archived, in a
    `ready` column and not `taken`. So a project with no orchestrator, its own one disabled (a
    general one doesn't take a project that has its own), a scope moved off the project, or a
    chosen orchestrator that is off all warn. The snapshot is rebuilt on every store change, so
    the warning clears as soon as an orchestrator covers the task.
  - `TaskCard` (`client/WorkboardScreen.tsx`) paints such a card amber (light/dark picked with
    `supplementalColor`, border in `statusWarning`) and shows `NoOrchestratorAlert`: "No
    orchestrator is set up for project X. Set one up in the Orchestrators tab." (zh and en in
    `client/strings.ts`, built by `noOrchestratorText` in `client/board-utils.ts`). Pressing it
    opens the Orchestrators tab.
  - PM tools (`server/assistant/chat.ts`): `board_overview` has a "Waiting with no orchestrator"
    section, and the task line of `board_get_task`/`board_list_tasks` ends with
    `NO_ORCHESTRATOR`.
- **Core files touched:** none.
- **Plugin files:** `shared/model.ts`, `server/workboard.ts`, `server/assistant/chat.ts`,
  `client/WorkboardScreen.tsx`, `client/board-utils.ts`, `client/strings.ts`, `README.md`,
  `tests/no-orchestrator.test.ts`.
- **Re-apply:** plugin only; search `CUSTOM(no-orchestrator-warning)`.
- **Verify:** `cd custom/plugins/power-workboard && npx vitest run tests/no-orchestrator.test.ts`
  (in the plugin suite of the update script). Needs a `plugin reload`. In the app: move a task
  of a project with no orchestrator (or with its orchestrator off) to Ready to start; the card
  turns amber with the alert, and the alert opens the Orchestrators tab. Turn the orchestrator
  on: the card goes back to normal without reloading.

## board-show-archived: Show archived filter on the board, Restore on every archived task, "List archived (N)"

- **Added:** 2026-11-22 (on `custom`)
- **Commit:** `custom: Power Workboard shows archived tasks on the board and restores any archived task`
- **Why:** the user wanted to see archived tasks on the board and thought the Archive rows with no
  button (only a date and "Native archive confirmed…") were not board tasks. They are board tasks.
  `data.tasks` only holds tasks the board created ("Workspaces are never imported" in
  `reconcile()`), and on 2026-11-22 all 177 archived tasks of the live board had a
  `task-started` history record or a task number. The rows with no button are tasks that
  done-auto-archive archived (`kind: automatic`, `status: archived`). The rows with Confirm/Restore
  are `status: external`: the workspace left Paseo's active list without the board archiving it.
- **What:**
  - `resolve-archive` accepts `restore` for any `status: archived` archive, not only drafts.
    `confirm` stays for `uncertain`/`external`. Restore works as before: the task returns to its
    group with the issue `archive-restored-workspace-unavailable`, which also keeps auto-archive
    off it. The native workspace stays archived.
  - The Archive page and the toolbar count come from `archiveListCards()` (`client/board-utils.ts`):
    archived tasks except an in-flight `pending` archive, newest first. Every row has Restore;
    `uncertain`/`external` rows also have Confirm archived. The button reads "List archived (N)"
    (zh "归档列表").
  - Filters gets "Show archived" (off by default) and, when on, "How many": Last 10/20/50/All.
    `archivedBoardCards()` applies the same predicate as `visibleCards()` (project, package,
    search, attention, activity, request) to the off-board archived tasks, then the limit. Each one
    shows dimmed with an "Archived" badge and a Restore to board button (`client/ArchivedBoardCard.tsx`)
    at the end of the column it was archived from, or the first Done group if that group is gone.
    They don't drag, reorder or count in the column header. Both values live in the saved board
    filters (`client/filters.ts`).
- **Core files touched:** none (plugin only).
- **Re-apply:** plugin only: `client/filters.ts`, `client/board-utils.ts`, `client/FilterPanel.tsx`,
  `client/BoardView.tsx` (`archivedByStage`/`renderArchivedCard` props), `client/WorkboardScreen.tsx`,
  `client/ArchivedBoardCard.tsx`, `client/strings.ts`, and the `resolve-archive` branch in
  `server/workboard.ts`.
- **Verify:** `cd custom/plugins/power-workboard && npx vitest run tests/filters.test.ts
tests/power-workboard.test.ts`. Needs a `plugin reload`. In the app: the toolbar shows
  "List archived (N)"; its page has Restore to board on every row. Filters > Show archived puts
  the newest 10 archived tasks, dimmed, at the bottom of their columns; Restore brings one back.

## archive-task: archive a Done or Canceled card by hand, without archiving a local workspace

- **Added:** 2026-11-22
- **Commit:** `custom: Power Workboard archives a Done task by hand and drops the false due date of in-place tasks`
- **Why:** a task worked in the project folder (in place, no worktree), like #171 of
  DreamMMO, stayed in Done for good with "Due; waiting for checks": `scan()` only archives task
  worktrees (see `## done-auto-archive`), but the card still computed `dueAt`, and the only manual
  archive was for canceled drafts.
- **What:** new `workboard.mutate` action `archive-task` (`Workboard.archiveTask`), for a bound
  task in a Done or Canceled group. A task worked in place, or whose workspace is not a
  `worktree`, gets `archived` with the new kind `manual` and leaves the board; its workspace and
  agents are not touched. A task worktree goes through the native archive, after the busy-agent
  and git checks of the automatic archive (a failed git check rejects with the card issue's
  code). Restore (from Archive or the archived card, see `## board-show-archived`) brings a
  manual archive back without an issue while its workspace is still listed. `dueAt` is computed only for a worktree task not run in
  place, so in-place and local-checkout tasks no longer show "Due; waiting for checks". The card
  gets an archive icon and an **Archive task** item in its context menu (right click, long press
  on the title, or the ⋯ button on native), without confirmation. `canArchiveTask` in
  `client/card-menu.ts` decides when; in `cardMenuItems` it sits right before Delete task
  (`## delete-task`), which stays last.
- **Core files touched:** none (plugin only).
- **Plugin files:** `shared/model.ts` (archive kind `manual`), `shared/rpc.ts`,
  `server/workboard.ts`, `client/card-menu.ts`, `client/WorkboardScreen.tsx`, `client/strings.ts`,
  `README.md`, `tests/archive-task.test.ts`, `tests/card-menu.test.ts`.
- **Re-apply:** plugin only; search `archive-task` in the files above.
- **Verify:** `cd custom/plugins/power-workboard && npx vitest run tests/archive-task.test.ts
tests/card-menu.test.ts` (in the plugin suite of the update script). Needs a `plugin reload`.
  In the app: the Done card of #171 has no "Due; waiting for checks"; its archive icon (or right
  click > Archive task) removes it from the board, it shows in Archive with Restore, and the
  DreamMMO workspace and its agents stay active.

## sidebar-footer-cleanup, add-project-settings, pm-composer-pills: a leaner sidebar footer, Add project in Settings, and a leaner Project Manager pill row

- **Added:** 2026-11-24
- **Commit:** `custom: leaner sidebar footer, Add project in Settings > Projects, leaner Project Manager pills`
- **Why:** The footer had icons the user never uses (Help, Add project), and adding a project in
  Tasks mode jumped to a New workspace screen the user does not work from. The Project Manager
  chat had pills that make no sense for it (Commit: wip, Rename session, the Vitals disk
  warning), with Restart chat, the one it needs, at the far end.
- **What:**
  - **sidebar-footer-cleanup:** the left sidebar footer drops the Help ("?") and Add project
    icons, also from its overflow menu. The Help menu itself still exists. The Toggle bottom panel
    icon moved to the end, right of Settings.
  - **add-project-settings:** Settings > Projects (per host) has an **Add project** button at the
    top, also on the empty list. It opens the same flow on that host. In Tasks mode
    (`useTaskNavigationStore.enabled`), a project added from anywhere just closes the flow: no New
    workspace screen, no agent tab, so the user stays on Settings > Projects with the project in
    the list. Outside Tasks mode the flow still lands on New workspace.
  - **pm-composer-pills:** on the Project Manager chat (label `pwb/assistant-chat`), the pill row
    hides `commit`, `rename` and `plugin:vitals:pressure`, and Restart chat is the first pill,
    whatever the Chat Options order says. Reading mode stays on the right. Other agents keep their
    row.
- **Core files touched:**
  - `packages/app/src/components/left-sidebar.tsx` (`CUSTOM(sidebar-footer-cleanup)`):
    `FOOTER_ACTIONS` filters `add-project` and `help` out of `SIDEBAR_FOOTER_ACTIONS`; the Add
    project and Help JSX are gone; `BottomPanelToggleButton` renders after Settings.
  - `packages/app/src/screens/projects-screen.tsx` (`CUSTOM(add-project-settings)`):
    `AddProjectButton` in a toolbar above the list and in the empty state.
  - `packages/app/src/components/add-project-flow.tsx` (`CUSTOM(add-project-settings)`):
    `openNewWorkspaceForProject` returns after `onClose()` when
    `opensNewWorkspaceAfterAddProject()` is false.
  - `packages/app/src/panels/agent-tracks.tsx` (`CUSTOM(pm-composer-pills)`): reads
    `isAssistantChatAgent` for the agent and splits the ordered keys with `layoutAboveRow`, which
    replaced the local `RIGHT_ALIGNED_KEYS`/`RIGHT_ALIGNED_ORDER`.
  - New files: `packages/app/src/components/add-project-landing.ts`,
    `packages/app/src/composer/project-manager-pills.ts`, and their tests.
- **Re-apply:** in `SidebarFooter`, pass the footer layout a copy of `SIDEBAR_FOOTER_ACTIONS`
  without `add-project` and `help`, drop their buttons, and render `BottomPanelToggleButton` last.
  In `ProjectsScreen`, render an outline button calling `useOpenAddProject()(serverId)` above the
  list and in the empty state. In the add project flow, make the function that pushes the New
  workspace route return right after closing the flow when Tasks mode is on. In `AgentTracks`,
  build the row and the right group with `layoutAboveRow(orderedKeys, isAssistantChatAgent(agent))`.
- **Verify:** `(cd packages/app && npx vitest run src/composer/project-manager-pills.test.ts
src/components/add-project-landing.test.ts src/screens/projects-screen.test.tsx --bail=1)` (in
  the update script). Needs an app build. In the app: the footer shows no "?" and no folder-plus
  icon, and the bottom panel icon is the last one, right of the gear. Settings > a host >
  Projects > Add project: add a folder in Tasks mode and the modal closes with the project in the
  list; outside Tasks mode it opens New workspace. The Project Manager chat's pill row starts with
  Restart chat and has no Commit: wip, Rename session or disk warning; a normal agent keeps them.
  Gotcha: upstream e2e specs that click `sidebar-add-project` or `sidebar-help`
  (`e2e/support/helpers/add-project-flow.ts`, `sidebar-help.spec.ts`,
  `sidebar-footer-overflow.spec.ts`) no longer find those buttons.

## composer-project-order, pm-restart-button: the composer's project picker lists every project by name, and the Project Manager's `seu` gets a restart button

- **Added:** 2026-11-24
- **Commit:** `custom: composer project picker lists every project by name, PM restart-daemons button`
- **Why:** A project added in Settings > Projects never showed in the composer's project picker in
  Tasks mode (`unity-for-vfx`, 2026-11-24), and the picker followed the sidebar's drag order, so
  the user could not find a project by name. When the Project Manager asks for a daemon restart,
  the user had to go to the Workboard to press its button.
- **What:**
  - **composer-project-order:** the cause was not a daemon cache. The project reaches the app's
    session store right away (`project.add` response and the `project.update` push); the empty
    agent tab's picker in Tasks mode (`useDraftTabProjectSource`) listed only projects that
    already had a workspace, and Add project creates none. It now lists every project the host
    can open a workspace for. Picking one without a workspace creates its root workspace
    (`createWorkspace` with a directory source, as the + menu's Agent flyout does) and moves the
    draft there. The picker sorts by name, ignoring case and leading dots (`.paseo-voice` sorts
    as `paseo-voice`), ties broken by the project path; stars do not change the order. The New
    Workspace screen's project options (its composer menu and its combobox) use the same order.
    The arrow-key project cycle follows the new order, so cycling onto a project without a
    workspace also creates one.
  - **pm-restart-button:** a `seu` whose verb is `reiniciar` and whose object names `daemon` or
    `daemons` (canonical form `seu: reiniciar paseo daemons`) draws a **Reiniciar paseo daemons**
    button next to the line, on the chat's newest reply only. It opens the same confirmation as
    the Workboard's **Build and redeploy Paseo** button and calls the same RPC
    (`workboard.redeploy-paseo`), then shows the script's output under the button. The protocol
    doc and the PM's rules (seed and `CHAT_RULES`) name the canonical line; the format stays v3.
- **Core files touched:**
  - `packages/app/src/model-picker/use-draft-tab-project-source.ts`
    (`CUSTOM(composer-project-order)`): choices from `draftTabProjectChoices`; `select` creates
    the root workspace when the project has none.
  - `packages/app/src/screens/new-workspace/project-picker.ts` (`CUSTOM(composer-project-order)`):
    `computeProjectOptionData` sorts with `sortProjectPickerEntries`.
  - `packages/app/src/new-agent-projects/menu.tsx`: `createProjectWorkspace` moved to
    `new-agent-projects/create-project-workspace.ts` and returns the workspace.
  - New files: `packages/app/src/composer/project-picker-order.ts` and its test.
  - Plugin: `custom/plugins/power-workboard/shared/reply-protocol.ts`
    (`yoursRestartsDaemons`, `replyRestartsDaemons`, `YOURS_RESTART_DAEMONS`),
    `client/assistant/RestartDaemonsButton.tsx`, `client/assistant/AssistantReplyCard.tsx`,
    `client/assistant/reports-strings.ts`, `server/assistant/chat.ts` (`RESTART_DAEMONS_RULE`),
    `docs/assistant-reply-protocol.md`, `tests/reply-protocol.test.ts`.
- **Re-apply:** in the empty agent tab's project source, build the choices from every project the
  host can create a workspace for (plus the current one), sorted with
  `sortHostProjectsForPicker`; when Tasks mode picks a project with no workspace, call
  `createProjectWorkspace` with its root and move the draft tab to the result. In the New Workspace
  project picker, sort the options with `sortProjectPickerEntries` before mapping them.
- **Verify:** `(cd packages/app && npx vitest run src/composer/project-picker-order.test.ts
--bail=1)` (in the update script) and the power-workboard suite. Needs an app build for the
  picker and a `plugin reload power-workboard` for the button; no daemon restart. In the app, in
  Tasks mode: add a folder in Settings > Projects > Add project, open an empty agent tab and its
  project menu: the project is listed, in name order (`.paseo-voice` between `paseo` and
  `pipeline`); picking it moves the draft into a new root workspace. In the Project Manager chat, a
  reply ending in `seu: reiniciar paseo daemons` shows the button; pressing it asks for
  confirmation and then runs the redeploy.

## pi-models: edit Pi's models.json from the Pi provider page

- **Added:** 2026-11-25
- **Commit:** `custom: Pi provider page edits Pi's models.json (endpoints, keys, thinking levels)`
- **Why:** Paseo lists whatever `pi --list-models` prints, so a custom OpenAI-compatible endpoint
  (FuelIX on paseo-telus) only shows models, efforts and working requests once Pi's own
  `~/.pi/agent/models.json` is right: a literal key (the daemon does not see `~/.bashrc` exports),
  `"reasoning": true` for the effort picker, `api: "openai-responses"` for a model whose endpoint
  rejects effort with tools on chat completions, and a `thinkingLevelMap` that marks `off` and
  `minimal` unsupported when the endpoint rejects `none`. Upstream's **Custom models** only labels
  models in Paseo's config and cannot set any of that.
- **What:**
  - The `pi-models` plugin (`custom/plugins/pi-models`) owns the file: `read` (text, a revision hash
    and what `pi --list-models` prints), `write` (whole file, refused as `conflict` when the file
    changed since its revision, `invalid` when it is not a JSON object; atomic, mode 0600) and
    `test` (`pi --no-session --model <provider>/<model> --thinking <level> -p ...`, 120 s). The
    file is `$PI_CODING_AGENT_DIR/models.json` or `~/.pi/agent/models.json`; `pi` comes from the
    daemon's PATH or `~/.local/bin/pi`. `pi` runs with stdin closed: with an open stdin pipe
    (`execFile`) `pi -p` waits forever. Its `index.client.tsx` contributes nothing but must exist:
    the app only lists plugins with a client bundle, and the page finds the plugin in that list.
  - The Pi provider page (Settings > Providers > Pi) shows, after its model list, one section per
    endpoint (Connection row with URL, API and key in plain text; one row per model with **Test**
    and **Edit**; Add model) and a **Pi models.json** section (path, Reload, **Edit JSON**, what
    pi lists, Add provider). Sheets edit an endpoint (id, name, base URL, key, API) or a model (id,
    name, API override, Thinking, Images, effort levels as toggles, context window, max output
    tokens), with Remove. Every save refreshes the Pi provider, so the pickers update. Hidden
    when the plugin is not installed. **Test** asks for `high` when the model offers it, the case
    that fails on endpoints that need the responses API.
  - The editing functions (`packages/app/src/pi-models/document.ts`) keep every field they don't
    show (headers, compat, cost, `modelOverrides`, `$schema`) and a hand-written value in
    `thinkingLevelMap`. An effort level left out of a model becomes `null` for `off`..`high` (Pi
    sends those by default) and stays out of the map for `xhigh`/`max` (Pi only sends those when
    mapped).
- **Core files touched:** `packages/protocol/src/pi-models.ts` (new),
  `packages/app/src/pi-models/` (new), `packages/app/src/provider-settings/internal/provider-detail.tsx`
  (`PiModelsSection` after `ProviderModels` when `provider === "pi"`, plus `refreshModels`),
  `custom/plugins.json`, `custom/update-paseo-source-and-apply-customization.sh`.
- **Re-apply:** in the provider detail body, render `<PiModelsSection serverId onSaved>` for the
  `pi` provider, with `onSaved` refreshing that provider's snapshot. The rest is new files.
- **Verify:** `packages/app/src/pi-models/document.test.ts` and
  `packages/server/src/server/plugins/custom-pi-models-plugin.e2e.test.ts`. By hand: Settings >
  Providers > Pi shows the FuelIX endpoint and its five models; **Test** on `gpt-6.2-sol` answers
  `ok` on `high`; turning a level off and saving changes the effort picker of a new Pi agent.

## draft-project-move: picking a project in an empty agent tab moves the draft, outside Tasks mode too

- **Added:** 2026-11-29
- **Commit:** `custom: empty agent tab moves its draft to the picked project in workspace mode`
- **Why:** On the phone (workspace mode, no Desks), picking another project in a new agent's
  composer opened the New Workspace screen instead of a new agent, unlike the desktop in Tasks mode.
- **What:** In workspace mode, picking a project in the empty agent tab's project menu opens the
  same draft (same draft id, so the typed prompt and the chosen provider, model, mode and effort
  come along) as an agent tab in that project's root workspace, or its first workspace, and closes
  the tab in the old workspace. A project with no workspace gets its root workspace first, as in
  Tasks mode (`composer-project-order`). Picking the current project does nothing. Only a draft
  with no tab id still opens New Workspace.
- **Core files touched:** `packages/app/src/model-picker/use-draft-tab-project-source.ts`
  (`CUSTOM(draft-project-move)`: `select` takes the move path whenever there is a tab id;
  `moveWorkspaceDraft`), `packages/app/src/composer/draft/workspace-tab.tsx` (passes `draftId`).
- **Re-apply:** In `useDraftTabProjectSource.select`, run the Tasks-mode branch (find or create the
  project's workspace) for every draft with a tab id. Outside Tasks mode, the move calls
  `navigateToWorkspace` with a `draft` target that reuses the draft id (the draft store key has no
  workspace in it) and the setup with the new `cwd`, then `closeTab` on the old workspace's tab.
- **Verify:** The "Phone new agent moves its draft" case in `e2e/task-navigation.spec.ts` (already
  in the update script with the rest of that file). Needs an app build; no daemon restart. By hand,
  on the phone (or a narrow window with Tasks mode off), open a new agent, type a prompt, pick another project in the composer's project menu:
  the app opens that project's workspace with the draft and its prompt, no New Workspace screen,
  and the old workspace no longer has the empty tab.

## phone-footer-trim, task-row-long-press, pm-status-opens-pm: three small phone and status changes

- **Added:** 2026-11-29
- **Commit:** `custom: phone sidebar trims the footer, long-press task menu, PM status opens the PM`
- **Why:** The phone sidebar footer was crowded by the TokenLedger and vitals meters, a Tasks row had
  no way to open its menu without a right-click, and the Project Manager status entry opened the
  newest message instead of the Project Manager.
- **What:**
  - `phone-footer-trim`: on a compact layout the sidebar footer leaves out plugin rows from
    `token-ledger` and `vitals`. The desktop footer is unchanged, and the footer and its separator
    disappear when nothing is left.
  - `task-row-long-press`: a long-press on a Tasks row opens the same menu as a desktop right-click.
    `SidebarWorkspaceContextMenu` takes an optional `enabledOnMobile` (default false, so the
    Workspaces list keeps its own long-press); `TaskRowContextMenu` turns it on. A long-press does
    not also open the task, because the row is a `Pressable`.
  - `pm-status-opens-pm`: the Project Manager status item in the status bar, and the sidebar row for
    hosts without a status bar, open the Project Manager chat: a press calls the plugin's
    `workboard.assistant.chat.open` (`fresh: false`), which returns the current chat or starts one
    when there is none or it is archived, then opens it. Without navigation, or when the call
    fails, they keep opening the newest message, else the compose popover. The green compose item and the
    topic item are unchanged.
- **Core files touched:** `packages/app/src/components/left-sidebar.tsx`
  (`CUSTOM(phone-footer-trim)`), `packages/app/src/components/sidebar/sidebar-workspace-menu.tsx`,
  `packages/app/src/task-navigation/task-row-menu.tsx` (`CUSTOM(task-row-long-press)`),
  `custom/plugins/power-workboard/client/assistant/QuickStatus.tsx` (`CUSTOM(pm-status-opens-pm)`).
- **Re-apply:** In `SidebarFooterRows`, filter out plugin items whose `group.pluginId` is in a
  `token-ledger`/`vitals` set when `useIsCompactFormFactor()`. Add `enabledOnMobile` (default false)
  to `SidebarWorkspaceContextMenu`, pass it to `ContextMenuTrigger`, and set it in
  `TaskRowContextMenu`. In `QuickStatus.tsx`, add `useOpenProjectManager` (`useRpc(assistantChatOpenRpc)`, then
  `openAssistantChat(navigation, agentId)`, ignoring presses while a call is in flight, falling back
  to the newest message or the composer) and use it as `onPress` of the status item and the sidebar
  row. Add the `openProjectManager` string.
- **Verify:** `npm run typecheck`, and in `custom/plugins/power-workboard` `npm run typecheck` and
  `npx vitest run tests/assistant-quick.test.ts`. By hand, on the phone: the footer shows no
  TokenLedger or vitals; a long-press on a Tasks row opens its menu without opening the task; tapping
  "Project Manager" in the status bar opens the Project Manager chat, also when its chat was archived
  (a new chat starts). Rebuild the app, and reload the
  plugin for the third item.

## pm-archived-new-chat, tab-switcher-close: the PM starts a chat when its own is archived, close button in the phone tab list

- **Added:** 2026-11-29
- **Commit:** `custom: PM opens or starts its chat from every entry point, close button in the phone tab list`
- **Why:** The Desk header's "Project Manager" button showed "This agent is archived" when the
  remembered chat was archived, and closing a tab on the phone took the "⋯" menu and a sheet.
- **What:**
  - `pm-archived-new-chat`: the Desk header's "Project Manager" button resolves the chat it would
    show. With none, or an archived one, it asks the power-workboard plugin (on the chat's host when
    there are several) for `workboard.assistant.chat.open` and opens the chat it returns. Otherwise
    it opens the remembered chat as before. If the plugin is missing or the call fails, it shows the
    error in a toast and opens the remembered chat.
  - `tab-switcher-close`: each row of the phone tab list has a small muted X next to the "⋯" that
    closes the tab. It does not select the tab.
- **Core files touched:** `packages/app/src/assistant-sidebar/model.ts` (`needsNewAssistantChat`),
  `packages/app/src/assistant-sidebar/new-chat.ts` (new), `packages/app/src/task-navigation/desk-screen.tsx`
  (`ProjectManagerButton`), `packages/app/src/screens/workspace/compact-workspace-header/tab-switcher.tsx`
  (`CUSTOM(tab-switcher-close)`).
- **Re-apply:** Keep `new-chat.ts` and `needsNewAssistantChat`, and make `ProjectManagerButton` call
  `openAssistantSidebarOrNewChat({ plugins: usePluginInstallations("power-workboard"), onError })`
  instead of `openAssistantSidebar({ chat: null })`. In `MobileWorkspaceTabOption`, wrap the trailing
  accessory in a row with a `Pressable` X (`foregroundMuted`, 14px, `hitSlop` 8, testID
  `workspace-tab-switcher-close-<tab key>`, label `workspace.tabs.menu.close`) that calls
  `onCloseTab(tab.tabId)`.
- **Verify:** `npm run typecheck`, and in `packages/app` `npx vitest run
src/assistant-sidebar/model.test.ts`. By hand, archive the Project Manager chat and press
  "Project Manager" in the Desk header: a new chat opens, not the archived one. On the phone, open
  the tab-count list and press the X on a row: the tab closes and the list stays open. Rebuild the
  app; no plugin reload is needed for these two.

## phone-open-tasks: the phone tab list shows the tasks you opened, across workspaces

- **Added:** 2026-11-29
- **Commit:** `custom: phone tab list shows the tasks you opened, across workspaces`
- **Why:** The phone has no Desks, so the tab-count list only showed the current workspace's tabs.
  With the Tasks sidebar, what you want to jump between is the tasks you opened, in any workspace.
- **What:** On a compact layout with desktop Tasks mode off and the phone sidebar on Tasks, every
  agent tab that gets focus in the active workspace is recorded in a persisted list (newest first,
  at most 30, one per server and agent). The tab-count button and its list then show those tasks
  instead of the workspace's tabs: the title and icon are the agent tab's own, the focused one has
  the check mark, tapping a row opens it in its workspace (pinned), and the muted X removes it from
  the list and closes its agent tab. Closing the current one opens the next row. Archived agents and
  agents a loaded session no longer knows are left out. The "⋯" menu is not shown on these rows. New
  agent and New terminal stay. Elsewhere the list is unchanged.
- **Core files touched:** `packages/app/src/screens/workspace/compact-workspace-header/tab-switcher.tsx`
  (`usePhoneOpenTasksSwitcher` branch), `packages/app/src/task-navigation/sidebar.tsx`
  (`useWorkspaceFocusedAgentKey` now uses the shared `useWorkspaceFocusedAgent`). New:
  `task-navigation/phone-open-tasks.ts`, `phone-open-tasks.test.ts`, `phone-open-tasks-store.ts`,
  `use-workspace-focused-agent.ts`, `compact-workspace-header/open-tasks-list.tsx`.
- **Re-apply:** Keep the new files. In `MobileWorkspaceTabSwitcher` call
  `const openTasks = usePhoneOpenTasksSwitcher()` and, when set, use its `count` for the trigger label
  and badge, and its `options`, `value`, `onSelect` and `renderOption` for the `Combobox`. In
  `sidebar.tsx` make `useWorkspaceFocusedAgentKey` read `useWorkspaceFocusedAgent(enabled)`.
- **Verify:** `npx vitest run src/task-navigation/phone-open-tasks.test.ts` in `packages/app`,
  `npm run typecheck`, and the e2e "Phone tab list shows the opened tasks..." in
  `packages/desktop/e2e/task-navigation.spec.ts`. By hand, on the phone open two tasks from the Tasks
  sidebar (also from another workspace): the tab-count list shows both, the X removes one.

## composer-tools-menu: the phone composer folds model, effort, mode and chips into a Tools menu

- **Added:** 2026-11-29
- **Commit:** `custom: phone composer folds model, effort, mode and chips into a Tools menu`
- **Why:** The phone composer's bottom row was cramped: "+", the model trigger, up to four chips,
  then the branch, project, context meter, mic and voice buttons.
- **What:** On a compact layout the model trigger and the trailing chips are replaced by one "Tools"
  button with a chevron. It opens a sheet menu with a Model row (current model and effort; opens the
  existing model sheet with the list, effort, mode, features and plugin items) and one row per chip
  that Settings > Chat Options shows, in the same order: Keep cache warm (toggles, menu stays open),
  Critic (opens its settings sheet), Jev router and Delegation (a page with the on/off switch and a
  Settings row that opens the sheet). Rows read and set the state the chips do, through hooks the
  chips now use too (`useCacheWarmupSwitch`/`useCacheWarmupTool`, `useCriticEnabled`,
  `useJevRouterSwitch`, `useDelegationSwitch`). The Jev toggle stays mounted without its icon, so
  its route chip and the settings it feeds elsewhere keep working. Wide layouts are unchanged.
- **Core files touched:** `packages/app/src/composer/agent-controls/index.tsx` (compact branch of
  `ControlledAgentControls`, `SheetAgentControlsContent` props), `agent-controls/model-sheet.tsx`
  (`CompactModelSheet` takes `open`, `onOpenChange`, `hideTrigger`), `cache-warmup/toggle.tsx`,
  `critic/toggle.tsx`, `jev-router/toggle.tsx`, `delegation/toggle.tsx` (state hooks extracted).
  New: `agent-controls/tools-menu.tsx`.
- **Re-apply:** Keep `tools-menu.tsx`. In the compact branch render `SheetAgentControlsContent` with
  `sheetOpen`/`onSheetOpenChange` (it passes `open`, `onOpenChange` and `hideTrigger` to
  `CompactModelSheet`), then `ComposerToolsButton` with `toolKeys` and `model` instead of the trailing
  chips, plus `<JevRouterToggle showIcon={false} />`. Each chip's component must use the exported
  hook so the rows and the chip share state.
- **Verify:** `npm run typecheck`, and the e2e "Phone composer folds the agent controls into a Tools
  menu" in `packages/desktop/e2e/task-navigation.spec.ts`. By hand on the phone: Tools opens the
  menu; Model opens the model sheet; Keep cache warm toggles with the menu open; Jev router and
  Delegation pages toggle and open their sheets; the desktop toolbar is unchanged.

## stream-touch-detach: touching a streaming chat on the phone stops following the end

- **Added:** 2026-11-29
- **Commit:** `custom: touching a streaming chat on the phone stops following the end`
- **Why:** While the agent streamed, a small drag up, or a drag that ended at the end, resumed
  following, and holding a finger on the list to stop it did nothing.
- **What:** On native, a touch start while the list is streaming (content grew in the last 1.5 s)
  detaches the bottom anchor controller. A drag that began while streaming, or after such a touch,
  ends with `isAtEnd: false`, so the list stays detached. Only the scroll-to-bottom button or a
  sent message follows again. A gesture started while idle still resumes at the end. Web is
  unchanged.
- **Core files touched:** `packages/app/src/agent-stream/strategy-native.tsx` (`handleTouchStart`,
  `handleScrollBeginDrag`, both `endUserScroll` calls, `handleContentSizeChange`,
  `onTouchStart` on the list), `docs/agent-stream-disclosure.md`. New:
  `agent-stream/stream-touch-detach.ts`, `stream-touch-detach.test.ts`.
- **Re-apply:** Keep the new files. In `strategy-native.tsx` track `lastContentGrowthAtRef` in
  `handleContentSizeChange`, add `handleTouchStart` (detach when sticky and streaming recently),
  record `dragStartedWhileStreamingRef` in `handleScrollBeginDrag`, and pass `isAtEnd: false` to
  both `endUserScroll` calls when it is set.
- **Verify:** `npx vitest run src/agent-stream/stream-touch-detach.test.ts` in `packages/app`,
  `npm run typecheck`. By hand on the phone while the agent streams: holding a finger still stops
  following, a small drag up or a drag ending at the end stays detached with the button showing,
  the button resumes following; a drag while idle that ends at the end still follows.

## scoped-pm: one Project Manager per game project, from the factory's pms/

- **Added:** 2026-11-30
- **Commit:** see `git log --grep "scoped-pm"`
- **Why:** One Project Manager for every project mixes a game's rules, memory and tasks with
  Paseo's. A game project (first: DreamMMO) gets its own PM chat, prompt, skills and memory that
  live outside Paseo and see only its project.
- **What:** Active-mode factories may have `pms/<id>.yaml` (`projects`, `home`, optional `shared`,
  `cwd`, `model`, `thinking`, `name`, `enabled`). Each active file owns its projects: its chat
  (`workboard.assistant.chat.open` with `scope`, labels `pwb/assistant-chat`, `pwb/pm-scope`,
  `paseo.board-agent`) is built from files on every creation, with `shared` and `home` as Claude
  plugins and `home/memory` as auto-memory. Its tools (`server/assistant/chat.ts`, `chatTools(…,
scope)`) list, read and act only on its projects' tasks, packages, orchestrators and its own
  Decisões cards (`PmCard.scope`); the global PM does the inverse and refuses a scoped task with
  "Task #N belongs to <PM>". Needs you of a scoped project wakes its own chat, not the global one:
  every PM chat (global and scoped) runs one engine for the wake, usage-limit wait, reminder,
  user-turn steer and board compaction, with per-scope state (`scopedChats[id]` holds `wakeAt`,
  `wakeAgentId`, `wakeTurn`, `compact`, `compactRetryAt`). A PM's `board_run_orchestrator` on an
  all-projects orchestrator starts only its own tasks (`runtime.runScope`). On a non-Claude
  provider (Codex...) the prompt lists the skills (with paths) and the memory folder instead of
  plugins and `autoMemoryDirectory`. `usage-limit.ts` also reads Codex's "try again at ...". New RPC `workboard.assistant.scopes.list`; `pm.cards` takes `scope`. Client:
  `params.scope` (the embed URL's) locks the Workboard to that PM: Board filtered to its projects
  and packages with no "all"/"none", only the Board and Decisões tabs, scope name in the header, no
  redeploy, settings or factory line, a message for an unknown scope; Decisões reads that scope's
  cards. In the global view Decisões gets a PM filter (Project Manager, each scope, All) shown only
  when scopes exist. Without a
  `pms/` folder nothing changes, and the global PM's prompt text is byte-identical. telus-sync
  already skips the whole `power-workboard` settings folder and never reads the factory, so
  `scopedChats`, scoped cards and `pms/` do not reach Telus; no change there.
- **Files:** `custom/plugins/power-workboard/`: new `server/assistant/scopes.ts`,
  `server/assistant/scoped-profile.ts`, `tests/scoped-pm.test.ts`; changed `server/assistant/chat.ts`
  (role, rules and tools split), `server/workboard.ts` (`scopeMap`, scoped chat, wake filters,
  card scope), `server/factory/loader.ts`, `shared/factory/{schema,compile}.ts`, `shared/assistant.ts`
  (`scopedChats`), `shared/pm-board.ts`, `shared/assistant-rpc.ts`, `server/profiles.ts`
  (`plugins` option), `server/assistant/pm-board.ts`, `index.server.ts`, `docs/factory.md`,
  `docs/pm-board.md`, `server/assistant/compact.ts` (`compactPrompt` rules), `shared/usage-limit.ts`,
  `shared/model.ts` and `shared/rpc.ts` (`runScope`). Client: new `client/scope.ts`, `client/scope-strings.ts`,
  `tests/scoped-pm-client.test.ts`; changed `client/WorkboardScreen.tsx`, `client/Orchestrators.tsx`
  (`WorkboardTabs` `scoped`), `client/assistant/pm-board/PmBoardScreen.tsx` and
  `pm-cards-query.ts`, `client/assistant/RestartChatPill.tsx` (the pill restarts the chat it sits
  on: a scoped chat's restarts that scope and opens as a plain agent). Core: `packages/app/src/assistant-sidebar/model.ts`
  (`isAssistantChatAgent` leaves out chats with `pwb/pm-scope`, so the app's Project Manager button,
  Desk, sidebar and the fallback to "any live chat" after the global chat is archived never land on
  a scoped PM, even when a scoped chat is the remembered one; `isProjectManagerChatAgent` is any PM chat) and `packages/app/src/panels/agent-tracks.tsx`
  (the lean PM pill row uses `isProjectManagerChatAgent`).
- **Re-apply:** Search `CUSTOM(scoped-pm)`. Keep `ASSISTANT_ROLE`, `CHAT_RULES` and
  `REPLY_PROTOCOL_RULE` equal to their pre-split text (the scoped variants only drop the Paseo-only
  paragraph, `board_set_default_action`, `board_reload_plugin`, `board_ack` and the daemon restart
  rule). `needsYouEntries` and `requeueUntold` must skip tasks a scoped PM owns, and
  `checkPmBreaker` only global cards. In the app, only the global chat (no `pwb/pm-scope`) is the
  Desk's chat; scoped PMs live embedded in the pipeline.
- **Verify:** `cd custom/plugins/power-workboard && npx tsc --noEmit && npx vitest run --bail=1`.
  By hand: add `pms/dreammmo.yaml`, call `workboard.assistant.scopes.list`, open the chat with
  `workboard.assistant.chat.open {scope: "dreammmo"}` and check it is hidden from the sidebar. Open
  `/h/<sid>/plugin/power-workboard/surface/power-workboard?embed=1&scope=dreammmo&tab=board`: only
  DreamMMO's tasks, two tabs, its name in the header. With the global chat archived and a scoped
  chat live, the sidebar's Project Manager opens a new global chat, never the scoped one
  (`packages/app/src/assistant-sidebar/model.test.ts`).

## factory-stage-agent: model, thinking and delegation per worker and per pipeline stage

- **Added:** 2026-12-01
- **Commit:** see `git log --grep "factory-stage-agent"`
- **Why:** The delegation plugin's settings were host-wide. A factory worker or a pipeline stage
  (say a spec or review stage) should pick its own model, thinking and delegation.
- **What:** `workers/<id>/worker.md`, `defaults.worker` and pipeline stages (not `pm` stages, which
  are a pipeline problem) take `delegation` (a partial of the delegation plugin's settings), stages
  also `model` and `thinking`. Precedence per field: stage, worker, `defaults.worker`, then the
  host-wide delegation settings. A run whose effective delegation is non-empty starts its agent
  with the env `PASEO_DELEGATION_OVERRIDE` (JSON), which the delegation plugin merges over the
  host settings. `session: continue` starts a new agent when the stage's effective config hash
  differs from the one recorded in `task.pipeline.agentConfigs` (runs with no record keep
  continuing). Stamps hash delegation and stage overrides only when set. The pipeline editor's
  stage panel (600 px by default, resizable from its left edge, compact fields) has a Preset
  picker, a Stage model section and a collapsed Code delegation section that shows only the
  chosen implementer type's fields, each field with an "Inherit" choice naming the value and where
  it comes from. With no stage selected (or the toolbar's "Defaults & presets") the panel edits
  `defaults.worker` and the presets: create, edit, delete, and "Apply to…" stages, workers and
  defaults in one commit. The Orchestrators tab edits the worker's in active mode
  (see `factory-agent-card`). "(host)" labels show the host's real delegation settings. Presets
  (`presets/<id>.yaml`: name, description, model, thinking, delegation) are named bundles a worker,
  `defaults.worker` or a stage takes with `preset: <id>` (not on `pm` stages; an unknown id is a
  `reference` issue). The compiler flattens each level (own over preset) before the chain, so
  hashes and agent starts see effective values only and the preset id is never hashed. New RPCs
  `workboard.factory.agent-settings.save`, `presets.save`, `presets.delete` and `presets.apply`
  (active mode, one `ui:` commit each); `pipelines.get` also returns `presets` (with `usedBy`),
  `defaults`, each worker's `own` values and `hostDelegation` (read from the delegation plugin's
  settings file `$PASEO_HOME/plugin-settings/delegation/delegation.json`, since a plugin cannot
  read another plugin's settings through the API; null when unreadable). Shared pipelines are
  templates: `workboard.factory.pipelines.customize` copies one (or the editor's draft) to
  `pipelines/<project>.yaml` and points the project at it, and
  `workboard.factory.projects.pipeline.set` changes or clears a project's `pipeline:`;
  `pipelines.get` also returns `pipelineUsers` and `projectWorkers`.
- **Files:** `custom/plugins/power-workboard/`: new `shared/factory/presets.ts`,
  `shared/factory/delegation.ts` (local mirror of
  `packages/protocol/src/delegation.ts`, the env var name), `shared/factory/resolve.ts`,
  `client/stage-agent.ts`; changed `shared/factory/{schema,pipeline,compile,engine,active}.ts`,
  `shared/model.ts`, `shared/rpc.ts` (`workerAgents`, `defaultDelegation` in the pipelines view),
  `server/host.ts` (`AgentStart.env`), `server/workboard.ts` (`startCard`, `continueTask`,
  `workerStamp`), `server/factory/stamp.ts`, `client/PipelinesView.tsx`, `client/Profiles.tsx`
  (`StageAgentFields`), `client/pipeline-strings.ts`, `docs/factory.md`, and the factory tests.
  The delegation plugin's side (reading the env) is in `custom/plugins/delegation`.
- **Re-apply:** Search `CUSTOM(factory)` near `effectiveAgent` in `server/workboard.ts` and keep the
  env on both `startAgent` calls.
- **Verify:** `cd custom/plugins/power-workboard && npm run typecheck && npx vitest run
tests/factory.test.ts tests/factory-pipelines.test.ts tests/factory-pipeline-editor.test.ts
tests/factory-stamp.test.ts tests/pipeline-engine.test.ts --bail=1`. By hand: set `model` and
  `delegation` on a stage in the Pipelines tab, save, and start a task: the stage's agent runs on
  that model.

## responsive-header-actions: hide right header controls on narrow windows

- **Added:** 2026-12-02
- **Commit:** `custom: hide header actions on narrow windows`
- **Why:** The header actions can overlap Desk tabs when the window narrows.
- **What:** Web and Electron hide the right header group below the existing `lg` breakpoint (992 px).
- **Core files touched:** `packages/app/src/header-shortcuts/layout.tsx`.
- **Re-apply:** Set responsive `display` on the shared row containing shortcut hints, the Tasks
  switch, and its action children. Keep the native display behavior.
- **Verify:** Run the targeted Desk header case in `packages/desktop/e2e/task-navigation.spec.ts`.

## embed-toolbar-sizing

- **Added:** 2026-12-02.
- **Commit:** `custom: keep embedded composer toolbar sizing stable`.
- **Why:** Resizing the Pipeline iframe crossed the app's compact breakpoint and enlarged composer controls.
- **What:** The embedded composer uses the device's wide-layout toolbar sizes at every width.
- **Core files touched:** `components/ui/control-geometry.ts` and the composer, input and agent-controls entry points under `packages/app/src`.
- **Re-apply:** Resolve embedded toolbar geometry with the wide layout and pin its responsive toolbar tokens to their wide values. Keep the measured width driving Tools.
- **Verify:** Run `src/components/ui/control-geometry.test.ts` from `packages/app` and resize the embedded chat through 600 px and down to Tools.

## tasks-command-center

- **Added:** 2026-12-02
- **Commit:** `custom: add agent search to Tasks mode command center`
- **Why:** Tasks mode needs direct access to agents from search.
- **What:** Tasks mode offers Files when available, Actions, and Agents. The Agents tab requests the active directory when selected and shows up to 20 results.
- **Core files touched:** `packages/app/src/command-center/` and the localized Command Center labels.
- **Re-apply:** Read Tasks mode from the navigation store when choosing tabs. Fall back to the first visible tab. Gate workspace rows and archive search off in Tasks mode, and gate agent directory demand on the Agents tab. Rank agent titles and subtitles with the existing contribution matcher, then cap the section at 20.
- **Verify:** Run `src/command-center/tabs.test.ts` from `packages/app`. Open Command Center in Tasks mode, switch to Agents, search for an active agent, and open it.

## compact-sidebar: denser Files, Changes, and Docs rows

- **Added:** 2026-12-02
- **Commit:** `custom: add compact sidebar rows`
- **Why:** Fit more entries into the right sidebar.
- **What:** An opt-in switch in Bruno’s Customizations > Tabs halves the vertical space around row contents.
- **Core files touched:** App settings storage, Bruno config import/export and Tabs settings, tree primitives, Files explorer, Changes rows, and Desk Docs.
- **Re-apply:** Restore the `compactSidebarRows` boolean with a false default. Apply half the shared tree padding to Files and Changes rows, and reduce the fixed Docs row heights while preserving their content.
- **Verify:** Toggle Compact sidebar rows and compare Files, Changes, and Docs. Reopen the desktop app and check that the preference persists.

## pm-reply-created: the PM's `criei` lines show the project and column

- **Added:** 2026-12-08
- **Commit:** `custom: show project and creation column on PM created lines, relabel the seu pill`
- **Why:** In the Project Manager's chat a `feito: criei <title>` line gave no hint of the ticket's
  project or where it landed.
- **What:**
  - **`criei` lines.** The task's project icon (the board's `ProjectIcon`, with the project's
    accent, letter fill and image) before the title, and a discreet chip after it with the column
    the task was created in: "Backlog" or "Ready" for the board's `todo` and `ready` columns, the
    column's name for any other. No project, no recorded column, or an id the board doesn't know:
    that part (or the whole line) draws as before.
  - **Data.** Tasks record `createdStage` when they are created (`newTask`); tasks from before stay
    `null` and show only the icon. `workboard.assistant.tasks.state` answers two new optional
    fields, `project` (id, name, accent, letter fill from the host inventory) and `createdColumn`.
    The card adds its `criei` ids to the same per-host query its `seu` ids use. The poll reserves
    capacity for `seu` before adding creation ids. Project lookup uses the board's workspace
    fallback for older tasks. Project images come from `workboard.project-icons`, cached for 5 minutes.
- **Core files touched:** none.
- **Re-apply:** Follow `CUSTOM(pm-reply-created)` in the Power Workboard plugin. Record
  `createdStage` at creation and return the optional project and column from the assistant's
  task-state query. Reuse the board's project icons in `AssistantReplyCard.tsx`.
- **Verify:** Run `tests/assistant-reply-card.test.ts` and `tests/reply-task-sync.test.ts`.
  After plugin reload, ask the PM to create a ticket and check its project icon and column.

## pm-reply-labels: show "Pra você" beside the PM's next action

- **Added:** 2026-12-08
- **Commit:** `custom: show project and creation column on PM created lines, relabel the seu pill`
- **Why:** The user chose option a4 in card pm-cacae642 to make the `seu` pill clearer.
- **What:** "Pra você: X" and "Nada pra você agora" ("For you: X" and "Nothing for you now")
  appear next to the `próximo` chip. The protocol still uses `seu`.
- **Core files touched:** none.
- **Re-apply:** Follow `CUSTOM(pm-reply-labels)` in `client/assistant/AssistantReplyCard.tsx`
  and use `forYou` and `nothingForYou` from `reports-strings.ts`.
- **Verify:** Run `tests/assistant-reply-card.test.ts` and check both pill states after plugin reload.

## draft-project-browse: ↑/↓ in an empty agent tab no longer create workspaces

- **Added:** 2026-12-08
- **Commit:** `custom: create a draft's project workspace only on confirm`
- **Why:** In Tasks mode, cycling the composer's project with ↑/↓ created a workspace in the root
  of every project without one that the cycle passed (composer-project-order).
- **What:** ↑/↓ move the draft to a project that already has a workspace, as before. A project
  without one becomes the draft's pending project: the composer shows its icon and name (no branch
  hint) and nothing is created. Clicking it in the project menu or the model picker, Enter on the
  empty prompt, or sending the draft creates the workspace and moves the draft. A message sent
  from a pending project is carried across the move (`draft-project-handoff.ts`) and sent as the
  first message once the draft is ready in the new workspace. The composer keeps the persisted
  draft and its attachment references until the destination confirms agent creation. An unconsumed
  handoff expires after two minutes even when the destination never mounts. Confirmation
  and agent creation each have a two-minute wait and end early when the host disconnects.
  The source must still be active when confirmation completes. Retrying the same content
  can recover the result of the original RPC. The promise cache keeps the latest result per draft
  for up to four minutes. The prepared RPC parameters and key survive promise expiry, response
  loss, and editing and undoing an attempted submission while the draft stays open. Reconciliation
  looks up the current tab by draft ID, including after a Desk transfer, before clearing the input.
  Agent creation settles the waiting command in the same turn as tab conversion so the discard
  observer does not mistake conversion for closure. Closing the draft cancels its waits and
  releases the saved requests. Workspace plugin
  commands require explicit project confirmation while the picker shows a preview.
  Voice and agent commands also start in the confirmed workspace. Concurrent confirmations share the
  same workspace creation, and the first requested action owns the handoff to the destination.
- **Core files touched:** `packages/app/src/model-picker/{project.ts,use-draft-tab-project-source.ts,draft-project-handoff.ts}`,
  `packages/app/src/composer/{draft/create-flow.ts,draft/workspace-tab.tsx,index.tsx,project-icon.tsx}`,
  `packages/app/src/{draft-worktree/create.ts,model-picker/draft-discard.ts,panels/agent-panel.tsx}`,
  `packages/app/src/new-agent-projects/create-project-workspace.ts` and
  `packages/app/src/plugins/client-slash-commands/{index.ts,model.ts}`.
- **Re-apply:** `ModelPickerProjectSource` gets optional `pendingId` and `browse`;
  `planProjectPick` still selects the pending id. `useDraftTabProjectSource` keeps `pendingId` in
  state, routes `browse`/`select` through one step planned by `planDraftProjectStep` (move, pending,
  create), and returns `confirmPending()`. The draft's ↑/↓ handler calls `browse`; its
  `onSubmitMessage` confirms a pending project first (with `allowEmptySubmit` while one is pending)
  and queues the payload, which an effect in the destination draft consumes. Use the composer's
  preserve-and-lock submit behavior and settle the source submit from the destination create result.
  Bound the queue and each creation wait, check source focus before moving, and retain the
  agent creation result for identical retries until the composer acknowledges it. Keep dispatched
  intents by submission key while the draft remains open and reuse their exact parameters.
  Resolve the owning tab by draft ID before clearing the composer.
  Require picker confirmation before running a workspace-scoped plugin command. Route voice and
  command creation through the same handoff. The project menu item
  confirms on click when it is the pending one, and the composer icon resolves the pending project.
- **Verify:** `src/model-picker/project.test.ts` and `src/model-picker/draft-project-handoff.test.ts`
  in `packages/app`. In Tasks mode, open an empty agent tab and press ↑/↓ past a project with no
  workspace: its icon shows and no workspace appears in the sidebar. Press Enter (or send a
  message): the workspace is created and the draft (and message) lands there.

## tab-selected-border: the selected tab has a discreet outline

- **Added:** 2026-12-08
- **Commit:** `custom: outline the selected tab`
- **Why:** In dark themes (the user's Void plugin theme in particular) the selected tab of the
  Desk header and of the agent tab row was hard to spot.
- **What:** A derived theme token, `borderTabSelected`: the theme's divider (`border`) stepped
  toward the foreground by a contrast ratio of 1.5 in dark themes and 1.12 in light ones. Plugin
  themes go through the same builders, so they get it too. The selected chip of the Desk header
  (Workboard surfaces, Desks, Project Manager) and of each pane's agent tab row draws a 1px border
  in it; every chip reserves the pixel with a transparent border and one less pixel of padding, so
  unselected chips look as before. Dark values: Paseo `#424645`, Zinc `#434344`, Midnight
  `#41424c`, Claude `#464544`, Ghostty `#51545c`, Pure Black `#3a3a3a`.
- **Core files touched:** `packages/app/src/styles/{derive-colors.ts,theme.ts}`,
  `packages/app/src/task-navigation/desk-screen.tsx`,
  `packages/app/src/screens/workspace/workspace-desktop-tabs-row.tsx`.
- **Re-apply:** Add `deriveTabSelectedBorder` to `derive-colors.ts` and `borderTabSelected` to
  both semantic color builders. Give `deskTab`, `workboardTab` and the workspace `tab` style a
  transparent 1px border with the padding (and the pin bar's inset) reduced by 1, and set the border
  color on `deskTabSelected` and on the active workspace chip.
- **Verify:** `src/styles/theme.test.ts` in `packages/app`. In a dark theme, the selected chip in the
  Desk header and in the agent tab row has a thin lighter outline; the others are unchanged.

## pm-language: the Project Manager follows the user's language

- **Added:** 2026-12-08
- **Commit:** `custom: pm follows the user's language and keeps instructions in English`
- **Why:** A Project Manager chat opened by the automatic first message (in English) answered in
  Portuguese. Possible cues are the Portuguese examples in the reply protocol and the bilingual
  labels in `board_overview`'s result; the history shows the order of events but not which cue
  weighed. "Answer in the user's language" did not say what the user's language is before the
  user writes.
- **What:** `LANGUAGE_RULE` in `server/assistant/chat.ts`: every visible text (opening line,
  replies, notices, the `pwb` block's free text) follows an explicit preference, else the user's
  latest human message, else English in the automatic opening. Examples, instructions, automatic
  messages, tool results and board labels never set it. The `pwb` keys and reserved values
  (verbs, evidence words, `ganha`/`custa`, `próximo` values, `seu: nada`) are named as fixed
  syntax; only the global `LANGUAGE_RULE` adds `seu: reiniciar paseo daemons`, whose button a
  scoped PM does not have (`SCOPED_LANGUAGE_RULE`). The seed role (global and scoped) and
  `CHAT_RULES` (every new chat's first message) carry it; the `[Board]` wake repeats the order.
  The reply rule's `seu` examples and the dirty-checkout stash message are in English, and the
  protocol doc's block template and example are in English with the fixed syntax marked and a
  Language section. No protocol format change.
- **Core files touched:** none. Plugin files: `server/assistant/chat.ts`, `server/workboard.ts`,
  `docs/assistant-reply-protocol.md`, `tests/reply-protocol.test.ts`, `tests/profiles.test.ts`.
  Not changed: the live `~/.paseo/factory/pm/worker.md` (factory active mode) and the seeded
  `profiles/assistant/system-prompt.md` still say "Answer in the user's language, briefly."; a
  new chat gets the rule through `CHAT_RULES`.
- **Re-apply:** Keep one `languageRule(scoped)` builder and add its result to `roleParagraphs`
  and `chatRules`. Build its list of fixed words from `REPLY_KEYS`, `YOURS_NONE` and, for the
  global PM only, `YOURS_RESTART_DAEMONS`, so a protocol change updates it.
- **Verify:** `cd custom/plugins/power-workboard && npx vitest run tests/reply-protocol.test.ts
tests/profiles.test.ts --bail=1` ("the PM's language" block). Needs only
  `paseo plugin reload power-workboard`; then start a new Project Manager chat and check the
  opening line is in English, and that a message in Portuguese gets a Portuguese reply with the
  same `pwb` keys.

## recurring-tasks: recurring tasks in the Workboard's Scheduled view

- **Added:** 2026-12-14
- **Commit:** `custom: recurring tasks in the Workboard Scheduled view`
- **Why:** Scheduled held only one-shot tasks (night or a start time). There was no way to say
  "every day at 11:40, ask Haiku X", nor to see and manage such tasks.
- **What:** A recurring task is a template (`recurring` in the plugin data, `recurringTaskSchema`):
  title, description, project, optional orchestrator, a daily schedule (days and `HH:MM` times)
  and an on/off switch. At each time `fireDueRecurring` creates a normal task in the first Ready to
  start group (the orchestrator named in the template, else the usual owner takes it). It reuses
  `dueTrigger`, so a time missed by more than the grace is skipped, and a new or edited template
  never fires a time that already passed today. The board snapshot carries `recurring` with
  `nextRunAt`. The Scheduled view shows a Recurring list (`client/RecurringPanel.tsx`) with next and
  last run, Pause/Resume, Run now, Edit and Delete, and a modal to create or edit. Mutations:
  `recurring-save`, `recurring-enable`, `recurring-run`, `recurring-delete`. To run on a given
  model, pick an orchestrator whose provider is that model.
  Two switches per template, both off by default. **Include system and agent prompt** off: the
  agent gets the description alone (no Workboard delivery/report block, no agent profile); for
  Claude, `server/minimal-agent.ts` also passes `skills: []` and CLI flags (`strict-mcp-config`,
  `disable-slash-commands`, `setting-sources ""`, `tools` limited to Bash, Read, Edit, Write, Glob,
  Grep). Codex gets the bare prompt. Measured with a "say ok" run: 68k tokens of context by
  default, 26k with the flags alone, because Paseo's Claude provider forced `settingSources`
  user/project/local over the CLI flag. The core option `settingSources` (below) lets the minimal
  agent load no settings files (no user CLAUDE.md, hooks or memory).
  Each template also has a **Reasoning** choice (low to max, or the agent's own), used for the
  hidden agent and for the board task's agent.
  Hidden runs carry `paseo.recurring-run` (`RECURRING_RUN_LABEL`), which the Tasks sidebar lists in
  **Workers**; the newest run of each template stays open and the previous one is archived once
  it finishes.
  **Ignore Workboard process**: no board task; `fireHidden` starts the agent straight from the
  chosen orchestrator's agent settings (an orchestrator is required), in the project folder or in
  `$PASEO_HOME/recurring`, with the board-agent label (out of the sidebar), and archives it once
  the next run of the same template (see above). A run that cannot start records `lastError` and spends the trigger.
- **Core files touched:** `packages/server/src/server/agent/providers/claude/{options.ts,agent.ts,
agent.test.ts}` (`CUSTOM(minimal-agent)`: provider option `settingSources`, default all three;
  needs a daemon restart, and a daemon without it rejects the option), and
  `packages/protocol/src/board-agents.ts` + `packages/app/src/board-agents/{classify.ts,classify.test.ts}`
  (`CUSTOM(recurring-tasks)`: `RECURRING_RUN_LABEL` puts a run in Workers; app only). Plugin files: `shared/model.ts`, `shared/rpc.ts`,
  `server/workboard.ts`, `server/minimal-agent.ts`, `client/RecurringPanel.tsx`, `client/WorkboardScreen.tsx`,
  `tests/recurring-tasks.test.ts`.
- **Re-apply:** In the Claude provider add `settingSources: z.array(z.enum(["user","project","local"])).optional()`
  to `ClaudeProviderOptionsSchema` and pass `this.config.providerOptions.settingSources ??
CLAUDE_SETTING_SOURCES` to the SDK. Add `recurringTaskSchema`/`recurringViewSchema` before `dataSchema` and the
  `recurring` field to `dataSchema` and `boardSchema`; add the four mutations; in the board tick
  call `fireDueRecurring()` before `promoteScheduled()`, add each template's `nextRunAt` to
  `armDueTimer`, and map `recurring` with `nextRunAt` into the snapshot; render `RecurringPanel`
  at the top of the Scheduled `ScrollView`.
- **Verify:** `cd custom/plugins/power-workboard && npx vitest run tests/recurring-tasks.test.ts
--bail=1`. Needs only `paseo plugin reload power-workboard`; then Board > Scheduled lists the
  template and the task appears in Ready to start at its time.

## minimal-agent: trim Codex recurring runs

- **Added:** 2026-12-15
- **Commit:** `custom: trim Codex context for recurring tasks`
- **Why:** A one-word Luna ping spent about 20k tokens of context before it answered.
- **What:** With **Include system and agent prompt** off, pass per-thread options that disable
  web search, optional tools and hooks, skill catalog instructions, app instructions, and
  environment context. Shell stays available for automations that run commands. The isolated
  daemon's `get_agent_status` measured 20,075 to 10,003 context tokens for the same ping.
- **Core files touched:** `packages/server/src/server/agent/providers/codex/options.ts`.
- **Re-apply:** Keep the typed `network_proxy` and `multi_agent_v2` keys and allow boolean
  catchall keys on the `features` object. Allow the optional `skills.include_instructions`,
  `include_environment_context`, and `include_apps_instructions` booleans. The Workboard sets
  these options in `server/minimal-agent.ts` and the provider forwards them in `thread/start`.
- **Verify:** Run `npx vitest run tests/recurring-tasks.test.ts --bail=1` in the plugin. After
  restarting the daemon, select **Run now** for a Luna ping with the prompt toggle off and
  check `lastUsage.contextWindowUsedTokens` in `get_agent_status`.

## claude-5-6-models: Opus 5.6 and Sonnet 5.6 in the Claude model list

- **Added:** 2026-12-21
- **Commit:** `custom: add Claude Opus 5.6 and Sonnet 5.6 to the model list`
- **Why:** The Claude list is a fixed manifest, not what the CLI reports, and upstream had not
  added the 5.6 models yet.
- **What:** Both need Claude Code 2.1.354 and default to `medium` effort. Opus 5.6 is the default
  Claude model. Neither has fast mode: Opus 5.6 only offers it on Google Cloud, not on the Claude
  API. The delegation report prices both like their 5.5 versions.
- **Core files touched:** `packages/server/src/server/agent/providers/claude/model-manifest.ts`,
  with `models.test.ts` and `agent.test.ts` beside it, and `packages/cli/tests/15-provider.test.ts`.
- **Re-apply:** Once upstream lists the 5.6 models, take upstream's entries and drop these.
  Until then, add the two entries marked `CUSTOM(claude-5-6-models)` above their 5.5 versions.
- **Verify:** After restarting the daemon, Settings > Providers > Claude lists both models.

## factory-subfolder: a factory can live inside a larger repository, and the editor names its file

- **Added:** 2026-12-22
- **Commit:** `custom: factory in a repository subfolder, show the file Save writes`
- **Why:** Both factories live in `~/projetos/gnome-custom/factory/` so they can be committed and
  pushed with that repository. The orchestrator editor did not say that Save writes factory files.
- **What:** The factory revision counts only the factory folder's commits and changes. With the
  factory active, the orchestrator editor shows the `worker.md` that Save writes and commits.
- **Core files touched:** none (`custom/plugins/power-workboard`).
- **Re-apply:** `server/factory/revision.ts`, `FactoryTargetNote` in
  `client/worker-agent-settings.tsx` (rendered by `client/Orchestrators.tsx`), and `root` in the
  pipelines view (`shared/rpc.ts`, `index.server.ts`).
- **Verify:** `npx vitest run custom/plugins/power-workboard/tests/factory-shadow.test.ts --bail=1`,
  then reload the plugin and open an orchestrator with the factory active.

## zerosub-usage: every ZeroSub account shows in Usage, and cost shares the resources line

- **Added:** 2026-12-22
- **Commit:** `custom: show every ZeroSub account in usage, cost on the resources line`
- **Why:** Usage only read the CLIs' main logins, so a second ZeroSub account showed in neither the
  Usage modal nor the sidebar. The footer needed room for the extra account lines.
- **What:** The Claude and Codex usage sources also discover ZeroSub's managed account homes, read
  from `<PASEO_HOME>/zerosub/state.json`. With several accounts of one source, the sidebar summary
  gets one line per account, named after the email's local part. TokenLedger's footer row shows
  only today's cost and sits left of the host vitals meters.
- **Core files touched:** `plugins/{claude,codex}-usage-source/server/` (`zerosub.ts`, `usage.ts`),
  marked `CUSTOM(zerosub-usage)`; `packages/app/src/usage/pinned.ts` and `sidebar-item.tsx`,
  marked `CUSTOM(sidebar-usage-accounts)`; `packages/app/src/components/left-sidebar.tsx`, marked
  `CUSTOM(footer-resources-line)`. Plugin: `custom/plugins/token-ledger/client/sidebar.tsx`.
- **Re-apply:** In each source's global discovery, add one route per `zerosubHomes()` result. Set
  `accountName` in `resolvePinnedUsage` and render one `PinnedUsageTrigger` per source when any has
  it. In `SidebarFooterRows`, draw the `token-ledger` and `vitals` plugin items in one row.
- **Verify:** After restarting the daemon, with two ChatGPT accounts in Accounts (ZeroSub), the
  Usage modal shows two Codex cards and the sidebar two Codex lines.

## zerosub-draft-account: a new agent picks its account before the first message

- **Added:** 2026-12-22
- **Commit:** `custom: pick the ZeroSub account before the first message`, on top of
  `custom: vendor kapybara-org/zerosub 1.2.1`
- **Why:** ZeroSub only offered the account on a running agent. Switching after the first turn
  drops the prompt cache, and a Codex switch starts another agent.
- **What:** `custom/plugins/zerosub` is our fork (MIT). With two or more accounts for the selected
  provider, the draft and New workspace composers show an Account control. It writes the agent
  metadata `zerosub.account`, which the `agent.session_open` hook binds to the agent on create, as
  a pick made in the account pill would be.
- **Core files touched:** none. In the fork, marked `CUSTOM(draft-account)`: `shared/draft.ts` and
  its test, `client/draft-account.tsx`, `index.client.tsx`, `server/service.ts`.
- **Re-apply:** On a new upstream release, diff it against the vendor commit and replay the change.
- **Verify:** `npx vitest run custom/plugins/zerosub/shared/draft.test.ts --bail=1`. In a new
  agent with a ChatGPT model, pick the non-default account and send; the account pill shows it.

## factory-agent-card: one Agent card in the orchestrator, with three delegation choices

- **Added:** 2026-12-23
- **Commit:** `custom: one Agent card for the factory's orchestrators`, `custom: keep agent edits
across late and failed saves`,
  `custom: keep the Agent card on its own worker after a rename`
- **Why:** With the factory active, the Agent tab had two cards with Model and Thinking, both writing
  the same `worker.md` with a Save each, and delegation fields that did not apply.
- **What:** One card: Provider, Model, Thinking (each can inherit), Permissions and delegation, saved
  by the editor's own Save. An edit of the agent alone is one commit. Code delegation is Use global,
  Off or Custom; only Custom shows fields, the others show one line with the effective values and
  where they come from. A model that is not Claude Opus, Fable or Mythos shows "Does not apply to
  this model" and the file keeps its delegation. The preset picker shows once the factory has a
  preset; "Defaults & presets" in Pipelines creates the first. Without the factory nothing changes.
- **Core files touched:** none (`custom/plugins/power-workboard`).
- **Re-apply:** `client/worker-agent-settings.tsx` (`useWorkerAgent`, `WorkerAgentCard`), used by
  `OrchestratorTab` in `client/Orchestrators.tsx`; `delegationLine` and `withDelegationMode` in
  `client/stage-agent.ts`; `PermissionFields` in `client/Profiles.tsx`. Save reads
  the worker again, writes `worker.md`, and only then sends `orchestrator-save` with the model the
  file has: the cached view and the board form may be stale and would revert it. The draft holds
  only the edited fields over the file's, so edits made during a save, or left by a failed one, stay. The
  form (`changes` in `OrchestratorTab`) works the same way. `useWorkerAgent` finds the worker by
  name once, in a view read after the tab opened, and keeps it: after a rename the name may be
  another worker's.
- **Verify:** in the plugin folder, `npx vitest run tests/factory-agent-card.test.ts
tests/stage-agent.test.ts --bail=1`, then reload the plugin and open an orchestrator's Agent tab.

## assistant-manager: a voice assistant for the Linux desktop on the local model

- **Added:** 2026-12-25
- **Commit:** `custom: Assistant Manager, a voice assistant on the local model`; mouse and keyboard in
  `custom: Assistant Manager uses other apps' windows`; windows and the phone in
  `custom: Assistant Manager arranges windows and works from the phone`
- **Why:** The Project Manager only handles the board. Bruno wanted one key to ask for anything on
  the machine (apps, sound, files, the browser) without sending it to a cloud model.
- **What:** Plugin `custom/plugins/assistant-manager`: one chat on the local Qwen through OpenCode,
  its own `am_*` tools, and an ask/get/stop RPC contract for `bin/ask-assistant-manager`. Its
  README covers use, tools and the safety rules. The key and popup are in the `gnome-custom`
  repository (`pa-voice --target assistant-manager`). It is left out of `custom/plugins.json` on
  purpose: that list installs on every daemon home, and this one drives the personal Brave.
  Mouse and keyboard need the GNOME extension `gnome-custom/assistant-input` (a new version loads
  at the next login). The chat runs the local model without thinking, set in the `opencode.json`
  that `server/chat.ts` writes: thinking was most of each answer's time.
  The Android app `~/projetos/poe-widget/assistente` calls the same `ask` RPC over the LAN with
  `source: "phone"` and a JPEG of the phone's screen, which `am_look_at_phone` reads.
  It also uses the phone's apps over adb (`am_phone_*`): `server/phone-policy.ts` has the limits.
  `am_ask_project_manager` waits for the Project Manager's reply, not only its receipt.
  Tasks and notes live in Notion ("Agent Brain"), through Claude Code's own connector.
  Each version of the tools has its own chat folder, because OpenCode refuses a changed tool while
  an old chat of the same folder holds it.
  All those folders share one Paseo project (`plugin-data/assistant-manager/chat`). Ending a chat
  archives its workspace, and a new version deletes the old folders, so the transcript of a chat
  from an older version may no longer load.
- **Core files touched:** none.
- **Re-apply:** `paseo plugin install custom/plugins/assistant-manager --home ~/.paseo` (absolute
  path), on Personal only. After an OpenCode or Paseo update, check that the agent still
  denies everything but `paseo_am_*`: the name prefix comes from Paseo's OpenCode bridge.
- **Verify:** `npx vitest run custom/plugins/assistant-manager --bail=1`. Then
  `echo "quanta memória livre eu tenho?" | custom/plugins/assistant-manager/bin/ask-assistant-manager`,
  and ask it to create a terminal: it must say it has no such tool.

## plugin-data-projects: plugins' own folders stay out of the project pickers

- **Added:** 2026-12-27
- **Commit:** `custom: Assistant Manager cleans up its chats, and pickers hide plugin folders`
- **Why:** The daemon registers a project for any folder an agent runs in, so the chats of the
  Assistant Manager and the Workboard filled the picker with `chat-*` and `assistant-chat`.
- **What:** The New Workspace screen, the composer's project menu and the + menu's Agent flyout leave
  out projects under `<PASEO_HOME>/plugin-data`. A draft already in one still shows it. The sidebar
  and Settings > Projects list them as before.
- **Core files touched:** `packages/app/src/projects/host-project-model.ts`, marked
  `CUSTOM(plugin-data-projects)`. The flyout's `new-agent-projects/model.ts` is already custom.
- **Re-apply:** In `filterWorkspaceProjectsForHost`, also drop projects whose source directory
  matches `isPluginDataPath`.
- **Verify:** `(cd packages/app && npx vitest run src/composer/project-picker-order.test.ts
src/new-agent-projects/model.test.ts --bail=1)`. Client only.

## status-summary-opt-out: keep an agent's messages away from the summary model

- **Added:** 2026-12-25
- **Commit:** `custom: let an agent opt out of the cloud status summary`
- **Why:** The [status summary](#agent-status-summary-what-each-agent-was-asked-and-where-it-stands-under-the-composer)
  sends recent messages to Haiku. The Assistant Manager reads the user's screen and pages, and
  runs on a local model so that this stays on the machine.
- **What:** An agent with the label `paseo.status-summary: off` gets no summary, so no automatic
  rename from it either.
- **Core files touched:** `packages/server/src/server/agent-status-summary.ts` and its test, marked
  `CUSTOM(status-summary-opt-out)`.
- **Re-apply:** In `generate`, return early for that label next to the `agent.internal` check.
- **Verify:** `(cd packages/server && npx vitest run src/server/agent-status-summary.test.ts --bail=1)`.
  Needs a daemon restart.

## reads-start-no-process: reading an idle agent leaves no provider process running

- **Added:** 2026-12-27
- **Commit:** `custom: reading an idle agent leaves no provider process running`
- **Why:** After each daemon start the Power Workboard lists the subagents and reads the timeline
  of every unarchived agent, and the app lists those of its visible rows. Each read loaded the
  agent as interactive, so 75 idle Codex agents each kept a `codex app-server` and its MCP servers
  running: 450 processes and 18 GB.
- **What:** Listing provider subagents, reading a provider subagent's timeline and reading an
  agent's timeline request a history load, and a history load stays one even when the working
  directory exists (upstream turned it back into an interactive one). Codex opens a temporary
  app-server, reads the thread with its subagents and closes it. The agent becomes interactive on
  the first prompt or setting change, as upstream does, and also when a client lists its commands,
  which the app does only for the active chat panel.
- **Core files touched:** `packages/server/src/server/agent/agent-manager.ts`
  (`resolveResumePurpose`, `prepareForInteraction`), `packages/server/src/server/session.ts`
  (`handleListCommandsRequest` and both provider subagent handlers). Tests in
  `agent-loading.test.ts` (one upstream test changed its expected purposes) and `session.test.ts`.
- **Re-apply:** Make `resolveResumePurpose` return the requested purpose for an unarchived record,
  without the working directory check. Pass `purpose: "history"` in the provider subagent handlers.
  Call `prepareForInteraction` in `handleListCommandsRequest` before listing. Grep
  `CUSTOM(reads-start-no-process)`.
- **Verify:** `(cd packages/server && npx vitest run src/server/agent/agent-loading.test.ts --bail=1)`.
  Needs a daemon restart: a few minutes after it, `pgrep -xc codex` counts only the chats you opened.

## claude-single-launch: requests that arrive together share one Claude process

- **Added:** 2026-12-27
- **Commit:** `custom: stop leaking Claude processes and retaining exited Codex agents`
- **Why:** `ensureQuery` waits for the launch options before it stores the new query. When the app
  and the Skills panel listed commands at the same moment, each call started a `claude` with its
  MCP servers, and the handle to the first was overwritten. That process kept running until the
  daemon stopped: 9 processes for 4 idle agents.
- **What:** A caller that finds a launch in progress waits for it and uses its query. If the launch
  fails, the caller tries its own.
- **Core files touched:** `packages/server/src/server/agent/providers/claude/agent.ts`
  (`ensureQuery`, new `launchQuery`), test in `agent.test.ts`.
- **Re-apply:** Keep the reuse check in `ensureQuery`, loop on `this.queryLaunch` before starting,
  and move the rest of the body to `launchQuery`. Grep `CUSTOM(claude-single-launch)`.
- **Verify:** `(cd packages/server && npx vitest run src/server/agent/providers/claude/agent.test.ts -t "share one Claude process" --bail=1)`.

## codex-exited-collectable: idle cleanup releases an agent whose Codex process exited

- **Added:** 2026-12-27
- **Commit:** `custom: stop leaking Claude processes and retaining exited Codex agents`
- **Why:** After a `codex app-server` exits on its own, the cleanup's safety check asked the dead
  process about its terminals and failed every minute ("Codex app-server client is closed"). The
  agent was never released, and neither was its parent, whose process and MCP servers were alive.
- **What:** `canStopRuntime` answers true when the app-server is gone and no reconnection is running.
  Active turns and pending permissions still protect the agent. The next prompt resumes it.
- **Core files touched:** `packages/server/src/server/agent/providers/codex-app-server-agent.ts`
  (`canStopRuntime`) and its test.
- **Re-apply:** Return `!this.connectionPromise` for the `disconnected` state after the pending work
  checks. Grep `CUSTOM(codex-exited-collectable)`.
- **Verify:** `(cd packages/server && npx vitest run src/server/agent/providers/codex-app-server-agent.test.ts -t "runtime safety" --bail=1)`.
