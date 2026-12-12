/**
 * Monthly calendar pictures (spec §17): the month as a Monday-first grid with
 * each day's events stacked in its cell, the date strip coloured by the first
 * event's colour. Layout only, no drawing: pure, for tests.
 */
import { addDays, type DateStr, isoWeekday, parseLooseDate } from "../dates";
import type { Cell } from "../db/schema";
import { ASISTEN_TABS, rowToObject } from "./schema";

export const WARNA = {
  biru: "#c9daf8",
  hijau: "#d9ead3",
  merah: "#f4cccc",
  ungu: "#d9d2e9",
  kuning: "#fff2cc",
  oranye: "#fce5cd",
  abu: "#e7e6e6",
} as const;

export type Warna = keyof typeof WARNA;
export const WARNA_NAMES = Object.keys(WARNA) as Warna[];

export interface CalendarEvent {
  tanggal: DateStr;
  acara: string;
  /** Empty = no colour. */
  warna: Warna | "";
}

export interface MonthCalendar {
  grup_id: string;
  /** "2026-11" */
  bulan: string;
  /** Shown after the month name, e.g. "Sydney 2 (Pengurus)". */
  judul: string;
  /** In the order they were given; a day shows its events in this order. */
  acara: CalendarEvent[];
  diperbarui_pada?: string;
}

export const MONTHS_EN = ["JANUARY", "FEBRUARY", "MARCH", "APRIL", "MAY", "JUNE", "JULY", "AUGUST", "SEPTEMBER", "OCTOBER", "NOVEMBER", "DECEMBER"];
export const WEEKDAYS_EN = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"];

export function isMonth(s: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
}

export function daysInMonth(bulan: string): number {
  const [y, m] = bulan.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** "NOVEMBER – SYDNEY 2 (PENGURUS)" */
export function calendarTitle(cal: Pick<MonthCalendar, "bulan" | "judul">): string {
  const month = MONTHS_EN[Number(cal.bulan.slice(5, 7)) - 1] ?? cal.bulan;
  return cal.judul.trim() ? `${month} – ${cal.judul.trim().toUpperCase()}` : month;
}

/** Weeks of the month, Monday first; days outside the month are null. */
export function monthWeeks(bulan: string): (DateStr | null)[][] {
  const first = `${bulan}-01` as DateStr;
  const n = daysInMonth(bulan);
  const lead = isoWeekday(first); // Monday 0 … Sunday 6
  const cells: (DateStr | null)[] = [...Array(lead).fill(null), ...Array.from({ length: n }, (_, i) => addDays(first, i))];
  while (cells.length % 7) cells.push(null);
  const weeks: (DateStr | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

/** Lines a text takes when wrapped at `perLine` characters (greedy, by word). */
export function wrappedLines(text: string, perLine: number): number {
  let lines = 0;
  for (const para of text.split("\n")) {
    let len = 0;
    let count = 1;
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const w = Math.min(word.length, perLine);
      if (len === 0) len = w;
      else if (len + 1 + w <= perLine) len += 1 + w;
      else {
        count++;
        len = w;
      }
      // A word longer than a line breaks over several.
      if (word.length > perLine) count += Math.ceil(word.length / perLine) - 1;
    }
    lines += count;
  }
  return Math.max(1, lines);
}

/** Picture geometry, in pixels. */
export const LAYOUT = {
  width: 1600,
  margin: 22,
  yearSize: 26,
  titleSize: 64,
  headerHeight: 74,
  weekdaySize: 25,
  dateHeight: 44,
  dateSize: 22,
  eventSize: 20,
  lineHeight: 22,
  eventPadY: 10,
  /** Event area of a week with nothing (or little) in it. */
  minEventsHeight: 136,
  /** Characters per wrapped line in one column at eventSize: on the safe side, a block that's too tall only leaves space. */
  charsPerLine: 16,
} as const;

export const colWidth = (LAYOUT.width - 2 * LAYOUT.margin) / 7;

/** Height of one event block in a cell. */
export function eventHeight(text: string): number {
  return wrappedLines(text, LAYOUT.charsPerLine) * LAYOUT.lineHeight + 2 * LAYOUT.eventPadY;
}

export interface WeekLayout {
  days: { date: DateStr | null; day: number | null; color: string | null; events: { text: string; height: number }[] }[];
  eventsHeight: number;
}

/** Everything the picture needs: weeks with their events and heights, and the total height. */
export function layoutCalendar(cal: MonthCalendar): { title: string; year: string; weeks: WeekLayout[]; height: number } {
  const byDay = new Map<DateStr, CalendarEvent[]>();
  for (const e of cal.acara) {
    if (!e.tanggal.startsWith(cal.bulan) || !e.acara.trim()) continue;
    byDay.set(e.tanggal, [...(byDay.get(e.tanggal) ?? []), e]);
  }
  const weeks: WeekLayout[] = monthWeeks(cal.bulan).map((week) => {
    const days = week.map((date) => {
      const events = date ? (byDay.get(date) ?? []) : [];
      const colored = events.find((e) => e.warna);
      return {
        date,
        day: date ? Number(date.slice(8, 10)) : null,
        color: colored?.warna ? WARNA[colored.warna] : null,
        events: events.map((e) => ({ text: e.acara.trim(), height: eventHeight(e.acara.trim()) })),
      };
    });
    const tallest = Math.max(0, ...days.map((d) => d.events.reduce((s, e) => s + e.height, 0)));
    return { days, eventsHeight: Math.max(LAYOUT.minEventsHeight, tallest + 6) };
  });
  const top = LAYOUT.margin + LAYOUT.yearSize + 8 + LAYOUT.titleSize + 12 + LAYOUT.headerHeight;
  const height = Math.ceil(top + weeks.reduce((s, w) => s + LAYOUT.dateHeight + w.eventsHeight, 0) + LAYOUT.margin + 2);
  return { title: calendarTitle(cal), year: cal.bulan.slice(0, 4), weeks, height };
}

/**
 * Calendars from the AsistenKalender rows, one per group and month, in sheet
 * order. Rows edited by hand are read tolerantly: a typed date works, an
 * unknown colour is dropped, the month comes from the date when missing.
 */
export function parseCalendars(rows: Cell[][], today: DateStr): MonthCalendar[] {
  const out = new Map<string, MonthCalendar>();
  for (const row of rows) {
    const o = rowToObject(ASISTEN_TABS.kalender, row);
    const grup = String(o.grup_id ?? "").trim();
    const tanggal = parseLooseDate(o.tanggal, today);
    const acara = String(o.acara ?? "").trim();
    if (!grup || !tanggal) continue;
    const bulanRaw = String(o.bulan ?? "").trim();
    const bulan = isMonth(bulanRaw) ? bulanRaw : tanggal.slice(0, 7);
    const key = `${grup}|${bulan}`;
    const cal = out.get(key) ?? { grup_id: grup, bulan, judul: "", acara: [], diperbarui_pada: "" };
    const judul = String(o.judul ?? "").trim();
    if (judul && !cal.judul) cal.judul = judul;
    const updated = String(o.diperbarui_pada ?? "");
    if (updated > (cal.diperbarui_pada ?? "")) cal.diperbarui_pada = updated;
    const w = String(o.warna ?? "").trim().toLowerCase();
    // A row with a date but no event only carries the title (a month with no events yet).
    if (acara) cal.acara.push({ tanggal, acara, warna: (WARNA_NAMES as string[]).includes(w) ? (w as Warna) : "" });
    out.set(key, cal);
  }
  return [...out.values()];
}

/** Sheet rows for a calendar. A calendar without events keeps one row for its title. */
export function calendarRows(cal: MonthCalendar, now: string): (string | number)[][] {
  if (!cal.acara.length) return [[cal.grup_id, cal.bulan, cal.judul, `${cal.bulan}-01`, "", "", now]];
  return cal.acara.map((e) => [cal.grup_id, cal.bulan, cal.judul, e.tanggal, e.acara, e.warna, now]);
}

/** The calendar as text, for the assistant to read back and change. */
export function calendarText(cal: MonthCalendar): string {
  const lines = [...cal.acara]
    .sort((a, b) => a.tanggal.localeCompare(b.tanggal))
    .map((e) => `- tanggal ${Number(e.tanggal.slice(8, 10))}: ${e.acara}${e.warna ? ` [${e.warna}]` : ""}`);
  return [`Kalender ${cal.bulan}, judul "${cal.judul}":`, ...(lines.length ? lines : ["(belum ada acara)"])].join("\n");
}
