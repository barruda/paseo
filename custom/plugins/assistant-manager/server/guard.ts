// The user's consent lives here, in code, so neither the model nor a web page it read can skip it.
import type { Exec } from "./exec";

/** Shows what is about to happen and resolves true only when the user allows it. */
export type Confirm = (action: string, signal?: AbortSignal) => Promise<boolean>;

export const CONFIRM_SECONDS = 60;
/** The plugin runs bundled, away from its source folder, so the path is spelled out. */
export const CONSENT_SCRIPT =
  "/home/bruno/projetos/paseo/custom/plugins/assistant-manager/server/consent.py";
const ACTION_MAX = 300;

function plain(text: string): string {
  const line = text
    .replace(/[\p{Cc}\p{Cf}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  const cut = line.length > ACTION_MAX ? `${line.slice(0, ACTION_MAX - 1)}…` : line;
  return cut.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** A desktop notification with Permitir / Negar. Closing it, a timeout or any failure denies. */
export function notificationConfirm(exec: Exec): Confirm {
  return async (action, signal) => {
    try {
      const chosen = await exec(
        "python3",
        [CONSENT_SCRIPT, String(CONFIRM_SECONDS), "O assistente pede permissão", plain(action)],
        { signal, timeoutMs: (CONFIRM_SECONDS + 10) * 1_000 },
      );
      return chosen.trim() === "allow";
    } catch {
      return false;
    }
  };
}

/** Mail is off limits whatever the user's session allows (see the brave-navigation skill). */
const BLOCKED_HOSTS = [
  "mail.google.com",
  "inbox.google.com",
  "gmail.com",
  "www.gmail.com",
  "accounts.google.com",
  "myaccount.google.com",
  "passwords.google.com",
];
/** Local pages the assistant may open. Everything else on this machine or the LAN is refused. */
const LOCAL_ALLOWED = new Set(["127.0.0.1:5178", "localhost:5178"]);

function isPrivateHost(host: string): boolean {
  const name = host.replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (name.includes(":")) return true; // Any IPv6 literal.
  if (!name.includes(".")) return true; // localhost and bare LAN names.
  if (/\.(localhost|local|internal|lan|home|arpa|ts\.net)$/.test(name)) return true;
  const parts = name.split(".");
  if (parts.length !== 4 || parts.some((part) => !/^\d+$/.test(part))) return false;
  const [a, b] = parts.map(Number);
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168)
  );
}

/** Why the browser may not be on this page, or null when it may. `about:blank` is fine. */
export function urlRefusal(value: string): string | null {
  if (value === "about:blank") return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return "Endereço inválido.";
  }
  if (url.protocol !== "https:" && url.protocol !== "http:")
    return "Só abro endereços http e https.";
  if (url.username || url.password) return "Não abro endereço com senha embutida.";
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (BLOCKED_HOSTS.some((blocked) => host === blocked || host.endsWith(`.${blocked}`)))
    return "E-mail e conta Google ficam fora do meu alcance.";
  if (isPrivateHost(host) && !LOCAL_ALLOWED.has(url.host.toLowerCase()))
    return "Não abro serviços internos desta máquina ou da rede.";
  return null;
}

const FREE_ROLES = new Set([
  "link",
  "tab",
  "textbox",
  "searchbox",
  "combobox",
  "option",
  "heading",
  "img",
  "slider",
]);
/** Buttons that only move around the page. Anything not listed asks first. */
const FREE_BUTTON =
  /^(search|buscar?|pesquisar?|play|pause|pausar|reproduzir|tocar|next|previous|pr[oó]xim[oa]|anterior|back|voltar|close|fechar|menu|more|mais|show more|mostrar mais|ver mais|expand|expandir|collapse|recolher|filter|filtrar?|sort|ordenar|mute|unmute|full ?screen|tela cheia)$/i;
const RISKY =
  /(send|envi[ae]|submit|post\b|publi[cs]|tweet|repl(y|ies)|respond|comment|coment|buy|purchas|compr|pay\b|paga|checkout|finaliz|order|pedido|assin|subscri|delet|remov|apag|exclu|clear|limpar|cancel|sign|log ?(in|out)|logout|entrar|sair|install|instal|download|baixar|upload|confirm|accept|aceit|agree|concord|authori[sz]|autoriz|allow|permit|grant|transfer|share|compartilh|invite|convid|follow|seguir|like\b|curtir|merge|approve|aprov|unsub|desinscr|save|salvar)/i;

/** Whether clicking this element needs the user's consent. */
export function clickNeedsConsent(role: string, name: string): boolean {
  if (RISKY.test(name)) return true;
  if (FREE_ROLES.has(role)) return false;
  return !(role === "button" && FREE_BUTTON.test(name.trim()));
}

/** Text fields the assistant never fills in. */
export function fieldRefused(name: string): boolean {
  return /(passw|senha|\bpin\b|cvv|cvc|card number|n[uú]mero do cart|security code|c[oó]digo de seguran|one.?time|2fa|otp\b|token|secret)/i.test(
    name,
  );
}
