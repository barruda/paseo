// Limits of mouse and keyboard control. A click can do anything the user can, so these rules, not
// the model, decide where it may land.
import { clickNeedsConsent, type Confirm } from "./guard";

/**
 * Apps that would be a way around the assistant's limits: a terminal or an editor with one, Paseo
 * itself, the shell (its run dialog, notifications and password prompts), secrets, and browsers,
 * which have their own guarded tools. The extension keeps the same list.
 */
export const BLOCKED_APPS =
  /(termina|console|kgx|ptyxis|warp|kitty|alacritty|wezterm|konsole|tilix|ghostty|foot|xterm|guake|yakuake|tilda|blackbox|tabby|paseo|opendeck|code|cursor|devin|zed|jetbrains|emacs|vim|sublime|lite-xl|kate|gnome-shell|polkit|gcr|seahorse|keyring|1password|bitwarden|keepass|brave|chrom|firefox|browser|epiphany|librewolf|vivaldi|opera|edge|zen|claude|codex|opencode|settings|control-center|extension|tweaks|dconf|remote|virt|boxes)/i;

/** Calculator keys. Free in an app the user already allowed, or a sum would ask at every digit. */
const KEYPAD = /^[\d.,+\-−–×÷*/=%()√πC]$/;

export function guiClickNeedsConsent(role: string, name: string): boolean {
  if (role === "button" && KEYPAD.test(name.trim())) return false;
  return clickNeedsConsent(role, name);
}

/** Combinations that stay inside an app's window. Anything else is refused. */
const FREE_KEYS =
  /^(?:(?:shift\+)?(?:tab|left|right|up|down|home|end|page_up|page_down)|escape|backspace|space|ctrl\+(?:a|c|f|z|y|home|end|plus|minus|0))$/;
/** These can send, save, close or paste, so they ask. */
const ASK_KEYS = /^(?:enter|delete|ctrl\+(?:enter|s|v|x|n|o|w|t|p)|f(?:[1-9]|1[0-2]))$/;

export interface GuiWindow {
  id: number;
  appId: string;
  wmClass: string;
  title: string;
}

export function windowRefusal(window: GuiWindow): string | null {
  const names = [window.appId, window.wmClass];
  if (names.every((name) => !name)) return "Não sei de que app é essa janela.";
  return names.some((name) => BLOCKED_APPS.test(name))
    ? "Não controlo esse app com mouse e teclado."
    : null;
}

export function keyRule(combo: string): "free" | "ask" | "refused" {
  const key = combo.toLowerCase();
  if (FREE_KEYS.test(key)) return "free";
  return ASK_KEYS.test(key) ? "ask" : "refused";
}

/**
 * Runs one mouse, keyboard or consent step at a time. While a question is on screen no input can
 * be sent, so the assistant can never press Permitir on its own question.
 */
export class GuiGate {
  private queue: Promise<unknown> = Promise.resolve();
  private readonly allowedApps = new Set<string>();

  exclusive<T>(run: () => Promise<T>): Promise<T> {
    const next = this.queue.then(run, run);
    this.queue = next.catch(() => undefined);
    return next;
  }

  /** The consent every tool gets: it waits its turn with the input steps. */
  confirm(ask: Confirm): Confirm {
    return (action, signal) => this.exclusive(() => ask(action, signal));
  }

  /** Whether the user already let the assistant control this app in this conversation. */
  isAllowed(app: string): boolean {
    return this.allowedApps.has(app);
  }
  allow(app: string): void {
    this.allowedApps.add(app);
  }
  /** A new conversation, or a stop, asks again. */
  forget(): void {
    this.allowedApps.clear();
  }
}
