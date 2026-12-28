import { CalculationMethod, Coordinates, PrayerTimes } from "adhan";
import { addDays, type DateStr, diffDays, isDateStr, TIMEZONE } from "../dates";
import { formatDate, weekdayName } from "../format";

/**
 * Sydney's prayer times from the `adhan` library, set to match the table Google
 * shows for "prayer times sydney" (spec §17.14): Muslim World League, to the
 * nearest minute. Calculated by the library; no internet needed.
 */

const SYDNEY = new Coordinates(-33.8688, 151.2093);

export const SHOLAT = ["Subuh", "Terbit", "Dzuhur", "Ashar", "Maghrib", "Isya"] as const;
export type WaktuSholat = Record<(typeof SHOLAT)[number], string>;
export const MAX_HARI_SHOLAT = 31;

const clock = new Intl.DateTimeFormat("en-GB", { timeZone: TIMEZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
/** "20:08" in Sydney, summer time included. */
export const jamSydney = (instant: Date) => clock.format(instant);

export function waktuSholat(date: DateStr): WaktuSholat {
  const [y, m, d] = date.split("-").map(Number);
  const params = CalculationMethod.MuslimWorldLeague();
  // The library adds a minute to Dzuhur for this method; Google doesn't.
  params.methodAdjustments.dhuhr = 0;
  const t = new PrayerTimes(SYDNEY, new Date(y, m - 1, d), params);
  return {
    Subuh: jamSydney(t.fajr),
    Terbit: jamSydney(t.sunrise),
    Dzuhur: jamSydney(t.dhuhr),
    Ashar: jamSydney(t.asr),
    Maghrib: jamSydney(t.maghrib),
    Isya: jamSydney(t.isha),
  };
}

/** The answer of the waktu_sholat tool. */
export function waktuSholatText(dari: DateStr, sampai: DateStr, now = new Date()): string {
  if (!isDateStr(dari) || !isDateStr(sampai)) return "Tanggal harus berbentuk YYYY-MM-DD.";
  const n = diffDays(dari, sampai) + 1;
  if (n < 1) return "Tanggal terakhir ada sebelum tanggal pertama.";
  if (n > MAX_HARI_SHOLAT) return `Paling banyak ${MAX_HARI_SHOLAT} hari sekali buka; minta sebagian dulu.`;
  const lines = Array.from({ length: n }, (_, i) => {
    const d = addDays(dari, i);
    const t = waktuSholat(d);
    return `${weekdayName(d)} ${formatDate(d)}: ${SHOLAT.map((s) => `${s} ${t[s]}`).join(", ")}`;
  });
  return [`Waktu sholat Sydney (metode Muslim World League, seperti tabel di Google). Jam di Sydney sekarang ${jamSydney(now)}.`, ...lines].join("\n");
}
