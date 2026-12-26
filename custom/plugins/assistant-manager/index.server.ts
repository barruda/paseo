import { readFile } from "node:fs/promises";
import path from "node:path";
import type { PluginHandlerContext, PluginServerContext } from "@getpaseo/plugin/server";
import { Chat, CHAT_LABEL } from "./server/chat";
import { exec } from "./server/exec";
import { notificationConfirm } from "./server/guard";
import { Inbox, type InboxDeps } from "./server/inbox";
import { dataDirectory, paseoHome } from "./server/paths";
import { actionLog, StopSwitch, type ToolDeps } from "./server/tooling";
import { createMcpClient } from "./server/mcp-client";
import { assistantTools } from "./server/tools";
import { braveMcpCommand } from "./server/tools/browser";
import { askGetRpc, askRpc, chatOpenRpc, stopRpc } from "./shared/contract";

const TURN_TIMEOUT_MS = 10 * 60_000;

export default function contribute(server: PluginServerContext) {
  const directory = dataDirectory();
  const stop = new StopSwitch();
  const deps: ToolDeps = {
    exec,
    confirm: notificationConfirm(exec),
    stop,
    log: actionLog(path.join(directory, "actions.jsonl")),
  };
  const browser = createMcpClient(() => braveMcpCommand());
  const tools = assistantTools(deps, browser);
  const chat = new Chat(directory);
  const inbox = new Inbox();

  let serverId: string | null = null;
  const link = (agentId: string) =>
    serverId
      ? `paseo://h/${encodeURIComponent(serverId)}/agent/${encodeURIComponent(agentId)}`
      : null;
  const loadServerId = async () => {
    serverId ??=
      (await readFile(path.join(paseoHome(), "server-id"), "utf8").catch(() => "")).trim() || null;
  };
  const inboxDeps = ({ paseo }: PluginHandlerContext): InboxDeps => ({
    async openChat() {
      await loadServerId();
      return chat.open(paseo, { message: true });
    },
    run: (agentId, text) => paseo.agents.ref(agentId).run(text, { timeoutMs: TURN_TIMEOUT_MS }),
    link,
  });

  server.before("agent.session_open", ({ request }) => {
    if (request.labels[CHAT_LABEL] !== "true" || request.purpose === "history") return;
    return { ...request, tools: [...request.tools, ...tools] };
  });
  // A message typed in the chat itself also lifts a stop.
  server.on("agent.turn_started", ({ agent }) => {
    void chat.current().then((current) => {
      if (current === agent.id) stop.arm();
      return undefined;
    });
  });
  server.handle(askRpc, ({ text, waitMs }, context) => {
    stop.arm();
    return inbox.ask(inboxDeps(context), text, waitMs);
  });
  server.handle(askGetRpc, ({ id, waitMs }) => inbox.get(id, waitMs));
  server.handle(chatOpenRpc, async ({ fresh }, { paseo }) => {
    await loadServerId();
    const agentId = await chat.open(paseo, { fresh });
    return { agentId, link: link(agentId) };
  });
  server.handle(stopRpc, async () => {
    stop.stop();
    inbox.stop();
    return { agentId: await chat.current() };
  });
  return () => {
    stop.stop();
    browser.close();
  };
}
