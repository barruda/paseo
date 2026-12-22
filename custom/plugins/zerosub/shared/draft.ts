// CUSTOM(draft-account): the account picked in a new agent's composer, carried as agent metadata so
// the first turn already runs on it. Switching after that turn would drop the prompt cache.
import type { AccountView, Family, StateView } from "./model";

export const DRAFT_ACCOUNT_KEY = "zerosub.account";

/** The account the draft asked for, when it is one of this provider's. */
export function requestedAccountId(
  accounts: readonly { id: string; family: Family }[],
  metadata: Readonly<Record<string, unknown>>,
  family: Family,
): string | null {
  const id = metadata[DRAFT_ACCOUNT_KEY];
  return accounts.some((account) => account.id === id && account.family === family)
    ? (id as string)
    : null;
}

/** What the draft composer's account control shows; null when there is nothing to choose. */
export function draftAccountChoice(
  state: Pick<StateView, "accounts" | "providers">,
  provider: string | null,
  metadata: Readonly<Record<string, unknown>>,
): { accounts: AccountView[]; selected: AccountView } | null {
  const family = provider ? state.providers[provider] : undefined;
  if (!family) return null;
  const all = state.accounts.filter((account) => account.family === family);
  if (all.length < 2) return null;
  const accounts = all.filter(
    (account) => account.status !== "signed_out" && account.status !== "disabled",
  );
  const requested = requestedAccountId(accounts, metadata, family);
  const selected =
    accounts.find((account) => account.id === requested) ??
    accounts.find((account) => account.isDefault) ??
    accounts[0];
  return selected ? { accounts, selected } : null;
}
