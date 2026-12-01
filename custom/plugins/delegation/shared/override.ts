// CUSTOM(delegation-factory-override): per-agent override of the host delegation settings.
import {
  DEFAULT_DELEGATION,
  DelegationSettingsSchema,
  type DelegationSettings,
} from "@getpaseo/protocol/delegation";

// Env var on the agent-create request. Sent by `custom/plugins/power-workboard` (the Factory
// board), which keeps its own copy of the string because it builds against a pinned protocol.
export const DELEGATION_OVERRIDE_ENV = "PASEO_DELEGATION_OVERRIDE";

export type DelegationOverride = Partial<DelegationSettings>;

const OverrideSchema = DelegationSettingsSchema.partial();

/**
 * The override carried by an env, or null when absent or invalid (the whole override is then
 * ignored and `onInvalid` is told why). Unknown keys are stripped.
 */
export function parseDelegationOverride(
  env: Record<string, string | undefined> | undefined,
  onInvalid?: (reason: string) => void,
): DelegationOverride | null {
  const raw = env?.[DELEGATION_OVERRIDE_ENV];
  if (raw === undefined || raw === "") return null;
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    onInvalid?.("not valid JSON");
    return null;
  }
  const parsed = OverrideSchema.safeParse(json);
  if (!parsed.success) {
    onInvalid?.(parsed.error.message);
    return null;
  }
  // The schema's defaults fill in missing keys even when partial: keep only the keys that were
  // sent, so an override never resets a host value to its default.
  const sent = json as Record<string, unknown>;
  return Object.fromEntries(
    Object.entries(parsed.data).filter(([key, value]) => key in sent && value !== undefined),
  ) as DelegationOverride;
}

/** Host settings (defaults when the host settings are not ready) with the override on top. */
export function effectiveDelegation(
  host: DelegationSettings | null,
  override: DelegationOverride | null,
): DelegationSettings {
  return { ...(host ?? (DEFAULT_DELEGATION as DelegationSettings)), ...override };
}
