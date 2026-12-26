import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { PaseoAgentTimelineEvent } from "./paseo-types.ts";
import { finalizeTurn, mergeObservation, sameTokens, tokenObservation, type Observation, type UsageLike } from "../shared/aggregate.ts";
import { providerSemantics } from "../shared/semantics.ts";
import type { TurnRecord } from "../shared/ledger.ts";

const nullableCount = z.number().finite().nonnegative().nullable();
const observationSchema = z.object({ input: nullableCount, cached: nullableCount, cacheWrite: nullableCount.optional(), output: nullableCount, cost: nullableCount });
const contextSchema = z.object({ contextWindowUsedTokens: z.number().optional(), contextWindowMaxTokens: z.number().optional() });
const toolSpanSchema = z.object({ start: z.string(), end: z.string().nullable() });
export const AgentStateSchema = z.object({
  provider: z.string().nullable(), model: z.string().nullable(), effort: z.string().nullable().optional(), sessionId: z.string().nullable(),
  open: z.object({ key: z.string(), turnId: z.string().nullable(), startedAt: z.string(),
    usageGap: z.boolean().optional(),
    provider: z.string().nullable(), model: z.string().nullable(), effort: z.string().nullable().optional(), sessionId: z.string().nullable(),
    observations: z.array(observationSchema), lastUsage: contextSchema.nullable(),
    toolSpans: z.record(z.string(), toolSpanSchema).optional(),
  }).nullable(),
  prevSessionCostUsd: nullableCount, lastObservation: observationSchema.nullable(),
  /** Cumulative session token totals of the previous finalized turn, for 'session' providers. */
  prevTokens: observationSchema.nullable().optional(),
  costBaselineUncertain: z.boolean().optional(),
  usageGapPending: z.boolean().optional(),
  lastCtx: z.object({ used: z.number(), max: z.number() }).nullable(),
  lastClosedTurnId: z.string().nullable(), lastClosedAt: z.string().nullable(),
});
export type AgentState = z.infer<typeof AgentStateSchema>;
export type AgentSnapshotLike = {
  id: string; provider?: string; model?: string | null; thinkingOptionId?: string | null;
  runtimeInfo?: { sessionId: string | null; model?: string | null } | null;
  activeTurn?: { turnId: string; startedAt: string | null } | null;
  lastUsage?: UsageLike;
};
/**
 * A record finalized before OpenCode's cumulative-session semantics were
 * known stores whole-session totals; those totals are the baseline for the
 * next turn's delta. New-format records store per-turn deltas and cannot
 * seed the baseline.
 */
function legacySessionTotals(previous: TurnRecord | null): Observation | null {
  if (!previous || !/opencode/i.test(previous.provider ?? '')) return null;
  if (previous.source !== "turn_usage" && previous.source !== "last_observation") return null;
  return {
    input: previous.input, cached: previous.cached, output: previous.output,
    ...(previous.cacheWrite != null ? { cacheWrite: previous.cacheWrite } : {}),
    cost: null,
  };
}
export function createState(previous: TurnRecord | null = null): AgentState {
  return { provider: previous?.provider ?? null, model: previous?.model ?? null, effort: previous?.effort ?? null, sessionId: previous?.sessionId ?? null,
    open: null, prevSessionCostUsd: previous?.sessionCostUsd ?? null, lastObservation: null,
    prevTokens: legacySessionTotals(previous), lastCtx: null,
    lastClosedTurnId: previous?.turnId ?? null, lastClosedAt: previous?.endedAt ?? null };
}
function openTurn(state: AgentState, turnId: string | null, startedAt: string) {
  state.open = { key: randomUUID(), turnId, startedAt, provider: state.provider, model: state.model, effort: state.effort ?? null,
    sessionId: state.sessionId, observations: [], lastUsage: null, toolSpans: {},
    ...(state.usageGapPending ? { usageGap: true } : {}) };
  state.usageGapPending = false;
  return state.open;
}
export type ToolSpan = { start: string; end: string | null };
/**
 * Merged tool-execution time inside a turn: spans that overlap (parallel
 * tools) count once. A span still open at the turn end counts until `endedAt`.
 * Null when no tool ran, so the record omits toolMs.
 */
export function toolMsFromSpans(spans: Record<string, ToolSpan> | undefined, endedAt: string): number | null {
  const entries = Object.values(spans ?? {});
  if (entries.length === 0) return null;
  const turnEnd = Date.parse(endedAt);
  const intervals: Array<[number, number]> = [];
  for (const { start, end } of entries) {
    const from = Date.parse(start);
    const to = end === null ? turnEnd : Date.parse(end);
    if (!Number.isFinite(from) || !Number.isFinite(to) || to < from) continue;
    intervals.push([from, to]);
  }
  if (intervals.length === 0) return null;
  intervals.sort((a, b) => a[0] - b[0]);
  let [from, to] = intervals[0]!;
  let total = 0;
  for (const [nextFrom, nextTo] of intervals.slice(1)) {
    if (nextFrom > to) {
      total += to - from;
      from = nextFrom;
      to = nextTo;
    } else to = Math.max(to, nextTo);
  }
  return total + to - from;
}
export function closeTurn(agentId: string, state: AgentState, status: TurnRecord["status"], finalUsage: UsageLike | null, endedAt: string): TurnRecord | null {
  const open = state.open;
  if (!open) return null;
  state.open = null;
  state.usageGapPending = false;
  state.lastClosedTurnId = open.turnId;
  state.lastClosedAt = endedAt;
  const final = tokenObservation(finalUsage);
  if (final) state.lastObservation = state.lastObservation && sameTokens(state.lastObservation, final)
    ? mergeObservation(state.lastObservation, final) : final;
  const record = finalizeTurn({ agentId, turnId: open.turnId, provider: open.provider ?? state.provider,
    model: open.model ?? state.model, effort: open.effort ?? state.effort ?? null, startedAt: open.startedAt, endedAt, status,
    observations: open.observations, finalUsage, prevSessionCostUsd: state.prevSessionCostUsd,
    prevTokens: state.prevTokens ?? null, toolMs: toolMsFromSpans(open.toolSpans, endedAt) });
  // Stable across replay/reload, even if settlement is retried at another time.
  record.id = open.key;
  record.sessionId = open.sessionId ?? state.sessionId;
  if (open.usageGap) {
    record.usageGap = true;
    if (record.quality === 'exact') record.quality = 'partial';
  }
  // A session delta across a delivery gap can contain other, unobserved turns.
  if (state.costBaselineUncertain) record.costUsd = null;
  state.prevSessionCostUsd = record.sessionCostUsd ?? state.prevSessionCostUsd;
  if (typeof finalUsage?.totalCostUsd === 'number' && Number.isFinite(finalUsage.totalCostUsd)
      && finalUsage.totalCostUsd >= 0) state.costBaselineUncertain = false;
  // Session-counter providers: the terminal totals (or the last snapshot when
  // the terminal event carried none) become the next turn's delta baseline.
  if (providerSemantics(open.provider ?? state.provider).tokens === 'session') {
    const cumulative = final ?? open.observations.at(-1) ?? null;
    if (cumulative) state.prevTokens = cumulative;
  }
  return record;
}
function sessionChanged(agentId: string, state: AgentState, sessionId: string | null | undefined): TurnRecord | null {
  if (!sessionId || sessionId === state.sessionId) return null;
  let interrupted: TurnRecord | null = null;
  if (state.sessionId !== null) {
    interrupted = closeTurn(agentId, state, "canceled", null, new Date().toISOString());
    state.prevSessionCostUsd = null;
    state.prevTokens = null;
    state.costBaselineUncertain = false;
    state.usageGapPending = false;
    state.lastObservation = null;
    state.lastClosedTurnId = null;
    state.lastClosedAt = null;
  }
  state.sessionId = sessionId;
  if (state.open && state.open.sessionId === null) state.open.sessionId = sessionId;
  return interrupted;
}
export function noteUsage(state: AgentState, snapshot: AgentSnapshotLike): TurnRecord | null {
  const interrupted = sessionChanged(snapshot.id, state, snapshot.runtimeInfo?.sessionId);
  if (snapshot.provider) state.provider = snapshot.provider;
  if (snapshot.model !== undefined) state.model = snapshot.model;
  if (snapshot.thinkingOptionId !== undefined) state.effort = snapshot.thinkingOptionId;
  // Fill metadata that wasn't available at start; don't reattribute an old turn
  // to a newly selected model at its end.
  if (state.open) {
    state.open.provider ??= state.provider;
    state.open.model ??= state.model;
    state.open.effort ??= state.effort ?? null;
  }
  const usage = snapshot.lastUsage;
  if (usage && Number.isFinite(usage.contextWindowUsedTokens) && Number.isFinite(usage.contextWindowMaxTokens)) {
    state.lastCtx = { used: usage.contextWindowUsedTokens!, max: usage.contextWindowMaxTokens! };
  }
  const active = snapshot.activeTurn;
  if (active && active.turnId === state.lastClosedTurnId && active.turnId !== state.open?.turnId) {
    if (!active.startedAt || !state.lastClosedAt || Date.parse(active.startedAt) <= Date.parse(state.lastClosedAt)) return interrupted;
    state.lastClosedTurnId = null; // verified newer occurrence of a reused ID
  }
  if (active && state.open && active.turnId !== state.open.turnId) return interrupted;
  const observation = tokenObservation(usage);
  const isNew = observation !== null && (state.lastObservation === null || !sameTokens(state.lastObservation, observation));
  if (observation) state.lastObservation = state.lastObservation && !isNew
    ? mergeObservation(state.lastObservation, observation) : observation;
  if (!state.open && !active) {
    state.usageGapPending = false;
    if (typeof usage?.totalCostUsd === "number" && Number.isFinite(usage.totalCostUsd) && usage.totalCostUsd >= 0) {
      state.prevSessionCostUsd = usage.totalCostUsd;
      state.costBaselineUncertain = false;
    }
    return interrupted;
  }
  const open = state.open ?? openTurn(state, active?.turnId ?? null, active?.startedAt ?? new Date().toISOString());
  if (state.usageGapPending) open.usageGap = true;
  state.usageGapPending = false;
  if (usage) open.lastUsage = {
    contextWindowUsedTokens: usage.contextWindowUsedTokens ?? open.lastUsage?.contextWindowUsedTokens,
    contextWindowMaxTokens: usage.contextWindowMaxTokens ?? open.lastUsage?.contextWindowMaxTokens,
  };
  if (observation && isNew) open.observations.push(observation);
  else if (observation && open.observations.length) {
    const last = open.observations.length - 1;
    if (sameTokens(open.observations[last], observation)) {
      open.observations[last] = mergeObservation(open.observations[last], observation);
    }
  }
  return interrupted;
}

export function markUsageGap(state: AgentState): void {
  state.costBaselineUncertain = true;
  state.usageGapPending = true;
  if (state.open) state.open.usageGap = true;
}

/** Only a refreshed/restored snapshot can establish what survived a delivery gap. */
export function reconcileUsage(state: AgentState, snapshot: AgentSnapshotLike): TurnRecord[] {
  markUsageGap(state);
  const records: TurnRecord[] = [];
  const active = snapshot.activeTurn;
  const open = state.open;
  if (open && (!active || active.turnId !== open.turnId
      || (active.startedAt && Date.parse(active.startedAt) > Date.parse(open.startedAt)))) {
    const record = closeTurn(snapshot.id, state, 'unknown', null, new Date().toISOString());
    if (record) { record.source = `recovered_gap:${record.source}`; records.push(record); }
    if (active) state.usageGapPending = true;
  }
  const interrupted = noteUsage(state, snapshot);
  if (interrupted) records.push(interrupted);
  return records;
}
export function startLifecycleTurn(agentId: string, state: AgentState, turnId: string | null, at: string): TurnRecord | null {
  // A delayed hook must not resurrect the turn already completed on the stream.
  if (state.open?.turnId === turnId || state.lastClosedTurnId === turnId) return null;
  const previous = interruptOpenTurn(agentId, state, at);
  openTurn(state, turnId, at);
  return previous;
}
function interruptOpenTurn(agentId: string, state: AgentState, at: string): TurnRecord | null {
  const gap = !!state.open?.usageGap;
  const previous = closeTurn(agentId, state, gap ? 'unknown' : 'canceled', null, at);
  if (previous && gap) previous.source = `recovered_gap:${previous.source}`;
  return previous;
}
export function streamTurn(state: AgentState, payload: PaseoAgentTimelineEvent): TurnRecord | null {
  const event = payload.event;
  if (event.type === "replacement") return null;
  if ("provider" in event) state.provider ??= event.provider;
  const at = "timestamp" in payload ? payload.timestamp : new Date().toISOString();
  switch (event.type) {
    case "thread_started": return sessionChanged(payload.agentId, state, event.sessionId);
    case "turn_started": {
      const id = event.turnId ?? null;
      if (state.open?.turnId === id) return null;
      if (id === state.lastClosedTurnId && state.lastClosedAt && Date.parse(at) <= Date.parse(state.lastClosedAt)) return null;
      const previous = interruptOpenTurn(payload.agentId, state, at);
      openTurn(state, id, at);
      return previous;
    }
    case "turn_completed":
    case "turn_failed":
    case "turn_canceled":
      if (event.turnId && state.open?.turnId && event.turnId !== state.open.turnId) return null;
      return closeTurn(payload.agentId, state,
        event.type === "turn_completed" ? "completed" : event.type === "turn_failed" ? "failed" : "canceled",
        event.type === "turn_completed" ? event.usage ?? null : null, at);
    case "timeline": {
      // Tool-call rows carry the tool's own start/end times, so the turn can
      // separate model time from tool execution. agentMessage rows are
      // delivered messages, not provider tool calls.
      const item = event.item;
      if (item.type !== "tool_call" || item.agentMessage || !state.open) return null;
      const spans = state.open.toolSpans ?? (state.open.toolSpans = {});
      if (item.status === "running") spans[item.callId] ??= { start: at, end: null };
      else {
        const span = spans[item.callId];
        if (span && span.end === null) span.end = at;
      }
      return null;
    }
    default: return null;
  }
}
