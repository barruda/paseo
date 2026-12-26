#!/usr/bin/env python3
"""Reads and acts on other apps' windows through AT-SPI.

    read <pid> <window-title>
        Prints one JSON array: [{path, role, name, states, value?}] for the usable
        elements of that window, at most READ_LIMIT of them, plus text labels.
        Password entries never carry a value. A window with no tree prints [].
        Reading stops after READ_SECONDS; whatever was collected is printed.

    act <pid> <window-title> <path> <role> <name> <click|set-text> [text-file]
        Walks to <path>, checks that role and name still match, then acts through
        the Action interface (click) or EditableText (set-text). The text to set
        comes in <text-file> (the caller has no stdin channel and typed text must
        stay out of the process list).
        Exits 0 on success, 3 when the element changed (role or name differ),
        1 on any other failure; the detail goes to stderr, never to stdout.
"""

import json
import sys
import time

READ_LIMIT = 400
READ_SECONDS = 6.0
VALUE_MAX = 200
MAX_DEPTH = 40

# The roles a model can act on; anything else is shown as a plain label.
ACTIONABLE_ROLES = frozenset(
    {
        "push button",
        "toggle button",
        "menu item",
        "check menu item",
        "radio menu item",
        "link",
        "check box",
        "radio button",
        "page tab",
        "entry",
        "password text",
        "list item",
    }
)
LABEL_ROLES = frozenset({"label", "text"})
PASSWORD_ROLE = "password text"
VALUE_ROLES = frozenset({"entry"})
STATES = (
    "showing",
    "visible",
    "enabled",
    "sensitive",
    "focusable",
    "focused",
    "selected",
    "checked",
    "expanded",
    "editable",
)


def _atspi():
    # Imported lazily so the pure functions above can be tested without AT-SPI.
    import gi

    gi.require_version("Atspi", "2.0")
    from gi.repository import Atspi

    return Atspi


def parse_path(text):
    """`0.3.1` -> [0, 3, 1]; None when it is not a plain child path."""
    if not text:
        return None
    indices = []
    for part in text.split("."):
        if not part.isdigit():
            return None
        indices.append(int(part))
    return indices


def pick_window(windows, title):
    """The index of the window with this title, among the names of one process's windows.

    None when it is not certain which one is meant: acting on the wrong window is worse than
    not acting. A process with a single window needs no matching title, since some toolkits
    name the accessible window differently.
    """
    same = [index for index, name in enumerate(windows) if (name or "") == title]
    if len(same) == 1:
        return same[0]
    return 0 if len(windows) == 1 else None


def canonical_role(role, editable, in_password):
    """One name per kind of element: at-spi and the toolkits renamed some over the years."""
    if role == PASSWORD_ROLE or (in_password and editable):
        return PASSWORD_ROLE
    if role == "button":
        return "push button"
    if role == "text" and editable:
        return "entry"
    return role


def value_for(role, text):
    """The value a read entry may carry; never for a password field."""
    if role == PASSWORD_ROLE or role not in VALUE_ROLES:
        return None
    if text is None:
        return None
    return text[:VALUE_MAX]


def _find_window(desktop, pid, title):
    """The window of process `pid` with this title, or None."""
    for app_index in range(desktop.get_child_count()):
        app = desktop.get_child_at_index(app_index)
        if app is None or app.get_process_id() != pid:
            continue
        windows = [app.get_child_at_index(index) for index in range(app.get_child_count())]
        windows = [window for window in windows if window is not None]
        index = pick_window([window.get_name() for window in windows], title)
        return None if index is None else windows[index]
    return None


def _role_of(atspi, node, in_password):
    editable = node.get_state_set().contains(atspi.StateType.EDITABLE)
    return canonical_role(node.get_role_name(), editable, in_password)


def _text_of(atspi, node):
    try:
        return atspi.Text.get_text(node, 0, -1)
    except Exception:
        return None


def _state_names(atspi, state_set):
    names = []
    for label in STATES:
        state = getattr(atspi.StateType, label.upper(), None)
        if state is not None and state_set.contains(state):
            names.append(label)
    return names


def _collect(atspi, window, deadline):
    """Usable elements of the window in document order, at most READ_LIMIT."""
    entries = []

    def walk(node, path, depth, in_password, in_control):
        if len(entries) >= READ_LIMIT or time.monotonic() > deadline or depth > MAX_DEPTH:
            return
        states = _state_names(atspi, node.get_state_set())
        role = _role_of(atspi, node, in_password)
        in_password = in_password or role == PASSWORD_ROLE
        control = role in ACTIONABLE_ROLES and (
            role in (PASSWORD_ROLE, *VALUE_ROLES) or node.get_n_actions() > 0
        )
        # A button's own label would only repeat its name.
        label = role in LABEL_ROLES and not in_control and not in_password
        if "showing" in states and (control or label):
            name = node.get_name() or ""
            if label and not name:
                name = (_text_of(atspi, node) or "")[:VALUE_MAX]
            entry = {"path": path, "role": role, "name": name, "states": states}
            value = value_for(role, _text_of(atspi, node)) if role in VALUE_ROLES else None
            if value is not None:
                entry["value"] = value
            entries.append(entry)
        for child_index in range(node.get_child_count()):
            if time.monotonic() > deadline:
                return
            child = node.get_child_at_index(child_index)
            if child is not None:
                walk(child, f"{path}.{child_index}", depth + 1, in_password, in_control or control)

    walk(window, "0", 0, False, False)
    return entries


def read(app_arg, title_arg):
    atspi = _atspi()
    desktop = atspi.get_desktop(0)
    deadline = time.monotonic() + READ_SECONDS
    window = _find_window(desktop, int(app_arg), title_arg)
    print(json.dumps(_collect(atspi, window, deadline) if window else [], ensure_ascii=False))
    return 0


def _walk_to(atspi, window, indices):
    """The node at a path from _collect, whose first index is the window itself, and its role."""
    node = window
    role = _role_of(atspi, node, False)
    in_password = role == PASSWORD_ROLE
    for index in indices[1:]:
        node = node.get_child_at_index(index)
        if node is None:
            return None, ""
        role = _role_of(atspi, node, in_password)
        in_password = in_password or role == PASSWORD_ROLE
    return node, role


def _read_text_file(path):
    with open(path, encoding="utf-8") as handle:
        return handle.read()


def act(app_arg, title_arg, path_arg, role_arg, name_arg, mode, text_file):
    if mode not in ("click", "set-text"):
        print("modo desconhecido", file=sys.stderr)
        return 1
    text = ""
    if mode == "set-text":
        try:
            text = _read_text_file(text_file)
        except OSError:
            print("não consegui ler o texto", file=sys.stderr)
            return 1
    indices = parse_path(path_arg)
    if indices is None or not indices:
        print("caminho inválido", file=sys.stderr)
        return 1
    atspi = _atspi()
    desktop = atspi.get_desktop(0)
    window = _find_window(desktop, int(app_arg), title_arg)
    if window is None:
        print("janela não encontrada", file=sys.stderr)
        return 1
    node, role = _walk_to(atspi, window, indices)
    if node is None:
        print("elemento não encontrado", file=sys.stderr)
        return 1
    if role != role_arg or (node.get_name() or "") != name_arg:
        # Exit 3 tells the caller the element changed and must be read again.
        print("elemento mudou", file=sys.stderr)
        return 3
    if mode == "set-text" and role != "entry":
        print("não é um campo de texto", file=sys.stderr)
        return 1
    if mode == "click":
        if node.get_n_actions() < 1:
            print("elemento sem ação", file=sys.stderr)
            return 1
        if not node.do_action(0):
            print("ação falhou", file=sys.stderr)
            return 1
    else:
        if not node.set_text_contents(text):
            print("texto não aceito", file=sys.stderr)
            return 1
    return 0


def main(argv):
    if len(argv) >= 4 and argv[1] == "read":
        return read(argv[2], argv[3])
    if len(argv) >= 8 and argv[1] == "act":
        text_file = argv[8] if len(argv) >= 9 else ""
        return act(argv[2], argv[3], argv[4], argv[5], argv[6], argv[7], text_file)
    print(
        "usage: a11y.py read <pid> <title> | act <pid> <title> <path> <role> <name> <click|set-text> [text-file]",
        file=sys.stderr,
    )
    return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv))
