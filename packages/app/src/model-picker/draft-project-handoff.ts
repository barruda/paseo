// CUSTOM(draft-project-browse): route creation through the destination draft.
import type { MessagePayload } from "@/composer/types";
import { create } from "zustand";

export type DraftProjectHandoff =
  | { kind: "send"; payload: MessagePayload }
  | { kind: "voice" }
  | { kind: "command"; resolve(agentId: string): void; reject(error: Error): void };
interface Request {
  draftId: string;
  serverId: string;
  workspaceId: string;
  handoff: DraftProjectHandoff;
  at: number;
}
interface Store {
  pending: Record<string, Request>;
  request(request: Request): void;
  consume(draftId: string, serverId: string, workspaceId: string, now: number): Request | null;
}
export const useDraftProjectHandoffStore = create<Store>((set, get) => ({
  pending: {},
  request: (request) =>
    set((state) => ({ pending: { ...state.pending, [request.draftId]: request } })),
  consume: (draftId, serverId, workspaceId, now) => {
    const request = get().pending[draftId];
    if (!request) return null;
    if (now - request.at > 120000) {
      set((state) => {
        const pending = { ...state.pending };
        delete pending[draftId];
        return { pending };
      });
      if (request.handoff.kind === "command")
        request.handoff.reject(new Error("Project handoff expired"));
      return null;
    }
    if (request.serverId !== serverId || request.workspaceId !== workspaceId) return null;
    set((state) => {
      const pending = { ...state.pending };
      delete pending[draftId];
      return { pending };
    });
    return request;
  },
}));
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
  if (!input.pending) {
    await input.createHere();
    return "here";
  }
  const store = useDraftProjectHandoffStore.getState();
  if (routing.has(input.draftId) || store.pending[input.draftId])
    throw new Error("A project selection is already in progress");
  routing.add(input.draftId);
  try {
    const workspace = await input.pending.confirm();
    if (!workspace) throw new Error("Could not open the project");
    if (input.handoff) {
      store.request({
        draftId: input.draftId,
        serverId: input.serverId,
        workspaceId: workspace.id,
        handoff: input.handoff,
        at: (input.now ?? Date.now)(),
      });
    }
    return "moved";
  } finally {
    routing.delete(input.draftId);
  }
}
export function applyDraftHandoff(
  handoff: DraftProjectHandoff,
  actions: {
    send(payload: MessagePayload): void;
    startVoice(): void;
    command(request: Extract<DraftProjectHandoff, { kind: "command" }>): void;
  },
) {
  if (handoff.kind === "send") actions.send(handoff.payload);
  else if (handoff.kind === "voice") actions.startVoice();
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
