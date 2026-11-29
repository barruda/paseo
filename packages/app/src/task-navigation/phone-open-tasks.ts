// CUSTOM(phone-open-tasks): the phone's list of the tasks the user opened, across workspaces.
export interface PhoneOpenTask {
  serverId: string;
  workspaceId: string;
  agentId: string;
  openedAt: number;
}

export const PHONE_OPEN_TASKS_LIMIT = 30;

function same(a: { serverId: string; agentId: string }, b: { serverId: string; agentId: string }) {
  return a.serverId === b.serverId && a.agentId === b.agentId;
}

/** Newest first, unique by server and agent; re-opening moves the task up and updates its workspace. */
export function recordPhoneOpenTask(
  entries: readonly PhoneOpenTask[],
  entry: PhoneOpenTask,
  limit: number = PHONE_OPEN_TASKS_LIMIT,
): PhoneOpenTask[] {
  return [entry, ...entries.filter((existing) => !same(existing, entry))].slice(0, limit);
}

export function removePhoneOpenTask(
  entries: readonly PhoneOpenTask[],
  target: { serverId: string; agentId: string },
): PhoneOpenTask[] {
  return entries.filter((existing) => !same(existing, target));
}
