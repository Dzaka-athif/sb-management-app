"use client";

import { useState, type CSSProperties } from "react";
import { mondayOf, type DateStr } from "@/lib/dates";
import { formatMoney, formatRange, monthName, type Lang } from "@/lib/format";
import { RENTER_PAGE_TEXT } from "@/lib/renter-page-text";
import { useLang, useT } from "./Lang";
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

/** The Monday's day of the month: "19". */
function dayOf(d: DateStr) {
  return Number(d.slice(8, 10));
}

function weekText(w: StripWeek, lang: Lang) {
  const t = RENTER_PAGE_TEXT[lang];
  const st = t.weekState[w.state];
  const range = formatRange(w.start, w.end, false, lang);
  const extra = w.detail ? ` · ${w.detail}` : "";
  if (w.state === "gratis" || w.state === "tidak_tinggal") return `${range} · ${st}${extra}`;
  if (w.state === "sebagian") return `${range} · ${st}: ${t.partOf(formatMoney(w.paid), formatMoney(w.amount))}${extra}`;
  return `${range} · ${st} · ${formatMoney(w.amount)}${extra}`;
}

/**
 * Small, read-only date tiles for list rows. With `mondays` (the list's shared
 * weeks, oldest first) every row lines up under the same dates: a week the
 * renter has no tile for (before their first record, or after moving out) is
 * an empty dashed slot. Only the current week (the last of them) is underlined.
 */
export function MiniStrip({ weeks, mondays }: { weeks: StripWeek[]; mondays?: DateStr[] }) {
  const lang = useLang();
  const t = useT();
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
      aria-label={t(
        `${slots.length} minggu terakhir: ${late ? `${late} belum dibayar` : "tidak ada tunggakan"}`,
        `Last ${slots.length} weeks: ${late ? `${late} unpaid` : "nothing overdue"}`,
      )}
    >
      {slots.map((m) => {
        const w = byStart.get(m);
        if (!w)
          return (
            <span
              key={m}
              className="size-[1.6rem] rounded-[3px] border border-dashed border-line sm:size-7"
              title={m < first ? t("Belum ada catatan", "No record yet") : t("Sudah keluar", "Moved out")}
            />
          );
        return (
          <span
            key={m}
            title={weekText(w, lang)}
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

/** Runs of consecutive weeks in one month, for the month rule over the tiles. */
function monthRuns(weeks: StripWeek[], lang: Lang) {
  const runs: { key: string; label: string; span: number }[] = [];
  for (const w of weeks) {
    const key = w.start.slice(0, 7);
    const last = runs[runs.length - 1];
    if (last?.key === key) last.span++;
    else runs.push({ key, label: monthName(Number(w.start.slice(5, 7)) - 1, lang), span: 1 });
  }
  return runs;
}

/** The month band over the tiles, like the overview's: a hairline per month, the current one in ink. */
function MonthBand({ weeks, lang, className }: { weeks: StripWeek[]; lang: Lang; className: string }) {
  const runs = monthRuns(weeks, lang);
  return runs.map((r, i) => (
    <span
      key={r.key}
      style={{ gridColumn: `span ${r.span}` }}
      aria-hidden="true"
      className={`label overflow-hidden border-t pt-1 text-[0.62rem] tracking-[0.1em] whitespace-nowrap ${
        i === runs.length - 1 ? "border-ink text-ink" : "border-line-strong text-muted"
      } ${className}`}
    >
      {r.span > 1 || i === runs.length - 1 ? r.label.toUpperCase() : ""}
    </span>
  ));
}

/**
 * Larger tiles with tap-to-see details, for the renter page: square, never wider
 * than 3.25rem, the months on a band above them (as on the overview), so the
 * tile only carries the Monday's date. The ink bar marks this week (as on the
 * overview); the line below the strip describes this week until another tile
 * is tapped, which then gets an outline. `mobileCount` = weeks shown on phones.
 */
export function WeekStrip({ weeks, mobileCount = 8 }: { weeks: StripWeek[]; mobileCount?: number }) {
  const lang = useLang();
  const t = RENTER_PAGE_TEXT[lang];
  const lastPast = [...weeks].reverse().find((w) => w.state !== "mendatang") ?? weeks[weeks.length - 1];
  // null: nothing tapped, the line below describes this week.
  const [selected, setSelected] = useState<DateStr | null>(null);
  const sel = weeks.find((w) => w.start === selected) ?? lastPast ?? null;
  const firstMobile = Math.max(0, weeks.length - mobileCount);

  if (!weeks.length) return <p className="text-muted">{t.noWeeks}</p>;

  return (
    <div>
      <div className="max-w-max">
        <div
          style={{ "--n": weeks.length, "--nm": weeks.length - firstMobile } as CSSProperties}
          className="ink-in grid grid-cols-[repeat(var(--nm),minmax(0,3.25rem))] gap-x-1.5 gap-y-1.5 sm:grid-cols-[repeat(var(--n),minmax(0,3.25rem))]"
        >
          <MonthBand weeks={weeks.slice(firstMobile)} lang={lang} className="sm:hidden" />
          <MonthBand weeks={weeks} lang={lang} className="max-sm:hidden" />
          {weeks.map((w, i) => {
            const on = w.start === selected;
            return (
              <button
                key={w.start}
                type="button"
                onClick={() => setSelected(on ? null : w.start)}
                aria-pressed={on}
                aria-label={weekText(w, lang)}
                style={{ "--i": i } as CSSProperties}
                className={`@container relative grid aspect-square min-w-0 place-items-center rounded-[4px] ${STRIP_STYLE[w.state].block} ${
                  on
                    ? "outline-2 outline-offset-0 outline-ink shadow-[inset_0_0_0_2px_var(--color-surface)]"
                    : "hover:outline-1 hover:outline-offset-0 hover:outline-line-strong"
                } ${i < firstMobile ? "max-sm:hidden" : ""}`}
              >
                <span className={`numeral text-[clamp(0.7rem,42cqi,1.2rem)] ${STRIP_STYLE[w.state].num}`}>{dayOf(w.start)}</span>
                {w.start === lastPast?.start ? (
                  <span className="absolute inset-x-[22%] -bottom-[9px] h-[3px] rounded-full bg-ink" aria-hidden="true" />
                ) : null}
              </button>
            );
          })}
        </div>
        <p className="mt-4 text-right text-[0.85rem] text-muted">{t.thisWeek}</p>
      </div>
      {sel ? (
        <p className="mt-3 flex items-center gap-2.5 rounded-[4px] bg-well px-3.5 py-2.5 text-[0.95rem] font-medium" aria-live="polite">
          <span className={`size-2.5 shrink-0 rounded-[2px] ${STRIP_STYLE[sel.state].block}`} aria-hidden="true" />
          <span className="tabular">{weekText(sel, lang)}</span>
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
  const lang = useLang();
  return (
    <ul className={`flex flex-wrap gap-x-5 gap-y-2 text-[0.85rem] text-muted ${className}`}>
      {states.map((k) => (
        <li key={k} className="flex items-center gap-2">
          <span className={`size-3.5 rounded-[2px] ${STRIP_STYLE[k].block}`} aria-hidden="true" />
          {RENTER_PAGE_TEXT[lang].weekState[k]}
        </li>
      ))}
    </ul>
  );
}
