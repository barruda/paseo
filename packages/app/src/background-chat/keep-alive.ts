// CUSTOM(background-chat): no-op keep-alive adapter for platforms without the Android service.
export interface KeepAliveNotification {
  title: string;
  text: string;
}

export interface KeepAlive {
  supported: boolean;
  start(notification: KeepAliveNotification): boolean;
  stop(): void;
}

export const keepAlive: KeepAlive = {
  supported: false,
  start: () => false,
  stop: () => {},
};
