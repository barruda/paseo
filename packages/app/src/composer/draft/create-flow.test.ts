/**
 * @vitest-environment jsdom
 */
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { reconcileDraftTab, watchDraftDiscard } from "@/model-picker/draft-discard";
import { waitForDraftCommand, waitForDraftCreation } from "@/model-picker/draft-project-handoff";
import {
  activeDeskTab,
  deskTabs,
  initialDesks,
  useDesksStore,
} from "@/task-navigation/desks-store";
import { useCreateFlowStore } from "@/stores/create-flow-store";
import type { UserMessageImageAttachment } from "@/types/stream";
import type { AgentAttachment } from "@getpaseo/protocol/messages";
import { useDraftAgentCreateFlow, type DraftCreateAttempt } from "./create-flow";

describe("useDraftAgentCreateFlow", () => {
  beforeEach(() => {
    useCreateFlowStore.setState({ pendingByDraftId: {} });
  });

  it.each(["send", "command", "closed"])(
    "reconciles %s after transferring the draft to another Desk during creation",
    async (action) => {
      const draftId = "transferred-draft";
      const owner = { serverId: "home", workspaceId: "repo" };
      const store = useDesksStore.getState();
      const current = () => activeDeskTab(useDesksStore.getState());
      useDesksStore.setState({ desks: initialDesks(), activeDeskId: "primary" });
      store.createDesk("Destination");
      const destination = useDesksStore.getState().activeDeskId;
      store.selectDesk("primary");
      store.openTab({ ...owner, target: { kind: "agent", agentId: "focused" } }, true);
      store.openTab({ ...owner, target: { kind: "draft", draftId } }, true);
      const sourceTab = current()!;
      let complete!: (agentId: string) => void;
      const rpc = new Promise<string>((resolve) => {
        complete = resolve;
      });
      const delivered = vi.fn();
      let resolveCreation!: (agentId: string) => void;
      const createRequest = vi.fn(async ({ checkActive }: { checkActive?: () => void }) => {
        const agentId = await rpc;
        checkActive?.();
        return { agentId, result: agentId };
      });
      const watch = (discard: () => void) => watchDraftDiscard(draftId, discard);
      const { result, unmount } = renderHook(() =>
        useDraftAgentCreateFlow({
          draftId,
          getPendingServerId: () => owner.serverId,
          allowEmptyText: true,
          buildDraftAgent: (attempt) => attempt,
          waitForCreation: (run) =>
            waitForDraftCreation({ subscribeConnectionStatus: () => () => {} }, run, watch),
          createRequest,
          onCreateSuccess: ({ result: agentId }) => {
            if (!reconcileDraftTab({ ...owner, draftId, agentId }))
              throw new Error("Draft was closed");
            if (action === "send") delivered(agentId);
            else resolveCreation(agentId);
          },
        }),
      );
      const submit = () =>
        result.current.handleCreateFromInput({
          text: action === "send" ? "Build this" : "",
          attachments: [],
          cwd: "/repo",
        });
      const startCommand = () =>
        waitForDraftCommand(watch, ({ resolve, reject }) => {
          resolveCreation = resolve;
          void submit().catch(reject);
        }).then(delivered);
      let submission!: Promise<void>;
      await act(async () => {
        submission = action === "send" ? submit() : startCommand();
      });
      void submission.catch(() => {});
      expect(createRequest).toHaveBeenCalledOnce();
      expect(createRequest.mock.calls[0]?.[0]).toMatchObject({
        text: action === "send" ? "Build this" : "",
      });
      store.moveTabToDesk(sourceTab.id, destination);
      unmount();
      const moved = deskTabs(
        useDesksStore.getState().desks.find(({ id }) => id === destination)!,
      )[0]!;
      expect(moved.id).not.toBe(sourceTab.id);
      if (action === "closed") {
        store.selectDesk(destination);
        store.closeTab(moved.id);
        store.selectDesk("primary");
        await expect(submission).rejects.toThrow("Draft was closed");
      }
      const focused = current();
      await act(async () => {
        complete("created");
        if (action !== "closed") await submission;
      });
      expect(delivered.mock.calls).toEqual(action === "closed" ? [] : [["created"]]);
      expect(useDesksStore.getState().activeDeskId).toBe("primary");
      expect(current()).toEqual(focused);
      store.selectDesk(destination);
      expect(current()?.target).toEqual(
        action === "closed" ? undefined : { kind: "agent", agentId: "created" },
      );
    },
  );

  it("renders a prepared new-workspace submission before continuing it", async () => {
    const image: UserMessageImageAttachment = {
      id: "image-1",
      mimeType: "image/png",
      storageType: "web-indexeddb",
      storageKey: "image-key",
      createdAt: 123,
    };
    const attachment = {
      type: "review",
      cwd: "/repo",
      summary: "Review",
    } as unknown as AgentAttachment;
    const attempt: DraftCreateAttempt = {
      clientMessageId: "msg-prepared",
      text: "build this",
      timestamp: new Date("2026-05-25T00:00:00.000Z"),
      images: [image],
      attachments: [attachment],
    };
    const createRequest = vi.fn(
      async (ctx: {
        attempt: DraftCreateAttempt;
        text: string;
        images?: UserMessageImageAttachment[];
        attachments?: AgentAttachment[];
        cwd: string;
      }) => ({
        agentId: "agent-1",
        result: { id: "agent-1", ctx },
      }),
    );
    const onCreateSuccess = vi.fn();

    const { result } = renderHook(() =>
      useDraftAgentCreateFlow({
        draftId: "draft-1",
        getPendingServerId: () => "server-1",
        initialAttempt: attempt,
        buildDraftAgent: (currentAttempt) => ({ currentAttempt }),
        createRequest,
        onCreateSuccess,
      }),
    );

    expect(result.current.isSubmitting).toBe(true);
    expect(result.current.draftAgent).toEqual({ currentAttempt: attempt });
    expect(createRequest).not.toHaveBeenCalled();

    await act(async () => {
      await result.current.continueCreateFromAttempt({ attempt, cwd: "/repo" });
    });

    expect(createRequest).toHaveBeenCalledTimes(1);
    expect(createRequest).toHaveBeenCalledWith({
      attempt,
      text: "build this",
      images: [image],
      attachments: [attachment],
      cwd: "/repo",
    });
    expect(onCreateSuccess).toHaveBeenCalledTimes(1);
  });

  it("keeps the submitted preview when the pending provider selection disappears", () => {
    const attempt: DraftCreateAttempt = {
      clientMessageId: "msg-provider-handoff",
      text: "build this",
      timestamp: new Date("2026-05-25T00:00:00.000Z"),
    };
    const { result, rerender } = renderHook(
      ({ provider }: { provider: string | null }) =>
        useDraftAgentCreateFlow({
          draftId: "draft-handoff",
          getPendingServerId: () => "server-1",
          initialAttempt: attempt,
          buildDraftAgent: () => {
            if (!provider) throw new Error("Select a model");
            return { provider, model: "selected-model" };
          },
          createRequest: async () => ({ agentId: "agent-1", result: { id: "agent-1" } }),
          onCreateSuccess: () => undefined,
        }),
      { initialProps: { provider: "codex" } as { provider: string | null } },
    );
    expect(result.current.draftAgent).toEqual({ provider: "codex", model: "selected-model" });
    rerender({ provider: null });
    expect(result.current.isSubmitting).toBe(true);
    expect(result.current.draftAgent).toEqual({ provider: "codex", model: "selected-model" });
  });

  it("shows an invalid prepared selection as a form error instead of throwing in render", () => {
    const createRequest = vi.fn(async () => ({ agentId: "agent-1", result: { id: "agent-1" } }));
    const { result } = renderHook(() =>
      useDraftAgentCreateFlow({
        draftId: "draft-invalid",
        getPendingServerId: () => "server-1",
        initialAttempt: {
          clientMessageId: "msg-invalid",
          text: "build this",
          timestamp: new Date(0),
        },
        buildDraftAgent: () => {
          throw new Error("Select a model");
        },
        createRequest,
        onCreateSuccess: () => undefined,
      }),
    );
    expect(result.current.isSubmitting).toBe(false);
    expect(result.current.draftAgent).toBeNull();
    expect(result.current.formErrorMessage).toBe("Select a model");
    expect(createRequest).not.toHaveBeenCalled();
  });

  it("keeps a manual submission stable and lets a failed request retry with a new selection", async () => {
    let failRequest!: (error: Error) => void;
    const request = new Promise<never>((_resolve, reject) => {
      failRequest = reject;
    });
    let requestCount = 0;
    const { result, rerender } = renderHook(
      ({ provider }: { provider: string | null }) =>
        useDraftAgentCreateFlow({
          draftId: "draft-manual",
          getPendingServerId: () => "server-1",
          buildDraftAgent: () => {
            if (!provider) throw new Error("Select a model");
            return { provider };
          },
          createRequest: async () => {
            requestCount++;
            if (requestCount === 1) return await request;
            return { agentId: "agent-1", result: { id: "agent-1" } };
          },
          onCreateSuccess: () => undefined,
        }),
      { initialProps: { provider: "codex" } as { provider: string | null } },
    );
    let submission!: Promise<unknown>;
    const captureError = (error: unknown) => error;
    await act(async () => {
      submission = result.current
        .handleCreateFromInput({ text: "build this", attachments: [], cwd: "/repo" })
        .catch(captureError);
    });
    rerender({ provider: null });
    expect(result.current.draftAgent).toEqual({ provider: "codex" });
    await act(async () => {
      failRequest(new Error("Provider unavailable"));
      await submission;
    });
    expect(result.current.isSubmitting).toBe(false);
    expect(result.current.draftAgent).toBeNull();
    expect(result.current.formErrorMessage).toBe("Provider unavailable");
    rerender({ provider: "claude" });
    await act(async () => {
      await result.current.handleCreateFromInput({
        text: "try again",
        attachments: [],
        cwd: "/repo",
      });
    });
    expect(result.current.draftAgent).toEqual({ provider: "claude" });
    expect(result.current.formErrorMessage).toBe("");
    expect(requestCount).toBe(2);
  });

  it("allows retrying an empty prompt when the draft still has context attachments", async () => {
    const attachment = {
      kind: "chat_history",
      id: "chat-history-1",
      attachment: {
        type: "text",
        mimeType: "text/plain",
        contextKind: "chat_history",
        title: "Chat history",
        text: "Previous conversation",
      },
      source: {
        serverId: "server-1",
        agentId: "agent-source",
      },
    } as const;
    const createRequest = vi.fn(async () => ({
      agentId: "agent-1",
      result: { id: "agent-1" },
    }));
    const onCreateSuccess = vi.fn();
    const validateBeforeSubmit = vi.fn(() => null);

    const { result } = renderHook(() =>
      useDraftAgentCreateFlow({
        draftId: "draft-1",
        getPendingServerId: () => "server-1",
        buildDraftAgent: (currentAttempt) => ({ currentAttempt }),
        createRequest,
        onCreateSuccess,
        validateBeforeSubmit,
      }),
    );

    await act(async () => {
      await result.current.handleCreateFromInput({
        text: "   ",
        attachments: [attachment],
        cwd: "/repo",
      });
    });

    expect(validateBeforeSubmit).toHaveBeenCalledWith({
      text: "",
      attachments: [attachment],
      cwd: "/repo",
    });
    expect(createRequest).toHaveBeenCalledWith({
      attempt: expect.objectContaining({
        text: "",
        attachments: [attachment.attachment],
      }),
      text: "",
      attachments: [attachment.attachment],
      cwd: "/repo",
    });
    expect(onCreateSuccess).toHaveBeenCalledTimes(1);
  });
});
