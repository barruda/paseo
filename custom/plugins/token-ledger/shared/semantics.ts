/**
 * Providers disagree on what `inputTokens` means. Anthropic reports only the
 * fresh (uncached) prompt tokens, with cache reads separate; OpenAI-style
 * usage counts the whole prompt, cache hits included, so `inputTokens` already
 * contains `cachedInputTokens`. Paseo's AgentUsage passes both through without
 * defining which convention applies.
 *
 * The ledger stores values exactly as reported (so history can always be
 * reinterpreted) and normalizes at read time to the canonical form that loses
 * no information: input = ordinary input, cached = cache reads, cacheWrite =
 * cache creation when reported. Inclusive-input providers are converted
 * (input − cached − known writes); the reverse
 * direction would be unrecoverable, which is why Anthropic semantics is the
 * canonical one.
 *
 * Entries are added only after checking a real turn record against the
 * provider's documented counting rules (see AGENTS.md for the workflow).
 * Unknown providers get null and their numbers pass through unchanged —
 * displayed as reported, never guessed.
 */
export type UsageSemantics = {
  /** True when the provider's inputTokens already includes cachedInputTokens. */
  inputIncludesCached: boolean;
};

/**
 * Aggregation is a harness contract. A model name cannot establish it.
 *
 * `tokens: 'session'` means the harness reports whole-session cumulative
 * counters (OpenCode's `session.tokens.*`), so a turn's tokens are the delta
 * against the previous turn's totals. OpenCode's cost is cumulative too, but
 * its observed values are all zero for local models, so the cost contract is
 * left unverified rather than guessed.
 */
export function providerSemantics(provider: string | null): {
  tokens: 'turn' | 'request' | 'session' | 'unknown'; cost: 'session' | 'unknown';
} {
  if (/claude|anthropic/i.test(provider ?? '')) return { tokens: 'turn', cost: 'session' };
  if (/codex/i.test(provider ?? '')) return { tokens: 'request', cost: 'unknown' };
  if (/opencode/i.test(provider ?? '')) return { tokens: 'session', cost: 'unknown' };
  return { tokens: 'unknown', cost: 'unknown' };
}

const SEMANTICS_TABLE: Array<[RegExp, UsageSemantics]> = [
  [/claude|anthropic/i, { inputIncludesCached: false }],
  [/codex|openai|gpt/i, { inputIncludesCached: true }],
  // Verified against a real session: input (78991) stayed below cached (762485),
  // and OpenCode tracks cache reads in their own counter.
  [/opencode/i, { inputIncludesCached: false }],
];

/** Looks up verified usage semantics by provider, falling back to model. */
export function usageSemantics(provider: string | null, model: string | null): UsageSemantics | null {
  for (const key of [provider, model]) {
    if (!key) continue;
    for (const [pattern, semantics] of SEMANTICS_TABLE) {
      if (pattern.test(key)) return semantics;
    }
  }
  return null;
}

/**
 * Canonical ordinary-input count for a single observation or record: subtracts
 * reads and known writes when the provider counts them inside inputTokens, passes the
 * value through otherwise (including unknown semantics).
 */
export function freshInput(
  semantics: UsageSemantics | null,
  input: number | null,
  cached: number | null,
  cacheWrite?: number | null,
): number | null {
  if (!semantics?.inputIncludesCached || input === null) return input;
  return Math.max(0, input - (cached ?? 0) - (cacheWrite ?? 0));
}
