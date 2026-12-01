// CUSTOM(factory): the agent settings a run starts with, field by field: stage > worker >
// `defaults.worker` (the compiler already merged the last two into the worker's config). The
// delegation plugin adds the host-wide settings below all of them. Pure.
import type { OrchestratorConfig } from "../model";
import { DELEGATION_OVERRIDE_ENV, type FactoryDelegation } from "./delegation";

/** What a stage may override of its worker's agent (a `CompiledStage` carries these). */
export type StageAgentOverrides = {
  provider?: string;
  thinkingOptionId?: string | null;
  delegation?: FactoryDelegation;
};

export type EffectiveAgent = {
  /** `provider/model`. */
  provider: string;
  thinkingOptionId: string | null;
  /** Only the fields some level set; empty when none did. */
  delegation: FactoryDelegation;
  /** `PASEO_DELEGATION_OVERRIDE` when the partial is non-empty; else undefined (no env at all). */
  env?: Record<string, string>;
};

const setFields = (value: FactoryDelegation | undefined): FactoryDelegation =>
  Object.fromEntries(
    Object.entries(value ?? {}).filter(([, entry]) => entry !== undefined),
  ) as FactoryDelegation;

/** The agent's model, thinking and delegation for a run of this worker, in this stage if any. */
export function effectiveAgent(
  config: Pick<
    OrchestratorConfig,
    "provider" | "thinkingOptionId" | "delegation"
  >,
  stage?: StageAgentOverrides | null,
): EffectiveAgent {
  const delegation: FactoryDelegation = {
    ...setFields(config.delegation),
    ...setFields(stage?.delegation),
  };
  const effective: EffectiveAgent = {
    provider: stage?.provider ?? config.provider,
    thinkingOptionId:
      stage?.thinkingOptionId !== undefined
        ? stage.thinkingOptionId
        : config.thinkingOptionId,
    delegation,
  };
  if (Object.keys(delegation).length)
    effective.env = { [DELEGATION_OVERRIDE_ENV]: JSON.stringify(delegation) };
  return effective;
}
