import { expect, it } from "vitest";
import { GuiGate, guiClickNeedsConsent, keyRule, windowRefusal } from "./gui-policy";

const window = (appId: string, wmClass = appId) => ({ id: 1, appId, wmClass, title: "x" });

it.each([
  "org.gnome.Ptyxis.desktop",
  "dev.warp.Warp",
  "paseo-personal",
  "code",
  "org.gnome.Console",
  "terminator",
  "brave-personal",
  "",
])("refuses %s", (app) => expect(windowRefusal(window(app))).toBeTruthy());
it.each(["org.gnome.Nautilus", "gimp", "blender", "discord", "org.gnome.Calculator"])(
  "accepts %s",
  (app) => expect(windowRefusal(window(app))).toBeNull(),
);
it("leaves calculator keys free and nothing else new", () => {
  for (const name of ["7", "+", "=", "÷"]) expect(guiClickNeedsConsent("button", name)).toBe(false);
  for (const name of ["Undo", "77", "", "Enviar"])
    expect(guiClickNeedsConsent("button", name)).toBe(true);
});
it("sorts key combinations", () => {
  expect(["Tab", "ctrl+z", "Escape"].map(keyRule)).toEqual(["free", "free", "free"]);
  expect(["Enter", "ctrl+s", "delete"].map(keyRule)).toEqual(["ask", "ask", "ask"]);
  for (const combo of ["super", "alt+f2", "ctrl+alt+t", "alt+tab", "alt+f4", "super+l", ""])
    expect(keyRule(combo)).toBe("refused");
});
it("sends no input while a question is on screen", async () => {
  const gate = new GuiGate();
  const log: string[] = [];
  let answer!: (allowed: boolean) => void;
  const asking = gate.confirm(() => {
    log.push("question");
    return new Promise((resolve) => {
      answer = resolve;
    });
  })("Enviar");
  const click = gate.exclusive(async () => void log.push("click"));
  await new Promise((resolve) => setTimeout(resolve, 10));
  expect(log).toEqual(["question"]);
  answer(false);
  expect(await asking).toBe(false);
  await click;
  expect(log).toEqual(["question", "click"]);
});
