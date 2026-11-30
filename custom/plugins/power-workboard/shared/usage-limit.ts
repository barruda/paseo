// CUSTOM(usage-limit): a provider's "usage limit reached" reply and when the limit resets.
// Pure: `now` and the notice's own time come from the caller.

/** Wait after the reset before resuming, so the provider has cleared the limit. */
export const LIMIT_RESUME_MARGIN_MS = 2 * 60_000;
/** When the reply says no reset time. */
export const LIMIT_FALLBACK_MS = 60 * 60_000;
/** Never wait longer than this. */
const MAX_LIMIT_WAIT_MS = 8 * 24 * 60 * 60_000;
/** Consecutive pauses of one task before it goes to the user instead. */
export const MAX_LIMIT_PAUSES = 3;
/** A limit notice is one short line, not an agent's summary that mentions limits. */
const MAX_NOTICE_LENGTH = 400;

// "You've hit your 5-hour limit", "Weekly limit reached", "You're out of extra usage". The
// provider's notice starts with it; a reply that only quotes one (a summary, the assistant telling
// about a task) does not.
const NOTICE =
  /^(?:you(?:'|\u2019)ve hit your\b[^.\n]{0,40}\blimit\b|you(?:'|\u2019)re out of (?:extra )?usage\b|(?:claude (?:ai )?)?(?:(?:usage|session|weekly|daily|monthly|opus|sonnet|\d+-hour)\s+){1,2}limit (?:reached|hit)\b)/i;
// Claude Code's older form: "Claude AI usage limit reached|1763519400".
const EPOCH_NOTICE = /^claude ai usage limit reached\|(\d{9,13})\b/i;
// "resets in 2h 30m", "resets in 45 minutes".
const RESET_IN =
  /\bresets?\s+in\s+(?=\d)(?:(?<hours>\d+)\s*h(?:ours?|rs?)?\b)?\s*(?:(?<minutes>\d+)\s*m(?:in(?:ute)?s?)?\b)?/i;
// "resets 11:30pm (America/Sao_Paulo)", "resets 3pm", "resets Nov 20 at 10am (UTC)", "resets 23:30".
const RESET =
  /\bresets?\s+(?:at\s+)?(?:(?<month>jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(?<day>\d{1,2})(?:st|nd|rd|th)?,?\s+(?:at\s+)?)?(?<hour>\d{1,2})(?::(?<minute>\d{2}))?\s*(?<ampm>[ap]\.?m\.?)?(?:\s*\((?<zone>[^)]+)\))?/i;
// CUSTOM(scoped-pm): Codex's notice, as its sessions log it: "You've hit your usage limit. Upgrade to
// Pro (...), visit ... to purchase more credits or try again at Oct 3rd, 2026 2:10 PM." The time is
// in the daemon's own zone; a notice with a 24-hour time has no AM/PM.
const TRY_AGAIN_AT =
  /\btry again at\s+(?<month>jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(?<day>\d{1,2})(?:st|nd|rd|th)?,?\s+(?:(?<year>\d{4})\s+)?(?:at\s+)?(?<hour>\d{1,2}):(?<minute>\d{2})\s*(?<ampm>[ap]\.?m\.?)?/i;
// "try again in 2 days 3 hours 5 minutes".
const TRY_AGAIN_IN =
  /\btry again in\s+(?=\d)(?:(?<days>\d+)\s*d(?:ays?)?\b)?\s*(?:(?<hours>\d+)\s*h(?:ours?|rs?)?\b)?\s*(?:(?<minutes>\d+)\s*m(?:in(?:ute)?s?)?\b)?/i;
const MONTHS = [
  "jan",
  "feb",
  "mar",
  "apr",
  "may",
  "jun",
  "jul",
  "aug",
  "sep",
  "oct",
  "nov",
  "dec",
];

export interface UsageLimit {
  /** When the limit resets (epoch ms), or null when the notice does not say. */
  resetAt: number | null;
}

/**
 * The usage limit a reply announces, or null when the reply is not a limit notice. `noticeAt`:
 * when the notice was written; its reset time is read relative to it.
 */
export function usageLimit(
  text: string | null | undefined,
  noticeAt: number,
): UsageLimit | null {
  const notice = text?.trim();
  if (!notice || notice.length > MAX_NOTICE_LENGTH) return null;
  const epoch = EPOCH_NOTICE.exec(notice);
  if (epoch) {
    const value = Number(epoch[1]);
    return { resetAt: value < 1e12 ? value * 1000 : value };
  }
  if (!NOTICE.test(notice)) return null;
  return { resetAt: resetTime(notice, noticeAt) };
}

/**
 * When a task stopped by this notice resumes: the reset plus a margin, or an hour after the notice
 * when the reset is unknown; never before `now` plus the margin. `noticeAt` (default `now`): when
 * the notice was written, so a notice read late keeps its own day. Null when the text is not a
 * limit notice.
 */
export function usageLimitResumeAt(
  text: string | null | undefined,
  now: number,
  noticeAt: number = now,
): string | null {
  const written = Number.isFinite(noticeAt) ? Math.min(noticeAt, now) : now;
  const limit = usageLimit(text, written);
  if (!limit) return null;
  const at =
    limit.resetAt === null
      ? Math.max(written + LIMIT_FALLBACK_MS, now + LIMIT_RESUME_MARGIN_MS)
      : Math.max(limit.resetAt, now) + LIMIT_RESUME_MARGIN_MS;
  return new Date(Math.min(at, now + MAX_LIMIT_WAIT_MS)).toISOString();
}

/** The reset the notice names, read relative to `now`, the time the notice was written. */
function resetTime(notice: string, now: number): number | null {
  const codexIn = TRY_AGAIN_IN.exec(notice)?.groups;
  if (codexIn && (codexIn.days || codexIn.hours || codexIn.minutes))
    return (
      now +
      Number(codexIn.days ?? 0) * 24 * 60 * 60_000 +
      Number(codexIn.hours ?? 0) * 60 * 60_000 +
      Number(codexIn.minutes ?? 0) * 60_000
    );
  const codexAt = TRY_AGAIN_AT.exec(notice)?.groups;
  if (codexAt) {
    let hour = Number(codexAt.hour);
    const minute = Number(codexAt.minute);
    if (minute > 59) return null;
    if (codexAt.ampm) {
      if (hour < 1 || hour > 12) return null;
      hour =
        (hour % 12) + (codexAt.ampm.toLowerCase().startsWith("p") ? 12 : 0);
    } else if (hour > 23) return null;
    const month = MONTHS.indexOf(codexAt.month.slice(0, 3).toLowerCase());
    const year = codexAt.year
      ? Number(codexAt.year)
      : zonedParts(now, undefined).year;
    return wallToUtc(year, month, Number(codexAt.day), hour, minute, undefined);
  }
  const after = RESET_IN.exec(notice)?.groups;
  if (after && (after.hours || after.minutes))
    return (
      now +
      Number(after.hours ?? 0) * 60 * 60_000 +
      Number(after.minutes ?? 0) * 60_000
    );
  const match = RESET.exec(notice)?.groups;
  if (!match) return null;
  let hour = Number(match.hour);
  const minute = match.minute ? Number(match.minute) : 0;
  if (minute > 59) return null;
  if (match.ampm) {
    if (hour < 1 || hour > 12) return null;
    hour = (hour % 12) + (match.ampm.toLowerCase().startsWith("p") ? 12 : 0);
  } else if (hour > 23 || !match.minute) {
    // "resets 3" with neither minutes nor am/pm is not a time.
    return null;
  }
  const zone = validZone(match.zone?.trim());
  const today = zonedParts(now, zone);
  if (match.month) {
    const month = MONTHS.indexOf(match.month.slice(0, 3).toLowerCase());
    const day = Number(match.day);
    let at = wallToUtc(today.year, month, day, hour, minute, zone);
    // A date already a day behind is next year's.
    if (at < now - 24 * 60 * 60_000)
      at = wallToUtc(today.year + 1, month, day, hour, minute, zone);
    return at;
  }
  const at = wallToUtc(today.year, today.month, today.day, hour, minute, zone);
  // A notice comes before its reset, so a time already behind it is tomorrow's (an hour of
  // slack covers a notice time taken a little late).
  if (at < now - 60 * 60_000)
    return wallToUtc(
      today.year,
      today.month,
      today.day + 1,
      hour,
      minute,
      zone,
    );
  return at;
}

/** The IANA zone if this runtime knows it; otherwise the local zone. */
function validZone(zone: string | undefined): string | undefined {
  if (!zone) return undefined;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
    return zone;
  } catch {
    return undefined;
  }
}

/** The wall-clock date and time at `at` in `zone`; `month` is 0-based. */
function zonedParts(at: number, zone: string | undefined) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  }).formatToParts(new Date(at));
  const get = (type: string) =>
    Number(parts.find((part) => part.type === type)?.value ?? 0);
  return {
    year: get("year"),
    month: get("month") - 1,
    day: get("day"),
    hour: get("hour"),
    minute: get("minute"),
    second: get("second"),
  };
}

/** How far `zone` is ahead of UTC at `at`, in ms. */
function zoneOffset(at: number, zone: string | undefined): number {
  const p = zonedParts(at, zone);
  const wall = Date.UTC(p.year, p.month, p.day, p.hour, p.minute, p.second);
  return wall - Math.floor(at / 1000) * 1000;
}

/** The instant a wall-clock time in `zone` names; days past the month's end roll over. */
function wallToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  zone: string | undefined,
): number {
  const wall = Date.UTC(year, month, day, hour, minute);
  const first = wall - zoneOffset(wall, zone);
  return wall - zoneOffset(first, zone);
}
