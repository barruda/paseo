// CUSTOM(draft-project-browse): creation follows the previewed project.
import { describe, expect, it, vi } from "vitest";
import {
  applyDraftHandoff,
  createSingleFlight,
  routeDraftCreate,
  useDraftProjectHandoffStore,
  type DraftProjectHandoff,
} from "./draft-project-handoff";

const send = {
  kind: "send",
  payload: { text: "first message", attachments: [], cwd: "/source" },
} satisfies DraftProjectHandoff;

describe("draft project handoff", () => {
  for (const handoff of [
    send,
    { kind: "voice" },
    { kind: "command", resolve: vi.fn(), reject: vi.fn() },
  ] satisfies DraftProjectHandoff[]) {
    it(`routes ${handoff.kind} to the destination or creates here`, async () => {
      const confirm = vi.fn().mockResolvedValue({ id: "w" });
      const createHere = vi.fn();
      expect(
        await routeDraftCreate({
          draftId: "d",
          serverId: "s",
          pending: { confirm },
          handoff,
          createHere,
          now: () => 100,
        }),
      ).toBe("moved");
      expect(confirm).toHaveBeenCalledOnce();
      expect(createHere).not.toHaveBeenCalled();
      const store = useDraftProjectHandoffStore.getState();
      expect(store.consume("d", "x", "w", 100)).toBeNull();
      expect(store.consume("d", "s", "x", 100)).toBeNull();
      expect(store.consume("d", "s", "w", 100)?.handoff).toEqual(handoff);
      confirm.mockClear();
      expect(
        await routeDraftCreate({ draftId: "d", serverId: "s", pending: null, handoff, createHere }),
      ).toBe("here");
      expect(createHere).toHaveBeenCalledOnce();
      expect(confirm).not.toHaveBeenCalled();
    });
  }
  it("handles empty, failed and expired handoffs", async () => {
    const base = {
      draftId: "d",
      serverId: "s",
      createHere: vi.fn(),
      pending: { confirm: vi.fn().mockResolvedValue({ id: "w" }) },
    };
    await routeDraftCreate({ ...base, handoff: null });
    expect(useDraftProjectHandoffStore.getState().pending.d).toBeUndefined();
    await expect(
      routeDraftCreate({
        ...base,
        pending: { confirm: async () => null },
        handoff: send,
      }),
    ).rejects.toThrow("Could not open the project");
    await routeDraftCreate({ ...base, handoff: send, now: () => 0 });
    expect(useDraftProjectHandoffStore.getState().consume("d", "s", "w", 120001)).toBeNull();
    expect(useDraftProjectHandoffStore.getState().pending.d).toBeUndefined();
  });
  it("keeps the first action while confirmation or handoff is pending", async () => {
    const confirm = vi.fn().mockResolvedValue({ id: "target" });
    const input = {
      draftId: "concurrent",
      serverId: "s",
      pending: { confirm },
      createHere: vi.fn(),
    };
    const first = routeDraftCreate({ ...input, handoff: send });
    const voice = { ...input, handoff: { kind: "voice" } as const };
    await expect(routeDraftCreate(voice)).rejects.toThrow("already in progress");
    await first;
    await expect(routeDraftCreate(voice)).rejects.toThrow("already in progress");
    expect(confirm).toHaveBeenCalledOnce();
    expect(
      useDraftProjectHandoffStore.getState().consume("concurrent", "s", "target", Date.now())
        ?.handoff,
    ).toEqual(send);
  });
  it("dispatches all actions", () => {
    const actions = { send: vi.fn(), startVoice: vi.fn(), command: vi.fn() };
    const command = { kind: "command" as const, resolve: vi.fn(), reject: vi.fn() };
    applyDraftHandoff(send, actions);
    applyDraftHandoff({ kind: "voice" }, actions);
    applyDraftHandoff(command, actions);
    expect(actions.send).toHaveBeenCalledWith(send.payload);
    expect(actions.startVoice).toHaveBeenCalledOnce();
    expect(actions.command).toHaveBeenCalledWith(command);
  });
  it("shares a flight and releases it after success or rejection", async () => {
    const flight = createSingleFlight<number>();
    let finish!: (n: number) => void;
    const fn = vi.fn(
      () =>
        new Promise<number>((resolve) => {
          finish = resolve;
        }),
    );
    const first = flight.run("a", fn);
    expect(flight.run("a", fn)).toBe(first);
    expect(flight.run("b", fn)).toBeNull();
    await Promise.resolve();
    expect(fn).toHaveBeenCalledOnce();
    finish(1);
    await first;
    await expect(
      flight.run("b", async () => {
        throw new Error("fail");
      }),
    ).rejects.toThrow("fail");
    await expect(flight.run("c", async () => 2)).resolves.toBe(2);
  });
});
