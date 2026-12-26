import assert from "node:assert/strict";
import { test } from "node:test";
import { freshInput, providerSemantics, usageSemantics } from "./semantics.ts";

test("semantics lookup matches provider first, then model, else null", () => {
  assert.deepEqual(usageSemantics("claude-tokenrouter", null), { inputIncludesCached: false });
  assert.deepEqual(usageSemantics("codex-tokenrouter", null), { inputIncludesCached: true });
  assert.deepEqual(usageSemantics(null, "gpt-5.6-sol"), { inputIncludesCached: true });
  assert.deepEqual(usageSemantics("some-router", "claude-fable-5"), { inputIncludesCached: false });
  assert.equal(usageSemantics("mystery-provider", "mystery-model"), null);
  assert.equal(usageSemantics(null, null), null);
});

test("freshInput subtracts cache reads for inclusive-input providers", () => {
  const codex = usageSemantics("codex-tokenrouter", null);
  // Real gpt-5.6-sol turn: inputTokens counts the whole prompt, cache hits included.
  assert.equal(freshInput(codex, 213818, 213252), 566);
  assert.equal(freshInput(codex, 100, null), 100);
  assert.equal(freshInput(codex, null, 5000), null);
  // Clamped rather than negative if a provider ever over-reports cache reads.
  assert.equal(freshInput(codex, 100, 150), 0);
});

test("freshInput passes through for exclusive-input and unknown providers", () => {
  const claude = usageSemantics("claude-tokenrouter", null);
  assert.equal(freshInput(claude, 78, 2_974_078), 78);
  assert.equal(freshInput(null, 78, 2_974_078), 78);
  assert.equal(freshInput(null, null, null), null);
});

test('cache writes are separate from fresh input only for inclusive providers', () => {
  assert.equal(freshInput(usageSemantics('codex', null), 100, 60, 30), 10);
  assert.equal(freshInput(usageSemantics('claude', null), 10, 60, 30), 10);
  assert.equal(freshInput(null, 100, 60, 30), 100);
});

test('OpenCode reports whole-session cumulative token counters', () => {
  // Verified against real ee68615e records: output grew 81 -> 308 -> ... -> 6593
  // within one session, so a turn's tokens are a delta against the previous turn.
  assert.deepEqual(providerSemantics('opencode'), { tokens: 'session', cost: 'unknown' });
  // input stayed below cached (78991 < 762485): cache reads are a separate counter.
  assert.deepEqual(usageSemantics('opencode', null), { inputIncludesCached: false });
  assert.equal(freshInput(usageSemantics('opencode', null), 78_991, 762_485), 78_991);
});
