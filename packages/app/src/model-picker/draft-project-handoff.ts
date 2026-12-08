// CUSTOM(draft-project-browse): route creation through the destination draft.
import type { MessagePayload } from "@/composer/types";
import { create } from "zustand";

export type DraftProjectHandoff =
  | { kind: "send"; payload: MessagePayload }
  | { kind: "voice" }
  | { kind: "command"; resolve(agentId: string): void; reject(error: Error): void };
const handoffTimeoutMs = 120_000;

export type WatchDraftDiscard = (onDiscard: () => void) => () => void;

// CUSTOM(draft-project-browse): keep a command waiting across a draft tab transfer.
export function waitForDraftCommand(
  watchDiscard: WatchDraftDiscard,
  start: (request: Extract<DraftProjectHandoff, { kind: "command" }>) => void,
): Promise<string> {
  let unwatch: (() => void) | undefined;
  const command = new Promise<string>((resolve, reject) => {
    unwatch = watchDiscard(() => reject(new Error("Draft was closed")));
    start({ kind: "command", resolve, reject });
  });
  return command.finally(() => unwatch?.());
}

interface CreationConnection {
  subscribeConnectionStatus(listener: (state: { status: string }) => void): () => void;
}

// The client can recover an accepted creation on reconnect. Bound the UI wait separately and
// let the caller reuse the creation key if the user retries.
export async function waitForDraftCreation<T>(
  client: CreationConnection | null,
  run: (checkActive: () => void) => Promise<T>,
  watchDiscard?: WatchDraftDiscard,
): Promise<T> {
  if (!client) throw new Error("Host is disconnected");
  let failure: Error | undefined;
  let interrupt!: (error: Error) => void;
  const interrupted = new Promise<never>((_, reject) => {
    interrupt = reject;
  });
  const stop = (error: Error) => {
    failure ??= error;
    interrupt(error);
  };
  const timer = setTimeout(() => stop(new Error("Project creation timed out")), handoffTimeoutMs);
  const unsubscribe = client.subscribeConnectionStatus(({ status }) => {
    if (status !== "connected") stop(new Error("Host is disconnected"));
  });
  const unwatch = watchDiscard?.(() => stop(new Error("Draft was closed")));
  const checkActive = () => {
    if (failure) throw failure;
  };
  try {
    return await Promise.race([
      interrupted,
      Promise.resolve().then(() => {
        checkActive();
        return run(checkActive);
      }),
    ]);
  } finally {
    clearTimeout(timer);
    unsubscribe();
    unwatch?.();
  }
}

// Keep an ambiguous RPC available to an identical retry, even if routing the model again would
// pick different options. Release it on expiry, supersession, rejection or draft removal.
export function createDraftCreationCache<T>() {
  const pending = new Map<string, { key: string; promise: Promise<T>; release(): void }>();
  return {
    start(
      draftId: string,
      key: string,
      run: () => Promise<T>,
      watchDiscard?: WatchDraftDiscard,
    ): Promise<T> {
      const existing = pending.get(draftId);
      if (existing?.key === key) return existing.promise;
      existing?.release();
      const release = () => {
        if (pending.get(draftId) !== entry) return;
        pending.delete(draftId);
        clearTimeout(timer);
        unwatch?.();
      };
      const promise = Promise.resolve()
        .then(run)
        .catch((error: unknown) => {
          release();
          throw error;
        });
      const entry = { key, promise, release };
      const timer = setTimeout(release, 2 * handoffTimeoutMs);
      let unwatch: (() => void) | undefined;
      pending.set(draftId, entry);
      unwatch = watchDiscard?.(release);
      return promise;
    },
  };
}

// CUSTOM(draft-project-browse): a lost response must replay the same daemon intent.
export function createDraftCreationIntents<T>() {
  const drafts = new Map<string, Map<string, T>>();
  return {
    get(draftId: string, key: string): T | undefined {
      return drafts.get(draftId)?.get(key);
    },
    remember(draftId: string, key: string, intent: T, watchDiscard: WatchDraftDiscard): T {
      let intents = drafts.get(draftId);
      if (!intents) {
        intents = new Map();
        drafts.set(draftId, intents);
        let stop: (() => void) | undefined;
        stop = watchDiscard(() => {
          drafts.delete(draftId);
          stop?.();
        });
      }
      const existing = intents.get(key);
      if (existing !== undefined) return existing;
      intents.set(key, intent);
      return intent;
    },
  };
}

export async function confirmActiveDraft<T>(
  isActive: () => boolean,
  getWorkspace: () => Promise<T>,
  move: (workspace: T) => void,
): Promise<T> {
  if (!isActive()) throw new Error("Draft is no longer active");
  const workspace = await getWorkspace();
  if (!isActive()) throw new Error("Draft is no longer active");
  move(workspace);
  return workspace;
}

interface Request {
  draftId: string;
  serverId: string;
  workspaceId: string;
  handoff: DraftProjectHandoff;
  at: number;
  delivery?: { resolve(): void; reject(error: unknown): void };
  client?: CreationConnection | null;
  watchDiscard?: WatchDraftDiscard;
  cancelExpiry(): void;
  expire(error?: Error): void;
}
interface Store {
  pending: Record<string, Request>;
  request(request: Omit<Request, "cancelExpiry" | "expire">): void;
  consume(draftId: string, serverId: string, workspaceId: string, now: number): Request | null;
}
export const useDraftProjectHandoffStore = create<Store>((set, get) => ({
  pending: {},
  request: (input) => {
    const expire = (error = new Error("Project handoff expired")) => {
      if (get().pending[input.draftId] !== request) return;
      request.cancelExpiry();
      removePending(input.draftId);
      input.delivery?.reject(error);
      if (input.handoff.kind === "command") input.handoff.reject(error);
    };
    get().pending[input.draftId]?.expire(new Error("Project handoff was replaced"));
    const timer = setTimeout(expire, handoffTimeoutMs);
    let unsubscribe: (() => void) | undefined;
    let unwatch: (() => void) | undefined;
    const request = {
      ...input,
      expire,
      cancelExpiry: () => {
        clearTimeout(timer);
        unsubscribe?.();
        unwatch?.();
      },
    };
    set((state) => ({ pending: { ...state.pending, [input.draftId]: request } }));
    unsubscribe = input.client?.subscribeConnectionStatus(({ status }) => {
      if (status !== "connected") expire(new Error("Host is disconnected"));
    });
    unwatch = input.watchDiscard?.(() => expire(new Error("Draft was closed")));
    if (get().pending[input.draftId] !== request) {
      unsubscribe?.();
      unwatch?.();
    }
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
  client?: CreationConnection | null;
  pending: { confirm(): Promise<{ id: string } | null> } | null;
  handoff: DraftProjectHandoff | null;
  createHere(): void | Promise<void>;
  watchDiscard?: WatchDraftDiscard;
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
        client: input.client,
        watchDiscard: input.watchDiscard,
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
  input: Pick<RouteInput, "draftId" | "serverId" | "pending" | "client" | "watchDiscard">,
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
