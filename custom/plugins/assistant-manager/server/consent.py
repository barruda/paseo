#!/usr/bin/env python3
"""Asks the user a yes/no question with a GNOME notification.

Usage: python3 consent.py <timeout-seconds> <title> <body>
Prints "allow" only when the user presses Permitir. Closing it, a timeout or an error prints
nothing. Talks to the notification server directly: notify-send 0.8.6 wrongly reports that
GNOME 49 has no action buttons and returns at once.
"""

import signal
import sys

import gi

gi.require_version("Gio", "2.0")
from gi.repository import Gio, GLib  # noqa: E402

NAME = "org.freedesktop.Notifications"
PATH = "/org/freedesktop/Notifications"
CRITICAL = 2


def main():
    timeout, title, body = int(sys.argv[1]), sys.argv[2], sys.argv[3]
    bus = Gio.bus_get_sync(Gio.BusType.SESSION, None)
    loop = GLib.MainLoop()
    state = {"id": None, "allowed": False}

    def on_signal(_bus, _sender, _path, _iface, name, params):
        values = params.unpack()
        if state["id"] is None or values[0] != state["id"]:
            return
        if name == "ActionInvoked":
            state["allowed"] = values[1] == "allow"
            loop.quit()
        elif name == "NotificationClosed":
            loop.quit()

    # Only the notification server itself may answer.
    bus.signal_subscribe(NAME, NAME, None, PATH, None, Gio.DBusSignalFlags.NONE, on_signal)
    hints = {"urgency": GLib.Variant("y", CRITICAL)}
    args = GLib.Variant(
        "(susssasa{sv}i)",
        ("Assistant Manager", 0, "dialog-question", title, body,
         ["allow", "Permitir", "deny", "Negar"], hints, 0),
    )
    reply = bus.call_sync(NAME, PATH, NAME, "Notify", args, GLib.VariantType("(u)"),
                          Gio.DBusCallFlags.NONE, 5000, None)
    state["id"] = reply.unpack()[0]

    def close():
        bus.call_sync(NAME, PATH, NAME, "CloseNotification", GLib.Variant("(u)", (state["id"],)),
                      None, Gio.DBusCallFlags.NONE, 2000, None)

    GLib.timeout_add_seconds(timeout, loop.quit)
    for number in (signal.SIGTERM, signal.SIGINT):
        GLib.unix_signal_add(GLib.PRIORITY_HIGH, number, loop.quit)
    loop.run()
    if state["allowed"]:
        print("allow")
        return
    try:
        close()  # A question that no longer counts must not stay on screen.
    except GLib.Error:
        pass


if __name__ == "__main__":
    main()
