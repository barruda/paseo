import { readFile } from "node:fs/promises";
import path from "node:path";
import type { PluginHandlerContext, PluginServerContext } from "@getpaseo/plugin/server";
import { Chat, CHAT_LABEL, toolsVersion } from "./server/chat";
import { adbOver } from "./server/adb";
import { exec } from "./server/exec";
import { homeHeld } from "./server/home-button";
import { GuiGate } from "./server/gui-policy";
import { notificationConfirm } from "./server/guard";
import { Inbox, PHONE_MESSAGE_MAX, runTurn, type InboxDeps } from "./server/inbox";
import { dataDirectory, paseoHome } from "./server/paths";
import { createNotion } from "./server/notion";
import { PhoneLink } from "./server/phone-link";
import { appLabel, PhoneScreen, phoneText } from "./server/phone-screen";
import { actionLog, StopSwitch, type ToolDeps } from "./server/tooling";
import { createMcpClient } from "./server/mcp-client";
import { assistantTools } from "./server/tools";
import { braveMcpCommand } from "./server/tools/browser";
import { nowLine } from "./server/when";
import { Models } from "./server/models";
import {
  askGetRpc,
  askRpc,
  chatOpenRpc,
  homeHeldRpc,
  phoneReplyRpc,
  stopRpc,
  type AskAnswer,
} from "./shared/contract";

const TURN_TIMEOUT_MS = 10 * 60_000;

const HOME_ADB_TIMEOUT_MS = 3_000;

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
  const link = new PhoneLink();
  const askOnDesktop = notificationConfirm(exec);
  const deps: ToolDeps = {
    exec,
    // The question goes to where Bruno is: the phone he spoke into, or the desktop.
    confirm: gate.confirm((action, signal) =>
      link.active ? link.confirm(action, signal) : askOnDesktop(action, signal),
    ),
    stop,
    admit(agentId) {
      if (agentId !== working)
        throw new Error("Outro modelo assumiu este pedido. Encerre o turno.");
      toolsUsed += 1;
    },
    firstTool: () => toolsUsed === 1,
    log: actionLog(path.join(directory, "actions.jsonl")),
  };
  const browser = createMcpClient(() => braveMcpCommand());
  const notion = createNotion(exec);
  const phone = new PhoneScreen();
  const tools = assistantTools(deps, browser, gate, phone, link, notion);
  const chat = new Chat(
    directory,
    tools.map(({ name }) => name),
    toolsVersion(tools),
    () => gate.forget(),
  );
  const inbox = new Inbox();

  let serverId: string | null = null;
  const chatLink = (agentId: string) =>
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
        return await runTurn(async (message) => {
          let result = await agent.run(message, { timeoutMs: TURN_TIMEOUT_MS });
          // The permission is denied below and the turn goes on; a few, then give up.
          for (let denied = 0; result.status === "permission" && denied < 5; denied++)
            result = await agent.waitForFinish(TURN_TIMEOUT_MS);
          return result;
        }, text);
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
    link: chatLink,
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
  /** The message whose answer the phone waits for. */
  let phoneAsk: string | null = null;
  /** Waits for the answer or for something the phone has to do first. */
  const answerOrDemand = async (id: string, waitMs: number): Promise<AskAnswer> => {
    if (!link.active) return inbox.get(id, waitMs);
    await Promise.race([inbox.get(id, waitMs), link.arrived(waitMs)]);
    const answer = await inbox.get(id, 0);
    if (answer.status === "pending") return { ...answer, demand: link.current() };
    // Answered: a message typed in the chat after this one has nobody at the phone.
    if (id === phoneAsk) link.open(false);
    return answer;
  };
  server.handle(askRpc, async (request, context) => {
    const { text, waitMs, model, source, screen, app, photos } = request;
    const fromPhone = source === "phone";
    const control = fromPhone && request.control;
    stop.arm();
    link.open(control);
    link.address = request.address ?? null;
    // Every ask replaces the picture: a message from anywhere else clears the old one.
    phone.set(screen ? { ...screen, app: app && appLabel(app.label) } : null, photos);
    const { id } = await inbox.ask(
      inboxDeps(context),
      `${nowLine(new Date())}\n${fromPhone ? phoneText(text, { screen: screen !== undefined, app, control, photos: photos.length }) : text}`,
      0,
      model,
      fromPhone ? PHONE_MESSAGE_MAX : undefined,
    );
    phoneAsk = control ? id : null;
    return answerOrDemand(id, waitMs);
  });
  server.handle(askGetRpc, ({ id, waitMs }) => answerOrDemand(id, waitMs));
  server.handle(phoneReplyRpc, (reply) => {
    link.reply(reply);
    return {};
  });
  const homeAdb = adbOver(exec, HOME_ADB_TIMEOUT_MS);
  server.handle(homeHeldRpc, async ({ address, waitMs }) => ({
    held: await homeHeld(homeAdb, { address: address ?? null, waitMs }),
  }));
  server.handle(chatOpenRpc, async ({ fresh }, { paseo }) => {
    await loadServerId();
    const agentId = await chat.open(paseo, fresh);
    return { agentId, link: chatLink(agentId) };
  });
  server.handle(stopRpc, async () => {
    stop.stop();
    gate.forget();
    inbox.stop();
    phone.set(null);
    link.open(false);
    return { agentId: await chat.current() };
  });
  return () => {
    stop.stop();
    browser.close();
  };
}
