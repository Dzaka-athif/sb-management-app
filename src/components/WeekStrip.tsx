"use client";

import { useState, type CSSProperties } from "react";
import { mondayOf, type DateStr } from "@/lib/dates";
import { formatMoney, formatRange } from "@/lib/format";
import { STRIP_STYLE, type StripState } from "./week-style";

export { STRIP_STYLE, type StripState };

/**
 * Weeks as wall-calendar date tiles, one per Monday–Sunday week, each printing
 * its Monday's date. Paid weeks are inked solid, owed weeks ringed in red,
 * partial weeks half-filled; every state also has a word in the legend and in
 * each tile's label, so none rests on colour alone.
 */

export interface StripWeek {
  start: DateStr;
  end: DateStr;
  state: StripState;
  amount: number;
  paid: number;
  /** Extra detail for the week, e.g. "dibayar 22 Agu 2025" (old-sheet history). */
  detail?: string;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

/** The Monday's day of the month: "19". */
function dayOf(d: DateStr) {
  return Number(d.slice(8, 10));
}

/** "Nov" when this tile starts a new month (or is the first tile shown). */
function monthStart(d: DateStr, prev?: DateStr) {
  return !prev || prev.slice(5, 7) !== d.slice(5, 7) ? MONTHS[Number(d.slice(5, 7)) - 1] : null;
}

function weekText(w: StripWeek) {
  const st = STRIP_STYLE[w.state].label;
  const extra = w.detail ? ` · ${w.detail}` : "";
  if (w.state === "gratis" || w.state === "tidak_tinggal") return `${formatRange(w.start, w.end)} · ${st}${extra}`;
  if (w.state === "sebagian") return `${formatRange(w.start, w.end)} · ${st}: ${formatMoney(w.paid)} dari ${formatMoney(w.amount)}${extra}`;
  return `${formatRange(w.start, w.end)} · ${st} · ${formatMoney(w.amount)}${extra}`;
}

/**
 * Small, read-only date tiles for list rows. With `mondays` (the list's shared
 * weeks, oldest first) every row lines up under the same dates: a week the
 * renter has no tile for (before their first record, or after moving out) is
 * an empty dashed slot. Only the current week (the last of them) is underlined.
 */
export function MiniStrip({ weeks, mondays }: { weeks: StripWeek[]; mondays?: DateStr[] }) {
  if (!weeks.length) return null;
  // Keyed by Monday: the free days after move-in start mid-week.
  const byStart = new Map(weeks.map((w) => [mondayOf(w.start), w]));
  const slots = mondays ?? weeks.map((w) => mondayOf(w.start));
  const first = mondayOf(weeks[0].start);
  const current = slots[slots.length - 1];
  const shown = slots.map((m) => byStart.get(m)).filter((w): w is StripWeek => !!w);
  // Every week out of range (moved out long ago): no strip, as before.
  if (!shown.length) return null;
  const late = shown.filter((w) => w.state === "belum").length;
  return (
    <div
      className="flex gap-1"
      role="img"
      aria-label={`${slots.length} minggu terakhir: ${late ? `${late} belum dibayar` : "tidak ada tunggakan"}`}
    >
      {slots.map((m) => {
        const w = byStart.get(m);
        if (!w)
          return (
            <span
              key={m}
              className="size-[1.6rem] rounded-[3px] border border-dashed border-line sm:size-7"
              title={m < first ? "Belum ada catatan" : "Sudah keluar"}
            />
          );
        return (
          <span
            key={m}
            title={weekText(w)}
            className={`relative grid size-[1.6rem] place-items-center rounded-[3px] sm:size-7 ${STRIP_STYLE[w.state].block}`}
          >
            <span className={`numeral text-[0.82rem] sm:text-[0.9rem] ${STRIP_STYLE[w.state].num}`}>{dayOf(w.start)}</span>
            {w.state === "berjalan" && m === current ? <span className="absolute inset-x-1.5 -bottom-1.5 h-0.5 rounded-full bg-ink" /> : null}
          </span>
        );
      })}
    </div>
  );
}

/** Large tiles with tap-to-see details, for the renter page. `mobileCount` = weeks shown on phones. */
export function WeekStrip({ weeks, mobileCount = 8 }: { weeks: StripWeek[]; mobileCount?: number }) {
  const lastPast = [...weeks].reverse().find((w) => w.state !== "mendatang") ?? weeks[weeks.length - 1];
  const [selected, setSelected] = useState<DateStr | null>(lastPast?.start ?? null);
  const sel = weeks.find((w) => w.start === selected) ?? null;
  const firstMobile = Math.max(0, weeks.length - mobileCount);

  if (!weeks.length) return <p className="text-muted">Belum ada minggu yang ditagih.</p>;

  return (
    <div>
      <div className="ink-in flex gap-1.5">
        {weeks.map((w, i) => {
          const on = w.start === selected;
          const month = monthStart(w.start, i === 0 || i === firstMobile ? undefined : weeks[i - 1].start);
          return (
            <button
              key={w.start}
              type="button"
              onClick={() => setSelected(w.start)}
              aria-pressed={on}
              aria-label={weekText(w)}
              style={{ "--i": i } as CSSProperties}
              className={`relative flex h-[4.25rem] min-w-0 flex-1 flex-col items-center justify-end rounded-[4px] pb-2 transition-[opacity,transform] duration-200 hover:-translate-y-0.5 ${STRIP_STYLE[w.state].block} ${
                on ? "outline-2 -outline-offset-[5px] outline-ink" : sel ? "opacity-[0.86] hover:opacity-100" : ""
              } ${i < firstMobile ? "hidden sm:flex" : ""}`}
            >
              {month ? (
                <span className={`label absolute top-1.5 text-[0.6rem] tracking-[0.08em] ${STRIP_STYLE[w.state].num} opacity-80`}>{month}</span>
              ) : null}
              <span className={`numeral text-[1.55rem] sm:text-[1.7rem] ${STRIP_STYLE[w.state].num}`}>{dayOf(w.start)}</span>
              {w.state === "berjalan" && w.start === lastPast?.start ? (
                <span className="absolute inset-x-3 -bottom-2 h-[3px] rounded-full bg-ink" aria-hidden="true" />
              ) : null}
            </button>
          );
        })}
      </div>
      <div className="mt-4 flex justify-between text-[0.85rem] text-muted">
        <span className="tabular sm:hidden">{weeks[firstMobile] ? formatRange(weeks[firstMobile].start, weeks[firstMobile].end) : ""}</span>
        <span className="tabular hidden sm:inline">{formatRange(weeks[0].start, weeks[0].end)}</span>
        <span>Minggu ini</span>
      </div>
      {sel ? (
        <p className="mt-3 flex items-center gap-2.5 rounded-[4px] bg-well px-3.5 py-2.5 text-[0.95rem] font-medium" aria-live="polite">
          <span className={`size-2.5 shrink-0 rounded-[2px] ${STRIP_STYLE[sel.state].block}`} aria-hidden="true" />
          <span className="tabular">{weekText(sel)}</span>
        </p>
      ) : null}
      <StripLegend
        states={[
          "lunas",
          "sebagian",
          "belum",
          "berjalan",
          "gratis",
          ...(["dibebaskan", "tidak_tinggal"] as const).filter((k) => weeks.some((w) => w.state === k)),
        ]}
      />
    </div>
  );
}

export function StripLegend({
  states = ["lunas", "sebagian", "belum", "berjalan", "gratis"],
  className = "mt-4",
}: {
  states?: StripState[];
  className?: string;
}) {
  return (
    <ul className={`flex flex-wrap gap-x-5 gap-y-2 text-[0.85rem] text-muted ${className}`}>
      {states.map((k) => (
        <li key={k} className="flex items-center gap-2">
          <span className={`size-3.5 rounded-[2px] ${STRIP_STYLE[k].block}`} aria-hidden="true" />
          {STRIP_STYLE[k].label}
        </li>
      ))}
    </ul>
  );
}
