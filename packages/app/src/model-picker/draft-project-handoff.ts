// CUSTOM(draft-project-browse): route creation through the destination draft.
import type { MessagePayload } from "@/composer/types";
import { create } from "zustand";

export type DraftProjectHandoff =
  | { kind: "send"; payload: MessagePayload }
  | { kind: "voice" }
  | { kind: "command"; resolve(agentId: string): void; reject(error: Error): void };
const handoffTimeoutMs = 120_000;

interface Request {
  draftId: string;
  serverId: string;
  workspaceId: string;
  handoff: DraftProjectHandoff;
  at: number;
  delivery?: { resolve(): void; reject(error: unknown): void };
  cancelExpiry(): void;
  expire(): void;
}
interface Store {
  pending: Record<string, Request>;
  request(request: Omit<Request, "cancelExpiry" | "expire">): void;
  consume(draftId: string, serverId: string, workspaceId: string, now: number): Request | null;
}
export const useDraftProjectHandoffStore = create<Store>((set, get) => ({
  pending: {},
  request: (input) => {
    const expire = () => {
      if (get().pending[input.draftId] !== request) return;
      request.cancelExpiry();
      removePending(input.draftId);
      const error = new Error("Project handoff expired");
      input.delivery?.reject(error);
      if (input.handoff.kind === "command") input.handoff.reject(error);
    };
    const timer = setTimeout(expire, handoffTimeoutMs);
    const request = { ...input, expire, cancelExpiry: () => clearTimeout(timer) };
    set((state) => ({ pending: { ...state.pending, [input.draftId]: request } }));
  },
  consume: (draftId, serverId, workspaceId, now) => {
    const request = get().pending[draftId];
    if (!request) return null;
    if (now - request.at >= handoffTimeoutMs) {
      request.expire();
      return null;
    }
    if (request.serverId !== serverId || request.workspaceId !== workspaceId) return null;
    request.cancelExpiry();
    removePending(draftId);
    return request;
  },
}));

function removePending(draftId: string) {
  useDraftProjectHandoffStore.setState((state) => {
    const pending = { ...state.pending };
    delete pending[draftId];
    return { pending };
  });
}

interface RouteInput {
  draftId: string;
  serverId: string;
  pending: { confirm(): Promise<{ id: string } | null> } | null;
  handoff: DraftProjectHandoff | null;
  createHere(): void | Promise<void>;
  now?(): number;
}
const routing = new Set<string>();

export async function routeDraftCreate(input: RouteInput): Promise<"here" | "moved"> {
  const store = useDraftProjectHandoffStore.getState();
  if (routing.has(input.draftId) || store.pending[input.draftId])
    throw new Error("A project selection is already in progress");
  if (!input.pending) {
    await input.createHere();
    return "here";
  }
  routing.add(input.draftId);
  try {
    const workspace = await input.pending.confirm();
    if (!workspace) throw new Error("Could not open the project");
    const handoff = input.handoff;
    if (handoff) {
      const request = {
        draftId: input.draftId,
        serverId: input.serverId,
        workspaceId: workspace.id,
        handoff,
        at: (input.now ?? Date.now)(),
      };
      if (handoff.kind === "send") {
        await new Promise<void>((resolve, reject) =>
          store.request({ ...request, delivery: { resolve, reject } }),
        );
      } else {
        store.request(request);
      }
    }
    return "moved";
  } finally {
    routing.delete(input.draftId);
  }
}
export async function submitDraftInProject(
  input: Pick<RouteInput, "draftId" | "serverId" | "pending">,
  payload: MessagePayload,
  createHere: (payload: MessagePayload) => Promise<void>,
): Promise<void> {
  await routeDraftCreate({
    ...input,
    handoff: payload.text.trim() || payload.attachments.length ? { kind: "send", payload } : null,
    createHere: () => createHere(payload),
  });
}

export function applyDraftHandoff(
  { handoff, delivery }: Pick<Request, "handoff" | "delivery">,
  actions: {
    send(payload: MessagePayload): Promise<void>;
    startVoice(): void;
    command(request: Extract<DraftProjectHandoff, { kind: "command" }>): void;
  },
) {
  if (handoff.kind === "send") {
    void actions.send(handoff.payload).then(delivery?.resolve, delivery?.reject);
  } else if (handoff.kind === "voice") actions.startVoice();
  else actions.command(handoff);
}
export function createSingleFlight<T>() {
  let flight: { key: string; promise: Promise<T> } | null = null;
  return {
    get active() {
      return flight !== null;
    },
    run(key: string, fn: () => Promise<T>): Promise<T> | null {
      if (flight) return flight.key === key ? flight.promise : null;
      const promise = Promise.resolve().then(fn);
      flight = { key, promise };
      void promise.then(
        () => {
          flight = null;
          return undefined;
        },
        () => {
          flight = null;
          return undefined;
        },
      );
      return promise;
    },
  };
}
