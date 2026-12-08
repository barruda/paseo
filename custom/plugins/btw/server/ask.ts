import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { RpcInput } from "@getpaseo/plugin";
import type { PluginHandlerContext } from "@getpaseo/plugin/server";
import {
  answeredData,
  type askBtwRpc,
  BTW_TIMELINE_KIND,
  BTW_TIMELINE_VERSION,
  type BtwFollowUp,
  type BtwTimelineData,
  type followUpBtwRpc,
  imageFileNames,
  remainingAnswerChars,
  splitImages,
  threadHistory,
  TLDR_PROMPT,
  TLDR_QUESTION,
} from "../shared/btw";

// The last state of each card, so follow-ups sent in quick succession build on each other.
const cards = new Map<string, BtwTimelineData>();

function cardPublisher(
  paseo: PluginHandlerContext["paseo"],
  agentId: string,
  id: string
) {
  const agent = paseo.agents.ref(agentId);
  return {
    agent,
    publish(data: BtwTimelineData) {
      cards.set(id, data);
      return agent.timeline.append({
        type: "plugin",
        id,
        kind: BTW_TIMELINE_KIND,
        version: BTW_TIMELINE_VERSION,
        data,
      });
    },
  };
}

function errorAnswer(error: unknown) {
  return {
    answer: null,
    error: error instanceof Error ? error.message : String(error),
  };
}

export async function askBtw(
  input: RpcInput<typeof askBtwRpc>,
  { paseo }: PluginHandlerContext
): Promise<{ id: string }> {
  const id = `btw-${randomUUID()}`;
  const { agent, publish } = cardPublisher(paseo, input.agentId, id);
  const images = input.images ?? [];
  const fileNames = imageFileNames(images);
  const { prompt, images: seen } = splitImages(
    input.question,
    images.map((image, index) => ({
      data: image.data,
      mimeType: image.mimeType,
      fileName: fileNames[index]!,
    }))
  );
  const asked: BtwTimelineData = {
    id,
    question: input.question,
    ...(fileNames.length > 0 ? { fileNames } : {}),
    status: "asking",
    answer: null,
    error: null,
    askedAt: new Date().toISOString(),
    durationMs: null,
  };
  await publish(asked);
  const startedAt = Date.now();
  void agent
    .askSideQuestion(prompt, {
      images: seen,
      thinkingOptionId: input.thinkingOptionId,
    })
    .catch(errorAnswer)
    .then((result) =>
      publish(answeredData(asked, result, Date.now() - startedAt))
    )
    .catch((error: unknown) =>
      console.error(`[btw] failed to append timeline row ${id}`, error)
    );
  return { id };
}

const MAX_FILE_CHARS = 64 * 1024;

/**
 * Text files go into the question; images the model reads go as images. Binary files, and
 * images it cannot read, go in as a note.
 */
export async function prepareQuestion(
  question: string,
  files: RpcInput<typeof followUpBtwRpc>["files"]
): Promise<{ prompt: string; images: { data: string; mimeType: string }[] }> {
  const parts = [question];
  const images: { fileName: string; mimeType: string; data: string }[] = [];
  for (const file of files) {
    const bytes = await readFile(file.path);
    if (file.mimeType.toLowerCase().startsWith("image/")) {
      images.push({ ...file, data: bytes.toString("base64") });
      continue;
    }
    if (bytes.includes(0)) {
      parts.push(`[Attached binary file ${file.fileName}: not included.]`);
      continue;
    }
    const text = bytes.toString("utf8");
    const body =
      text.length > MAX_FILE_CHARS
        ? `${text.slice(0, MAX_FILE_CHARS)}\n[… cut]`
        : text;
    parts.push(
      `<attached_file name="${file.fileName}">\n${body}\n</attached_file>`
    );
  }
  return splitImages(parts.join("\n\n"), images);
}

export async function followUpBtw(
  input: RpcInput<typeof followUpBtwRpc>,
  { paseo }: PluginHandlerContext
): Promise<{ ok: true }> {
  const { agent, publish } = cardPublisher(paseo, input.agentId, input.cardId);
  const card = cards.get(input.cardId) ?? input.card;
  const isTldr = input.kind === "tldr";
  const question = isTldr ? TLDR_QUESTION : input.question.trim();
  if (!question) throw new Error("Type a follow-up question.");
  const { prompt, images } = isTldr
    ? { prompt: TLDR_PROMPT, images: [] }
    : await prepareQuestion(question, input.files);
  const history = threadHistory(card);
  const asked: BtwFollowUp = {
    kind: input.kind,
    question,
    fileNames: input.files.map((file) => file.fileName),
    status: "asking",
    answer: null,
    error: null,
    askedAt: new Date().toISOString(),
    durationMs: null,
  };
  const index = card.followUps?.length ?? 0;
  await publish({ ...card, followUps: [...(card.followUps ?? []), asked] });
  const startedAt = Date.now();
  void agent
    .askSideQuestion(prompt, {
      history,
      images,
      thinkingOptionId: input.thinkingOptionId,
    })
    .catch(errorAnswer)
    .then((result) => {
      const latest = cards.get(input.cardId) ?? card;
      const followUps = [...(latest.followUps ?? [])];
      followUps[index] = answeredData(
        asked,
        result,
        Date.now() - startedAt,
        remainingAnswerChars(latest)
      );
      return publish({ ...latest, followUps });
    })
    .catch((error: unknown) =>
      console.error(
        `[btw] failed to append timeline row ${input.cardId}`,
        error
      )
    );
  return { ok: true };
}
