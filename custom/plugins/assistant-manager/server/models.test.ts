import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { isFree, MODELS, Models } from "./models";

const idle = { live: { state: "idle", queued: 0 }, requests: [] };
const busy = { live: { state: "generating", queued: 0 } };
const keys = (models: { key: string }[]) => models.map(({ key }) => key);

describe("isFree", () => {
  it("is busy while generating, queued, or between someone else's requests", () => {
    expect(isFree(busy, 0, 1000)).toBe(false);
    expect(isFree({ live: { state: "idle", queued: 1 } }, 0, 1000)).toBe(false);
    expect(isFree({ ...idle, requests: [{ time: 990 }] }, 0, 1000)).toBe(false);
  });
  it("is free after a quiet time, or when the last request was ours", () => {
    expect(isFree({ ...idle, requests: [{ time: 980 }] }, 0, 1000)).toBe(true);
    expect(isFree({ ...idle, requests: [{ time: 999 }] }, 999.5, 1000)).toBe(true);
  });
});

describe("Models", () => {
  let directory: string;
  beforeEach(async () => {
    directory = await mkdtemp(path.join(tmpdir(), "am-models-"));
  });
  afterEach(() => rm(directory, { recursive: true, force: true }));
  const create = (metrics: object | null) =>
    new Models(path.join(directory, "models.json"), async () => {
      if (!metrics) throw new Error("down");
      return metrics;
    });

  it("follows the order when the local model is free", async () => {
    expect(keys(await create(idle).candidates())).toEqual(["qwen", "deepseek", "opus", "sol"]);
  });
  it.each([busy, null])("leaves the local model for last when busy or off", async (metrics) => {
    expect(keys(await create(metrics).candidates())).toEqual(["deepseek", "opus", "sol", "qwen"]);
  });
  it("rests a failed model and starts at the announced one", async () => {
    const models = create(busy);
    models.failed(MODELS[1], "Free usage limit reached");
    expect(keys(await models.candidates("deepseek"))).toEqual(["opus", "sol", "qwen"]);
    await models.publish();
    const saved = JSON.parse(await readFile(path.join(directory, "models.json"), "utf8"));
    expect(saved.models[1].blockedUntil).toBeGreaterThan(Date.now() / 1000 + 20 * 60);
  });
  it("keeps every label within the popup's 15 characters", () => {
    for (const { label } of MODELS) expect(label.length).toBeLessThanOrEqual(15);
  });
});
