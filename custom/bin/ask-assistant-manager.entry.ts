// CUSTOM(assistant-manager): the `ask` of custom/plugins/assistant-manager/bin/ask-assistant-manager,
// bundled like paseo-speech. It connects first and reads the message from stdin after, so the voice
// key starts it while the user is still talking and the message leaves the moment it is written.
// An empty message sends nothing.
import { parseArgs } from "node:util";
import { connectToDaemon } from "../../packages/cli/src/utils/client.js";

const PLUGIN = "assistant-manager";
const WAIT_MS = 25_000; // A plugin RPC lasts at most 30 s.
const EXIT = { ok: 0, "needs-input": 2, error: 1 } as const;

interface Answer {
  id: string | null;
  status: keyof typeof EXIT | "pending";
  message: string;
}
async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks).toString("utf8").trim();
}

const problem = (message: string) => ({
  id: null,
  status: "error" as const,
  message,
  agentId: null,
  sentAt: new Date().toISOString(),
  link: null,
});

const { values: options } = parseArgs({
  options: {
    home: { type: "string" },
    source: { type: "string", default: "cli" },
    model: { type: "string" },
    timeout: { type: "string", default: "90" },
  },
});

async function ask(): Promise<Answer | null> {
  const connecting = connectToDaemon({ target: { kind: "instance", home: options.home! } });
  connecting.catch(() => undefined); // Reported below, once there is something to send.
  const text = await readStdin();
  if (!text) return null;
  const deadline = Date.now() + Number(options.timeout) * 1_000;
  let sent = false;
  try {
    const client = await connecting;
    let answer = (await client.invokePluginRpc(PLUGIN, "assistant-manager.ask", {
      text,
      source: options.source,
      waitMs: WAIT_MS,
      ...(options.model ? { model: options.model } : {}),
    })) as Answer;
    sent = true;
    while (answer.status === "pending") {
      if (Date.now() >= deadline)
        return { ...answer, status: "ok", message: "Ainda estou trabalhando; veja a conversa." };
      answer = (await client.invokePluginRpc(PLUGIN, "assistant-manager.ask.get", {
        id: answer.id,
        waitMs: WAIT_MS,
      })) as Answer;
    }
    return answer;
  } catch (error) {
    process.stderr.write(`${JSON.stringify(error, Object.getOwnPropertyNames(error ?? {}))}\n`);
    return problem(
      sent
        ? "Perdi o daemon enquanto esperava o Assistant Manager"
        : "Não consegui chamar o Assistant Manager (o daemon está ligado?)",
    );
  }
}

const answer = await ask();
if (answer) process.stdout.write(`${JSON.stringify(answer, null, 2)}\n`);
process.exit(answer && answer.status !== "pending" ? EXIT[answer.status] : 0);
