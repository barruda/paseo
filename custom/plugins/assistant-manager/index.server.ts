import { readFile } from "node:fs/promises";
import path from "node:path";
import type { PluginHandlerContext, PluginServerContext } from "@getpaseo/plugin/server";
import { Chat, CHAT_LABEL } from "./server/chat";
import { exec } from "./server/exec";
import { GuiGate } from "./server/gui-policy";
import { notificationConfirm } from "./server/guard";
import { Inbox, type InboxDeps } from "./server/inbox";
import { dataDirectory, paseoHome } from "./server/paths";
import { actionLog, StopSwitch, type ToolDeps } from "./server/tooling";
import { createMcpClient } from "./server/mcp-client";
import { assistantTools } from "./server/tools";
import { braveMcpCommand } from "./server/tools/browser";
import { Models } from "./server/models";
import { askGetRpc, askRpc, chatOpenRpc, stopRpc } from "./shared/contract";

const TURN_TIMEOUT_MS = 10 * 60_000;

export default function contribute(server: PluginServerContext) {
  const directory = dataDirectory();
  const stop = new StopSwitch();
  const models = new Models(path.join(directory, "models.json"));
  void models.publish();
  /** The chat allowed to use tools, and how many it used on the current message. */
  let working: string | null = null;
  let toolsUsed = 0;
  /** Every question and every mouse or keyboard step goes through it, one at a time. */
  const gate = new GuiGate();
  const deps: ToolDeps = {
    exec,
    confirm: gate.confirm(notificationConfirm(exec)),
    stop,
    admit(agentId) {
      if (agentId !== working)
        throw new Error("Outro modelo assumiu este pedido. Encerre o turno.");
      toolsUsed += 1;
    },
    log: actionLog(path.join(directory, "actions.jsonl")),
  };
  const browser = createMcpClient(() => braveMcpCommand());
  const tools = assistantTools(deps, browser, gate);
  const chat = new Chat(
    directory,
    tools.map(({ name }) => name),
    () => gate.forget(),
  );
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
    candidates: (first) => models.candidates(first),
    async prepare(model, text) {
      await loadServerId();
      const next = await chat.prepare(paseo, model, text);
      working = next.agentId;
      toolsUsed = 0;
      return next;
    },
    async run(agentId, text) {
      try {
        const agent = paseo.agents.ref(agentId);
        let result = await agent.run(text, { timeoutMs: TURN_TIMEOUT_MS });
        // The permission is denied below and the turn goes on; a few, then give up.
        for (let denied = 0; result.status === "permission" && denied < 5; denied++)
          result = await agent.waitForFinish(TURN_TIMEOUT_MS);
        return result;
      } finally {
        models.turnEnded();
      }
    },
    toolsUsed: () => toolsUsed,
    answered: (model, text, reply) => chat.answered(model, text, reply),
    async failed(model, reason) {
      console.error(`[assistant-manager] ${model.label} failed: ${reason.slice(0, 300)}`);
      working = null;
      models.failed(model, reason);
      await chat.drop(paseo, model);
    },
    link,
  });

  server.before("agent.session_open", ({ request }) => {
    if (request.labels[CHAT_LABEL] !== "true" || request.purpose === "history") return;
    return { ...request, tools: [...request.tools, ...tools] };
  });
  // A message typed in a chat itself also lifts a stop and puts that chat to work.
  server.on("agent.turn_started", ({ agent }) => {
    void chat.owns(agent.id).then((owned) => {
      if (!owned) return undefined;
      working = agent.id;
      stop.arm();
      return undefined;
    });
  });
  // Our tools never ask; whatever does is a tool this chat must not have (see claudeOptions).
  server.on("agent.permission_requested", async ({ agent, request }, { paseo }) => {
    if (!(await chat.owns(agent.id))) return;
    await paseo.agents.ref(agent.id).respondToPermission({
      requestId: request.id,
      response: { behavior: "deny", message: "Use só as ferramentas am_*." },
    });
  });
  server.handle(askRpc, ({ text, waitMs, model }, context) => {
    stop.arm();
    return inbox.ask(inboxDeps(context), text, waitMs, model);
  });
  server.handle(askGetRpc, ({ id, waitMs }) => inbox.get(id, waitMs));
  server.handle(chatOpenRpc, async ({ fresh }, { paseo }) => {
    await loadServerId();
    const agentId = await chat.open(paseo, fresh);
    return { agentId, link: link(agentId) };
  });
  server.handle(stopRpc, async () => {
    stop.stop();
    gate.forget();
    inbox.stop();
    return { agentId: await chat.current() };
  });
  return () => {
    stop.stop();
    browser.close();
  };
}
