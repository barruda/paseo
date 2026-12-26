// Bruno's phone over adb.
import type { Exec } from "./exec";

export const ADB_DIR = "/home/bruno/.local/opt/platform-tools";
const MODEL = "model:SM_A536E";

export type Adb = (args: string[], signal: AbortSignal) => Promise<string>;

export const adbOver =
  (exec: Exec, timeoutMs: number): Adb =>
  (args, signal) =>
    exec(`${ADB_DIR}/adb`, args, { signal, timeoutMs });

async function connected(adb: Adb, signal: AbortSignal): Promise<string | undefined> {
  const lines = (await adb(["devices", "-l"], signal)).split("\n");
  return lines.find((line) => /\sdevice\s/.test(line) && line.includes(MODEL))?.split(/\s/)[0];
}

/** The phone adb already has, or the one at its own address in the tailnet, away from home. */
export async function phoneSerial(
  adb: Adb,
  address: string | null,
  signal: AbortSignal,
): Promise<string | undefined> {
  const serial = await connected(adb, signal);
  if (serial || !address) return serial;
  await adb(["connect", `${address}:5555`], signal).catch(() => "");
  return connected(adb, signal);
}
