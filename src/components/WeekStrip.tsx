"use client";

import { useState } from "react";
import type { WeekState } from "@/lib/billing/engine";
import type { DateStr } from "@/lib/dates";
import { formatMoney, formatRange } from "@/lib/format";

/**
 * A row of week blocks, one per Monday–Sunday week (after GitHub Status' daily
 * uptime bars). Blocks are larger than on a status page and tappable, and the
 * legend is always visible, because many readers are older and on phones.
 */

export type StripState = WeekState | "gratis" | "dibebaskan" | "tidak_tinggal";

export interface StripWeek {
  start: DateStr;
  end: DateStr;
  state: StripState;
  amount: number;
  paid: number;
  /** Extra detail for the week, e.g. "dibayar 22 Agu 2025" (old-sheet history). */
  detail?: string;
}

export const STRIP_STYLE: Record<StripState, { block: string; label: string }> = {
  lunas: { block: "bg-ok-block", label: "Lunas" },
  sebagian: { block: "bg-[linear-gradient(to_top,var(--color-wait-block)_50%,var(--color-wait-soft)_50%)] ring-1 ring-inset ring-wait-block", label: "Sebagian" },
  belum: { block: "bg-late-block", label: "Belum dibayar" },
  berjalan: { block: "bg-white ring-2 ring-inset ring-ink/60", label: "Minggu berjalan" },
  mendatang: { block: "bg-white ring-1 ring-inset ring-line-strong", label: "Mendatang" },
  gratis: { block: "bg-out-block", label: "Gratis" },
  dibebaskan: { block: "bg-[repeating-linear-gradient(135deg,var(--color-ok-block)_0_3px,var(--color-ok-soft)_3px_6px)] ring-1 ring-inset ring-ok-block", label: "Dibebaskan" },
  tidak_tinggal: { block: "bg-paper ring-1 ring-inset ring-line", label: "Tidak di SB" },
};

function weekText(w: StripWeek) {
  const st = STRIP_STYLE[w.state].label;
  const extra = w.detail ? ` · ${w.detail}` : "";
  if (w.state === "gratis" || w.state === "tidak_tinggal") return `${formatRange(w.start, w.end)} · ${st}${extra}`;
  if (w.state === "sebagian") return `${formatRange(w.start, w.end)} · ${st}: ${formatMoney(w.paid)} dari ${formatMoney(w.amount)}${extra}`;
  return `${formatRange(w.start, w.end)} · ${st} · ${formatMoney(w.amount)}${extra}`;
}

/** Small, read-only strip for list rows. */
export function MiniStrip({ weeks }: { weeks: StripWeek[] }) {
  if (!weeks.length) return null;
  const late = weeks.filter((w) => w.state === "belum").length;
  return (
    <div
      className="flex gap-[3px]"
      role="img"
      aria-label={`${weeks.length} minggu terakhir: ${late ? `${late} belum dibayar` : "tidak ada tunggakan"}`}
    >
      {weeks.map((w) => (
        <span key={w.start} title={weekText(w)} className={`h-5 w-2.5 rounded-[3px] sm:w-3 ${STRIP_STYLE[w.state].block}`} />
      ))}
    </div>
  );
}

/** Large strip with tap-to-see details, for the renter page. `mobileCount` = weeks shown on phones. */
export function WeekStrip({ weeks, mobileCount = 12 }: { weeks: StripWeek[]; mobileCount?: number }) {
  const lastPast = [...weeks].reverse().find((w) => w.state !== "mendatang") ?? weeks[weeks.length - 1];
  const [selected, setSelected] = useState<DateStr | null>(lastPast?.start ?? null);
  const sel = weeks.find((w) => w.start === selected) ?? null;
  const firstMobile = Math.max(0, weeks.length - mobileCount);

  if (!weeks.length) return <p className="text-muted">Belum ada minggu yang ditagih.</p>;

  return (
    <div>
      <div className="flex gap-1">
        {weeks.map((w, i) => (
          <button
            key={w.start}
            type="button"
            onClick={() => setSelected(w.start)}
            aria-pressed={w.start === selected}
            aria-label={weekText(w)}
            className={`h-11 min-w-0 flex-1 rounded-md transition-transform ${STRIP_STYLE[w.state].block} ${
              w.start === selected ? "outline-2 outline-offset-2 outline-ink" : ""
            } ${i < firstMobile ? "hidden sm:block" : ""}`}
          />
        ))}
      </div>
      <div className="mt-2 flex justify-between text-sm text-muted">
        <span className="sm:hidden">{weeks[firstMobile] ? formatRange(weeks[firstMobile].start, weeks[firstMobile].end) : ""}</span>
        <span className="hidden sm:inline">{formatRange(weeks[0].start, weeks[0].end)}</span>
        <span>Minggu ini</span>
      </div>
      {sel ? (
        <p className="mt-3 rounded-lg bg-paper px-3 py-2.5 font-medium" aria-live="polite">
          {weekText(sel)}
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

export function StripLegend({ states = ["lunas", "sebagian", "belum", "berjalan", "gratis"] }: { states?: StripState[] }) {
  return (
    <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-[0.95rem] text-ink-2">
      {states.map((k) => (
        <li key={k} className="flex items-center gap-2">
          <span className={`h-4 w-3 rounded-[3px] ${STRIP_STYLE[k].block}`} aria-hidden="true" />
          {STRIP_STYLE[k].label}
        </li>
      ))}
    </ul>
  );
}
