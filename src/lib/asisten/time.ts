import { TIMEZONE } from "../dates";

const fmt = new Intl.DateTimeFormat("id-ID", {
  timeZone: TIMEZONE,
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

/** "Sab 12 Des 14.03" in Sydney time; the input unchanged when it isn't a date. */
export function formatInTimeZone(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return fmt.format(d).replace(/,/g, "");
}

const part = (locale: string, opts: Intl.DateTimeFormatOptions, type: string) => {
  const f = new Intl.DateTimeFormat(locale, { timeZone: TIMEZONE, ...opts });
  return (d: Date) => f.formatToParts(d).find((p) => p.type === type)?.value ?? "";
};
const day = part("id-ID", { day: "numeric" }, "day");
const month = part("id-ID", { day: "numeric", month: "short" }, "month");
const year = part("id-ID", { year: "numeric" }, "year");
const clock = new Intl.DateTimeFormat("en-GB", { timeZone: TIMEZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const zone = part("en-AU", { timeZoneName: "short" }, "timeZoneName");

/** "13 Des 2026 14.31 AEDT": a Sydney time that stays clear when read much later. */
export function stampInTimeZone(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${day(d)} ${month(d)} ${year(d)} ${clock.format(d).replace(":", ".")} ${zone(d)}`;
}
