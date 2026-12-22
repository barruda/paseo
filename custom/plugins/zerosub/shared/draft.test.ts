import { describe, expect, it } from "vitest";
import { DRAFT_ACCOUNT_KEY, draftAccountChoice } from "./draft";
import type { AccountView } from "./model";

function account(id: string, family: "claude" | "codex", extra: Partial<AccountView> = {}) {
  return { id, family, label: id, isDefault: false, status: "ready", ...extra } as AccountView;
}

const state = {
  providers: { codex: "codex" as const, claude: "claude" as const },
  accounts: [
    account("main", "codex", { isDefault: true }),
    account("second", "codex"),
    account("only", "claude"),
  ],
};

describe("draftAccountChoice", () => {
  it("starts on the default and follows the draft's pick", () => {
    expect(draftAccountChoice(state, "codex", {})?.selected.id).toBe("main");
    expect(draftAccountChoice(state, "codex", { [DRAFT_ACCOUNT_KEY]: "second" })?.selected.id).toBe(
      "second",
    );
  });

  it("ignores another provider's account", () => {
    const choice = draftAccountChoice(state, "codex", { [DRAFT_ACCOUNT_KEY]: "only" });
    expect(choice?.selected.id).toBe("main");
  });

  it("offers nothing for a provider with one account", () => {
    expect(draftAccountChoice(state, "claude", {})).toBeNull();
    expect(draftAccountChoice(state, null, {})).toBeNull();
  });
});
