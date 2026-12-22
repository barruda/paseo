// CUSTOM(draft-account): a new agent picks its account before the first message.
import { useComposer } from "@getpaseo/plugin/client";
import { Select } from "@getpaseo/plugin/client/ui";
import { useCallback, useMemo } from "react";
import { DRAFT_ACCOUNT_KEY, draftAccountChoice } from "../shared/draft";
import { shortLabel, usageSummary } from "../shared/format";
import { useStore, type ZeroSubStore } from "./store";

export function DraftAccount({ store }: { store: ZeroSubStore }) {
  const composer = useComposer();
  const { state } = useStore(store);
  const choice = state
    ? draftAccountChoice(state, composer.agent.provider, composer.agent.metadata)
    : null;
  const options = useMemo(
    () =>
      (choice?.accounts ?? []).map((account) => ({
        value: account.id,
        label: shortLabel(account),
        description: usageSummary(account) ?? account.email ?? undefined,
      })),
    [choice?.accounts],
  );
  const pick = useCallback(
    ({ value }: { value: string }) => composer.setMetadata({ [DRAFT_ACCOUNT_KEY]: value }),
    [composer],
  );
  // A running agent has the account pill instead.
  if (composer.context === "agent" || !choice) return null;
  return (
    <Select
      title="Account"
      icon="CircleUserRound"
      value={choice.selected.id}
      options={options}
      onValueChange={pick}
    />
  );
}
