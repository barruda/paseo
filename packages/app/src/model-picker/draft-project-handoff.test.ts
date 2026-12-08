// CUSTOM(draft-project-browse): creation follows the previewed project.
import { submitAgentInput } from "@/composer/submit";
import { describe, expect, it, vi } from "vitest";
import {
  applyDraftHandoff,
  createSingleFlight,
  routeDraftCreate,
  submitDraftInProject,
  useDraftProjectHandoffStore,
  type DraftProjectHandoff,
} from "./draft-project-handoff";

const send = {
  kind: "send",
  payload: { text: "first message", attachments: [], cwd: "/source" },
} satisfies DraftProjectHandoff;

describe("draft project handoff", () => {
  for (const handoff of [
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
    const expired = routeDraftCreate({ ...base, handoff: send, now: () => 0 });
    const rejection = expect(expired).rejects.toThrow("Project handoff expired");
    await Promise.resolve();
    expect(useDraftProjectHandoffStore.getState().consume("d", "s", "w", 120001)).toBeNull();
    await rejection;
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
    await expect(routeDraftCreate(voice)).rejects.toThrow("already in progress");
    expect(confirm).toHaveBeenCalledOnce();
    const request = useDraftProjectHandoffStore
      .getState()
      .consume("concurrent", "s", "target", Date.now());
    expect(request?.handoff).toEqual(send);
    request?.delivery?.resolve();
    await expect(first).resolves.toBe("moved");
  });

  it("expires an unconsumed command without a destination", async () => {
    vi.useFakeTimers();
    try {
      const handoff = { kind: "command" as const, resolve: vi.fn(), reject: vi.fn() };
      await routeDraftCreate({
        draftId: "command-timeout",
        serverId: "s",
        pending: { confirm: async () => ({ id: "w" }) },
        handoff,
        createHere: vi.fn(),
      });
      await vi.advanceTimersByTimeAsync(120_000);
      expect(handoff.reject).toHaveBeenCalledWith(new Error("Project handoff expired"));
      expect(useDraftProjectHandoffStore.getState().pending["command-timeout"]).toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });

  it.each(["success", "failure", "expiry"] as const)(
    "preserves a submitted draft until destination %s",
    async (outcome) => {
      vi.useFakeTimers();
      try {
        const { text, cwd } = send.payload;
        const attachments = [
          {
            kind: "image" as const,
            metadata: {
              id: "draft-image",
              mimeType: "image/png",
              storageType: "web-indexeddb" as const,
              storageKey: "draft.png",
              createdAt: 0,
            },
          },
        ];
        const clearDraft = vi.fn();
        const setUserInput = vi.fn();
        const setAttachments = vi.fn();
        const setSendError = vi.fn();
        const createHere = vi.fn();
        const submit = submitAgentInput({
          message: text,
          attachments,
          submitBehavior: "preserve-and-lock",
          isAgentRunning: false,
          canSubmit: true,
          queueMessage: vi.fn(),
          clearDraft,
          setUserInput,
          setAttachments,
          setSendError,
          setIsProcessing: vi.fn(),
          submitMessage: ({ message, attachments: outgoingAttachments }) =>
            submitDraftInProject(
              {
                draftId: outcome,
                serverId: "s",
                pending: { confirm: async () => ({ id: "w" }) },
              },
              { text: message, attachments: outgoingAttachments, cwd },
              createHere,
            ),
        });
        await Promise.resolve();
        expect(clearDraft).not.toHaveBeenCalled();
        expect(setUserInput).not.toHaveBeenCalled();
        expect(setAttachments).not.toHaveBeenCalled();
        expect(createHere).not.toHaveBeenCalled();

        if (outcome === "expiry") {
          await vi.advanceTimersByTimeAsync(120_000);
        } else {
          const request = useDraftProjectHandoffStore
            .getState()
            .consume(outcome, "s", "w", Date.now());
          if (!request) throw new Error("Missing destination request");
          const destination = vi.fn(async () => {
            if (outcome === "failure") throw new Error("Destination rejected the message");
          });
          applyDraftHandoff(request, { send: destination, startVoice: vi.fn(), command: vi.fn() });
          expect(destination).toHaveBeenCalledWith({ text, attachments, cwd });
          expect(clearDraft).not.toHaveBeenCalled();
        }
        if (outcome === "success") {
          await expect(submit).resolves.toBe("submitted");
          expect(clearDraft).toHaveBeenCalledWith("sent");
        } else {
          await expect(submit).resolves.toBe("failed");
          expect(setSendError).toHaveBeenLastCalledWith(
            outcome === "expiry" ? "Project handoff expired" : "Destination rejected the message",
          );
          expect(clearDraft).not.toHaveBeenCalled();
          expect(setUserInput).not.toHaveBeenCalled();
          expect(setAttachments).not.toHaveBeenCalled();
        }
      } finally {
        vi.useRealTimers();
      }
    },
  );

  it("dispatches voice and command", () => {
    const actions = { send: vi.fn(), startVoice: vi.fn(), command: vi.fn() };
    const command = { kind: "command" as const, resolve: vi.fn(), reject: vi.fn() };
    applyDraftHandoff({ handoff: { kind: "voice" } }, actions);
    applyDraftHandoff({ handoff: command }, actions);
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
