// CUSTOM(draft-project-browse): a transfer can only be consumed at its destination.
import { expect, it } from "vitest";
import { useDraftProjectSendStore } from "./draft-project-send-store";

it("consumes a request once for the matching host and workspace", () => {
  const request = { draftId: "d", serverId: "s", workspaceId: "w", text: "hello", attachments: [] };
  const store = useDraftProjectSendStore.getState();
  store.request(request);
  expect(store.consume("d", "other", "w")).toBeNull();
  expect(store.consume("d", "s", "other")).toBeNull();
  expect(store.consume("d", "s", "w")).toEqual(request);
  expect(store.consume("d", "s", "w")).toBeNull();
});
