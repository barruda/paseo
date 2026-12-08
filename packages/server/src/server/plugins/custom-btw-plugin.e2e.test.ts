// CUSTOM(btw): exercises custom/plugins/btw against a real daemon.
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, expect, test } from "vitest";
import { DaemonClient } from "../test-utils/daemon-client.js";
import { createTestPaseoDaemon } from "../test-utils/paseo-daemon.js";

const pluginDirectory = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../../../custom/plugins/btw",
);
const roots: string[] = [];

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

interface BtwRow {
  status: string;
  followUps?: { status: string }[];
}

function isSettled(row: BtwRow): boolean {
  return [row, ...(row.followUps ?? [])].every((turn) => turn.status !== "asking");
}

async function waitForBtwRow(
  client: DaemonClient,
  agentId: string,
  id: string,
  followUps = 0,
): Promise<Record<string, unknown>> {
  const deadline = Date.now() + 15_000;
  let last: Record<string, unknown> | undefined;
  while (Date.now() < deadline) {
    const timeline = await client.fetchAgentTimeline(agentId, { projection: "projected" });
    const row = timeline.entries
      .map((entry) => entry.item)
      .find((item) => item.type === "plugin" && item.kind === "btw" && item.id === id);
    if (row?.type === "plugin") {
      last = row.data as Record<string, unknown>;
      const data = last as unknown as BtwRow;
      if (isSettled(data) && (data.followUps?.length ?? 0) >= followUps) return last;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`btw row never answered; last: ${JSON.stringify(last)}`);
}

test("answers a side question in a plugin row and leaves the agent's history alone", async () => {
  const workspace = await mkdtemp(path.join(tmpdir(), "paseo-btw-"));
  roots.push(workspace);
  const daemon = await createTestPaseoDaemon();
  const client = new DaemonClient({ url: `ws://127.0.0.1:${daemon.port}/ws`, appVersion: "0.4.0" });
  try {
    await client.connect();
    await client.patchDaemonConfig({ pluginsEnabled: true });
    await expect(client.installDirectoryPlugin(pluginDirectory)).resolves.toMatchObject({
      id: "btw",
      status: "running",
    });
    const agent = await client.createAgent({ provider: "claude", cwd: workspace });

    const direct = await client.askAgentSideQuestion(agent.id, "what changed?");
    expect(direct).toMatchObject({ answer: "side answer: what changed?", error: null });

    const asked = await client.invokePluginRpc("btw", "ask", {
      agentId: agent.id,
      question: "which files?",
    });
    const row = await waitForBtwRow(client, agent.id, (asked as { id: string }).id);
    expect(row).toMatchObject({
      question: "which files?",
      status: "answered",
      answer: "side answer: which files?",
      error: null,
    });

    // CUSTOM(btw-actions): follow-ups land in the same row and carry the thread as history.
    const cardId = (asked as { id: string }).id;
    const notes = path.join(workspace, "notes.txt");
    await writeFile(notes, "line from the file");
    await client.invokePluginRpc("btw", "follow-up", {
      agentId: agent.id,
      cardId,
      card: row,
      kind: "question",
      question: "and why?",
      files: [{ fileName: "notes.txt", mimeType: "text/plain", path: notes }],
    });
    const followed = await waitForBtwRow(client, agent.id, cardId, 1);
    expect(followed.followUps).toEqual([
      expect.objectContaining({
        kind: "question",
        question: "and why?",
        fileNames: ["notes.txt"],
        status: "answered",
        answer: expect.stringMatching(/and why\?[\s\S]*line from the file[\s\S]*\(after 1\)$/),
      }),
    ]);

    await client.invokePluginRpc("btw", "follow-up", {
      agentId: agent.id,
      cardId,
      card: followed,
      kind: "tldr",
      question: "",
      files: [],
    });
    const tldr = await waitForBtwRow(client, agent.id, cardId, 2);
    expect((tldr.followUps as { question: string; answer: string }[])[1]).toMatchObject({
      question: "TLDR",
      answer: expect.stringMatching(/^side answer: TLDR of your last answer.*\(after 2\)$/),
    });

    // CUSTOM(btw): images reach the provider as images, and the composer's effort with them.
    const png = { data: Buffer.from("not really a png").toString("base64"), mimeType: "image/png" };
    await expect(
      client.askAgentSideQuestion(agent.id, "what is in it?", {
        images: [png],
        thinkingOptionId: "high",
      }),
    ).resolves.toMatchObject({
      answer: "side answer: what is in it? [images: image/png] [effort: high]",
      error: null,
    });
    const withImage = await client.invokePluginRpc("btw", "ask", {
      agentId: agent.id,
      question: "describe this",
      images: [png],
      thinkingOptionId: "high",
    });
    const imageCardId = (withImage as { id: string }).id;
    const imageRow = await waitForBtwRow(client, agent.id, imageCardId);
    expect(imageRow).toMatchObject({
      question: "describe this",
      fileNames: ["image-1.png"],
      status: "answered",
      answer: "side answer: describe this [images: image/png] [effort: high]",
    });
    const shot = path.join(workspace, "shot.png");
    await writeFile(shot, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0x01]));
    const blob = path.join(workspace, "blob.bin");
    await writeFile(blob, Buffer.from([0x00, 0x01, 0x02]));
    const svg = path.join(workspace, "unsupported.svg");
    await writeFile(svg, "<svg>never send this body</svg>");
    await client.invokePluginRpc("btw", "follow-up", {
      agentId: agent.id,
      cardId: imageCardId,
      card: imageRow,
      kind: "question",
      question: "and this one?",
      files: [
        { fileName: "shot.png", mimeType: "image/png", path: shot },
        { fileName: "blob.bin", mimeType: "application/octet-stream", path: blob },
        { fileName: "unsupported.svg", mimeType: "image/svg+xml", path: svg },
      ],
      thinkingOptionId: "low",
    });
    const imageFollowUp = await waitForBtwRow(client, agent.id, imageCardId, 1);
    expect((imageFollowUp.followUps as { answer: string }[])[0]?.answer).toBe(
      "side answer: and this one?\n\n[Attached binary file blob.bin: not included.]" +
        "\n\n[Attached image unsupported.svg: image/svg+xml is not supported.]" +
        " (after 1) [images: image/png] [effort: low]",
    );

    const timeline = await client.fetchAgentTimeline(agent.id, { projection: "projected" });
    expect(timeline.entries.filter((entry) => entry.item.type === "user_message")).toEqual([]);

    const missing = await client.askAgentSideQuestion("no-such-agent", "hello?");
    expect(missing.answer).toBeNull();
    expect(missing.error).toEqual(expect.any(String));
  } finally {
    await client.close();
    await daemon.close();
  }
}, 60_000);
