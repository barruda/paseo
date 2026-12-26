// What the plugin needs from the phone app while it answers a message. The app is a client, so it
// cannot be called: a demand rides back on the answer it is polling, and it replies with an RPC.
import { randomUUID } from "node:crypto";
import type { PhoneDemand, PhoneReply } from "../shared/contract";
import { CONFIRM_SECONDS, type Confirm } from "./guard";

const DEMAND_TIMEOUT_MS = 15_000;
const USES_MAX = 15;

const oneLine = (text: string) =>
  text
    .replace(/[\p{Cc}\p{Cf}\s]+/gu, " ")
    .trim()
    .slice(0, 300);

interface Pending {
  demand: PhoneDemand;
  settle(reply: PhoneReply | Error): void;
}

export class PhoneLink {
  private pending: Pending | null = null;
  private waiters = new Set<() => void>();
  private connected = false;
  private uses = 0;
  /** The phone's address in the tailnet, when it is on it. */
  address: string | null = null;

  /** Whether the message at work came from an app that answers demands. */
  get active(): boolean {
    return this.connected;
  }

  /** Every new message, and a stop, ends what the previous one was waiting for. */
  open(active: boolean): void {
    this.pending?.settle(new Error("O pedido no celular acabou."));
    this.connected = active;
    this.uses = 0;
  }

  /** Counts a use of the phone; a lost model would go on for minutes on the user's screen. */
  use(): void {
    this.uses += 1;
    if (this.uses > USES_MAX)
      throw new Error("Já foram passos demais neste pedido. Pare e diga a Bruno o que faltou.");
  }

  current(): PhoneDemand | null {
    return this.pending?.demand ?? null;
  }

  /** Resolves when there is a demand, or after `ms`. */
  arrived(ms: number): Promise<void> {
    if (this.pending) return Promise.resolve();
    let wake = () => {};
    const woken = new Promise<void>((resolve) => {
      wake = resolve;
    });
    const timer = setTimeout(wake, ms);
    this.waiters.add(wake);
    return woken.finally(() => {
      clearTimeout(timer);
      this.waiters.delete(wake);
    });
  }

  demand(
    kind: PhoneDemand["kind"],
    text = "",
    signal?: AbortSignal,
    timeoutMs = DEMAND_TIMEOUT_MS,
  ): Promise<PhoneReply> {
    if (!this.connected)
      return Promise.reject(new Error("Só mexo no celular quando o pedido vem do app dele."));
    if (this.pending) return Promise.reject(new Error("O celular ainda responde a outro passo."));
    return new Promise((resolve, reject) => {
      const demand = { id: randomUUID(), kind, text };
      const abort = () => settle(new Error("Parado pelo usuário"));
      const timer = setTimeout(
        () => settle(new Error("O app do celular não respondeu.")),
        timeoutMs,
      );
      const settle = (reply: PhoneReply | Error) => {
        if (this.pending?.demand !== demand) return;
        this.pending = null;
        clearTimeout(timer);
        signal?.removeEventListener("abort", abort);
        if (reply instanceof Error) reject(reply);
        else resolve(reply);
      };
      this.pending = { demand, settle };
      signal?.addEventListener("abort", abort);
      if (signal?.aborted) return abort();
      for (const wake of this.waiters) wake();
    });
  }

  reply(reply: PhoneReply): void {
    if (this.pending?.demand.id === reply.id) this.pending.settle(reply);
  }

  /** Permitir / Negar on the phone. A timeout, a stop or any failure denies. */
  readonly confirm: Confirm = async (action, signal) => {
    try {
      const reply = await this.demand("confirm", oneLine(action), signal, CONFIRM_SECONDS * 1_000);
      return reply.allow === true;
    } catch {
      return false;
    }
  };
}
