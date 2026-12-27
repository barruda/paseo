// CUSTOM(background-chat): Android keep-alive adapter. The native service runs a headless task so
// React Native keeps JS timers and the open chat's timeline alive while the app is backgrounded.
import { AppRegistry } from "react-native";
import { requireOptionalNativeModule } from "expo-modules-core";
import type { KeepAlive, KeepAliveNotification } from "./keep-alive";

interface NativeKeepAliveModule {
  start(title: string, text: string): boolean;
  stop(): void;
}

const nativeModule = requireOptionalNativeModule<NativeKeepAliveModule>("PaseoKeepAlive");
const pendingTasks = new Set<() => void>();
let wanted = false;

function resolvePendingTasks(): void {
  const resolvers = [...pendingTasks];
  pendingTasks.clear();
  for (const resolve of resolvers) resolve();
}

if (nativeModule) {
  AppRegistry.registerHeadlessTask("PaseoKeepAlive", () => () => {
    if (!wanted) return Promise.resolve();
    return new Promise<void>((resolve) => {
      pendingTasks.add(resolve);
      if (!wanted) {
        pendingTasks.delete(resolve);
        resolve();
      }
    });
  });
}

export const keepAlive: KeepAlive = {
  supported: nativeModule != null,
  start(notification: KeepAliveNotification): boolean {
    if (!nativeModule) return false;
    if (wanted) {
      wanted = false;
      resolvePendingTasks();
      nativeModule.stop();
    }
    wanted = true;
    const started = nativeModule.start(notification.title, notification.text);
    if (!started) {
      wanted = false;
      resolvePendingTasks();
      nativeModule.stop();
    }
    return started;
  },
  stop(): void {
    wanted = false;
    resolvePendingTasks();
    nativeModule?.stop();
  },
};
