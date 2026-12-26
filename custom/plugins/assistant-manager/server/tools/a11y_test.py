"""Pure parts of a11y.py: path parsing, app and title matching, value rules.

Run with: python3 -m unittest custom/plugins/assistant-manager/server/tools/a11y_test.py
"""

import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import a11y  # noqa: E402


class ParsePathTest(unittest.TestCase):
    def test_parses_child_paths(self):
        self.assertEqual(a11y.parse_path("0.3.1"), [0, 3, 1])
        self.assertEqual(a11y.parse_path("0"), [0])
        self.assertEqual(a11y.parse_path("12.0.34"), [12, 0, 34])

    def test_rejects_everything_else(self):
        for bad in ["", "0.", ".0", "0..1", "abc", "-1", "0.-1", "a.b", "0.x"]:
            self.assertIsNone(a11y.parse_path(bad), bad)


class RoleRulesTest(unittest.TestCase):
    def test_actionable_roles_are_the_usable_ones(self):
        self.assertIn("push button", a11y.ACTIONABLE_ROLES)
        self.assertIn("menu item", a11y.ACTIONABLE_ROLES)
        self.assertIn("page tab", a11y.ACTIONABLE_ROLES)
        self.assertIn("check box", a11y.ACTIONABLE_ROLES)
        self.assertIn("entry", a11y.ACTIONABLE_ROLES)
        self.assertIn("list item", a11y.ACTIONABLE_ROLES)
        self.assertIn("link", a11y.ACTIONABLE_ROLES)
        self.assertIn("password text", a11y.ACTIONABLE_ROLES)
        self.assertNotIn("label", a11y.ACTIONABLE_ROLES)

    def test_labels_and_passwords_never_carry_a_value(self):
        self.assertIsNone(a11y.value_for(a11y.PASSWORD_ROLE, "segredo"))
        self.assertIsNone(a11y.value_for("label", "rótulo"))
        self.assertEqual(a11y.value_for("entry", "texto"), "texto")
        self.assertIsNone(a11y.value_for("entry", None))

    def test_values_are_capped(self):
        self.assertEqual(a11y.value_for("entry", "a" * 5000), "a" * a11y.VALUE_MAX)


class CanonicalRoleTest(unittest.TestCase):
    def test_names_the_same_control_the_same_way(self):
        self.assertEqual(a11y.canonical_role("button", False, False), "push button")
        self.assertEqual(a11y.canonical_role("text", True, False), "entry")
        self.assertEqual(a11y.canonical_role("text", False, False), "text")

    def test_a_field_inside_a_password_entry_is_one(self):
        self.assertEqual(a11y.canonical_role("text", True, True), a11y.PASSWORD_ROLE)


class PickWindowTest(unittest.TestCase):
    def test_needs_one_exact_title(self):
        self.assertEqual(a11y.pick_window(["a", "ab"], "a"), 0)
        self.assertIsNone(a11y.pick_window(["a", "a"], "a"))
        self.assertIsNone(a11y.pick_window(["ab", "abc"], "a"))
        self.assertIsNone(a11y.pick_window([], "a"))

    def test_the_only_window_needs_no_title(self):
        self.assertEqual(a11y.pick_window(["Files"], "Documentos"), 0)


if __name__ == "__main__":
    unittest.main()
