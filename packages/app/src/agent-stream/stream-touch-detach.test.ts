import { describe, expect, it } from "vitest";
import { isStreamingRecently, STREAM_TOUCH_DETACH_WINDOW_MS } from "./stream-touch-detach";

describe("isStreamingRecently", () => {
  it("is false before any growth", () => {
    expect(isStreamingRecently({ now: 1000, lastGrowthAt: null })).toBe(false);
  });

  it("is true inside the window and at its edge", () => {
    expect(isStreamingRecently({ now: 1000, lastGrowthAt: 900 })).toBe(true);
    expect(
      isStreamingRecently({ now: 1000 + STREAM_TOUCH_DETACH_WINDOW_MS, lastGrowthAt: 1000 }),
    ).toBe(true);
  });

  it("is false once the window has passed", () => {
    expect(
      isStreamingRecently({ now: 1001 + STREAM_TOUCH_DETACH_WINDOW_MS, lastGrowthAt: 1000 }),
    ).toBe(false);
  });

  it("honors a custom window", () => {
    expect(isStreamingRecently({ now: 1200, lastGrowthAt: 1000, windowMs: 100 })).toBe(false);
  });
});
