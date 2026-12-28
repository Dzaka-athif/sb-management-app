import { addDays, type DateStr, isDateStr, isoWeekday } from "../dates";
import { tanggalPanjang } from "../piket/messages";

/**
 * The teachers' schedule (spec §17.9): a Google Sheet the pengurus fill in by
 * hand, one tab per month, with a block per week. A block is a row of real
 * dates (Monday to Sunday), a row of day names, then a row per class with the
 * teacher under each day. The row above the dates names the week ("Minggu: 3")
 * and holds remarks for a day, e.g. "Sambung Desa Timur".
 */

export type SheetCell = string | number | boolean | null | undefined;

export interface SheetTab {
  nama: string;
  rows: SheetCell[][];
  /** Merged cells, as the Sheets API gives them (0-based, end exclusive). */
  merges?: { startRowIndex?: number | null; endRowIndex?: number | null; startColumnIndex?: number | null; endColumnIndex?: number | null }[];
}

export interface PengajarDay {
  tanggal: DateStr;
  tab: string;
  /** Every class listed that week, in the sheet's order; `pengajar` is "" when nobody is filled in. */
  kelas: { kelas: string; pengajar: string }[];
  /** Remarks above this date. */
  keterangan: string[];
}

const LABEL_COL = 1;
const text = (c: SheetCell) => String(c ?? "").replace(/\s+/g, " ").trim();

/** A date cell read unformatted: days since 1899-12-30. */
function serialDate(c: SheetCell): DateStr | null {
  if (typeof c !== "number" || c < 40_000 || c > 80_000) return null;
  return addDays("1899-12-30", Math.floor(c));
}

const MONTHS = [["jan"], ["feb"], ["mar"], ["apr"], ["may", "mei"], ["jun"], ["jul"], ["aug", "agu", "ags"], ["sep"], ["oct", "okt"], ["nov"], ["dec", "des"]];

/** "Sept" → 9; 0 when the tab isn't named after a month. */
export function tabMonth(name: string): number {
  const n = name.trim().toLowerCase().slice(0, 3);
  return MONTHS.findIndex((m) => m.includes(n)) + 1;
}

/** Merged cells hold their text only in the first one: repeat it in the others. */
function unmerge(tab: SheetTab): SheetCell[][] {
  const rows = tab.rows.map((r) => [...r]);
  for (const m of tab.merges ?? []) {
    const r0 = m.startRowIndex ?? 0;
    const c0 = m.startColumnIndex ?? 0;
    const value = rows[r0]?.[c0];
    if (!text(value)) continue;
    for (let r = r0; r < Math.min(m.endRowIndex ?? r0 + 1, rows.length); r++) {
      for (let c = c0; c < (m.endColumnIndex ?? c0 + 1); c++) if (!text(rows[r][c])) rows[r][c] = value;
    }
  }
  return rows;
}

function parseTab(tab: SheetTab): PengajarDay[] {
  const rows = unmerge(tab);
  const datesOf = (r: SheetCell[] | undefined) => (r ?? []).map((c, i) => (i > LABEL_COL ? serialDate(c) : null));
  const isDateRow = (r: SheetCell[] | undefined) => datesOf(r).filter(Boolean).length >= 2;
  const out: PengajarDay[] = [];
  let week: (PengajarDay | null)[] = [];
  rows.forEach((row, i) => {
    if (isDateRow(row)) {
      const above = rows[i - 1] ?? [];
      const isHeading = /^(minggu|week)/i.test(text(above[LABEL_COL])) || !text(above[LABEL_COL]);
      // "3 February" (a date cell, or typed) beside the week's name is left over from the template the tabs are copied from.
      const remark = (c: number) => (isHeading && typeof above[c] !== "number" ? text(above[c]) : "").replace(/^\d{1,2} [a-z]+$/i, "");
      week = datesOf(row).map((d, c) => (d ? { tanggal: d, tab: tab.nama, kelas: [], keterangan: remark(c) ? [remark(c)] : [] } : null));
      out.push(...week.filter((d): d is PengajarDay => !!d));
      return;
    }
    const kelas = text(row[LABEL_COL]);
    if (!kelas || /^(minggu|week)\b/i.test(kelas) || isDateRow(rows[i + 1])) return;
    week.forEach((d, c) => d?.kelas.push({ kelas, pengajar: text(row[c]) }));
  });
  return out;
}

const HARI = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"];
const hariTanggal = (t: DateStr, withYear = true) => `${HARI[isoWeekday(t)]}, ${tanggalPanjang(t, withYear)}`;

const filled = (d: PengajarDay) => d.kelas.some((k) => k.pengajar);

/**
 * Every date in the schedule, once. The weeks around a month's end are often
 * in two tabs, one of them an old copy: the tab of the date's own month counts,
 * unless nobody is filled in there.
 */
export function parsePengajar(tabs: SheetTab[]): Map<DateStr, PengajarDay> {
  const best = new Map<DateStr, PengajarDay>();
  const score = (d: PengajarDay) => (filled(d) ? 2 : 0) + (tabMonth(d.tab) === Number(d.tanggal.slice(5, 7)) ? 1 : 0);
  for (const tab of tabs) {
    for (const d of parseTab(tab)) {
      const other = best.get(d.tanggal);
      if (!other || score(d) > score(other)) best.set(d.tanggal, d);
    }
  }
  return best;
}

/** Most days in one answer: a month and the week around it. */
export const MAX_HARI = 40;

/** The schedule from `dari` to `sampai` as text for the assistant, optionally only one teacher's classes. */
export function pengajarText(days: Map<DateStr, PengajarDay>, dari: DateStr, sampai: DateStr = dari, nama = ""): string {
  if (!isDateStr(dari) || !isDateStr(sampai)) return "Tanggal tidak valid. Pakai format YYYY-MM-DD.";
  if (sampai < dari) return "Tanggal sampai lebih awal dari tanggal dari.";
  const last = addDays(dari, MAX_HARI - 1);
  const until = sampai > last ? last : sampai;
  const want = nama.trim().toLowerCase();
  const out: string[] = [];
  const missing: DateStr[] = [];
  const empty: DateStr[] = [];
  for (let t = dari; t <= until; t = addDays(t, 1)) {
    const d = days.get(t);
    if (!d) {
      missing.push(t);
      continue;
    }
    const taught = d.kelas.filter((k) => k.pengajar && (!want || k.pengajar.toLowerCase().includes(want)));
    if (!taught.length && (want || !d.keterangan.length)) {
      empty.push(t);
      continue;
    }
    const open = d.kelas.filter((k) => !k.pengajar).map((k) => k.kelas);
    out.push(
      [
        `${hariTanggal(t)}${d.keterangan.length ? ` (keterangan ${isoWeekday(t) === 0 ? "minggu ini" : "hari ini"} di jadwal: ${d.keterangan.join("; ")})` : ""}:`,
        ...taught.map((k) => `- ${k.kelas}: ${k.pengajar}`),
        taught.length ? "" : "- belum ada nama pengajar",
        !want && taught.length && open.length ? `- Belum diisi: ${open.join(", ")}` : "",
      ]
        .filter(Boolean)
        .join("\n"),
    );
  }
  const short = (list: DateStr[]) => list.map((t) => hariTanggal(t, false)).join("; ");
  if (want) {
    if (!out.length) out.push(`Tidak ada "${nama.trim()}" di jadwal untuk tanggal itu.`);
  } else if (empty.length) out.push(`Tidak ada pengajar yang diisi: ${short(empty)}.`);
  if (missing.length) out.push(`Tidak ada di sheet jadwal: ${short(missing)}.`);
  if (until < sampai) out.push(`Hanya sampai ${hariTanggal(until)}; panggil lagi untuk tanggal sesudahnya.`);
  return out.join("\n\n");
}

/** The spreadsheet's id from its link, or the id itself; "" when it's neither. */
export function spreadsheetId(link: string): string {
  const s = link.trim();
  return /\/spreadsheets\/d\/([\w-]{20,})/.exec(s)?.[1] ?? (/^[\w-]{30,}$/.test(s) ? s : "");
}
