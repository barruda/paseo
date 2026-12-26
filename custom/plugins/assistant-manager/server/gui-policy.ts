// Limits of mouse and keyboard control. A click can do anything the user can, so these rules, not
// the model, decide where it may land.
import type { Confirm } from "./guard";

/**
 * Apps that would be a way around the assistant's limits: a terminal or an editor with one, Paseo
 * itself, the shell (its run dialog, notifications and password prompts), secrets, and browsers,
 * which have their own guarded tools. The extension keeps the same list.
 */
export const BLOCKED_APPS =
  /(terminal|ptyxis|warp|kitty|alacritty|wezterm|konsole|tilix|ghostty|foot|xterm|paseo|opendeck|code|cursor|devin|zed|jetbrains|gnome-shell|polkit|gcr|seahorse|keyring|1password|bitwarden|keepass|brave|chrom|firefox|browser|claude|codex|opencode|settings|control-center|extensions|remote|virt|boxes)/i;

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
