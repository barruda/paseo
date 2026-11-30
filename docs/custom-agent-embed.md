# Embed mode (custom)

Two URLs render with no app chrome (no sidebar, header, desks or tabs), for an iframe on another
local page:

- `http://127.0.0.1:6767/h/<serverId>/agent/<agentId>?embed=1` shows one agent's conversation
  (timeline, composer, Stop, permission requests, attachments). The Assets Board's
  Power-workspace agent panel is the consumer.
- `http://127.0.0.1:6767/h/<serverId>/plugin/<pluginId>/surface/<screenId>?embed=1&k=v...` shows
  one plugin screen (the game pipeline hub embeds the Workboard:
  `.../plugin/power-workboard/surface/power-workboard?embed=1&scope=dreammmo&tab=board`).

The per-commit details (files, re-apply, verify) are in `custom/CHANGES.md`, entries
`agent-embed` and `plugin-embed`.

## Turning it on

The daemon serves the web app only with the web UI on. In `$PASEO_HOME/config.json`:

```json
"features": {
  "webUi": { "enabled": true, "embedAllowedOrigins": ["http://127.0.0.1:5178"] }
}
```

Both are read at startup, so restart the daemon after changing them. Entries must be exact
origins (`http(s)://host[:port]`, no path, no `*`); invalid ones are dropped with a warning in
`daemon.log`. The embedding page must use the same spelling: `localhost:5178` is a different
origin from `127.0.0.1:5178` and is refused.

## Security

| Threat                                     | Barrier                                                                                                                                                                                                                                             |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Another site frames the app (clickjacking) | Every web UI response sends `Content-Security-Policy: frame-ancestors 'self' <embedAllowedOrigins>`, plus `X-Frame-Options: SAMEORIGIN` when the list is empty.                                                                                     |
| Another site opens the WebSocket           | The existing upgrade check: Origin must be the daemon's own or in `daemon.cors.allowedOrigins`.                                                                                                                                                     |
| Another site reads an embed credential     | `POST /api/embed/credential` answers only loopback sockets whose `Origin` is the daemon's own, with `Sec-Fetch-Site: same-origin`, `Sec-Fetch-Dest: empty` and `X-Paseo-Embed: 1`. A CORS-allowed origin such as `https://app.paseo.sh` is refused. |
| DNS rebinding                              | The existing Host allowlist.                                                                                                                                                                                                                        |

The endpoint returns a random ticket valid for 60 s and one use, kept in daemon memory. The
embedded app fetches a new one on every connect and reconnect and sends it in the hello as
`auth: { kind: "localCredential", token }`, which the protocol already accepts as any string, so
there is no protocol change. The daemon admits it like the local credential.

What it does not protect:

- **Without a daemon password the ticket adds nothing.** Every WebSocket that passes the Origin
  check is admitted as owner, as before. The barriers are the Origin check and `frame-ancestors`.
- An allowed embedding origin is trusted: code on it can clickjack the embedded conversation.
- Local processes of the same user (they can read `$PASEO_HOME/local-credential`), browser
  extensions, and XSS inside the Paseo app.
- With a password, HTTP requests the app makes with the bearer header are not covered by the
  ticket. The conversation did not need any in testing.

## Behavior inside the embed

- `navigateToAgent` opens `paseo://h/<serverId>/agent/<agentId>`, which the desktop app handles.
  `navigateToWorkspace` and opening files show an "open in the Paseo app" toast instead.
- Enter sends, although a 360–600 px page is a compact layout where Enter would insert a newline.
- The embed screen registers the agent with the session's viewed-timeline sync itself. Without
  that, the panel waits forever on its loading spinner, because only the workspace screen and the
  sheet pane trigger the first timeline fetch.
- An unknown serverId waits for the initial connection hint instead of redirecting to the welcome
  screen. The page's localStorage (`@paseo:daemon-registry`) belongs to the daemon's origin and is
  shared with any other tab of the daemon web UI.

## Plugin screens

`/surface/<screenId>` is the canonical screen route (`buildPluginSurfaceRoute`); the legacy
`/sidebar/<id>` form is not an embed URL. Inside the app a screen's params ride in the query as
`param.<key>`, because Expo Router merges the route segments into the same search params. The embed
URL is meant to be written by hand, so it uses plain keys: every query param except `embed` is a
screen param, and the plugin also gets `embed: "1"`.

- The params are read from the URL once, like the embed flag itself. When the screen opens itself
  again (`openScreen` with the same plugin and screen id) the embed does `router.replace` to the
  in-app form, and from then on the `param.*` params win. The replaced URL has no `embed=1`; the
  page stays an embed because the flag is not re-read. Reloading that URL would leave embed mode,
  so the host page should keep its own iframe `src`.
- Opening an agent follows the agent rules above; any other screen, settings, workspace or panel
  shows the "open in the Paseo app" toast.
- The host bootstrap and the credential ticket are shared with the agent embed: both key on
  `isEmbedMode()` only. The plugin catalog loads after the connection, so the page shows
  "Connecting" until the screen resolves, then "unavailable" if the plugin or screen is not
  installed on that host.
