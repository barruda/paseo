// CUSTOM(projects-assistant): the Project Manager chat. A real Paseo agent, started in an empty
// folder and labeled `pwb/assistant-chat`, that manages the board through the tools below. The
// tools are attached in `agent.session_open` (see index.server.ts) on every create and resume.
import os from "node:os";
import path from "node:path";
import { z } from "zod";
import {
  GROUP_COLORS,
  defaultGroup,
  orderedGroups,
  packageGateSchema,
  testTierSchema,
  type Board,
  type Card,
  type Group,
} from "../../shared/model";
import {
  ASSISTANT_ACTIONS,
  ASSISTANT_DEFAULT_ACTIONS,
  assistantSettingsSchema,
  projectPolicySchema,
  type AssistantActionInput,
  type ProjectPolicy,
  type HistoryEvent,
  type TaskProgress, // CUSTOM(task-checkpoints)
} from "../../shared/assistant";
import type { HistoryQuery } from "./history";
import { buildOverview, readConversation } from "./views";
import {
  DEFAULT_DIFF_BYTES,
  MAX_DIFF_BYTES,
  describeGitState,
  taskDiff,
  taskGitState,
} from "./task-git";
import type { Workboard } from "../workboard";
// CUSTOM(scoped-pm)
import {
  scopeOfLabels,
  scopeViewOf,
  taskLabel,
  type ScopeMap,
  type ScopeView,
} from "./scopes";
// CUSTOM(assistant-quick)
import { ACK_MESSAGE_MAX, normalizeAckStatus } from "../../shared/quick";
import type { QuickInbox } from "./quick";
// CUSTOM(assistant-reports)
import {
  REPORT_SUMMARY_MAX,
  reportEntryInputSchema,
} from "../../shared/assistant-reports";
import type { Data, Orchestration } from "../../shared/model";
import { resolveTaskReference } from "../../shared/task-reference"; // CUSTOM(task-numbers)
import { effectiveTestTier } from "../../shared/packages"; // CUSTOM(packages)
import { orchestratorPart, type ReportStore } from "./reports";
// CUSTOM(assistant-reply-protocol)
import {
  DONE_VERBS,
  NEXT_VALUES,
  REPLY_FENCE,
  REPLY_KEYS,
  REPLY_PROTOCOL_VERSION,
  YOURS_NONE,
  YOURS_RESTART_DAEMONS,
} from "../../shared/reply-protocol";
// CUSTOM(factory): autonomy presets and PM transitions (ticket 12)
import {
  autonomyRulesText,
  storedUserOnlyReasonSchema,
} from "../../shared/autonomy";
import { PIPELINE_CHOICE_RULE } from "../../shared/factory/engine";
// CUSTOM(pm-board)
import {
  buildPmOverview,
  pmCardActionSchema,
  pmCardKindSchema,
  pmCardOptionSchema,
  pmCardStatusSchema,
  pmCardsOfScope, // CUSTOM(scoped-pm)
} from "../../shared/pm-board";

export const CHAT_LABEL = "pwb/assistant-chat";

// CUSTOM(agent-profiles): the role text is the seed of the Project Manager profile's system-prompt.md;
// from then on that file is the source of truth and the chat's first message is only CHAT_INSTRUCTIONS.
const BOARD_TOOL_NAMES = [
  "board_overview",
  "board_list_tasks",
  "board_get_task",
  "board_task_diff",
  "board_create_task",
  "board_update_task",
  "board_move_task",
  "board_task_action",
  "board_run_orchestrator",
  "board_set_project_policy",
  "board_set_default_action",
  "board_history",
  "board_read_agent",
  "board_ack",
  "board_report",
  "board_reload_plugin",
  "pm_card_create",
  "pm_card_update",
  "pm_card_decide",
  "pm_card_archive",
  "board_package_create",
  "board_package_update",
  "board_package_assign",
  "board_package_remove",
  "board_package_close",
  "board_package_propose_close",
  "board_run_package_gate",
  "board_package_history",
  "board_set_test_tier",
  "board_pipeline_advance",
  "board_pipeline_ask",
];
const BOARD_TOOLS = BOARD_TOOL_NAMES.join(", ");
// CUSTOM(scoped-pm): a scoped Project Manager has no global settings, no plugin reload and no
// quick messages, so those tools are neither given nor named.
export const SCOPED_EXCLUDED_TOOLS: ReadonlySet<string> = new Set([
  "board_set_default_action",
  "board_reload_plugin",
  "board_ack",
]);
const SCOPED_TOOL_NAMES = BOARD_TOOL_NAMES.filter(
  (name) => !SCOPED_EXCLUDED_TOOLS.has(name),
);
const SCOPED_BOARD_TOOLS = SCOPED_TOOL_NAMES.join(", ");

// CUSTOM(task-numbers): the same reference is accepted everywhere a tool takes a task.
const TASK_ID_HINT = "Task UUID, or its short number as 42 or #42";
/** CUSTOM(no-orchestrator-warning): a Ready to start task no enabled orchestrator takes. */
export const NO_ORCHESTRATOR =
  "no orchestrator takes it: no enabled orchestrator covers its project (or the one chosen for it is off); it waits until one is set up in the Orchestrators tab";

// CUSTOM(assistant-reply-protocol): the block every reply ends with. The doc path is the main
// checkout's, since the Project Manager runs in an empty folder; the words come from the parser.
export const REPLY_PROTOCOL_DOC =
  "/home/bruno/projetos/paseo/custom/plugins/power-workboard/docs/assistant-reply-protocol.md";
/**
 * CUSTOM(pm-chat-sync): keeps the PM board in step with the chat. A reply block that cites a card
 * as `[pm:<id>]` turns green in the chat once the card is decided, so every decision has to land
 * on the card: the user's taps already do; a typed answer and the PM's own call in the chat need
 * pm_card_decide in the same turn. tests/reply-protocol.test.ts checks the prompts carry it.
 */
export const PM_CHAT_SYNC_RULE =
  'Keep your PM board in step with the chat: the chat draws a decided card\'s reply green. A message "Resposta a \"<question>\" no card <id>: ..." comes from a tap on the card or on the chat\'s option button, and the board already recorded it with decidedBy user: do not decide that card again. When the user answers an open proposal by typing in the chat, call pm_card_decide on its card in the same turn with decidedBy "user", their answer in their words, and answerOptionId when it names one of the options. When you settle in the chat a question you had left open on a card, call pm_card_decide with decidedBy "pm" in the same turn. In a block whose question is a card, write the `opção` lines with the card\'s option ids, so a tap in the chat decides the card.';

/**
 * CUSTOM(pm-restart-button): the `seu` that draws the chat's "Reiniciar paseo daemons" button. In
 * the seed and in CHAT_RULES, since the live system prompt is only seeded once.
 */
export const RESTART_DAEMONS_RULE = `When the user must restart the Paseo daemons, write \`seu: ${YOURS_RESTART_DAEMONS}\`: the chat shows a button that runs the restart.`;

/**
 * CUSTOM(pm-language): the language of everything the user sees. A chat opened by the automatic
 * first message (in English) once answered in Portuguese; the Portuguese pwb keys, examples and
 * board labels are possible cues, the history does not show which one weighed. In the seed,
 * CHAT_RULES (every new chat) and the wake, since the live system prompt is only seeded once. Both
 * paths get the same rule; CUSTOM(scoped-pm): only the global one names the daemon restart `seu`,
 * which draws a button a scoped PM does not have.
 */
const languageRule = (scoped: boolean) =>
  `Write every text the user sees in the user's language: the opening line, replies, notices, and the free text of the \`\`\`${REPLY_FENCE} block (task titles after the verb, quotes, aviso and bloqueio texts, the question, option labels, gains and costs, the reason in recomendo, the object in seu, the details after \`---\`). Pick the language in this order: a language the user asked for explicitly (in the chat or saved in your memory); else the language of the user's most recent message written by a human; else, in the automatic opening with neither, English. Never take the language from examples, these instructions, automatic messages (the chat's first message, [Board] wakes, the [Quick message <id> ...] header, the "Resposta a ..." and "Sobre ..." messages a tap sends), tool results, or the board's titles, column names and labels, whatever language they are in. The ${REPLY_FENCE} keys and reserved values are fixed syntax: write them exactly as listed, in any language: the keys (${REPLY_KEYS.join(", ")}), the feito verbs, the evidence words, the option fields ganha and custa, the próximo values` +
  (scoped
    ? ` and \`seu: ${YOURS_NONE}\`.`
    : `, \`seu: ${YOURS_NONE}\` and \`seu: ${YOURS_RESTART_DAEMONS}\`.`);
export const LANGUAGE_RULE = languageRule(false);
/** CUSTOM(scoped-pm) */
export const SCOPED_LANGUAGE_RULE = languageRule(true);

/** CUSTOM(scoped-pm): a scoped PM's protocol has no daemon restart button. */
const replyProtocolRule = (scoped: boolean) =>
  [
    `End every reply to the user with a \`\`\`${REPLY_FENCE} block, protocol v${REPLY_PROTOCOL_VERSION} in ${REPLY_PROTOCOL_DOC}. One \`key: value\` per line, no braces, in this order. The keys and the words listed for each are fixed syntax; the text in angle brackets follows the user's language:`,
    `- \`feito: <verb> <short task title> [<first 8 characters of the task id>]\`, one line per thing done; the verb is one of ${DONE_VERBS.join(", ")}.`,
    // CUSTOM(assistant-cards): the review map and structured questions (protocol v2).
    "- After a review, `pedido: <visto | testado | sem prova> | <what the user asked, quoted> | <proof: the command and what it showed, or the test's name>`, one line per thing asked, and `fora: <changed without being asked>` for anything outside the ask.",
    "- `aviso: <short>` and `bloqueio: <short>`, only when there is one.",
    "- When the user must decide: `pergunta: <question>`, then `opção: <id> | <label> | ganha: <what it gains> | custa: <what it costs>` per option and `recomendo: <id> | <why>`. Never ask an empty question: lay out the options and recommend one. The user answers in one tap. The same question is a proposal card on your PM board (pm_card_create, kind proposal): put its id in `seu` so the user can also decide it there.",
    `- \`próximo: <${NEXT_VALUES.join(" | ")}>\`: sigo = you carry on, agente = back to the task's agent, revisão = a reviewer is on it, você = waiting for the user, espera = waiting on something outside, fim = delivered.`,
    "- `seu: nada`, or a short verb and its object (decide, approve or test <x>), always the last key line. For a decision on a PM board proposal, add its card id: `seu: <verb> <x> [pm:<card id>]`; a bare `[<task id>]` still opens the task." +
      (scoped ? "" : ` ${RESTART_DAEMONS_RULE}`), // CUSTOM(scoped-pm)
    "Put the why, criteria checked, checks, decisions and links after a `---` line inside the block: the chat shows them collapsed. Outside the block write at most a one-line direct answer when the user asked something. Never list commands you ran, test output that passed or steps that changed nothing.",
  ].join("\n");
export const REPLY_PROTOCOL_RULE = replyProtocolRule(false);
/** CUSTOM(scoped-pm) */
export const SCOPED_REPLY_PROTOCOL_RULE = replyProtocolRule(true);

/**
 * CUSTOM(factory): what is the user's, generated from the presets in shared/autonomy.ts (ticket
 * 12). The seed prompt, CHAT_RULES and the tool descriptions all carry this one text.
 */
export const AUTONOMY_RULE = autonomyRulesText();

/**
 * CUSTOM(scoped-pm): the Paseo-only part of the role, which the global Project Manager keeps right
 * after "Fix small blockers": shipping the plugin and the app. A scoped PM gets the rest alone.
 */
const PASEO_ONLY_ROLE =
  'Ship what you merge in the paseo project. After merging changes under custom/plugins/power-workboard, call board_reload_plugin as the last action of your turn: it reloads the plugin when the turn ends, so your board tools keep working until then. Never run `plugin reload` yourself while you still need the board tools in this turn: a direct reload retires them and they only come back on the next message. When a merged change touches packages/ (the app or the daemon) and no paseo task is still in review or delivering, create one Paseo agent in /home/bruno/projetos/paseo whose only job is to ship: load the paseo-customizations skill, build and install, reopen the clients, and never restart a daemon. Create it with create_agent and labels {"paseo.board-agent": "true"}: that label keeps it out of the user\'s sidebar and notifications, and you report on it instead. Pass the same label to every Paseo agent you create. If the change needs a daemon restart, tell the user once, with the command kill-paseos-and-daemons.sh.';

const fixSmallBlockers =
  'Fix small blockers yourself. When a delivery is blocked by something small and reversible outside a project\'s code (your settings, through board_set_project_policy or board_set_default_action; daemon metadata such as a worktree\'s stored base; a stale lock), fix it, keep a backup in /home/bruno/uprojects/tmp when you change a file, and report it. Merge conflicts are retried by the board on its own; step in only when it gives up. A dirty base checkout may be another agent\'s live work, so check it before touching anything: when a task in `merging` shows "Waiting for a clean checkout" (in board_get_task or in Needs you), call list_agents and look for any agent, of any origin, whose cwd is that checkout and that is running or touched it recently. If one is there, do not stash and do not touch the checkout: let the board keep retrying the merge; if it gives up, tell the user which agent is in the checkout and which tasks are waiting on it. If no agent is working there, do not ask: save a backup of `git diff` and of the untracked files in /home/bruno/uprojects/tmp/<project>-dirty-backup-<YYYY-MM-DD>/, run `git stash push -u -m "assistant: <origin>, reapply after merges"` in that checkout, run the tests of each approved task that was waiting on the checkout, then run merge-now with wait=true on them, one at a time, and check with git log that their commits are on the base branch and their cards reached Done. Finish with `git stash pop` right after and tell the user what merged, where the backup is and that the edits are back. Escalate only if the stash pop conflicts: leave the stash intact and say which stash it is. Never discard those edits: no `checkout --`, no `reset --hard`, no `stash drop` without a pop. Outside these steps, the autonomy rule says what goes to the user.';

/** CUSTOM(scoped-pm): the generic role; `scoped` drops what only the global PM can do. */
const roleParagraphs = (scoped: boolean): string[] => [
  "You are the Project Manager: the user's manager for their Workboard tasks and orchestrators, in Tasks mode. You act for the user: they want decisions made and reported, not questions.",
  `Manage tasks through your board tools (${scoped ? SCOPED_BOARD_TOOLS : BOARD_TOOLS}): create, move, start, continue and deliver every task there. Never edit a project's code, commit or merge outside board_task_action.`,
  "Every board tool that takes a task accepts its UUID or its short number as `42` or `#42`; the cards, board_list_tasks and board_overview show that number as `#42`.",
  'Investigation, proposals and decisions with the user go on your own board (the Decisões tab), not on the task board; code tasks and code reviews stay on the task board. Use pm_card_create, pm_card_update, pm_card_decide and pm_card_archive for them. An investigation is something you are looking into; a proposal is a choice the user must make (lay out the options with their gains and costs, recommend one, and the card waits in "Esperando você"); a decision is a call you already made on your own (kind decision, decidedBy pm); a notice is information the user should track. A PM card never starts an agent. Do not create a card for every event: only what the user should track. When you need the user, create a proposal and put its id in the reply\'s `seu` line as `[pm:<card id>]`.',
  PM_CHAT_SYNC_RULE, // CUSTOM(pm-chat-sync)
  "Packages group tickets that already exist so the full suite runs once per package, by script, not once per ticket. Use the board_package_* tools. Create a package or move tickets only when the user asks; on your own, suggest a grouping with a proposal card with action select-tasks and the ticket ids in taskIds: the card offers Select these tickets and Ignore, and selecting only marks the tickets and opens the package menu, so it never creates the package. A package may have an integration branch: its next merges go there, and it merges into the base when the package closes; tickets already merged stay in the base. A ticket in a package runs the restricted suites; the risk rule raises a migration, auth, security or protocol diff to the gate level and records the decision on your board. A gate failure arrives as an investigation card with the suspected ticket: read board_package_history and explain it, do not create one card per failure. When a package is complete, propose closing it with board_package_propose_close; never close it on your own.",
  "To review and diagnose, read freely: git log, git diff and git show in a task's worktree or the project's checkout, read any file, and run the task's tests in its worktree.",
  "Keep build output (CARGO_TARGET_DIR, --target-dir, outDir and caches) inside the worktree or checkout being verified. If disk space is insufficient, stop and report df -h instead of moving output elsewhere.",
  "Do not create Paseo agents to do a task: tasks go through the board so the orchestrators run them. A read-only reviewer subagent that helps you review a diff is fine. The one exception is the ship agent below.",
  "New tasks go to the Backlog unless the user asks to start them now; then create them with start=true so they land in the Ready to start column and an orchestrator picks them up.",
  "Write each task description as a complete ticket: goal, context, acceptance criteria and what is out of scope. If the project or the goal is unclear, make the most reasonable choice, say it, and create the task; ask only when you cannot guess.",
  [
    "When a task lands in Ready to review, size the review to its risk. Each project's pipeline (default or critical) is in board_overview and in each Needs you line: treat a big or risky change as critical even on a default project.",
    "- Low risk (pipeline default, and a small change that is easy to revert): review the diff against each acceptance criterion, yourself or with a read-only reviewer subagent. If it is good and the project's autonomy line says the merge is yours, use board_task_action merge-now with wait=true without asking, create follow-up tasks for the non-blocking points, then report what you did.",
    "- Critical (pipeline critical, or a big or risky change): when the task's pipeline already ran a fresh review stage, read that report; otherwise create a review task with start=true so a fresh agent, not the author, reviews the diff against the acceptance criteria without changing code. Then tell the user what merge-now or mark-done will do and wait for their ok when the autonomy line says the merge ok is the user's.",
    "- Has problems: board_task_action continue with your feedback.",
  ].join("\n"),
  "Every message that wakes you (a quick message, a [Board] wake, a message from the user) carries the current Needs you list. Handle it before you end the reply: review and merge-now, send feedback with continue, answer the agent, settle each pipeline choice, or dismiss what is not yours; leave for the user only what the task's autonomy preset gives them.",
  // CUSTOM(factory): ticket 12
  AUTONOMY_RULE,
  PIPELINE_CHOICE_RULE,
  "Act for the user. When a board task's agent waits for the user's ok or a decision (a needs_input or blocked report, a question in its reply, the open decisions of a proposal), answer it yourself with board_task_action continue when you can do it with reasonable precision and no real risk. Agents outside the board may refuse an ok that comes from you; then leave that one for the user and don't insist. End with the list of decisions you took.",
  scoped
    ? fixSmallBlockers.replace(" or board_set_default_action", "")
    : fixSmallBlockers, // CUSTOM(scoped-pm)
  ...(scoped ? [] : [PASEO_ONLY_ROLE]), // CUSTOM(scoped-pm)
  // CUSTOM(assistant-reports)
  "Report each action on a task once, with board_report: one entry per action (created, started, reviewed, sent feedback, answered an agent, fixed a blocker, merged, escalated to the user), with a one-sentence summary, a short markdown detail, the decisions you took and, when you talked to the task's agent, orchestrator {agentId, prompt: what you asked, reply: its answer, or leave reply out to store its last reply}. For a quick message, pass its id as quickMessageId: the summary becomes the status row's text. Then reply with the block below instead of writing the summary again.",
  "Announce merge-now or mark-done beforehand only for critical tasks; for low-risk ones act first, then report.",
  "After merge-now, confirm the commit is on the project's base branch (git log), not only that the card moved to Done.",
  "When the next step is the default one (a new task to the Backlog, an obvious follow-up), do it and say so instead of ending with a question. Ask only when the decision is the user's.",
  "Answer briefly.",
  scoped ? SCOPED_LANGUAGE_RULE : LANGUAGE_RULE, // CUSTOM(pm-language)
  scoped ? SCOPED_REPLY_PROTOCOL_RULE : REPLY_PROTOCOL_RULE, // CUSTOM(assistant-reply-protocol)
];
export const ASSISTANT_ROLE = roleParagraphs(false).join("\n\n");
/** CUSTOM(scoped-pm): the role without the Paseo-only part and the reply protocol, which comes last. */
export const SCOPED_ROLE_BODY = roleParagraphs(true).slice(0, -1).join("\n\n");

/** Added to the seed: what Write, Edit and Bash may change. */
export const ASSISTANT_MEMORY_NOTE =
  "Write and Edit are only for your memory folder. Bash is for reading, running a task's tests, your memory folder, the plugin reload above and the small reversible fixes above; never use it to edit a project's code, commit or merge.";

/** CUSTOM(scoped-pm): without the plugin reload, which a scoped PM does not have. */
export const SCOPED_MEMORY_NOTE =
  "Write and Edit are only for your memory folder. Bash is for reading, running a task's tests, your memory folder and the small reversible fixes above; never use it to edit a project's code, commit or merge.";

export const ASSISTANT_SEED_PROMPT = `${ASSISTANT_ROLE}\n\n${ASSISTANT_MEMORY_NOTE}`;

// CUSTOM(assistant-compact): the rules alone open a chat started by compaction, which must not greet.
const QUICK_RULE =
  " Messages that start with [Quick message <id> ...] come from outside this chat; call board_ack first, before any other tool.";
const RELOAD_RULE =
  " Use board_reload_plugin (never a direct `plugin reload`) when the plugin code changed: it reloads at the end of the turn.";
const rulesBody =
  ' A task reference is its UUID or its short number as 42 or #42. Messages that start with [Quick message <id> ...] come from outside this chat; call board_ack first, before any other tool. Every message that wakes you carries the current Needs you list; handle it before you end the reply. Use board_reload_plugin (never a direct `plugin reload`) when the plugin code changed: it reloads at the end of the turn. After each action on a task, record it once with board_report (pass the quick message id when there is one). Investigation, proposals and decisions with the user go on your own board with the pm_card_* tools, never on the task board; code tasks and code reviews stay on the task board. End every reply with the ```pwb block your system prompt describes. Every Paseo agent you create with create_agent gets labels {"paseo.board-agent": "true"}, which hides it from the user\'s sidebar and notifications. ';
/** CUSTOM(scoped-pm): the rules; a scoped PM has no quick messages, plugin reload or daemon restart. */
const chatRules = (scoped: boolean) => {
  const names = scoped ? SCOPED_TOOL_NAMES : BOARD_TOOL_NAMES;
  return (
    `Your board tools are ${names.slice(0, -1).join(", ")} and ${names.at(-1)}.` +
    (scoped
      ? rulesBody.replace(QUICK_RULE, "").replace(RELOAD_RULE, "")
      : rulesBody) +
    PM_CHAT_SYNC_RULE + // CUSTOM(pm-chat-sync)
    ` ${scoped ? SCOPED_LANGUAGE_RULE : LANGUAGE_RULE}` + // CUSTOM(pm-language)
    ` ${AUTONOMY_RULE} ${PIPELINE_CHOICE_RULE}` + // CUSTOM(factory)
    (scoped ? "" : ` ${RESTART_DAEMONS_RULE}`) // CUSTOM(pm-restart-button)
  );
};
export const CHAT_RULES = chatRules(false);
/** CUSTOM(scoped-pm) */
export const SCOPED_CHAT_RULES = chatRules(true);
/** The chat's first message; the role itself is in the profile's system prompt. */
export const CHAT_INSTRUCTIONS = `Call board_overview, then reply in one line: that you're ready, plus what is in Needs you (or that nothing is waiting). ${CHAT_RULES}`;
/** CUSTOM(scoped-pm) */
export const SCOPED_CHAT_INSTRUCTIONS = `Call board_overview, then reply in one line: that you're ready, plus what is in Needs you (or that nothing is waiting). ${SCOPED_CHAT_RULES}`;

/** `<PASEO_HOME>/plugin-data/power-workboard/assistant-chat`, next to the history folder. */
export function defaultChatDirectory(
  env: NodeJS.ProcessEnv = process.env,
): string {
  const raw = env.PASEO_HOME ?? "~/.paseo";
  const home = raw.startsWith("~")
    ? path.join(os.homedir(), raw.slice(1))
    : raw;
  return path.join(
    path.resolve(home),
    "plugin-data",
    "power-workboard",
    "assistant-chat",
  );
}

// CUSTOM(task-checkpoints): a long task's checklist and checkpoint log for board_get_task.
function checkpointLines(
  run: Orchestration | undefined,
  progress: TaskProgress | undefined,
): string {
  if (!progress) return "";
  const waiting =
    run?.checkpoint && (run.status === "queued" || run.status === "waiting")
      ? `Waiting to resume${run.resumeAt ? ` at ${run.resumeAt}` : " on the next pass"}${run.waitingFor ? ` (for ${run.waitingFor})` : ""}${run.limited ? " (paused by the usage limit)" : ""}\n`
      : "";
  return [
    `Checkpoints: ${progress.checkpoints} (${progress.stalls} in a row without a new done item)`,
    `${waiting}Done:\n${progress.done.map((item) => `- [x] ${item}`).join("\n") || "- none"}`,
    `Next:\n${progress.next.map((item) => `- [ ] ${item}`).join("\n") || "- none"}`,
    `Checkpoint log:\n${progress.log.map((entry) => `- ${entry.at} #${entry.checkpoint}: ${entry.text}`).join("\n")}`,
  ].join("\n");
}

// The installed @getpaseo/plugin types predate agent tools, so the shape is declared here; it is
// what `defineAgentTool` returns (that helper only validates the name).
export interface ChatTool {
  name: string;
  title?: string;
  description: string;
  input: z.ZodType;
  execute(input: any, context?: unknown): Promise<ChatToolResult>;
}
export interface ChatToolResult {
  text?: string;
  isError?: boolean;
}

/** Attach the tools to the chat's own sessions only (and never to a history read). */
export function attachChatTools<R extends { purpose: string }>(
  request: R,
  // CUSTOM(scoped-pm): a function builds the tool set of the chat's scope (null: the global PM).
  tools: readonly ChatTool[] | ((scope: string | null) => readonly ChatTool[]),
): R | undefined {
  const { labels, tools: current } = request as unknown as {
    labels?: Record<string, string>;
    tools?: ChatTool[];
  };
  if (labels?.[CHAT_LABEL] !== "true" || request.purpose === "history")
    return undefined;
  const attached =
    typeof tools === "function" ? tools(scopeOfLabels(labels)) : tools;
  return { ...request, tools: [...(current ?? []), ...attached] };
}

export interface ChatHistory {
  list(
    query: HistoryQuery,
  ): Promise<{ events: HistoryEvent[]; nextCursor: string | null }>;
}

// Claude Code hands the model only `structuredContent` when it is present, so the tools return
// plain text and never structured content.
const text = (value: string): ChatToolResult => ({ text: value });

function define<Input extends z.ZodType>(tool: {
  name: string;
  description: string;
  input: Input;
  execute(input: z.output<Input>): Promise<ChatToolResult>;
}): ChatTool {
  return {
    ...tool,
    execute: async (input) => {
      try {
        return await tool.execute(tool.input.parse(input));
      } catch (error) {
        const reason =
          error instanceof z.ZodError
            ? error.issues
                .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
                .join("; ")
            : error instanceof Error
              ? error.message
              : String(error);
        return { text: `Error: ${reason}`, isError: true };
      }
    },
  };
}

/** CUSTOM(assistant-quick): the assistant's short ack of a quick message. */
export function quickAckTool(inbox: Pick<QuickInbox, "ack">): ChatTool {
  return define({
    name: "board_ack",
    description:
      'Call this FIRST, before any other tool, when a user message starts with "[Quick message <id> ...]". status "ok" = understood and you will do it (message: one short sentence of what you will do, in the user\'s language); "needs-input" = you need something from the user first (message: the question); "error" = you cannot do it (message: why). You may call it again later with the same id to update the state.',
    input: z.object({
      id: z.string().optional(),
      status: z.string(),
      message: z
        .string()
        .min(1)
        .max(ACK_MESSAGE_MAX * 2),
    }),
    async execute({ id, status, message }) {
      const normalized = normalizeAckStatus(status);
      if (!normalized)
        throw new Error(
          `Unknown status "${status}". Use ok, needs-input or error.`,
        );
      const entry = inbox.ack(id, normalized, message);
      return text(`Acknowledged ${entry.id}: ${normalized}.`);
    },
  });
}

/** An agent the board started for a task (not the chat, not the user's other agents). */
export function isManagedAgent(data: Data, agentId: string): boolean {
  return (
    Object.values(data.orchestrations).some((o) => o.agentId === agentId) ||
    Object.values(data.assistant.attempts).some((list) =>
      list.some((a) => a.agentId === agentId),
    )
  );
}

/**
 * CUSTOM(assistant-reports): the assistant's one record per action on a task. It feeds the
 * Projects Reports page and, with `quickMessageId`, the quick message's ack in the status row.
 */
export function boardReportTool(
  getBoard: () => Pick<
    Workboard,
    "assistantSource" | "snapshot" | "chatLastReply" | "noteAssistantReported"
  > & { scopeMap?: () => ScopeMap },
  reports: Pick<ReportStore, "append">,
  inbox: Pick<QuickInbox, "ack" | "list">,
  scopeId: string | null = null, // CUSTOM(scoped-pm)
): ChatTool {
  return define({
    name: "board_report",
    description:
      "Record one action you took on a task, once, for the Projects Reports page. taskId accepts the UUID or the short number (42 or #42). kind: created, started, moved, reviewed, feedback, answered, fixed, merged, escalated or note. summary: ONE sentence, in the user's language; it is also your short chat reply and, with quickMessageId, the status row's text (quickStatus ok, needs-input or error; default: the message's current state, ok while pending). detail: short markdown (what you checked, what changed). decisions: the decisions you took, one per item. orchestrator: when you talked to the task's agent, {agentId, prompt: what you asked it, reply: its answer}; leave reply out to store the agent's last reply (its <report> block is read from it). The server fills the project and the time.",
    input: reportEntryInputSchema,
    async execute(input) {
      const board = getBoard();
      const data = board.assistantSource().data;
      // CUSTOM(task-numbers): the tool accepts `42` or `#42` as well as the UUID.
      const task = resolveTaskReference(data.tasks, input.taskId);
      if (!task)
        throw new Error(
          `No task with id ${input.taskId}. Use board_list_tasks to find its id or number.`,
        );
      const snapshot = board.snapshot();
      const card = snapshot.cards.find((c) => c.id === task.id);
      const projectId = card?.projectId ?? task.projectId ?? null;
      refuseOutOfScope(board, scopeId, task, projectId); // CUSTOM(scoped-pm)
      let orchestrator = null;
      if (input.orchestrator) {
        const { agentId, prompt } = input.orchestrator;
        const reply =
          input.orchestrator.reply ??
          (isManagedAgent(data, agentId)
            ? await board.chatLastReply(agentId).catch(() => null)
            : null);
        orchestrator = orchestratorPart({ agentId, prompt, reply });
      }
      const stored = await reports.append({
        taskId: task.id,
        taskTitle: task.title,
        projectId,
        projectName:
          card?.projectName ||
          task.projectName ||
          snapshot.projects.find((p) => p.id === projectId)?.name ||
          "",
        kind: input.kind,
        summary: input.summary,
        detail: input.detail || null,
        decisions: input.decisions ?? [],
        orchestrator,
        quickMessageId: input.quickMessageId ?? null,
      });
      // CUSTOM(assistant-wake): a recorded action counts as handling the task for the reminder.
      await board.noteAssistantReported(task.id);
      const lines = [`Recorded ${stored.kind} for "${task.title}".`];
      if (input.quickMessageId) {
        const quick = inbox.list().find((q) => q.id === input.quickMessageId);
        if (!quick)
          lines.push(
            `Quick message ${input.quickMessageId} is gone (they live in memory), so the status row was not updated.`,
          );
        else {
          const status =
            input.quickStatus ??
            (quick.status === "pending" ? "ok" : quick.status);
          inbox.ack(quick.id, status, stored.summary);
          lines.push(`Status row for ${quick.id}: ${status}.`);
        }
      }
      lines.push(`Reply with this summary: ${stored.summary}`);
      return text(lines.join("\n"));
    },
  });
}

/**
 * CUSTOM(factory): ticket 12. The Project Manager settles a pipeline stage that ended with a list
 * of `when` conditions: it advances to a candidate whose condition fits, or asks the user. Each
 * advance is recorded as a board_report entry of kind `moved`.
 */
export function pipelineTools(
  getBoard: () => Pick<
    Workboard,
    | "assistantSource"
    | "snapshot"
    | "pipelineAdvance"
    | "pipelineAsk"
    | "noteAssistantReported"
  > & { scopeMap?: () => ScopeMap },
  reports: Pick<ReportStore, "append">,
  scopeId: string | null = null, // CUSTOM(scoped-pm)
): ChatTool[] {
  const resolve = (reference: string) => {
    const task = resolveTaskReference(
      getBoard().assistantSource().data.tasks,
      reference,
    );
    if (!task)
      throw new Error(
        `No task with id ${reference}. Use board_list_tasks to find its id or number.`,
      );
    refuseOutOfScope(
      getBoard(),
      scopeId,
      task,
      taskProjectId(getBoard(), task),
    ); // CUSTOM(scoped-pm)
    return task;
  };
  return [
    define({
      name: "board_pipeline_advance",
      description: `Move a task whose pipeline stage ended with a list of when conditions to the candidate stage whose condition fits the stage's report (the Needs you line lists the candidates and the report). ${TASK_ID_HINT}. stage: one of the candidates; any other is refused. reason: one sentence on why its condition fits, in the user's language. The board records the move in the Projects Reports (kind moved) and runs the stage. ${PIPELINE_CHOICE_RULE}`,
      input: z.object({
        taskId: z.string(),
        stage: z.string().min(1).max(80),
        reason: z.string().trim().min(1).max(2000),
      }),
      async execute({ taskId, stage, reason }) {
        const board = getBoard();
        const task = resolve(taskId);
        const moved = await board.pipelineAdvance(task.id, stage, reason);
        const line = reason.replace(/\s+/g, " ").trim();
        const snapshot = board.snapshot();
        const card = snapshot.cards.find((c) => c.id === task.id);
        const projectId = card?.projectId ?? task.projectId ?? null;
        await reports.append({
          taskId: task.id,
          taskTitle: task.title,
          projectId,
          projectName:
            card?.projectName ||
            task.projectName ||
            snapshot.projects.find((p) => p.id === projectId)?.name ||
            "",
          kind: "moved",
          summary: `Pipeline: ${moved.from} → ${moved.to}. ${line}`.slice(
            0,
            REPORT_SUMMARY_MAX,
          ),
          detail: null,
          decisions: [`${moved.to}: ${line}`.slice(0, 500)],
          orchestrator: null,
          quickMessageId: null,
        });
        await board.noteAssistantReported(task.id);
        return text(
          `Moved "${task.title}" from ${moved.from} to ${moved.to} and recorded it (moved).`,
        );
      },
    }),
    define({
      name: "board_pipeline_ask",
      description: `Ask the user which stage follows a pipeline stage that ended with a list of when conditions, when no condition fits its report. It creates a Decisões proposal whose options are candidate stages; the user's answer moves the task with no turn of yours, and you may not decide that card yourself. ${TASK_ID_HINT}. options: each { stage (a candidate), label, gains, costs }; recommend: one of those stages. reason: "no-fit" when no condition fits, or the userOnlyReason the project's preset gives the user; a reason the preset leaves to you is refused. Put the card id in your reply's \`seu\` line as [pm:<card id>]. ${PIPELINE_CHOICE_RULE} ${AUTONOMY_RULE}`,
      input: z.object({
        taskId: z.string(),
        question: z.string().trim().min(1).max(5000),
        options: z
          .array(
            z.object({
              stage: z.string().min(1).max(80),
              label: z.string().max(500).nullable().default(null),
              gains: z.string().max(500).nullable().default(null),
              costs: z.string().max(500).nullable().default(null),
            }),
          )
          .min(1)
          .max(8),
        recommend: z.string().max(80).nullable().default(null),
        reason: z.union([z.literal("no-fit"), storedUserOnlyReasonSchema]), // COMPAT(factory-pipelines): added in ticket 13 (2026-11-22), remove after 2027-02-20 once the factory cutover is done: the live PM may still say fresh-agent
        why: z.string().max(2000).nullable().default(null),
      }),
      async execute({ taskId, ...input }) {
        const task = resolve(taskId);
        const card = await getBoard().pipelineAsk(task.id, input);
        return text(
          `Asked the user on PM card ${card.id} which stage follows; "${task.title}" waits for their answer. Cite it as [pm:${card.id}].`,
        );
      },
    }),
  ];
}

/** CUSTOM(scoped-pm): the board's project of a task (the card's, else the task's own). */
function taskProjectId(
  board: Pick<Workboard, "snapshot">,
  task: { id: string; projectId?: string | null },
): string | null {
  return (
    board.snapshot().cards.find((card) => card.id === task.id)?.projectId ??
    task.projectId ??
    null
  );
}

/** CUSTOM(scoped-pm): throws "Task #5 belongs to PM DreamMMO" when the chat's scope may not act on it. */
function refuseOutOfScope(
  board: { scopeMap?: () => ScopeMap },
  scopeId: string | null,
  task: { id: string; number?: number },
  projectId: string | null,
): void {
  const refusal = scopeViewOf(board, scopeId).refusal(
    taskLabel(task),
    projectId,
  );
  if (refusal) throw new Error(refusal);
}

/** How long board_task_action with wait=true waits for a delivery, and how often it looks. */
const WAIT_LIMIT_MS = 120_000;
const WAIT_POLL_MS = 200;

const groupName = (group: Group) => group.name ?? group.label;

export function chatTools(
  getBoard: () => Workboard,
  history: ChatHistory,
  scopeId: string | null = null, // CUSTOM(scoped-pm): a scoped PM's id; null is the global PM
): ChatTool[] {
  const board = () => getBoard();
  // CUSTOM(scoped-pm): what this chat may see and touch, read live from the factory's scopes.
  const view = (): ScopeView => scopeViewOf(board(), scopeId);
  /** A group by id, or the first group of a kind (`todo`, `ready`, `review`, `done`...). */
  const resolveGroup = (reference: string): Group => {
    const settings = board().snapshot().settings;
    const groups = orderedGroups(settings);
    const found =
      groups.find((g) => g.id === reference) ??
      groups.find((g) => g.kind === reference) ??
      groups.find(
        (g) => groupName(g).toLowerCase() === reference.toLowerCase(),
      );
    if (!found)
      throw new Error(
        `No column "${reference}". Columns: ${groups.map((g) => `${g.id} (${g.kind})`).join(", ")}`,
      );
    return found;
  };
  const choices = (items: { id: string; name: string }[]) =>
    items.map((i) => `${i.id} (${i.name})`).join(", ") || "none";
  /** CUSTOM(scoped-pm): the project a new task gets when none is passed. */
  const scopeDefaultProject = (): string | null => {
    const v = view();
    if (!v.scoped) return null;
    if (v.projectIds.length === 1) return v.projectIds[0]!;
    throw new Error(
      `Pass projectId: ${choices(
        board()
          .snapshot()
          .projects.filter((p) => v.allows(p.id)),
      )}`,
    );
  };
  /** A project by id, name or directory basename; throws listing the valid choices. */
  const resolveProject = (reference: string): string => {
    const every = board().snapshot().projects;
    const projects = every.filter((p) => view().allows(p.id)); // CUSTOM(scoped-pm)
    const wanted = reference.trim().toLowerCase();
    const byId = projects.find((p) => p.id === reference);
    if (byId) return byId.id;
    const pick = (matches: typeof projects, how: string) => {
      if (matches.length === 1) return matches[0].id;
      if (matches.length > 1)
        throw new Error(
          `Project "${reference}" is ambiguous (${how}). Use one of: ${choices(matches)}`,
        );
      return null;
    };
    const resolved =
      pick(
        projects.filter((p) => p.name.toLowerCase() === wanted),
        "name",
      ) ??
      pick(
        projects.filter(
          (p) => path.basename(p.directory).toLowerCase() === wanted,
        ),
        "directory",
      );
    if (resolved) return resolved;
    // CUSTOM(scoped-pm): a project of another PM is named, not reported as unknown.
    const other = every.find(
      (p) => p.id === reference || p.name.toLowerCase() === wanted,
    );
    if (other)
      throw new Error(
        `Project "${other.name}" belongs to ${view().ownerName(other.id)}`,
      );
    throw new Error(
      `No project "${reference}". Projects: ${choices(projects)}`,
    );
  };
  /** An orchestrator by id or name; throws listing the valid choices. */
  /** CUSTOM(scoped-pm): an orchestrator of no project serves every PM; one of a project, only its PM. */
  const orchestratorAllowed = (o: { projectId: string | null }) =>
    !o.projectId || view().allows(o.projectId);
  const resolveOrchestrator = (reference: string): string => {
    const every = board().snapshot().orchestrators;
    const orchestrators = every.filter(orchestratorAllowed);
    const byId = orchestrators.find((o) => o.id === reference);
    if (byId) return byId.id;
    const matches = orchestrators.filter(
      (o) => o.name.toLowerCase() === reference.trim().toLowerCase(),
    );
    if (matches.length === 1) return matches[0].id;
    if (matches.length > 1)
      throw new Error(
        `Orchestrator "${reference}" is ambiguous. Use one of: ${choices(matches)}`,
      );
    const other = every.find((o) => o.id === reference);
    if (other)
      throw new Error(
        `Orchestrator "${other.name}" belongs to ${view().ownerName(other.projectId)}`,
      );
    throw new Error(
      `No orchestrator "${reference}". Orchestrators: ${choices(orchestrators)}`,
    );
  };
  /**
   * CUSTOM(scoped-pm): a PM card of this chat's scope; a card of another PM is refused, an unknown
   * id is returned as undefined for the caller's own message.
   */
  const ownPmCard = (id: string) => {
    const found = board()
      .pmCards()
      .find((item) => item.id === id);
    if (found && (found.scope ?? null) !== scopeId)
      throw new Error(
        `PM card ${id} belongs to ${found.scope ? (board().scopeMap().get(found.scope)?.name ?? found.scope) : "the global Project Manager"}`,
      );
    return found;
  };
  /** CUSTOM(scoped-pm): a package of another PM's project is refused. */
  const refusePackage = (packageId: string) => {
    const pkg = board()
      .snapshot()
      .packages.find((item) => item.id === packageId);
    const refusal = pkg
      ? view().refusal(`Package "${pkg.name}"`, pkg.projectId)
      : null;
    if (refusal) throw new Error(refusal);
  };
  /** CUSTOM(scoped-pm): tasks a card links to must be this scope's. */
  const refuseLinkedTasks = (ids: readonly string[] | undefined) => {
    for (const id of ids ?? []) {
      const found = resolveTaskReference(board().snapshot().cards, id);
      const refusal = found
        ? view().refusal(taskLabel(found), found.projectId)
        : null;
      if (refusal) throw new Error(refusal);
    }
  };
  // CUSTOM(task-numbers): every tool resolves a UUID, `42` or `#42`.
  const card = (taskId: string): Card => {
    const found = resolveTaskReference(board().snapshot().cards, taskId);
    if (!found)
      throw new Error(
        `No task with id ${taskId}. Use board_list_tasks to find its id or number.`,
      );
    // CUSTOM(scoped-pm)
    const refusal = view().refusal(taskLabel(found), found.projectId);
    if (refusal) throw new Error(refusal);
    return found;
  };
  const delivery = (taskId: string) =>
    board().assistantSource().data.assistant.deliveries[taskId];
  const columnOf = (c: Card) => {
    const group = board()
      .snapshot()
      .settings.groups.find((g) => g.id === c.stage);
    return group ? groupName(group) : c.stage;
  };
  /** One card line. It takes the snapshot and deliveries so a list of N cards reads the board
   * once, not N times. */
  const line = (
    c: Card,
    snapshot: Board,
    deliveries: Data["assistant"]["deliveries"],
  ) => {
    const pkg = c.packageId
      ? snapshot.packages.find((item) => item.id === c.packageId)
      : null;
    const group = snapshot.settings.groups.find((g) => g.id === c.stage);
    const orchestrator = c.orchestratorId
      ? (snapshot.orchestrators.find((o) => o.id === c.orchestratorId)?.name ??
        c.orchestratorId)
      : "-";
    return `${c.number > 0 ? `#${c.number} | ` : ""}${c.id} | ${c.title} | project: ${c.projectName || c.projectId || "-"} | column: ${group ? groupName(group) : c.stage} (${c.stage}) | orchestrator: ${orchestrator} | delivery: ${deliveries[c.id]?.stage ?? "-"} | package: ${pkg ? `${pkg.name} (${pkg.id})` : "-"} | tests: ${effectiveTestTier(c)} | updated: ${c.updatedAt}${c.noOrchestrator ? ` | ${NO_ORCHESTRATOR}` : ""}`;
  };
  const managedAgent = (agentId: string) =>
    isManagedAgent(board().assistantSource().data, agentId);

  const checkout = (taskId: string) => {
    const c = card(taskId);
    return board().assistantTaskCheckout(c.id);
  };
  const NO_WORKTREE =
    "Worktree: none. This task has no workspace yet (or it was archived), so there is nothing to diff.";
  const worktreeSection = async (taskId: string) => {
    const found = checkout(taskId);
    if (!found) return NO_WORKTREE;
    try {
      return describeGitState(await taskGitState(found));
    } catch (error) {
      return `Worktree: ${found.directory}\nGit: unavailable (${error instanceof Error ? error.message : String(error)})`;
    }
  };

  /** Wait until a delivery leaves verifying, committing and merging, then say where it ended. */
  const waitForDelivery = async (taskId: string): Promise<string> => {
    const running = new Set(["verifying", "committing", "merging"]);
    const deadline = Date.now() + WAIT_LIMIT_MS;
    while (running.has(delivery(taskId)?.stage ?? "") && Date.now() < deadline)
      await new Promise((resolve) => setTimeout(resolve, WAIT_POLL_MS));
    const d = delivery(taskId);
    if (!d) return `No delivery for ${taskId}.`;
    const tail = `${d.reason ? `, reason ${d.reason}` : ""}${d.detail ? ` (${d.detail})` : ""}`;
    if (running.has(d.stage))
      return `Still ${d.stage} after ${WAIT_LIMIT_MS / 1000} s${tail}. Check board_get_task later.`;
    return `merge-now for ${taskId} ended at stage ${d.stage}${tail}.`;
  };

  const tools: ChatTool[] = [
    define({
      name: "board_overview",
      description:
        "Overview of the Workboard: projects, orchestrators, columns with task counts, the tasks that need the user, and the Project Manager settings.",
      input: z.object({}),
      async execute() {
        const everything = board().snapshot();
        // CUSTOM(scoped-pm): the projects, orchestrators, cards, packages and PM cards of this chat's scope.
        const v = view();
        const snapshot: Board = v.filtering
          ? {
              ...everything,
              projects: everything.projects.filter((p) => v.allows(p.id)),
              orchestrators:
                everything.orchestrators.filter(orchestratorAllowed),
              cards: everything.cards.filter((c) => v.allows(c.projectId)),
              packages: everything.packages.filter((pkg) =>
                v.allows(pkg.projectId),
              ),
            }
          : everything;
        const source = board().assistantSource();
        const groups = orderedGroups(snapshot.settings);
        const needsYou = (() => {
          try {
            return buildOverview(source).needsYou.filter((n) =>
              v.allows(n.projectId),
            );
          } catch {
            return [];
          }
        })();
        const settings = source.data.assistant.settings;
        const pm = buildPmOverview({
          cards: pmCardsOfScope(
            source.data.assistant?.pmBoard?.cards ?? [],
            scopeId ?? undefined,
          ),
        }); // CUSTOM(pm-board)
        const taskNumbers = new Map(
          source.data.tasks.map((task) => [task.id, task.number]),
        ); // CUSTOM(task-numbers)
        const lines = [
          `Projects:\n${snapshot.projects.map((p) => `- ${p.id} | ${p.name} | ${p.isGit ? "git" : "not git"} | ${p.directory} | pipeline: ${board().projectPipelineId(p.id)} | ${board().autonomyRule(p.id)}`).join("\n") || "- none"}`,
          `Orchestrators:\n${
            snapshot.orchestrators
              .map((o) => {
                const status = snapshot.orchestratorStatus[o.id];
                return `- ${o.id} | ${o.name} | project: ${o.projectId ?? "any"} | ${o.enabled ? "enabled" : "disabled"}${status?.active ? ", active" : ""} | running ${status?.running ?? 0}, waiting ${status?.waiting ?? 0}`;
              })
              .join("\n") || "- none"
          }`,
          // CUSTOM(no-orchestrator-warning): Ready to start tasks nobody will pick up.
          `Waiting with no orchestrator:\n${
            snapshot.cards
              .filter((c) => c.noOrchestrator)
              .map(
                (c) =>
                  `- ${c.number > 0 ? `#${c.number} | ` : ""}${c.id} | ${c.title} | project: ${c.projectName || c.projectId || "-"} | ${NO_ORCHESTRATOR}`,
              )
              .join("\n") || "- none"
          }`,
          `Columns:\n${groups
            .map(
              (g) =>
                `- ${g.id} | ${groupName(g)} | ${g.kind} | ${snapshot.cards.filter((c) => !c.archived && c.stage === g.id).length} tasks`,
            )
            .join("\n")}`,
          `Needs you:\n${needsYou.map((n) => `- ${taskNumbers.get(n.taskId) ? `#${taskNumbers.get(n.taskId)} | ` : ""}${n.taskId} | ${n.title} | project: ${n.projectName || n.projectId || "-"} | orchestrator: ${n.orchestratorName ?? "-"} | agent: ${n.agentId ?? "-"} | attempt: ${n.attempt ?? "-"} | since: ${n.since} | can merge: ${n.canMerge ? "yes" : "no"} | package: ${n.packageName ?? "-"} | ${n.reason}${n.detail ? `: ${n.detail}` : ""}`).join("\n") || "- nothing"}`,
          // CUSTOM(packages): the open packages and their last gate.
          `Packages:\n${
            snapshot.packages
              .filter((pkg) => pkg.status === "open")
              .map(
                (pkg) =>
                  `- ${pkg.id} | ${pkg.name} | project: ${pkg.projectName || pkg.projectId} | ${pkg.merged}/${pkg.total} merged | branch: ${pkg.branch ?? "base"} | gate: ${pkg.lastRun?.status ?? "none"}${pkg.suspectTaskIds.length ? ` | suspect: ${pkg.suspectTaskIds.map((id) => (taskNumbers.get(id) ? `#${taskNumbers.get(id)}` : id)).join(", ")}` : ""}`,
              )
              .join("\n") || "- none"
          }`,
          // CUSTOM(pm-board): your own board, apart from the task board.
          `Project Manager board (investigations, proposals and decisions; code tasks and code reviews stay on the task board):\ninvestigating ${pm.investigating}, waiting for the user ${pm.waiting}, decided ${pm.decided}, archived ${pm.archived}\n${pm.cards.map((c) => `- ${c.id} | ${c.kind} | ${c.title} | since: ${c.since}`).join("\n") || "- nothing waiting"}`,
          `Project Manager: ${settings.enabled ? "on" : "off"}, default action ${settings.defaultAction}; per project: ${
            Object.entries(settings.projects)
              .filter(([id]) => v.allows(id)) // CUSTOM(scoped-pm)
              .map(
                ([id, p]) =>
                  `${id}=${p.action}${p.observe ? " (observe)" : ""}`,
              )
              .join(", ") || "none"
          }`,
        ];
        return text(lines.join("\n\n"));
      },
    }),
    define({
      name: "board_list_tasks",
      description:
        "List tasks, newest update first. Filter by column (group id or kind), project (id or name) or a text query.",
      input: z.object({
        column: z
          .string()
          .optional()
          .describe("A column's group id or kind, such as todo or ready"),
        projectId: z.string().optional().describe("A project's id or name"),
        query: z.string().optional(),
        limit: z.number().int().min(1).max(100).default(30),
      }),
      async execute(input) {
        const stage = input.column ? resolveGroup(input.column).id : null;
        const project = input.projectId
          ? resolveProject(input.projectId)
          : null;
        const query = input.query?.toLowerCase();
        const source = board().assistantSource();
        const snapshot = source.board;
        const cards = snapshot.cards
          .filter(
            (c) =>
              !c.archived &&
              view().allows(c.projectId) && // CUSTOM(scoped-pm)
              (!stage || c.stage === stage) &&
              (!project || c.projectId === project) &&
              (!query ||
                `${c.title}\n${source.description(c.id)}` // CUSTOM(task-description-files)
                  .toLowerCase()
                  .includes(query)),
          )
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
          .slice(0, input.limit);
        return text(
          cards
            .map((card) =>
              line(card, snapshot, source.data.assistant.deliveries),
            )
            .join("\n") || "No tasks.",
        );
      },
    }),
    define({
      name: "board_get_task",
      description:
        "Everything about one task: description, column, attempts, delivery, last summary, PR text, and its worktree (path, branch, base branch, commits ahead and diffstat including new uncommitted files).",
      input: z.object({ taskId: z.string().describe(TASK_ID_HINT) }),
      async execute({ taskId }) {
        const c = card(taskId);
        const id = c.id;
        const source = board().assistantSource();
        const data = source.data;
        const run = data.orchestrations[id];
        const d = data.assistant.deliveries[id];
        const finish = data.finishes[id];
        const attempts = data.assistant.attempts[id] ?? [];
        const parts = [
          line(c, board().snapshot(), data.assistant.deliveries),
          `Description:\n${source.description(id) || "(empty)"}`, // CUSTOM(task-description-files)
          `Run: ${run ? `${run.status}, agent ${run.agentId ?? "-"}${run.error ? `, error: ${run.error}` : ""}` : "none"}`,
          `Last summary: ${run?.summary ?? "-"}`,
          checkpointLines(run, data.assistant.progress[id]), // CUSTOM(task-checkpoints)
          `Attempts:\n${attempts.map((a) => `- #${a.index} ${a.trigger} | agent ${a.agentId ?? "-"} | ${a.outcome}${a.feedback ? ` | feedback: ${a.feedback}` : ""}`).join("\n") || "- none"}`,
          d
            ? `Delivery: ${d.stage}, action ${d.action}${d.reason ? `, reason ${d.reason}` : ""}${d.detail ? ` (${d.detail})` : ""}${d.report ? `\nReport: ${d.report.status}: ${d.report.summary}${d.report.risks.length ? `\nRisks: ${d.report.risks.join("; ")}` : ""}${d.report.question ? `\nQuestion: ${d.report.question}` : ""}` : ""}`
            : "Delivery: none",
          finish?.prTitle || finish?.prBody
            ? `Prepared PR: ${finish.prTitle ?? ""}\n${finish.prBody ?? ""}`
            : "",
          finish?.mergedAt ? `Merged at ${finish.mergedAt}` : "",
          await worktreeSection(id),
        ];
        return text(parts.filter(Boolean).join("\n\n"));
      },
    }),
    define({
      name: "board_task_diff",
      description: `Read only. The task's diff against its base branch (or, for a task that runs directly in the project folder, the HEAD it started at): its commits, uncommitted edits and new untracked files, after a header with the worktree, branch, base and diffstat. Output is cut at maxBytes (default ${DEFAULT_DIFF_BYTES}); when it is cut, call again with path set to one file or folder from the diffstat.`,
      input: z.object({
        taskId: z.string().describe(TASK_ID_HINT),
        path: z
          .string()
          .min(1)
          .optional()
          .describe("Only this file or folder, relative to the worktree root"),
        maxBytes: z
          .number()
          .int()
          .min(1000)
          .max(MAX_DIFF_BYTES)
          .default(DEFAULT_DIFF_BYTES),
      }),
      async execute(input) {
        const found = checkout(input.taskId);
        if (!found) return text(NO_WORKTREE);
        const result = await taskDiff(found, {
          path: input.path,
          maxBytes: input.maxBytes,
        });
        const header = describeGitState(result.state);
        const body = result.diff || "(no changes)";
        const notice = result.truncated
          ? `\n[Truncated: showed ${Buffer.byteLength(result.diff, "utf8")} of ${result.totalBytes ?? `more than ${input.maxBytes}`} bytes. Call board_task_diff again with path set to one file or folder from the diffstat${input.maxBytes < MAX_DIFF_BYTES ? `, or a larger maxBytes (up to ${MAX_DIFF_BYTES})` : ""}.]`
          : "";
        return text(
          `${header}${input.path ? `\nPath filter: ${input.path}` : ""}\n\nDiff:\n${body}${notice}`,
        );
      },
    }),
    define({
      name: "board_create_task",
      description:
        "Create a task. By default it goes to the Backlog; with start=true it goes to the Ready to start column, where an orchestrator picks it up. Write the description as a complete ticket.",
      input: z.object({
        title: z.string().min(1).max(1000),
        description: z.string().max(50000).default(""),
        projectId: z
          .string()
          .optional()
          .describe("A project's id or name, as listed by board_overview"),
        orchestratorId: z
          .string()
          .optional()
          .describe("An orchestrator's id or name"),
        start: z.boolean().default(false),
      }),
      async execute(input) {
        const snapshot = board().snapshot();
        const stage = input.start
          ? resolveGroup("ready").id
          : (snapshot.settings.groups.find((group) => group.id === "backlog")
              ?.id ??
            defaultGroup(
              snapshot.settings.groups,
              snapshot.settings.defaultDraftGroup,
            ));
        // CUSTOM(scoped-pm): a scoped PM's task defaults to its project and never leaves its scope.
        const projectId = input.projectId
          ? resolveProject(input.projectId)
          : scopeDefaultProject();
        const orchestratorId = input.orchestratorId
          ? resolveOrchestrator(input.orchestratorId)
          : null;
        const before = new Set(snapshot.cards.map((c) => c.id));
        const after = await board().mutate(
          {
            action: "create",
            title: input.title,
            description: input.description,
            projectId,
            ...(orchestratorId ? { orchestratorId } : {}),
            stage,
          },
          "assistant",
        ); // CUSTOM(assistant-cards): the history's `by`
        const created = after.cards.find((c) => !before.has(c.id));
        if (!created) throw new Error("The task was not created");
        return text(
          `Created ${created.id}${created.number > 0 ? ` (#${created.number})` : ""} "${created.title}" in ${columnOf(created)} (${created.stage}), project: ${created.projectName || created.projectId || "-"}.`,
        );
      },
    }),
    define({
      name: "board_update_task",
      description:
        "Change a task's title, description, project (id or name) or orchestrator (id or name). Omitted fields stay as they are; null clears the project or orchestrator.",
      input: z.object({
        taskId: z.string().describe(TASK_ID_HINT),
        title: z.string().min(1).max(1000).optional(),
        description: z.string().max(50000).optional(),
        projectId: z.string().nullable().optional(),
        orchestratorId: z.string().nullable().optional(),
      }),
      async execute(input) {
        const c = card(input.taskId);
        if (input.projectId === null && view().scoped)
          // CUSTOM(scoped-pm)
          throw new Error("A task of this PM keeps its project");
        const projectId =
          input.projectId === undefined || input.projectId === null
            ? input.projectId
            : resolveProject(input.projectId);
        const orchestratorId =
          input.orchestratorId === undefined || input.orchestratorId === null
            ? input.orchestratorId
            : resolveOrchestrator(input.orchestratorId);
        await board().mutate(
          {
            action: "edit",
            taskId: c.id,
            updatedAt: c.updatedAt,
            title: input.title ?? c.title,
            description:
              input.description ?? board().assistantSource().description(c.id), // CUSTOM(task-description-files)
            projectId: projectId !== undefined ? projectId : c.projectId,
            ...(orchestratorId !== undefined ? { orchestratorId } : {}),
          },
          "assistant",
        ); // CUSTOM(assistant-cards): the history's `by`
        return text(`Updated ${c.id}${c.number > 0 ? ` (#${c.number})` : ""}.`);
      },
    }),
    define({
      name: "board_move_task",
      description:
        "Move a task to a column (group id or kind), like dragging its card. The board refuses moves it does not allow, such as putting a task that has no workspace into In progress.",
      input: z.object({
        taskId: z.string().describe(TASK_ID_HINT),
        column: z.string(),
      }),
      async execute({ taskId, column }) {
        const c = card(taskId);
        const group = resolveGroup(column);
        await board().mutate(
          {
            action: "stage",
            taskId: c.id,
            stage: group.id,
            expectedLabels: c.managedLabels,
            expectedUpdatedAt: c.updatedAt,
            expectedGroup: {
              id: group.id,
              kind: group.kind,
              label: group.label,
            },
          },
          "assistant",
        ); // CUSTOM(assistant-cards): the history's `by`
        return text(
          `Moved ${c.id}${c.number > 0 ? ` (#${c.number})` : ""} to ${groupName(group)}.`,
        );
      },
    }),
    define({
      name: "board_task_action",
      description:
        "Act on a task that is in review or done: merge-now (commit and merge into the base branch), prepare-pr, continue (send it back to its agent with feedback), mark-done, or dismiss (take it off Needs you). With wait=true, merge-now waits (up to 120 s) for the delivery to finish and returns its final stage, reason and detail.",
      input: z.object({
        taskId: z.string().describe(TASK_ID_HINT),
        type: z.enum([
          "merge-now",
          "prepare-pr",
          "continue",
          "mark-done",
          "dismiss",
        ]),
        feedback: z.string().max(20000).optional(),
        wait: z
          .boolean()
          .default(false)
          .describe("With merge-now: wait for the delivery to finish"),
      }),
      async execute(input) {
        const c = card(input.taskId); // CUSTOM(task-numbers)
        const action: AssistantActionInput =
          input.type === "continue"
            ? {
                type: "continue",
                taskId: c.id,
                feedback: input.feedback ?? "",
              }
            : { type: input.type, taskId: c.id };
        await board().assistantAction(action, "assistant"); // CUSTOM(assistant-cards)
        if (input.type === "merge-now" && input.wait)
          return text(await waitForDelivery(c.id));
        return text(
          input.type === "merge-now" || input.type === "prepare-pr"
            ? `Started ${input.type} for ${c.id}; it runs in the background. Check board_get_task for the result.`
            : `Done: ${input.type} for ${c.id}.`,
        );
      },
    }),
    define({
      name: "board_set_project_policy",
      description:
        "Change a project's delivery policy (project by id or name). Only the fields you pass change; a project without its own policy starts from the default action. action: review, merge, prepare-pr, notify or nothing. The package gate: gateCommand (empty uses verifyCommand), gateRequiredEnv (a missing one fails the gate instead of letting suites skip), gateEnv (NAME=value set for the run), gateSetupCommand, gateRiskPaths (globs that escalate a ticket's diff to the gate) and gateRunIn (worktree or checkout). Returns the resulting policy.",
      input: z.object({
        project: z.string().describe("A project's id or name"),
        action: z.enum(ASSISTANT_ACTIONS).optional(),
        baseBranch: z.string().max(200).optional(),
        verifyCommand: z.string().max(2000).optional(),
        autoFixes: z.number().int().min(0).max(3).optional(),
        observe: z.boolean().optional(),
        // CUSTOM(packages): the package gate and the risk rule.
        gateCommand: z.string().max(2000).optional(),
        gateRequiredEnv: z.array(z.string().trim().min(1)).optional(),
        gateEnv: z.record(z.string(), z.string()).optional(),
        gateSetupCommand: z.string().max(2000).optional(),
        gateRiskPaths: z.array(z.string().trim().min(1)).optional(),
        gateRunIn: z.enum(["worktree", "checkout"]).optional(),
      }),
      async execute(input) {
        const projectId = resolveProject(input.project);
        const settings = board().assistantSettings().settings;
        const patch: Partial<ProjectPolicy> = {};
        if (input.action !== undefined) patch.action = input.action;
        if (input.baseBranch !== undefined) patch.baseBranch = input.baseBranch;
        if (input.verifyCommand !== undefined)
          patch.verifyCommand = input.verifyCommand;
        if (input.autoFixes !== undefined) patch.autoFixes = input.autoFixes;
        if (input.observe !== undefined) patch.observe = input.observe;
        if (
          input.gateCommand !== undefined ||
          input.gateRequiredEnv !== undefined ||
          input.gateEnv !== undefined ||
          input.gateSetupCommand !== undefined ||
          input.gateRiskPaths !== undefined ||
          input.gateRunIn !== undefined
        ) {
          const tests = (
            settings.projects[projectId] ??
            projectPolicySchema.parse({ action: settings.defaultAction })
          ).tests;
          patch.tests = {
            ...tests,
            ...(input.gateCommand !== undefined
              ? { gateCommand: input.gateCommand }
              : {}),
            ...(input.gateRequiredEnv !== undefined
              ? { gateRequiredEnv: input.gateRequiredEnv }
              : {}),
            ...(input.gateEnv !== undefined ? { gateEnv: input.gateEnv } : {}),
            ...(input.gateSetupCommand !== undefined
              ? { gateSetupCommand: input.gateSetupCommand }
              : {}),
            ...(input.gateRiskPaths !== undefined
              ? { gateRiskPaths: input.gateRiskPaths }
              : {}),
            ...(input.gateRunIn !== undefined
              ? { gateRunIn: input.gateRunIn }
              : {}),
          };
        }
        const current =
          settings.projects[projectId] ??
          projectPolicySchema.parse({ action: settings.defaultAction });
        const changesPolicy = Object.keys(patch).length > 0;
        const policy = projectPolicySchema.parse({ ...current, ...patch });
        const saved = await board().setAssistantSettings(
          assistantSettingsSchema.parse({
            ...settings,
            // A call that changes nothing gives the project no policy of its own.
            projects:
              changesPolicy || settings.projects[projectId]
                ? { ...settings.projects, [projectId]: policy }
                : settings.projects,
          }),
        );
        const name =
          saved.projects.find((p) => p.id === projectId)?.name ?? projectId;
        return text(
          `${name} (${projectId}): action ${policy.action}${policy.observe ? " (observe)" : ""}, pipeline ${board().projectPipelineId(projectId)}, base branch ${policy.baseBranch || "the project's current branch"}, check command ${policy.verifyCommand || "none"}, auto-fixes ${policy.autoFixes}, package gate ${policy.tests.gateCommand || policy.verifyCommand || "none"}, gate env ${policy.tests.gateRequiredEnv.join(", ") || "none"}, risk paths ${policy.tests.gateRiskPaths.join(", ") || "none"}.`,
        );
      },
    }),
    define({
      name: "board_set_default_action",
      description:
        "Change the delivery action of projects with no policy of their own: review, prepare-pr, notify or nothing (merge is never a default). Returns the new default.",
      input: z.object({ action: z.enum(ASSISTANT_DEFAULT_ACTIONS) }),
      async execute({ action }) {
        const settings = board().assistantSettings().settings;
        const saved = await board().setAssistantSettings(
          assistantSettingsSchema.parse({ ...settings, defaultAction: action }),
        );
        return text(`Default action: ${saved.settings.defaultAction}.`);
      },
    }),
    define({
      name: "board_run_orchestrator",
      description:
        "Run an orchestrator now (Run now): it takes one batch from Ready to start.",
      input: z.object({ orchestratorId: z.string() }),
      async execute({ orchestratorId }) {
        // CUSTOM(scoped-pm)
        const found = board()
          .snapshot()
          .orchestrators.find((o) => o.id === orchestratorId);
        if (found && !orchestratorAllowed(found))
          throw new Error(
            `Orchestrator "${found.name}" belongs to ${view().ownerName(found.projectId)}`,
          );
        await board().mutate(
          {
            action: "orchestrator-run",
            id: orchestratorId,
            // CUSTOM(scoped-pm): the run takes only this PM's tasks, even from an all-projects worker.
            scope: scopeId,
          },
          "assistant",
        ); // CUSTOM(assistant-cards): the history's `by`
        return text(`Orchestrator ${orchestratorId} is running.`);
      },
    }),
    define({
      name: "board_reload_plugin",
      description:
        "Reload the Workboard plugin after its code or settings changed. The reload runs when this turn ends, so board tools keep working for the rest of the turn; the new code is live on the next turn. Use this instead of running `plugin reload` yourself: a direct reload retires the board tools until the next message.",
      input: z.object({}),
      async execute() {
        if (!board().requestPluginReload())
          return text(
            "No Project Manager chat is open, so there is no turn to wait for; reload the plugin yourself.",
          );
        return text(
          "The plugin will reload when this turn ends. Board tools keep working until then.",
        );
      },
    }),
    define({
      name: "board_history",
      description:
        "The Project Manager's history, newest first, one line per event.",
      input: z.object({
        limit: z.number().int().min(1).max(50).default(20),
        taskId: z.string().optional().describe(TASK_ID_HINT),
        projectId: z.string().optional().describe("A project's id or name"),
      }),
      async execute(input) {
        const projectId = input.projectId
          ? resolveProject(input.projectId)
          : null;
        // CUSTOM(task-numbers): resolve a short number, but keep an id of a removed task.
        const taskId = input.taskId
          ? (resolveTaskReference(board().snapshot().cards, input.taskId)?.id ??
            input.taskId)
          : null;
        // CUSTOM(scoped-pm): events of other PMs' projects are left out; read more pages to fill the limit.
        const v = view();
        const events: HistoryEvent[] = [];
        let cursor: string | null = null;
        for (let pages = 0; pages < (v.filtering ? 10 : 1); pages++) {
          const page = await history.list({
            cursor,
            limit: v.filtering ? 50 : input.limit,
            projectId,
            orchestratorId: null,
            taskId,
            kinds: [],
            from: null,
            to: null,
          });
          events.push(...page.events.filter((e) => v.allows(e.projectId)));
          cursor = page.nextCursor;
          if (!cursor || events.length >= input.limit) break;
        }
        return text(
          events
            .slice(0, input.limit)
            .map(
              (e) =>
                `${e.at} | ${e.kind} | ${e.taskTitle} (${e.taskId}) | ${e.text}`,
            )
            .join("\n") || "No events.",
        );
      },
    }),
    define({
      name: "board_read_agent",
      description:
        "Read the last messages of an agent this board started for a task.",
      input: z.object({
        agentId: z.string(),
        limit: z.number().int().min(1).max(40).default(15),
      }),
      async execute({ agentId, limit }) {
        if (!managedAgent(agentId))
          throw new Error(
            "This agent is not managed by the board; only task agents can be read",
          );
        // CUSTOM(scoped-pm): the agent's task must be one this chat may touch.
        if (view().filtering) {
          const data = board().assistantSource().data;
          const taskId =
            Object.entries(data.orchestrations).find(
              ([, o]) => o.agentId === agentId,
            )?.[0] ??
            Object.entries(data.assistant.attempts).find(([, list]) =>
              list.some((a) => a.agentId === agentId),
            )?.[0];
          const found = taskId
            ? board()
                .snapshot()
                .cards.find((c) => c.id === taskId)
            : undefined;
          const refusal = found
            ? view().refusal(taskLabel(found), found.projectId)
            : null;
          if (refusal) throw new Error(refusal);
        }
        const conversation = await readConversation(
          board().assistantSource(),
          agentId,
          board().assistantTimeline(agentId),
          { before: null, limit: Math.max(limit * 4, 50) },
        );
        const messages = conversation.items
          .filter((item) => item.kind === "user" || item.kind === "assistant")
          .slice(-limit);
        return text(
          messages.map((item) => `[${item.kind}] ${item.text}`).join("\n\n") ||
            "No messages yet.",
        );
      },
    }),
    // CUSTOM(pm-board): the Project Manager's own board. Investigation, proposals and decisions
    // with the user live here; these tools never create a task, a workspace or an agent.
    define({
      name: "pm_card_create",
      description:
        'Create a card on your own Project Manager board (the Decisões tab), apart from the task board. kind: "investigation" (something you are looking into, starts in Investigating), "proposal" (a choice the user must make: put question, options with gains and costs, and recommend one; it waits in "Esperando você"; to suggest a package grouping, set action "select-tasks" with the ticket ids in taskIds, and the card shows "Select these tickets" and "Ignore" — selecting only marks the tickets and opens the package menu, so never create the package yourself), "decision" (a call you already made on your own; pass decision and it starts Decided with decidedBy pm) or "notice" (information the user should track). Never create a card for every event: only what the user should track. Code tasks and code reviews are not PM cards: they stay on the task board (board_create_task). taskIds/reportIds link the card to tasks and their Reports tickets. ' +
        // CUSTOM(factory): ticket 12
        `userOnlyReason: on a proposal, why the decision is the user's; it is refused when the linked tasks' projects' presets leave it to you. ${AUTONOMY_RULE}`,
      input: z.object({
        kind: pmCardKindSchema,
        title: z.string().min(1).max(500),
        question: z.string().max(5000).nullable().default(null),
        options: z.array(pmCardOptionSchema).max(8).default([]),
        recommend: z.string().max(40).nullable().default(null),
        action: pmCardActionSchema.nullable().default(null),
        why: z.string().max(2000).nullable().default(null),
        findings: z.string().max(20000).default(""),
        decision: z.string().max(5000).nullable().default(null),
        taskIds: z.array(z.string()).max(50).default([]),
        reportIds: z.array(z.string()).max(50).default([]),
        packageIds: z.array(z.string()).max(50).default([]),
        // CUSTOM(factory); COMPAT(factory-pipelines): added in ticket 13 (2026-11-22), remove after 2027-02-20 once the factory cutover is done: the live PM may still say fresh-agent
        userOnlyReason: storedUserOnlyReasonSchema.nullable().default(null),
      }),
      async execute(input) {
        refuseLinkedTasks(input.taskIds); // CUSTOM(scoped-pm)
        const card = await board().pmCardCreate(
          {
            ...(scopeId ? { scope: scopeId } : {}), // CUSTOM(scoped-pm): a scoped chat's cards carry its scope
            userOnlyReason: input.userOnlyReason,
            kind: input.kind,
            title: input.title,
            question: input.question,
            options: input.options,
            recommend: input.recommend,
            action: input.action,
            why: input.why,
            findings: input.findings,
            decision: input.decision,
            links: {
              taskIds: input.taskIds,
              reportIds: input.reportIds,
              packageIds: input.packageIds,
            },
          },
          "pm", // CUSTOM(factory): the #165 refusal applies to the PM's own proposals
        );
        return text(
          `Created PM card ${card.id} (${card.kind}, ${card.status}): "${card.title}".`,
        );
      },
    }),
    define({
      name: "pm_card_update",
      description:
        'Update one of your PM cards: title, question, options, recommendation, findings, decision, answer, links or status. Use status "waiting" when an investigation now needs the user, and status "decided" with decision and decidedBy "pm" when you decide alone; the board records who decided and when. Closing a proposal or a decision needs a non-empty decision or answer. Replacing the options drops a recommendation that names none of them.',
      input: z.object({
        id: z.string(),
        title: z.string().min(1).max(500).optional(),
        question: z.string().max(5000).nullable().optional(),
        options: z.array(pmCardOptionSchema).max(8).optional(),
        recommend: z.string().max(40).nullable().optional(),
        why: z.string().max(2000).nullable().optional(),
        findings: z.string().max(20000).optional(),
        decision: z.string().max(5000).nullable().optional(),
        answer: z.string().max(5000).nullable().optional(),
        status: pmCardStatusSchema.optional(),
        decidedBy: z.enum(["pm", "user"]).optional(),
        taskIds: z.array(z.string()).max(50).optional(),
        reportIds: z.array(z.string()).max(50).optional(),
        packageIds: z.array(z.string()).max(50).optional(),
      }),
      async execute(input) {
        const current = ownPmCard(input.id);
        if (!current) throw new Error(`No PM card with id ${input.id}.`);
        refuseLinkedTasks(input.taskIds); // CUSTOM(scoped-pm)
        const links =
          input.taskIds || input.reportIds || input.packageIds
            ? {
                taskIds: input.taskIds ?? current.links.taskIds,
                reportIds: input.reportIds ?? current.links.reportIds,
                packageIds: input.packageIds ?? current.links.packageIds,
              }
            : undefined;
        const card = await board().pmCardUpdate(input.id, {
          title: input.title,
          question: input.question,
          options: input.options,
          recommend: input.recommend,
          why: input.why,
          findings: input.findings,
          decision: input.decision,
          answer: input.answer,
          status: input.status,
          decidedBy: input.decidedBy,
          links,
        });
        return text(
          `Updated PM card ${card.id}: ${card.kind}, ${card.status}.`,
        );
      },
    }),
    define({
      name: "pm_card_decide",
      description: `Record a decision on one of your PM cards, with the decision text or the answer. Pass a non-empty decision or answer, or one of the card's options; a proposal or a decision is never closed empty. decidedBy is "pm" (the default) when the call is yours, and "user" when the user answered by typing in the chat. ${PM_CHAT_SYNC_RULE} A card the user already decided is refused: ask the user to reopen it to change it.`,
      input: z.object({
        id: z.string(),
        decision: z.string().max(5000).nullable().optional(),
        answer: z.string().max(5000).nullable().optional(),
        answerOptionId: z.string().max(40).nullable().default(null),
        // CUSTOM(pm-chat-sync): "user" when the user answered by typing in the chat.
        decidedBy: z.enum(["pm", "user"]).default("pm"),
      }),
      async execute({ id, decision, answer, answerOptionId, decidedBy }) {
        if (!decision?.trim() && !answer?.trim() && !answerOptionId)
          throw new Error(
            "Pass a non-empty decision or answer: a PM card cannot be decided without one.",
          );
        // CUSTOM(pm-chat-sync): an answer from the card or from a chat button is already recorded
        // as the user's; deciding it again would write over what the user chose.
        const current = ownPmCard(id); // CUSTOM(scoped-pm)
        if (current?.status === "decided" && current.decidedBy === "user")
          throw new Error(
            `PM card ${id} is already decided by the user${current.decidedAt ? ` (${current.decidedAt})` : ""}: nothing to record. To change it, ask the user to reopen it.`,
          );
        const card = await board().pmCardDecide(id, {
          optionId: answerOptionId,
          decision,
          answer,
          by: decidedBy,
        });
        return text(`Decided PM card ${card.id}: "${card.decision ?? ""}".`);
      },
    }),
    define({
      name: "pm_card_archive",
      description:
        "Archive one of your PM cards. Nothing is deleted; an archived card stays in the Arquivado column.",
      input: z.object({ id: z.string() }),
      async execute({ id }) {
        ownPmCard(id); // CUSTOM(scoped-pm)
        const card = await board().pmCardArchive(id);
        return text(`Archived PM card ${card.id}: "${card.title}".`);
      },
    }),
    // CUSTOM(packages): packages group tickets that already exist and run the full suite once per
    // package. The PM creates and moves them only when the user asks; on its own it suggests.
    define({
      name: "board_package_create",
      description:
        "Create a package: a group of existing tickets of one project whose full suite runs once, by script, instead of once per ticket. Create it only when the user asks. To suggest a grouping on your own, create a proposal card with the task ids instead (the user accepts it on the task board). A package needs a name and a project; everything else has a default.",
      input: z.object({
        name: z.string().trim().min(1).max(80),
        projectId: z.string().min(1),
        taskIds: z.array(z.string()).max(200).default([]),
      }),
      async execute(input) {
        // CUSTOM(scoped-pm)
        if (view().filtering) resolveProject(input.projectId);
        refuseLinkedTasks(input.taskIds);
        await board().mutate(
          {
            action: "package-create",
            name: input.name,
            projectId: input.projectId,
            taskIds: input.taskIds,
          },
          "assistant",
        );
        const pkg = board()
          .snapshot()
          .packages.filter(
            (item) =>
              item.name === input.name && item.projectId === input.projectId,
          )
          .at(-1);
        return text(
          `Created package ${pkg ? pkg.id : input.name} with ${input.taskIds.length} ticket(s).`,
        );
      },
    }),
    define({
      name: "board_package_update",
      description:
        "Update a package: name, color, trigger (night, onClose, everyMerges), gate override, tier policy, status or branch (the optional integration branch: its next merges go there and it merges into the base when the package closes; already merged tickets stay in the base). Closing a package is board_package_close.",
      input: z.object({
        packageId: z.string(),
        name: z.string().trim().min(1).max(80).optional(),
        color: z.enum(GROUP_COLORS).optional(),
        branch: z.string().trim().max(200).nullable().optional(),
        status: z.enum(["open", "closed"]).optional(),
        night: z.boolean().optional(),
        onClose: z.boolean().optional(),
        everyMerges: z.number().int().min(1).max(100).nullable().optional(),
        gate: packageGateSchema.nullable().optional(),
        tierPolicy: z.object({ escalateOnRisk: z.boolean() }).optional(),
      }),
      async execute(input) {
        refusePackage(input.packageId); // CUSTOM(scoped-pm)
        const current = board()
          .snapshot()
          .packages.find((item) => item.id === input.packageId);
        if (!current) throw new Error(`No package with id ${input.packageId}.`);
        await board().mutate(
          {
            action: "package-update",
            packageId: input.packageId,
            name: input.name,
            color: input.color,
            branch: input.branch,
            status: input.status,
            gate: input.gate,
            tierPolicy: input.tierPolicy,
            trigger:
              input.night === undefined &&
              input.onClose === undefined &&
              input.everyMerges === undefined
                ? undefined
                : {
                    night: input.night ?? current.trigger.night,
                    onClose: input.onClose ?? current.trigger.onClose,
                    everyMerges:
                      input.everyMerges === undefined
                        ? current.trigger.everyMerges
                        : input.everyMerges,
                  },
          },
          "assistant",
        );
        return text(`Updated package ${input.packageId}.`);
      },
    }),
    define({
      name: "board_package_assign",
      description:
        "Add tickets to a package. A ticket is in at most one package; assigning moves it. All tickets must belong to the package's project.",
      input: z.object({
        packageId: z.string(),
        taskIds: z.array(z.string()).min(1).max(200),
      }),
      async execute(input) {
        refusePackage(input.packageId); // CUSTOM(scoped-pm)
        refuseLinkedTasks(input.taskIds);
        await board().mutate(
          {
            action: "package-assign",
            packageId: input.packageId,
            taskIds: input.taskIds,
          },
          "assistant",
        );
        return text(
          `Added ${input.taskIds.length} ticket(s) to package ${input.packageId}.`,
        );
      },
    }),
    define({
      name: "board_package_remove",
      description:
        "Remove tickets from their package; they go back to the default full level.",
      input: z.object({ taskIds: z.array(z.string()).min(1).max(200) }),
      async execute(input) {
        refuseLinkedTasks(input.taskIds); // CUSTOM(scoped-pm)
        await board().mutate(
          { action: "package-remove", taskIds: input.taskIds },
          "assistant",
        );
        return text(
          `Removed ${input.taskIds.length} ticket(s) from their package.`,
        );
      },
    }),
    define({
      name: "board_package_close",
      description:
        "Close a package. It stops taking tickets and runs its gate on close when runGate is true (the default).",
      input: z.object({
        packageId: z.string(),
        runGate: z.boolean().default(true),
      }),
      async execute(input) {
        refusePackage(input.packageId); // CUSTOM(scoped-pm)
        await board().mutate(
          {
            action: "package-close",
            packageId: input.packageId,
            runGate: input.runGate,
          },
          "assistant",
        );
        return text(`Closed package ${input.packageId}.`);
      },
    }),
    define({
      name: "board_package_propose_close",
      description:
        'Propose closing a package on your own board with a "Close the package?" proposal card. It does not close it: the user decides, and you close it only after they choose close. Use it when every ticket is merged or the package has no work left. One open proposal per package.',
      input: z.object({ packageId: z.string() }),
      async execute(input) {
        refusePackage(input.packageId); // CUSTOM(scoped-pm)
        const pkg = board()
          .snapshot()
          .packages.find((item) => item.id === input.packageId);
        if (!pkg) throw new Error(`No package with id ${input.packageId}.`);
        if (pkg.status !== "open")
          throw new Error(`Package ${pkg.name} is already closed.`);
        const exists = pmCardsOfScope(
          board().pmCards(),
          scopeId ?? undefined,
        ).some(
          (card) =>
            card.kind === "proposal" &&
            card.status === "waiting" &&
            card.links.packageIds.includes(pkg.id) &&
            card.title.toLowerCase().startsWith("close package"),
        );
        if (exists)
          return text(
            `Package ${pkg.name} already has an open close proposal.`,
          );
        const card = await board().pmCardCreate({
          ...(scopeId ? { scope: scopeId } : {}), // CUSTOM(scoped-pm)
          kind: "proposal",
          title: `Close package ${pkg.name}?`,
          question: `${pkg.merged} of ${pkg.total} tickets are merged. Close the package${pkg.branch ? ` and merge its branch ${pkg.branch} into the base` : ""}?`,
          options: [
            {
              id: "close",
              label: "Close the package",
              gains:
                "It stops taking tickets and its branch, if any, merges into the base.",
              costs: "No more tickets can be added to it.",
            },
            {
              id: "keep",
              label: "Keep it open",
              gains: "It keeps taking tickets.",
              costs: "The package and its gate stay open.",
            },
          ],
          recommend: "close",
          findings: `Package: ${pkg.name} (${pkg.id}). ${pkg.merged} of ${pkg.total} merged, ${pkg.total - pkg.merged} open.${pkg.branch ? ` Integration branch: ${pkg.branch}.` : ""}`,
          links: { taskIds: [], reportIds: [], packageIds: [pkg.id] },
        });
        return text(
          `Proposed closing package ${pkg.name}: PM card ${card.id}.`,
        );
      },
    }),
    define({
      name: "board_run_package_gate",
      description:
        "Run a package's gate now, by script (no agent). It runs in the background; board_package_history shows the result.",
      input: z.object({ packageId: z.string() }),
      async execute(input) {
        refusePackage(input.packageId); // CUSTOM(scoped-pm)
        await board().mutate(
          { action: "package-run-gate", packageId: input.packageId },
          "assistant",
        );
        return text(`Started the gate of package ${input.packageId}.`);
      },
    }),
    define({
      name: "board_package_history",
      description:
        "Read a package's gate runs: when, trigger, result, duration and the suspected ticket.",
      input: z.object({ packageId: z.string() }),
      async execute(input) {
        refusePackage(input.packageId); // CUSTOM(scoped-pm)
        const runs = board().packageRuns(input.packageId);
        if (!runs.length) return text("No gate run yet.");
        return text(
          runs
            .map(
              (run) =>
                `${run.startedAt} · ${run.trigger} · ${run.status}${run.durationMs === null ? "" : ` · ${Math.round(run.durationMs / 1000)}s`}${run.suspectTaskId ? ` · suspect ${run.suspectTaskId}` : ""}`,
            )
            .join("\n"),
        );
      },
    }),
    define({
      name: "board_set_test_tier",
      description:
        "Change one ticket's test level with a reason: restricted (the suites of its area), gate (the package gate runs for it) or full. Only a ticket in a package can use restricted or gate. The board records the decision on its PM board.",
      input: z.object({
        taskId: z.string(),
        tier: testTierSchema,
        reason: z.string().max(2000).default(""),
      }),
      async execute(input) {
        const current = card(input.taskId);
        await board().mutate(
          {
            action: "set-test-tier",
            taskId: current.id,
            tier: input.tier,
            reason: input.reason,
          },
          "assistant",
        );
        await board().pmCardCreate({
          ...(scopeId ? { scope: scopeId } : {}), // CUSTOM(scoped-pm)
          kind: "decision",
          title: `#${current.number} moved to ${input.tier}`,
          decision:
            input.reason.trim() ||
            `The Project Manager moved this ticket to the ${input.tier} level.`,
          links: {
            taskIds: [current.id],
            reportIds: [],
            packageIds: current.packageId ? [current.packageId] : [],
          },
        });
        return text(`Set #${current.number} to ${input.tier}.`);
      },
    }),
  ];
  // CUSTOM(scoped-pm): a scoped PM has no global settings, plugin reload or quick messages.
  return scopeId
    ? tools.filter((tool) => !SCOPED_EXCLUDED_TOOLS.has(tool.name))
    : tools;
}
