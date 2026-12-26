import type { Summary, TurnRecord, TurnRow } from '../shared/ledger.ts';
import { deltaField } from '../shared/aggregate.ts';
import { allRecords, storeRevision } from './store.ts';
import { enrichTurn, pricingRevision } from './pricing.ts';
export const EMPTY_SUMMARY: Summary = {
  turns: 0,
  input: 0,
  cached: 0,
  output: 0,
  costUsd: null,
  effectiveCostUsd: null,
  estimatedTurns: 0,
  unpricedTurns: 0,
};

/**
 * Records finalized before OpenCode's cumulative-session semantics were known
 * store whole-session totals as if they were per-turn. Reinterpret them at
 * read time — the JSONL stays untouched — as deltas against the previous
 * legacy record in the same agent's history. A counter below its predecessor
 * means the session restarted; the fresh total is then the best available.
 */
export function sessionDeltas(records: TurnRecord[]): TurnRecord[] {
  let previous: TurnRecord | null = null;
  return records.map((record) => {
    const legacy = /opencode/i.test(record.provider ?? '')
      && (record.source === 'turn_usage' || record.source === 'last_observation');
    if (!legacy) return record;
    const before = previous;
    previous = record;
    if (!before) return record;
    return {
      ...record,
      input: deltaField(record.input, before.input),
      cached: deltaField(record.cached, before.cached),
      cacheWrite: record.cacheWrite == null ? record.cacheWrite : deltaField(record.cacheWrite, before.cacheWrite ?? null),
      output: deltaField(record.output, before.output),
      source: 'session_delta',
      quality: 'partial',
    };
  });
}

/** Sums enriched rows, so a caller can summarize any subset of the read model. */
export function summaryFromRows(rows: readonly TurnRow[]): Summary {
  const summary: Summary = { ...EMPTY_SUMMARY };
  for (const row of rows) {
    summary.turns += 1;
    summary.input += row.input ?? 0;
    summary.cached += row.cached ?? 0;
    if (row.cacheWrite != null) summary.cacheWrite = (summary.cacheWrite ?? 0) + row.cacheWrite;
    summary.output += row.output ?? 0;
    if (row.costUsd !== null) summary.costUsd = (summary.costUsd ?? 0) + row.costUsd;
    if (row.effectiveCostUsd !== null) {
      summary.effectiveCostUsd = (summary.effectiveCostUsd ?? 0) + row.effectiveCostUsd;
      if (row.costSource !== "reported") summary.estimatedTurns += 1;
    } else {
      summary.unpricedTurns += 1;
    }
  }
  if (summary.costUsd !== null) summary.costUsd = Number(summary.costUsd.toFixed(6));
  if (summary.effectiveCostUsd !== null) summary.effectiveCostUsd = Number(summary.effectiveCostUsd.toFixed(6));
  return summary;
}


let revision = '';
let groups = new Map<string, {summary: Summary; rows: TurnRow[]; lastEndedAt: string | null}>();
export function readModel() {
  const current = storeRevision() + ':' + pricingRevision();
  if (current !== revision) {
    const raw = new Map<string, TurnRecord[]>();
    for (const record of allRecords()) {
      const group = raw.get(record.agentId) ?? [];
      group.push(record); raw.set(record.agentId, group);
    }
    groups = new Map([...raw].map(([id, records]) => {
      const rows = sessionDeltas(records).map((r, i) => enrichTurn(r, i + 1));
      return [id, { summary: summaryFromRows(rows), rows: rows.reverse(), lastEndedAt: records.at(-1)?.endedAt ?? null }];
    }));
    revision = current;
  }
  return { revision, groups };
}
