import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { z } from "zod";
import { createValidatedPersistStorage } from "@/storage/validated-persist-storage";

// CUSTOM(cache-warmup): preserve the Claude default and store explicit choices for every provider.
// `lastTurnSeenAt` is the last time this app saw each
// session's turn start or end (see `cacheLastUsedAt`); it lives in memory only.

const CacheWarmupPersistedStateSchema = z.object({
  disabledAgentKeys: z.array(z.string()),
  enabledAgentKeys: z.array(z.string()).default([]),
});

interface CacheWarmupStoreState {
  disabledAgentKeys: string[];
  enabledAgentKeys: string[];
  lastTurnSeenAt: Record<string, number>;
  setEnabled: (agentKey: string, enabled: boolean) => void;
  clearChoice: (agentKey: string) => void;
  recordTurnsSeen: (agentKeys: readonly string[], at: number) => void;
}

export const useCacheWarmupStore = create<CacheWarmupStoreState>()(
  persist(
    (set) => ({
      disabledAgentKeys: [],
      enabledAgentKeys: [],
      lastTurnSeenAt: {},
      setEnabled: (agentKey, enabled) => {
        set((state) => {
          const disabled = state.disabledAgentKeys.filter((key) => key !== agentKey);
          const optedIn = state.enabledAgentKeys.filter((key) => key !== agentKey);
          return {
            disabledAgentKeys: enabled ? disabled : [...disabled, agentKey],
            enabledAgentKeys: enabled ? [...optedIn, agentKey] : optedIn,
          };
        });
      },
      clearChoice: (agentKey) =>
        set((state) => ({
          disabledAgentKeys: state.disabledAgentKeys.filter((key) => key !== agentKey),
          enabledAgentKeys: state.enabledAgentKeys.filter((key) => key !== agentKey),
        })),
      recordTurnsSeen: (agentKeys, at) => {
        if (agentKeys.length === 0) return;
        set((state) => {
          const lastTurnSeenAt = { ...state.lastTurnSeenAt };
          for (const key of agentKeys) lastTurnSeenAt[key] = at;
          return { lastTurnSeenAt };
        });
      },
    }),
    {
      name: "cache-warmup",
      storage: createValidatedPersistStorage(AsyncStorage, CacheWarmupPersistedStateSchema),
      partialize: (state) => ({
        disabledAgentKeys: state.disabledAgentKeys,
        enabledAgentKeys: state.enabledAgentKeys,
      }),
      version: 1,
    },
  ),
);
