// Which model answers. The order is Bruno's: the local one while nobody else is using it, then the
// others as each one fails. `models.json` publishes it, so the voice key can show the model that
// will answer before he speaks; pa_voice.py applies the same rule to that file.
import { mkdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";

export interface Model {
  key: string;
  /** At most 15 characters: it opens the popup's listening message. */
  label: string;
  provider: string;
  /** OpenCode models share one agent file that denies every tool but ours. */
  runtime: "opencode" | "claude";
  /** Strata's metrics; the model is skipped while someone else is using it. */
  probe?: string;
}

export const MODELS: readonly Model[] = [
  {
    key: "qwen",
    label: "Qwen4 35B",
    provider: "opencode/local/qwen4-35b-a3b-ud-iq3_xxs",
    runtime: "opencode",
    probe: "http://127.0.0.1:8091/metrics",
  },
  {
    key: "deepseek",
    label: "DeepSeek Free",
    provider: "opencode/opencode/deepseek-v4.1-flash-free",
    runtime: "opencode",
  },
  { key: "opus", label: "Opus 5.6", provider: "claude/claude-opus-5-6", runtime: "claude" },
  { key: "sol", label: "Sol 6.2", provider: "opencode/openai/gpt-6.2-sol", runtime: "opencode" },
];

/** A coding agent is silent for a few seconds between requests; that is not a free model. */
const OTHERS_QUIET_S = 15;
const OWN_SLACK_S = 2;
const LIMIT_PAUSE_MS = 30 * 60_000;
const ERROR_PAUSE_MS = 5 * 60_000;
const PROBE_TIMEOUT_MS = 800;

interface Metrics {
  live?: { state?: string; queued?: number };
  requests?: { time?: number }[];
}

/** `ownAt`: when our last turn ended, in seconds; a later request belongs to someone else. */
export function isFree(metrics: Metrics, ownAt: number, now: number): boolean {
  if (metrics.live?.state !== "idle" || (metrics.live.queued ?? 0) > 0) return false;
  const last = metrics.requests?.[0]?.time ?? 0;
  return last <= ownAt + OWN_SLACK_S || now - last > OTHERS_QUIET_S;
}

export class Models {
  private readonly blockedUntil = new Map<string, number>();
  private ownAt = 0;
  private saving: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly file: string,
    private readonly fetchMetrics: (url: string) => Promise<Metrics> = async (url) => {
      const response = await fetch(url, { signal: AbortSignal.timeout(PROBE_TIMEOUT_MS) });
      return (await response.json()) as Metrics;
    },
  ) {}

  /**
   * The models to try, best first. `first` is the one already announced or already talking. The
   * local model closes the list even when busy: waiting in its queue beats no answer.
   */
  async candidates(first?: string): Promise<Model[]> {
    const start = Math.max(
      0,
      MODELS.findIndex((model) => model.key === first),
    );
    const ready: Model[] = [];
    for (const model of MODELS.slice(start)) if (await this.ready(model)) ready.push(model);
    const local = MODELS[0];
    return ready.includes(local) ? ready : [...ready, local];
  }

  failed(model: Model, reason: string): void {
    const pause = /limit|quota|429/i.test(reason) ? LIMIT_PAUSE_MS : ERROR_PAUSE_MS;
    if (!model.probe) this.blockedUntil.set(model.key, Date.now() + pause);
    void this.publish();
  }

  turnEnded(): void {
    this.ownAt = Date.now() / 1000;
    void this.publish();
  }

  publish(): Promise<unknown> {
    const text = JSON.stringify({
      ownAt: this.ownAt,
      othersQuiet: OTHERS_QUIET_S,
      ownSlack: OWN_SLACK_S,
      models: MODELS.map(({ key, label, probe }) => ({
        key,
        label,
        probe: probe ?? null,
        blockedUntil: (this.blockedUntil.get(key) ?? 0) / 1000,
      })),
    });
    this.saving = this.saving
      .then(() => mkdir(path.dirname(this.file), { recursive: true }))
      .then(() => writeFile(`${this.file}.tmp`, text))
      .then(() => rename(`${this.file}.tmp`, this.file))
      .catch((error: unknown) => console.error("[assistant-manager] models.json failed", error));
    return this.saving;
  }

  private async ready(model: Model): Promise<boolean> {
    if ((this.blockedUntil.get(model.key) ?? 0) > Date.now()) return false;
    if (!model.probe) return true;
    try {
      return isFree(await this.fetchMetrics(model.probe), this.ownAt, Date.now() / 1000);
    } catch {
      return false;
    }
  }
}
