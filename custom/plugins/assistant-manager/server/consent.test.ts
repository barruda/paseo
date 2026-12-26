// Runs consent.py against a fake notification server on a private bus: nothing reaches the desktop.
import { execFileSync } from "node:child_process";
import path from "node:path";
import { describe, expect, it } from "vitest";

const SCRIPT = path.join(import.meta.dirname, "consent.py");
const SERVER = `
import subprocess, sys
import gi
from gi.repository import Gio, GLib
XML = """<node><interface name="org.freedesktop.Notifications">
<method name="Notify"><arg type="s" direction="in"/><arg type="u" direction="in"/><arg type="s" direction="in"/><arg type="s" direction="in"/><arg type="s" direction="in"/><arg type="as" direction="in"/><arg type="a{sv}" direction="in"/><arg type="i" direction="in"/><arg type="u" direction="out"/></method>
<method name="CloseNotification"><arg type="u" direction="in"/></method></interface></node>"""
answer, script = sys.argv[1], sys.argv[2]
NAME, PATH = "org.freedesktop.Notifications", "/org/freedesktop/Notifications"
bus = Gio.bus_get_sync(Gio.BusType.SESSION, None)
loop = GLib.MainLoop()
def emit(name, value):
    bus.emit_signal(None, PATH, NAME, name, value)
def reply():
    if answer in ("allow", "deny", "default"): emit("ActionInvoked", GLib.Variant("(us)", (7, answer)))
    if answer == "other": emit("ActionInvoked", GLib.Variant("(us)", (8, "allow")))
    if answer == "close": emit("NotificationClosed", GLib.Variant("(uu)", (7, 2)))
    if answer == "sigterm": child.terminate()
def call(_c, _s, _p, _i, method, params, invocation):
    if method == "Notify":
        invocation.return_value(GLib.Variant("(u)", (7,)))
        GLib.timeout_add(80, reply)
    else:
        print("closed")
        invocation.return_value(None)
bus.register_object(PATH, Gio.DBusNodeInfo.new_for_xml(XML).interfaces[0], call, None, None)
def started(*_):
    global child
    child = subprocess.Popen([sys.executable, script, "1", "t", "b"], stdout=subprocess.PIPE, text=True)
    GLib.child_watch_add(child.pid, lambda *_: loop.quit())
Gio.bus_own_name_on_connection(bus, NAME, Gio.BusNameOwnerFlags.NONE, started, None)
loop.run()
print("out=" + child.stdout.read().strip())
`;

function answerWith(answer: string): string {
  return execFileSync("dbus-run-session", ["--", "python3", "-c", SERVER, answer, SCRIPT], {
    encoding: "utf8",
    timeout: 10_000,
    stdio: ["ignore", "pipe", "ignore"],
  }).trim();
}

describe("consent.py", () => {
  it("allows only on the Permitir button", () => {
    expect(answerWith("allow")).toBe("out=allow");
  });
  it.each(["deny", "default", "close"])("does not allow on %s", (answer) => {
    expect(answerWith(answer)).toMatch(/out=$/);
  });
  it("ignores the answer to another notification, then times out and closes", () => {
    expect(answerWith("other")).toBe("closed\nout=");
  });
  it("closes the question when it is stopped", () => {
    expect(answerWith("sigterm")).toBe("closed\nout=");
  });
});
