import type { DateStr } from "./dates";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
const MONTHS_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Message language: Indonesian (default) or English (renter setting `bahasa`). */
export type Lang = "id" | "en";

function months(lang: Lang) {
  return lang === "en" ? MONTHS_EN : MONTHS;
}
const DAYS = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"];
const DAYS_EN = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/** "$120" or "$120.50" */
export function formatMoney(n: number): string {
  const abs = Math.abs(n);
  const s = Number.isInteger(abs) ? abs.toLocaleString("en-AU") : abs.toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${n < 0 ? "-" : ""}$${s}`;
}

/** "8 Nov 2026" */
export function formatDate(d: DateStr | null | undefined, lang: Lang = "id"): string {
  if (!d) return "-";
  const [y, m, day] = d.split("-").map(Number);
  return `${day} ${months(lang)[m - 1]} ${y}`;
}

/** "8 Nov" */
export function formatDateShort(d: DateStr, lang: Lang = "id"): string {
  const [, m, day] = d.split("-").map(Number);
  return `${day} ${months(lang)[m - 1]}`;
}

/** "Senin, 16 Nov 2026" */
export function formatDateLong(d: DateStr, lang: Lang = "id"): string {
  return `${weekdayName(d, lang)}, ${formatDate(d, lang)}`;
}

/** "9 Nov – 15 Nov" or "9 Nov – 22 Nov 2026" with `withYear`. */
export function formatRange(start: DateStr, end: DateStr, withYear = false, lang: Lang = "id"): string {
  return `${formatDateShort(start, lang)} – ${withYear ? formatDate(end, lang) : formatDateShort(end, lang)}`;
}

export function monthName(index0: number, lang: Lang = "id"): string {
  return months(lang)[index0];
}

const MONTHS_LONG = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
const MONTHS_LONG_EN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "Desember" */
export function monthNameLong(index0: number, lang: Lang = "id"): string {
  return (lang === "en" ? MONTHS_LONG_EN : MONTHS_LONG)[index0];
}

/** "Sabtu" */
export function weekdayName(d: DateStr, lang: Lang = "id"): string {
  return (lang === "en" ? DAYS_EN : DAYS)[(new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7];
}

/** The Hijri (Umm al-Qura) date, as printed on Indonesian wall calendars: "3 Rajab 1448 H"; in English "3 Rajab 1448 AH". */
export function formatHijri(d: DateStr, lang: Lang = "id"): string {
  try {
    return new Intl.DateTimeFormat(`${lang === "en" ? "en-AU" : "id"}-u-ca-islamic-umalqura`, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(
      new Date(`${d}T12:00:00Z`),
    );
  } catch {
    return "";
  }
}
