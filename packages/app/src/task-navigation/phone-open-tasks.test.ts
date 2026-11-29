import { describe, expect, it } from "vitest";
import { recordPhoneOpenTask, removePhoneOpenTask, type PhoneOpenTask } from "./phone-open-tasks";

function entry(agentId: string, openedAt = 1, workspaceId = "w1", serverId = "s1"): PhoneOpenTask {
  return { serverId, workspaceId, agentId, openedAt };
}

describe("recordPhoneOpenTask", () => {
  it("puts the newest first", () => {
    const result = recordPhoneOpenTask([entry("a")], entry("b", 2));
    expect(result.map((e) => e.agentId)).toEqual(["b", "a"]);
  });

  it("moves a reopened task to the top and updates its workspace", () => {
    const result = recordPhoneOpenTask([entry("b"), entry("a")], entry("a", 5, "w2"));
    expect(result).toEqual([entry("a", 5, "w2"), entry("b")]);
  });

  it("keeps the same agent id on another server apart", () => {
    const result = recordPhoneOpenTask([entry("a")], entry("a", 2, "w1", "s2"));
    expect(result).toHaveLength(2);
  });

  it("caps the list", () => {
    const result = recordPhoneOpenTask([entry("a"), entry("b"), entry("c")], entry("d"), 3);
    expect(result.map((e) => e.agentId)).toEqual(["d", "a", "b"]);
  });
});

describe("removePhoneOpenTask", () => {
  it("removes only the matching task", () => {
    const result = removePhoneOpenTask([entry("a"), entry("b")], { serverId: "s1", agentId: "a" });
    expect(result.map((e) => e.agentId)).toEqual(["b"]);
  });
});
