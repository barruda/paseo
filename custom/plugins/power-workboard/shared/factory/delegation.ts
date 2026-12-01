// CUSTOM(factory): the delegation settings a worker or stage carries. Kept apart from schema.ts so
// shared/model.ts can use it without an import cycle.
import { z } from "zod";

/**
 * Local mirror of `DelegationSettingsSchema` in packages/protocol/src/delegation.ts (every field
 * optional: a partial the delegation plugin merges over the host settings). The plugin cannot
 * import `@getpaseo/protocol/delegation` (the pinned 0.14.0 lacks it), so keep enums and limits
 * equal to that file.
 */
const DELEGATION_EXTRA_CHARS = 4000;
export const factoryDelegationSchema = z.strictObject({
  enabled: z.boolean().optional(),
  implementerRunner: z.enum(["claude", "paseo"]).optional(),
  implementerModel: z.enum(["sonnet", "opus", "haiku"]).optional(),
  implementerEffort: z.enum(["low", "medium", "high", "xhigh"]).optional(),
  paseoProvider: z.string().max(100).optional(),
  paseoModel: z.string().max(200).optional(),
  paseoThinkingOptionId: z.string().max(100).optional(),
  implementerUnattended: z.boolean().optional(),
  when: z.enum(["conservative", "balanced", "aggressive"]).optional(),
  review: z.boolean().optional(),
  searchModel: z.enum(["off", "haiku", "sonnet"]).optional(),
  extraInstructions: z.string().max(DELEGATION_EXTRA_CHARS).optional(),
  subagentContext: z.enum(["full", "project", "none"]).optional(),
  subagentInstructions: z.string().max(DELEGATION_EXTRA_CHARS).optional(),
  subagentCacheTtl: z.enum(["5m", "1h"]).optional(),
});
export type FactoryDelegation = z.infer<typeof factoryDelegationSchema>;

/** Env var the delegation plugin (custom/plugins/delegation) reads on the agent create request. */
export const DELEGATION_OVERRIDE_ENV = "PASEO_DELEGATION_OVERRIDE";
