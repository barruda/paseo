import { describe, expect, it } from "vitest";
import { clickNeedsConsent, fieldRefused, notificationConfirm, urlRefusal } from "./guard";

describe("urlRefusal", () => {
  it.each([
    "https://mail.google.com/mail/u/0",
    "https://MAIL.google.com./",
    "https://gmail.com",
    "https://accounts.google.com/x",
    "http://127.0.0.1:6767/",
    "http://localhost:6767/",
    "http://127.1:6767/",
    "http://0x7f000001:6767/",
    "http://2130706433/",
    "http://[::1]:6767/",
    "http://[::ffff:127.0.0.1]:6767/",
    "http://192.168.0.29/",
    "http://100.82.71.84/",
    "http://bruno.local/",
    "http://bruno:6767/",
    "http://127.0.0.1:5178@evil.com/",
    "file:///etc/passwd",
    "javascript:alert(1)",
    "brave://settings",
    "not a url",
  ])("refuses %s", (url) => expect(urlRefusal(url)).toBeTruthy());

  it.each([
    "https://github.com/getpaseo/paseo",
    "https://www.google.com/search?q=gmail",
    "https://www.youtube.com/",
    "http://127.0.0.1:5178/am/",
    "https://8.8.8.8/",
    "about:blank",
  ])("allows %s", (url) => expect(urlRefusal(url)).toBeNull());
});

describe("clickNeedsConsent", () => {
  it.each([
    ["button", "Enviar"],
    ["button", "Buy now"],
    ["button", ""],
    ["button", "Search and delete"],
    ["link", "Sair"],
    ["link", "Excluir conta"],
    ["checkbox", "Newsletter"],
    ["menuitem", "Mover"],
  ])("asks for %s %s", (role, name) => expect(clickNeedsConsent(role, name)).toBe(true));

  it.each([
    ["link", "Wikipedia"],
    ["button", "Pesquisar"],
    ["button", "Play"],
    ["textbox", "Pesquisa"],
  ])("does not ask for %s %s", (role, name) => expect(clickNeedsConsent(role, name)).toBe(false));
});

it("refuses secret fields", () => {
  expect(fieldRefused("Senha")).toBe(true);
  expect(fieldRefused("Password")).toBe(true);
  expect(fieldRefused("Pesquisar vídeos")).toBe(false);
});

describe("notificationConfirm", () => {
  it("allows only on the allow button", async () => {
    expect(await notificationConfirm(async () => "allow\n")("x")).toBe(true);
    expect(await notificationConfirm(async () => "deny\n")("x")).toBe(false);
    expect(await notificationConfirm(async () => "")("x")).toBe(false);
    expect(await notificationConfirm(async () => Promise.reject(new Error("timeout")))("x")).toBe(
      false,
    );
  });
  it("shows the action as plain text", async () => {
    let shown = "";
    await notificationConfirm(async (_file, args) => {
      shown = args.at(-1) ?? "";
      return "";
    })("<b>oi</b>\n\u202eabc");
    expect(shown).toBe("&lt;b&gt;oi&lt;/b&gt; abc");
  });
});
