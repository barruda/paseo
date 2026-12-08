// CUSTOM(draft-project-browse): carry a first message across the draft's workspace move.
import { create } from "zustand";
import type { ComposerAttachment } from "@/attachments/types";

interface DraftProjectSend {
  draftId: string;
  serverId: string;
  workspaceId: string;
  text: string;
  attachments: ComposerAttachment[];
}
interface DraftProjectSendStore {
  pending: Record<string, DraftProjectSend>;
  request: (request: DraftProjectSend) => void;
  consume: (draftId: string, serverId: string, workspaceId: string) => DraftProjectSend | null;
}
export const useDraftProjectSendStore = create<DraftProjectSendStore>((set, get) => ({
  pending: {},
  request: (request) =>
    set((state) => ({ pending: { ...state.pending, [request.draftId]: request } })),
  consume: (draftId, serverId, workspaceId) => {
    const request = get().pending[draftId];
    if (!request || request.serverId !== serverId || request.workspaceId !== workspaceId)
      return null;
    set((state) => {
      const pending = { ...state.pending };
      delete pending[draftId];
      return { pending };
    });
    return request;
  },
}));
