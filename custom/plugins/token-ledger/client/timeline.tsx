import type { PluginTimelineItemProps } from '@getpaseo/plugin/client';
import { Text, View } from 'react-native';
import { formatTokensPerSecond, generationDurationMs } from '../shared/rate.ts';
import { joinWrappableSegments } from '../shared/segments.ts';
import type { UsageTimeline } from '../shared/timeline.ts';
import { fmtCost, fmtDuration, tokensLine, statusColor } from './ui.tsx';

/** A final, passive summary. It does not subscribe or poll while scrolling. */
export function UsageTimelineRow({ item, theme }: PluginTimelineItemProps<UsageTimeline>) {
  const row = item.data;
  const cost = fmtCost(row.effectiveCostUsd);
  const tokens = tokensLine(row.input, row.cached, row.output, row.cacheWrite);
  const modelEffort = [row.model, row.effort].filter(Boolean).join(' / ');
  // tok/s divides by model time (turn minus tool execution); the footer also
  // shows that model time next to the total duration.
  const generatingMs = generationDurationMs(row.durationMs, row.toolMs);
  const details = [modelEffort || null, row.status === 'completed' ? null : row.status,
    row.usageGap ? 'usage gap' : null,
    tokens ? `${row.quality === 'partial' ? '≈ ' : ''}${tokens}` : 'usage unavailable',
    formatTokensPerSecond(row.output, generatingMs),
    cost ? `${row.costSource !== 'reported' ? '≈' : ''}${cost}` : null,
    row.durationMs === null ? null : fmtDuration(row.durationMs),
    generatingMs !== null && row.toolMs != null && row.toolMs > 0 ? `${fmtDuration(generatingMs)} generating` : null,
  ].filter((segment): segment is string => Boolean(segment));
  // CUSTOM(turn-footer-wrap): the turn footer gives this row only the width left after its
  // controls and "Worked for", so the line wraps between figures instead of overflowing.
  const line = joinWrappableSegments(details);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7, paddingVertical: 4 }}>
      <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: statusColor(row.status, theme) }} />
      <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11, flexShrink: 1, minWidth: 0, fontVariant: ['tabular-nums'] }}>
        {line}
      </Text>
    </View>
  );
}
