// Limits of phone control. A tap can do anything the user can, so these rules, not the model,
// decide where it may land.
import { clickNeedsConsent, fieldRefused, urlRefusal } from "./guard";

/**
 * Money, secrets, mail, the system's own dialogs, terminals, Paseo, and this app's panel, where
 * the questions are answered.
 */
const BLOCKED_PACKAGES =
  /(bank|banco|itau|bradesco|santander|caixa\b|intermedium|picpay|mercadopago|com\.nu\.|paypal|\bpay\b|spay|wallet|binance|coinbase|gov\.br|br\.gov|authenticator|\bauthy|password|samsungpass|onepassword|bitwarden|lastpass|keepass|knox|securefolder|settings|packageinstaller|permissioncontroller|systemui|\bgms\b|android\.gm\b|email|outlook|termux|termina|connectbot|paseo|br\.assistente)/i;
const BROWSERS = /(chrome|browser|brave|firefox|opera|emmx|duckduckgo|vivaldi)/i;

export const PACKAGE = /^[A-Za-z][\w]*(?:\.[\w]+)+$/;
export const COMPONENT = /^[A-Za-z][\w]*(?:\.[\w]+)+\/[\w.$]+$/;

export function packageRefusal(name: string): string | null {
  if (!PACKAGE.test(name)) return "Não sei que app é esse.";
  return BLOCKED_PACKAGES.test(name)
    ? "Por segurança, não mexo em apps de banco, senha ou e-mail, nas configurações nem no Paseo do celular."
    : null;
}

export function isBrowser(name: string): boolean {
  return BROWSERS.test(name);
}

const MONEY_SITES =
  /(bank|banco|itau|bradesco|santander|caixa\.|nubank|paypal|picpay|mercadopago|binance|coinbase)/i;
const ADDRESS_BARS = /^(url_bar|location_bar_edit_text|mozac_browser_toolbar_url_view)$/;

export const addressBar = (elements: readonly PhoneElement[]) =>
  elements.find(({ id }) => ADDRESS_BARS.test(id));

/** Enter there searches; anywhere else it can send. */
export function isSearchField({ id, name }: PhoneElement): boolean {
  return ADDRESS_BARS.test(id) || /search|busca|pesquis|query/i.test(`${id} ${name}`);
}

/** What the apps rule refuses, a browser could still show: its address decides. */
export function pageRefusal(elements: readonly PhoneElement[], showsPage: boolean): string | null {
  const bar = addressBar(elements);
  if (!bar && !showsPage) return null; // One of the browser's own menus.
  if (!bar) return "Não vejo o endereço da página no navegador do celular; role para cima.";
  // A new tab shows an invitation to search instead of an address.
  if (!bar.name.includes(".") || /\s/.test(bar.name)) return null;
  return siteRefusal(/^[a-z]+:/i.test(bar.name) ? bar.name : `https://${bar.name}`);
}

export function siteRefusal(url: string): string | null {
  const refusal = urlRefusal(url);
  if (refusal) return refusal;
  return MONEY_SITES.test(new URL(url).hostname)
    ? "Por segurança, não mexo em site de banco."
    : null;
}

/** The home screen: showing it reveals and changes nothing by itself. */
export function isLauncher(name: string): boolean {
  return /launcher/i.test(name);
}

export interface PhoneElement {
  role: "button" | "link" | "textbox" | "text";
  /** What is written on it, or its description. */
  name: string;
  /** The developer's id for it, which tells what an icon does. */
  id: string;
  secret: boolean;
  /** For a switch: whether it is on. */
  on?: boolean;
  /** It is part of a web page, not of an app. */
  page?: boolean;
  x: number;
  y: number;
}

/** Bruno's own browser: he asked for it to be used without a question. */
export function allowedByDefault(name: string): boolean {
  return isLauncher(name) || name === "com.brave.browser";
}

const HARMLESS = /^(cancelar?|limpar( \w+)?|clear( \w+)?)$/i;

/**
 * Asks for what sends, buys, deletes, signs in and the like. Other buttons are free here, unlike on
 * the computer: an app Bruno allowed is full of menus, and a question at each made it useless.
 */
export function tapNeedsConsent({ role, name, id, page }: PhoneElement, app: string): boolean {
  // Its keys have names like "Igual", and a sum would ask at every one.
  if (/calculator/i.test(app)) return false;
  if (HARMLESS.test(name.trim())) return false;
  // A long link of a page is a headline that has such a word in it, not a button.
  if (page && role === "link" && name.length > 30) return false;
  // As a "link", only its words count.
  return [name, id.replace(/[_-]+/g, " ")].some((words) => clickNeedsConsent("link", words));
}

export function typingRefused({ secret, name, id }: PhoneElement): boolean {
  return secret || fieldRefused(name) || fieldRefused(id.replace(/_/g, " "));
}
