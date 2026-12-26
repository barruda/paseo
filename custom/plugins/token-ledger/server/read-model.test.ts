import assert from "node:assert/strict";
import { test } from "node:test";
import { sessionDeltas } from "./read-model.ts";
import type { TurnRecord } from "../shared/ledger.ts";

const start = "2026-12-25T22:00:00.000Z";
const record = (id: string, provider: string, source: string, tokens: Partial<Pick<TurnRecord, "input" | "cached" | "output">>): TurnRecord => ({
  v: 1, id, agentId: "a", turnId: id, provider, model: "m",
  startedAt: start, endedAt: start, durationMs: 1000, status: "completed",
  input: null, cached: null, output: null, costUsd: null, sessionCostUsd: null,
  modelCalls: 1, quality: "partial", source,
  ...tokens,
});

test("legacy OpenCode totals become deltas against the previous legacy record", () => {
  // Real ee68615e figures: the stored "per-turn" numbers are whole-session totals.
  const [a, b, c] = sessionDeltas([
    record("a", "opencode", "turn_usage", { input: 28_269, cached: 0, output: 81 }),
    record("b", "opencode", "turn_usage", { input: 28_501, cached: 56_012, output: 308 }),
    record("c", "opencode", "turn_usage", { input: 28_515, cached: 84_565, output: 353 }),
  ]);
  assert.equal(a.output, 81); // chain start spans the session's beginning
  assert.equal(b.output, 227);
  assert.equal(b.cached, 56_012);
  assert.equal(c.output, 45);
  assert.equal(b.source, "session_delta");
  assert.equal(b.quality, "partial");
});

test("non-OpenCode records pass through and do not break the chain", () => {
  const [a, claude, b] = sessionDeltas([
    record("a", "opencode", "turn_usage", { input: 100, output: 10 }),
    record("x", "claude", "turn_usage", { input: 500, output: 50 }),
    record("b", "opencode", "turn_usage", { input: 150, output: 25 }),
  ]);
  assert.equal(a.output, 10);
  assert.equal(claude.output, 50);
  assert.equal(claude.source, "turn_usage");
  assert.equal(b.output, 15);
});

test("a reset counter trusts the fresh total", () => {
  const [, b] = sessionDeltas([
    record("a", "opencode", "turn_usage", { input: 5_000, output: 500 }),
    record("b", "opencode", "turn_usage", { input: 12, output: 3 }),
  ]);
  assert.equal(b.input, 12);
  assert.equal(b.output, 3);
});

test("already-finalized records pass through untouched", () => {
  const fixed = record("a", "opencode", "session_delta", { input: 10, output: 5 });
  const [out] = sessionDeltas([fixed]);
  assert.equal(out, fixed);
});
