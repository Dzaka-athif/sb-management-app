/**
 * Date-only helpers. All billing dates are plain calendar dates ("YYYY-MM-DD")
 * so there are no timezone or daylight-saving surprises inside the engine.
 * The only place a timezone matters is "what is today in Sydney", which is
 * handled by `todaySydney()`.
 */

export type DateStr = string; // "YYYY-MM-DD"

export const TIMEZONE = "Australia/Sydney";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isDateStr(value: unknown): boolean {
  if (typeof value !== "string" || !DATE_RE.test(value)) return false;
  const d = toUtc(value);
  return !Number.isNaN(d.getTime()) && fromUtc(d) === value;
}

function toUtc(date: DateStr): Date {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function fromUtc(d: Date): DateStr {
  return d.toISOString().slice(0, 10);
}

export function addDays(date: DateStr, days: number): DateStr {
  const d = toUtc(date);
  d.setUTCDate(d.getUTCDate() + days);
  return fromUtc(d);
}

/** Whole days from `a` to `b` (b - a). */
export function diffDays(a: DateStr, b: DateStr): number {
  return Math.round((toUtc(b).getTime() - toUtc(a).getTime()) / 86_400_000);
}

/** 0 = Monday … 6 = Sunday */
export function isoWeekday(date: DateStr): number {
  return (toUtc(date).getUTCDay() + 6) % 7;
}

/** Monday of the week containing `date`. */
export function mondayOf(date: DateStr): DateStr {
  return addDays(date, -isoWeekday(date));
}

/** First Monday on or after `date`. */
export function nextMondayOnOrAfter(date: DateStr): DateStr {
  const wd = isoWeekday(date);
  return wd === 0 ? date : addDays(date, 7 - wd);
}

export function monthKey(date: DateStr): string {
  return date.slice(0, 7);
}

export function maxDate(a: DateStr, b: DateStr): DateStr {
  return a > b ? a : b;
}

export function minDate(a: DateStr, b: DateStr): DateStr {
  return a < b ? a : b;
}

/** Calendar date in Sydney for an instant (defaults to now). */
export function sydneyDate(instant: Date = new Date()): DateStr {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(instant);
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export function todaySydney(): DateStr {
  return sydneyDate(new Date());
}

/** Hour (0-23) in Sydney for an instant. */
export function sydneyHour(instant: Date = new Date()): number {
  const h = new Intl.DateTimeFormat("en-GB", {
    timeZone: TIMEZONE,
    hour: "2-digit",
    hourCycle: "h23",
  }).format(instant);
  return Number(h);
}

/** ISO timestamp string for "now" (stored in the sheet as audit info). */
export function nowIso(): string {
  return new Date().toISOString();
}

/**
 * Parse loosely typed dates coming from the sheet or from chat:
 * "2026-11-03", "3/11/2026", "3/11" (current year, relative to `today`),
 * Google Sheets serial numbers (e.g. 46329).
 */
export function parseLooseDate(input: unknown, today: DateStr): DateStr | null {
  if (input === null || input === undefined) return null;
  if (typeof input === "number" && Number.isFinite(input)) {
    // Google Sheets serial date: days since 1899-12-30
    if (input > 20000 && input < 80000) return addDays("1899-12-30", Math.floor(input));
    return null;
  }
  const s = String(input).trim();
  if (!s) return null;
  if (isDateStr(s)) return s;
  const iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) return normalise(+iso[1], +iso[2], +iso[3]);
  const dmy = s.match(/^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?$/);
  if (dmy) {
    const day = +dmy[1];
    const month = +dmy[2];
    let year = dmy[3] ? +dmy[3] : +today.slice(0, 4);
    if (year < 100) year += 2000;
    return normalise(year, month, day);
  }
  if (/^\d+(\.\d+)?$/.test(s)) return parseLooseDate(Number(s), today);
  return null;
}

function normalise(y: number, m: number, d: number): DateStr | null {
  const candidate = `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  return isDateStr(candidate) ? candidate : null;
}
