/**
 * What the piket cron should do at a given Sydney date and hour (pure).
 * The cron runs daily around 09:00, 15:00 and 19:00 Sydney time; every task
 * records what it did, so running the same slot twice sends nothing twice.
 */
import { addDays, type DateStr, isoWeekday } from "../dates";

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

/** The hours (Sydney) the piket cron acts on. */
export const PIKET_HOURS = [9, 15, 19] as const;

export function dueTasks(date: DateStr, hour: number): DueTask[] {
  const wd = isoWeekday(date); // 0 = Monday … 6 = Sunday
  const out: DueTask[] = [];
  if (hour === 9) {
    if (wd === 2) out.push({ kind: "jumat_draft", friday: addDays(date, 2) }); // Wednesday
    if (wd === 3) out.push({ kind: "jumat_nudge", friday: addDays(date, 1) }); // Thursday
    if (wd === 4) {
      // Friday: last weekend's cleanup closes (its deadline was Thursday 7 PM), then this weekend's draft.
      out.push({ kind: "bersih_close", saturday: addDays(date, -6) });
      out.push({ kind: "bersih_draft", saturday: addDays(date, 1) });
    }
    if (wd === 5) out.push({ kind: "bersih_nudge", saturday: date }); // Saturday
    if (wd === 0) out.push({ kind: "kafaroh_reminders" }); // Monday
  }
  if (hour === 15 && wd === 4) out.push({ kind: "jumat_check", friday: date });
  if (hour === 19) {
    if (wd === 6) out.push({ kind: "bersih_checkin", saturday: addDays(date, -1) }); // Sunday
    if (wd === 3) out.push({ kind: "bersih_final", saturday: addDays(date, -5) }); // Thursday
  }
  if ((PIKET_HOURS as readonly number[]).includes(hour)) out.push({ kind: "khotbah_check" });
  return out;
}

/** The Thursday a cleanup weekend's piket can be done until. */
export function bersihDeadline(saturday: DateStr): DateStr {
  return addDays(saturday, 5);
}
