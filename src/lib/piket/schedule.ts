/**
 * What the piket cron should do at a given Sydney date and hour (pure).
 * The built-in piket acts around 09:00, 15:00 and 19:00 Sydney time; every task
 * records what it did, so running the same slot twice sends nothing twice.
 */
import { addDays, type DateStr, isoWeekday } from "../dates";
import type { BuiltinKind, Langkah } from "./types";

export type DueTask =
  | { kind: "jumat_draft"; friday: DateStr }
  | { kind: "jumat_nudge"; friday: DateStr }
  | { kind: "jumat_check"; friday: DateStr }
  | { kind: "bersih_close"; saturday: DateStr }
  | { kind: "bersih_draft"; saturday: DateStr }
  | { kind: "bersih_nudge"; saturday: DateStr }
  | { kind: "bersih_checkin"; saturday: DateStr }
  | { kind: "bersih_final"; saturday: DateStr }
  | { kind: "kafaroh_reminders" }
  | { kind: "khotbah_check" };

/** The hours (Sydney) the built-in piket acts on. Pengingat made in chat have their own hour. */
export const PIKET_HOURS = [9, 15, 19] as const;

/** What the settings change about the timetable: the draft days, and the kinds or steps that are off. */
export interface Timetable {
  jumatHmin: number;
  bersihHmin: number;
  on: (kind: BuiltinKind, step: Langkah) => boolean;
}

const STANDARD: Timetable = { jumatHmin: 2, bersihHmin: 1, on: () => true };

export function dueTasks(date: DateStr, hour: number, t: Timetable = STANDARD): DueTask[] {
  const wd = isoWeekday(date); // 0 = Monday … 6 = Sunday
  const out: DueTask[] = [];
  /** The Friday (4) or Saturday (5) that is `n` days from now, if it is one. */
  const ahead = (n: number, weekday: number) => (n >= 0 && isoWeekday(addDays(date, n)) === weekday ? addDays(date, n) : null);
  if (hour === 9) {
    const auto = (kind: BuiltinKind) => t.on(kind, "otomatis");
    const nudge = (kind: BuiltinKind) => auto(kind) && t.on(kind, "persetujuan") && t.on(kind, "ingat_admin");
    const friday = ahead(t.jumatHmin, 4); // normally Wednesday
    if (friday && auto("jumat")) out.push({ kind: "jumat_draft", friday });
    const nudgeFriday = ahead(t.jumatHmin - 1, 4); // the day after the draft
    if (nudgeFriday && nudge("jumat")) out.push({ kind: "jumat_nudge", friday: nudgeFriday });
    // Friday: last weekend's cleanup closes (its deadline was Thursday 7 PM), then this weekend's draft.
    if (wd === 4) out.push({ kind: "bersih_close", saturday: addDays(date, -6) });
    const saturday = ahead(t.bersihHmin, 5); // normally Friday
    if (saturday && auto("bersih")) out.push({ kind: "bersih_draft", saturday });
    const nudgeSaturday = ahead(t.bersihHmin - 1, 5);
    if (nudgeSaturday && nudge("bersih")) out.push({ kind: "bersih_nudge", saturday: nudgeSaturday });
    if (wd === 0 && t.on("bersih", "kafaroh")) out.push({ kind: "kafaroh_reminders" }); // Monday
  }
  if (hour === 15 && wd === 4 && t.on("jumat", "cek")) out.push({ kind: "jumat_check", friday: date });
  if (hour === 19 && t.on("bersih", "cek")) {
    if (wd === 6) out.push({ kind: "bersih_checkin", saturday: addDays(date, -1) }); // Sunday
    if (wd === 3) out.push({ kind: "bersih_final", saturday: addDays(date, -5) }); // Thursday
  }
  if ((PIKET_HOURS as readonly number[]).includes(hour) && t.on("khotbah", "otomatis")) out.push({ kind: "khotbah_check" });
  return out;
}

/** The Thursday a cleanup weekend's piket can be done until. */
export function bersihDeadline(saturday: DateStr): DateStr {
  return addDays(saturday, 5);
}
