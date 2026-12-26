import { expect, it } from "vitest";
import { homeHeld } from "./home-button";

const FREE = "  TouchStatesByDisplay: <no displays touched>\n  CursorStatesByDisplay: <no>";
const on = (window: string) =>
  `  TouchStatesByDisplay:\n    0 :     Windows:\n        0 : name='491756d ${window}', targetFlags=FOREGROUND, mDeviceStates=-1:[touchingPointers=[Pointer(id=0, FINGER)]]`;

function phone(touches: string[], devices = "192.168.0.3:5555 device model:SM_A536E") {
  const left = [...touches];
  const commands: string[] = [];
  const adb = async (args: string[]) => {
    commands.push(args.join(" "));
    if (args[0] === "devices") return devices;
    return args.includes("shell") ? ((left.length > 1 ? left.shift() : left[0]) ?? "") : "";
  };
  return { adb, commands };
}

it("tells a finger on the Home button from none, and from one elsewhere", async () => {
  const ask = (touch: string) => homeHeld(phone([touch]).adb, { address: null, waitMs: 0 });
  expect(await ask(on("NavigationBar0"))).toBe(true);
  expect(await ask(FREE)).toBe(false);
  expect(await ask(on("VoiceInteractionSession"))).toBe(false);
});

it("waits for the finger to leave", async () => {
  const held = on("NavigationBar0");
  const { adb } = phone([held, held, FREE]);
  expect(await homeHeld(adb, { address: null, waitMs: 5_000 })).toBe(false);
});

it("fails when adb does not reach the phone, after trying its tailnet address", async () => {
  const { adb, commands } = phone([FREE], "");
  await expect(homeHeld(adb, { address: "100.100.0.1", waitMs: 0 })).rejects.toThrow("adb");
  expect(commands).toContain("connect 100.100.0.1:5555");
});
