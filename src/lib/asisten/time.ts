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
