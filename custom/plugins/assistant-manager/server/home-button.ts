// Whether the finger that opened the assistant is still on the phone's Home button. Android gives
// that touch to the system's navigation bar and tells no app about it; adb can see it.
import { phoneSerial, type Adb } from "./adb";

const POLL_MS = 100;
const COMMAND = "dumpsys input | sed -n '/TouchStatesByDisplay:/,/CursorStatesByDisplay:/p'";

const isHeld = (touches: string) => /NavigationBar\d.*touchingPointers=\[Pointer/.test(touches);

/** Waits until it is let go, for up to `waitMs`, and says whether it is still held. */
export async function homeHeld(
  adb: Adb,
  { address, waitMs }: { address: string | null; waitMs: number },
): Promise<boolean> {
  const signal = AbortSignal.timeout(waitMs + 5_000);
  const serial = await phoneSerial(adb, address, signal);
  if (!serial) throw new Error("O adb não alcança o celular.");
  const until = Date.now() + waitMs;
  for (;;) {
    if (!isHeld(await adb(["-s", serial, "shell", COMMAND], signal))) return false;
    if (Date.now() >= until) return true;
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}
