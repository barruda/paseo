# Assistant Manager

A voice assistant for this Linux desktop. It is a normal Paseo chat that can only use the `am_*`
tools of this plugin. The voice key and its popup live in
`~/projetos/gnome-custom/projects-assistant-voice` (`pa-voice --target assistant-manager`).

## Talk to it

- Press the deck's wide key, speak, press again to send. Press while it works to stop it.
- Use the **Assistant Manager** sidebar row, or click the popup's reply, to open the conversation.
- `echo "abaixa o volume" | bin/ask-assistant-manager`
- **From the phone:** the Android app **Meu Assistente** (`~/projetos/poe-widget`, folder
  `assistente/`) talks to the daemon over the LAN. Paseo's dictation does the speech, then the app
  sends the same `ask` RPC with `source: "phone"`. Permission questions of
  a message from the phone appear on the phone.

A message sent more than 30 minutes after the last one starts a new conversation.

Simple window commands ("joga pra esquerda") never get here: the voice key runs them by rules, see
`window_rules.py` in the same folder as `pa-voice`.

## Models

`server/models.ts` holds the order: the local Qwen while Strata is on and nobody else is using it,
then DeepSeek Free, Opus 5.6 and Sol 6.2 (through OpenCode, `opencode auth login`). A model that
fails, or stays silent for 30 s, rests for 5 minutes (30 after a usage limit) and the next one gets
the message, unless a tool already ran. When all are out, the message waits for the local one.
Each model has its own chat; a change of model carries only the last exchange. The popup names the
model before you speak, from `models.json`, and the answer names it when it was another.

With any model but Qwen, what you say and what the tools return leaves the machine.

## Tools

| Tool                                                                                              | Does                                                                                                                                                                              | Asks first                                                                               |
| ------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `am_open_app`, `am_volume`, `am_media`                                                            | Open or focus an app, sound, player                                                                                                                                               | no                                                                                       |
| `am_find_files`                                                                                   | Find files by name under home                                                                                                                                                     | no                                                                                       |
| `am_open_file`                                                                                    | Open a file with its app                                                                                                                                                          | programs, scripts, pages, hidden files                                                   |
| `am_system_status`                                                                                | Memory, load, disk, GPU                                                                                                                                                           | no                                                                                       |
| `am_look_at_screen`                                                                               | Answer a question about the screen, on the local model                                                                                                                            | no                                                                                       |
| `am_look_at_phone`                                                                                | Answer a question about the phone's screen, sent with the message by the Android app; on the local model                                                                          | no                                                                                       |
| `am_phone_read`, `am_phone_do`                                                                    | Read the app open on the phone; open apps, tap, type, scroll                                                                                                                      | first use of each app but Brave (opening is free), risky buttons, Enter outside a search |
| `am_ask_project_manager`, `am_project_manager_reply`                                              | Ask the Project Manager or hand it work, and bring its answer back                                                                                                                | work always; a question only after another tool ran in the same message                  |
| `am_alarm`, `am_alarm_off`                                                                        | Alarms that ring in the phone app, weekly ones too: create, list, change, turn off, delete; timers in the Clock app. `am_alarm_off` turns off one of the Clock app, by its screen | no                                                                                       |
| `am_tasks`, `am_task_add`, `am_task_change`, `am_note_save`, `am_notes`                           | Bruno's to-do list and notes, in the "Agent Brain" page of his Notion                                                                                                             | no                                                                                       |
| `am_windows`                                                                                      | List the open windows                                                                                                                                                             | no                                                                                       |
| `am_app_read`, `am_app_look`                                                                      | Read a window's buttons and fields, or find a point in its picture                                                                                                                | first use of each app                                                                    |
| `am_app_do` (several steps at once), `am_app_click`, `am_app_type`, `am_app_key`, `am_app_scroll` | Act on that window                                                                                                                                                                | risky buttons, points found by sight, keys that send, save or close                      |
| `am_window_arrange`, `am_window_undo`                                                             | Move, tile, maximize or focus windows; put them back                                                                                                                              | no                                                                                       |
| `am_browser_*`                                                                                    | Open, search, read, click and type in Brave Personal, in a tab of its own                                                                                                         | risky clicks, sending text                                                               |

## Safety

The limits are in code, so neither the model nor a page it reads can lift them.

- **Only our tools.** `server/chat.ts` writes an OpenCode agent that denies `*` and allows
  `paseo_am_*`. That removes OpenCode's shell and file tools and also Paseo's own
  (`create_terminal`, `create_agent`), which would be a way around it.
- **Opus runs in Claude Code**, which has no such file. It starts with no tools and no user settings,
  only our tools are pre-approved, and the plugin denies every permission it asks for.
- **One chat at work.** A chat that was given up on may still be running; its tools are refused.
- **Consent.** `server/guard.ts` shows a desktop notification with Permitir and Negar. Closing it,
  60 s without an answer, or any failure means no (`server/consent.py`, which talks to GNOME
  directly because `notify-send` 0.8.6 shows no buttons here). Its text is built by the code from the parsed
  page, never from what the model says it is about to do.
- **Clicks are allowed by list.** Links, fields and a few navigation buttons are free unless their
  name looks risky. Every other button asks.
- **Addresses.** Gmail, Google account pages and services on this machine or the LAN are refused,
  also after a redirect. The Asset Manager (`127.0.0.1:5178`) is the exception. The Paseo web UI on
  6767 has to stay blocked: it can create terminals.
- **Stop.** Aborts the running tool and refuses new ones until the next message.
- **Log.** `~/.paseo/plugin-data/assistant-manager/actions.jsonl`: tool, target, consent, result.
  No text typed into pages and no page content.
- **Stays local.** The chat carries the label `paseo.status-summary: off`, so the daemon does not
  send it to the cloud model that writes status lines. Dictation follows Paseo's own setting.

- **Mouse and keyboard.** `server/gui-policy.ts` and the GNOME extension
  `~/projetos/gnome-custom/assistant-input` both hold the limits; its README lists the extension's.
  Terminals, editors, browsers, Paseo, settings and password apps are refused; keep both
  `BLOCKED_APPS` lists equal. Every question and every input step goes through one queue
  (`GuiGate`), so no click can land on Permitir while a question is on screen. A new conversation or
  a stop forgets which apps were allowed.

- **Phone.** Over adb, only for a message that came from its app, and only while it is unlocked and
  the Depuração por Wi-Fi reaches it. `server/phone-policy.ts` refuses banks, payment, passwords,
  mail, settings, system dialogs and terminals; a browser is used by the address it shows, so mail
  and banks stay out there too. Its page is read through the inspection channel adb gives
  (`server/tools/phone-page.ts`), only the tab on screen. The screen is read before each
  tap, and again after a question. The app is a client, so what it must do (ask, hide its panel, copy the text to paste,
  list the apps) rides on the answer it is polling: `server/phone-link.ts`.

- **Pictures.** Those he takes with the app's camera button stay in memory for 30 minutes. Sent to the
  Project Manager, they are written to the Workboard's image folder, so its tasks show them.
- **Alarms.** They ring in the Meu Assistente app on the phone, not in the Clock app, because the
  Samsung Clock lets no other app list, change or delete its alarms. A task with an hour rings
  (`Alarms.java` in poe-widget) when it was added or listed from the phone; from the computer it
  waits for the next listing there. A listing of tasks replaces only the alarms of tasks, never
  Bruno's own.
- **Notion.** It goes through the connection Claude Code already has here (`server/notion.ts`): a small
  Claude model repeats a call the code wrote, and the code checks it was sent as written. So the
  text of notes and tasks passes through Claude, and each call takes 4 to 7 s. Only the two lists of
  "Agent Brain" can be written, and nothing can be deleted.

## Limits

- Apps that expose no accessibility tree (Discord and other Electron apps) only work by sight, which
  is slower and asks at every click.
- Strata reads pictures on the CPU on this GPU, so looking at the screen takes seconds.

- Dictating through a Bluetooth speaker's own microphone puts it in call mode, with a volume of its
  own, until about 2 s after the recording. `am_volume` waits for that to end, or the change is lost.

## Check

```bash
npx tsc --noEmit -p custom/plugins/assistant-manager/tsconfig.json         # server
npx tsc --noEmit -p custom/plugins/assistant-manager/tsconfig.client.json  # client
npx vitest run custom/plugins/assistant-manager --bail=1
```

The two configs are separate because React Native's types replace Node's `AbortSignal`.
