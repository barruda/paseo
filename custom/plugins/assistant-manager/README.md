# Assistant Manager

A voice assistant for this Linux desktop. It is a normal Paseo chat on the local model
(`opencode/local/qwen4-35b-a3b-ud-iq3_xxs`, served by Strata on port 8091) that can only use the
`am_*` tools of this plugin. The voice key and its popup live in
`~/projetos/gnome-custom/projects-assistant-voice` (`pa-voice --target assistant-manager`).

## Talk to it

- Press the deck's wide key, speak, press again to send. Press while it works to stop it.
- Use the **Assistant Manager** sidebar row, or click the popup's reply, to open the conversation.
- `echo "abaixa o volume" | bin/ask-assistant-manager`

A message sent more than 30 minutes after the last one starts a new conversation.

## Tools

| Tool                                   | Does                                                                      | Asks first                             |
| -------------------------------------- | ------------------------------------------------------------------------- | -------------------------------------- |
| `am_open_app`, `am_volume`, `am_media` | Open or focus an app, sound, player                                       | no                                     |
| `am_find_files`                        | Find files by name under home                                             | no                                     |
| `am_open_file`                         | Open a file with its app                                                  | programs, scripts, pages, hidden files |
| `am_system_status`                     | Memory, load, disk, GPU                                                   | no                                     |
| `am_look_at_screen`                    | Answer a question about the screen, on the local model                    | no                                     |
| `am_ask_project_manager`               | Hand work to the Project Manager                                          | always                                 |
| `am_browser_*`                         | Open, search, read, click and type in Brave Personal, in a tab of its own | risky clicks, sending text             |

## Safety

The limits are in code, so neither the model nor a page it reads can lift them.

- **Only our tools.** `server/chat.ts` writes an OpenCode agent that denies `*` and allows
  `paseo_am_*`. That removes OpenCode's shell and file tools and also Paseo's own
  (`create_terminal`, `create_agent`), which would be a way around it.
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

There is no mouse or keyboard control outside Brave. A tool that clicks on the desktop could press
Permitir on its own request, so that needs a consent it cannot reach first.

## Limits

- Strata answers one request at a time. While a coding agent uses the local model, the assistant
  waits in the same queue.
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
