// Dates as Bruno says them. The model does not know what day it is, so the code works them out.
const DAYS = ["domingo", "segunda", "terca", "quarta", "quinta", "sexta", "sabado"];
const two = (value: number) => String(value).padStart(2, "0");

export const isoDay = (date: Date) =>
  `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
const isoTime = (date: Date) => `${two(date.getHours())}:${two(date.getMinutes())}`;

/** For the model, at the top of each message. */
export const nowLine = (now: Date) =>
  `[Now: ${DAYS[now.getDay()]}, ${isoDay(now)} ${isoTime(now)}]`;

export interface When {
  /** `2026-12-26`, or `2026-12-26T18:00:00` in this computer's time zone. */
  start: string;
  timed: boolean;
}

/** "hoje", "amanhã 18:00", "sexta", "2026-12-30 09:30"; a weekday is the next one. */
export function parseWhen(text: string, now: Date): When {
  const plain = text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();
  const match =
    /^(\d{4}-\d{2}-\d{2}|[a-z]+(?: de amanha)?)(?:-feira)?(?:[t ]+(?:as )?(\d{1,2})(?::(\d{2})|h(\d{2})?)(?::\d{2})?)?$/.exec(
      plain,
    );
  const unclear = new Error(
    `Não entendi a data "${text}". Use AAAA-MM-DD, com HH:MM se houver hora.`,
  );
  if (!match) throw unclear;
  const [, word, hour, colon, h] = match;
  let day: Date;
  if (/^\d/.test(word)) {
    const [year, month, date] = word.split("-").map(Number);
    day = new Date(year, month - 1, date);
    if (isoDay(day) !== word) throw unclear;
  } else {
    const weekday = DAYS.indexOf(word);
    const ahead: Record<string, number> = { hoje: 0, amanha: 1, "depois de amanha": 2 };
    const days = weekday >= 0 ? (weekday - now.getDay() + 7) % 7 || 7 : ahead[word];
    if (days === undefined) throw unclear;
    day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);
  }
  if (hour === undefined) return { start: isoDay(day), timed: false };
  const minutes = Number(colon ?? h ?? 0);
  if (Number(hour) > 23 || minutes > 59) throw unclear;
  return { start: `${isoDay(day)}T${two(Number(hour))}:${two(minutes)}:00`, timed: true };
}

/** How a task's date reads back, with what is late said in words. */
export function sayWhen(start: string | null | undefined, now: Date): string {
  if (!start) return "sem data";
  const timed = start.includes("T");
  const date = timed ? new Date(start) : new Date(`${start}T00:00:00`);
  if (Number.isNaN(date.getTime())) return "sem data";
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.round(
    (new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime() - today.getTime()) /
      86_400_000,
  );
  const names: Record<number, string> = { [-1]: "ontem", 0: "hoje", 1: "amanhã" };
  const day = names[days] ?? isoDay(date);
  const late = days < 0 || (timed && date < now) ? ", atrasada" : "";
  return `${day}${timed ? ` ${isoTime(date)}` : ""}${late}`;
}
