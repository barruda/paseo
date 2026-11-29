// CUSTOM(phone-open-tasks): the tasks opened on the phone, kept on this device.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { z } from "zod";
import { createValidatedPersistStorage } from "@/storage/validated-persist-storage";
import { recordPhoneOpenTask, removePhoneOpenTask, type PhoneOpenTask } from "./phone-open-tasks";

interface PhoneOpenTasksState {
  /** Newest first. */
  entries: PhoneOpenTask[];
  record(entry: PhoneOpenTask): void;
  remove(serverId: string, agentId: string): void;
}
export const usePhoneOpenTasksStore = create<PhoneOpenTasksState>()(
  persist(
    (set) => ({
      entries: [],
      record: (entry) => set((state) => ({ entries: recordPhoneOpenTask(state.entries, entry) })),
      remove: (serverId, agentId) =>
        set((state) => ({ entries: removePhoneOpenTask(state.entries, { serverId, agentId }) })),
    }),
    {
      name: "custom-phone-open-tasks",
      version: 1,
      storage: createValidatedPersistStorage(
        AsyncStorage,
        z.object({
          entries: z.array(
            z.object({
              serverId: z.string(),
              workspaceId: z.string(),
              agentId: z.string(),
              openedAt: z.number(),
            }),
          ),
        }),
      ),
      partialize: (state) => ({ entries: state.entries }),
    },
  ),
);
