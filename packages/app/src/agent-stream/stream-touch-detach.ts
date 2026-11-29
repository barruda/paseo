// CUSTOM(stream-touch-detach): a touch or drag that starts while output streams stops following.
// The list counts as streaming when its content grew within this window.
export const STREAM_TOUCH_DETACH_WINDOW_MS = 1500;

export function isStreamingRecently(input: {
  now: number;
  lastGrowthAt: number | null;
  windowMs?: number;
}): boolean {
  if (input.lastGrowthAt === null) {
    return false;
  }
  const elapsed = input.now - input.lastGrowthAt;
  return elapsed >= 0 && elapsed <= (input.windowMs ?? STREAM_TOUCH_DETACH_WINDOW_MS);
}
