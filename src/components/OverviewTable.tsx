"use client";

import Link from "next/link";
import { useMemo } from "react";
import type { DisplayStatus } from "@/lib/billing/engine";
import { mondayOf } from "@/lib/dates";
import { formatDate, formatMoney } from "@/lib/format";
import { FREQUENCY_LABEL } from "@/lib/types";
import type { PublicRenterRow } from "@/lib/view";
import { inputCls, selectCls } from "./styles";
import { StatusBadge } from "./ui";
import { MiniStrip } from "./WeekStrip";

export type HouseFilter = "Semua" | "SB3" | "SB7";
export type StatusFilter = "semua" | DisplayStatus;

const STATUS_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: "semua", label: "Semua status" },
  { value: "terlambat", label: "Terlambat" },
  { value: "menunggu", label: "Menunggu verifikasi" },
  { value: "lunas", label: "Lunas" },
  { value: "keluar", label: "Keluar" },
];

/** Moved-out renters stay in the default list while they still owe rent or old debt. */
function owesMoney(r: PublicRenterRow) {
  return r.overdue > 0 || r.oldDebt > 0;
}

function Owed({ r }: { r: PublicRenterRow }) {
  if (r.overdue > 0)
    return (
      <>
        <div className="numeral text-[1.45rem] text-late">{formatMoney(r.overdue)}</div>
        <div className="mt-1 text-[0.82rem] whitespace-nowrap text-muted">
          {r.overdueWeeks} minggu terlambat
        </div>
        {r.oldDebt > 0 ? (
          <div className="text-[0.82rem] font-medium text-wait">
            + lama <span className="tabular">{formatMoney(r.oldDebt)}</span>
          </div>
        ) : null}
      </>
    );
  if (r.status === "keluar")
    return (
      <div className="text-[0.82rem] text-muted">
        Keluar
        {r.oldDebt > 0 ? (
          <>
            {" "}
            · tunggakan lama <span className="tabular">{formatMoney(r.oldDebt)}</span>
          </>
        ) : null}
      </div>
    );
  return (
    <>
      <div className="text-[0.82rem] text-muted">lunas s/d</div>
      <div className="tabular mt-0.5 text-[1.02rem] font-semibold text-ok">{r.paidUntil ? formatDate(r.paidUntil) : "–"}</div>
      {r.credit > 0 ? (
        <div className="text-[0.82rem] text-muted">
          kredit <span className="tabular">{formatMoney(r.credit)}</span>
        </div>
      ) : null}
      {r.oldDebt > 0 ? (
        <div className="text-[0.82rem] font-medium text-wait">
          tunggakan lama <span className="tabular">{formatMoney(r.oldDebt)}</span>
        </div>
      ) : null}
    </>
  );
}

/**
 * The status word, only where the amount column does not already say it: a red
 * figure means late and a green date means paid up, so those rows carry no
 * second signal.
 */
function ExtraStatus({ r }: { r: PublicRenterRow }) {
  if (r.status === "terlambat" || (r.status === "lunas" && r.oldDebt === 0)) return null;
  return <StatusBadge status={r.status} oldDebt={r.oldDebt > 0} />;
}

/** The renter's room as a fixed code cell: "SB3·2". */
export function RoomCode({ r, className = "" }: { r: PublicRenterRow; className?: string }) {
  const room = r.kamar.replace(/^kamar\s*/i, "");
  return (
    <span className={`tabular inline-flex h-6 items-center rounded-[3px] border border-line-strong px-1.5 text-[0.75rem] font-semibold tracking-[0.02em] whitespace-nowrap text-ink-2 ${className}`}>
      {r.rumah !== "-" ? `${r.rumah}·${room}` : room}
    </span>
  );
}

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MEI", "JUN", "JUL", "AGU", "SEP", "OKT", "NOV", "DES"];

/** Month rules over the week tiles, like the month band on a wall calendar. */
function MonthRule({ mondays, unit = "2rem" }: { mondays: string[]; unit?: string }) {
  const groups: { month: number; count: number }[] = [];
  for (const start of mondays) {
    const m = Number(start.slice(5, 7)) - 1;
    if (groups.length && groups[groups.length - 1].month === m) groups[groups.length - 1].count++;
    else groups.push({ month: m, count: 1 });
  }
  return (
    <div className="mb-1.5 flex gap-1" aria-hidden="true">
      {groups.map((g, i) => (
        <span
          key={`${g.month}-${i}`}
          style={{ width: `calc(${g.count} * ${unit} - 0.25rem)` }}
          className={`overflow-hidden border-t pt-1 text-[0.62rem] tracking-[0.1em] whitespace-nowrap ${
            i === groups.length - 1 ? "border-ink text-ink" : "border-line-strong text-muted"
          }`}
        >
          {g.count > 1 || i === groups.length - 1 ? MONTHS[g.month] : ""}
        </span>
      ))}
    </div>
  );
}

/** A shortcut filter set from the summary figures above the table. */
export type OverviewFocus = "berutang" | "baru" | "lama" | "aktif";

export interface OverviewFilters {
  house: HouseFilter;
  status: StatusFilter;
  query: string;
  focus: OverviewFocus | null;
}

export const NO_FILTERS: OverviewFilters = { house: "Semua", status: "semua", query: "", focus: null };

const FOCUS: Record<OverviewFocus, { label: string; match: (r: PublicRenterRow) => boolean; amount?: (r: PublicRenterRow) => number }> = {
  berutang: { label: "Belum dibayar", match: owesMoney, amount: (r) => r.overdue + r.oldDebt },
  baru: { label: "Tunggakan sewa (baru)", match: (r) => r.overdue > 0, amount: (r) => r.overdue },
  lama: { label: "Tunggakan lama", match: (r) => r.oldDebt > 0, amount: (r) => r.oldDebt },
  aktif: { label: "Penyewa aktif", match: (r) => r.status !== "keluar" },
};

export function OverviewTable({
  rows,
  filters,
  onChange,
  basePath = "/sb-management/penyewa",
}: {
  rows: PublicRenterRow[];
  filters: OverviewFilters;
  onChange: (next: OverviewFilters) => void;
  basePath?: string;
}) {
  const { house, status, query, focus } = filters;
  const setHouse = (h: HouseFilter) => onChange({ ...filters, house: h });
  // Picking a status from the list replaces a shortcut from the figures above.
  const setStatus = (s: StatusFilter) => onChange({ ...filters, status: s, focus: null });
  const setQuery = (q: string) => onChange({ ...filters, query: q });

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = rows.filter(
      (r) =>
        (house === "Semua" || r.rumah === house) &&
        (focus ? FOCUS[focus].match(r) : true) &&
        (status === "semua" ? !!focus || r.status !== "keluar" || owesMoney(r) || q !== "" : r.status === status) &&
        (!q || r.nama.toLowerCase().includes(q)),
    );
    // Old debt has its own figure: biggest first, so the list reads like the total it came from.
    return focus === "lama" ? [...list].sort((a, b) => b.oldDebt - a.oldDebt) : list;
  }, [rows, house, status, query, focus]);
  // The weeks every row lines up under: the latest eight Mondays across the whole list.
  const mondays = useMemo(() => [...new Set(rows.flatMap((r) => r.recentWeeks.map((w) => mondayOf(w.start))))].sort().slice(-8), [rows]);
  const hiddenOut = !focus && rows.some((r) => r.status === "keluar" && !owesMoney(r));
  const focusAmount = focus ? FOCUS[focus].amount : undefined;
  const focusTotal = focusAmount ? Math.round(filtered.reduce((sum, r) => sum + focusAmount(r), 0) * 100) / 100 : null;
  const filtering = focus !== null || house !== "Semua" || status !== "semua" || query.trim() !== "";

  return (
    <div>
      {/* Toolbar */}
      <div className="grid grid-cols-2 gap-2 pb-4 sm:flex sm:items-center">
        <div className="flex rounded-md bg-well p-1" role="group" aria-label="Pilih rumah">
          {(["Semua", "SB3", "SB7"] as const).map((h) => (
            <button
              key={h}
              type="button"
              onClick={() => setHouse(h)}
              aria-pressed={house === h}
              className={`min-h-8 flex-1 rounded-[4px] px-2 text-[0.9rem] font-medium sm:px-4 transition-colors sm:flex-none ${
                house === h ? "bg-surface text-ink ring-1 ring-line-strong ring-inset" : "text-muted hover:text-ink"
              }`}
            >
              {h}
            </button>
          ))}
        </div>
        <select
          value={focus ? `fokus:${focus}` : status}
          onChange={(e) => setStatus(e.target.value as StatusFilter)}
          className={`${selectCls} sm:w-56 ${focus ? "font-semibold" : ""}`}
          aria-label="Filter status"
        >
          {/* A shortcut from the figures above shows here as the current choice. */}
          {focus ? <option value={`fokus:${focus}`}>{FOCUS[focus].label}</option> : null}
          {STATUS_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Cari nama…"
          className={`${inputCls} col-span-2 sm:ml-auto sm:max-w-72`}
          aria-label="Cari nama"
        />
      </div>

      {/* What the filters leave, as one plain line over the table; the controls above say which filters. */}
      {filtering ? (
        <div className="-mt-1 mb-1 flex min-h-10 items-center justify-between gap-4" role="status">
          <p className="min-w-0 text-[0.92rem] text-muted">
            <span className="tabular font-semibold text-ink">{filtered.length}</span> penyewa
            {focusTotal ? (
              <>
                {" · "}
                <span className={`tabular font-semibold ${focus === "lama" ? "text-wait" : "text-late"}`}>{formatMoney(focusTotal)}</span>
              </>
            ) : null}
          </p>
          <button
            type="button"
            onClick={() => onChange(NO_FILTERS)}
            className="-mr-2 inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-md px-2 text-[0.92rem] font-medium text-ink-2 hover:bg-well hover:text-ink"
          >
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true" className="size-3.5">
              <path d="m4 4 8 8M12 4l-8 8" />
            </svg>
            Hapus filter
          </button>
        </div>
      ) : null}

      {filtered.length === 0 ? (
        <p className="border-t-[1.5px] border-ink py-12 text-center text-muted">Tidak ada penyewa yang cocok.</p>
      ) : (
        <>
          {/* Phones */}
          <div className="md:hidden">
            <MonthRule mondays={mondays} unit="1.85rem" />
          </div>
          <ul className="divide-y divide-line border-t-[1.5px] border-ink md:hidden">
            {filtered.map((r) => (
              <li key={r.id}>
                <Link href={`${basePath}/${r.id}`} className="-mx-1 block rounded-[4px] px-1 py-4 active:bg-well">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <RoomCode r={r} />
                        <span className="truncate text-[1.02rem] leading-snug font-semibold">{r.nama}</span>
                      </div>
                      {r.status === "terlambat" || (r.status === "lunas" && r.oldDebt === 0) ? null : (
                        <div className="mt-1.5">
                          <ExtraStatus r={r} />
                        </div>
                      )}
                    </div>
                    <div className="shrink-0 text-right">
                      <Owed r={r} />
                    </div>
                  </div>
                  <div className="mt-3">
                    <MiniStrip weeks={r.recentWeeks} mondays={mondays} />
                  </div>
                </Link>
              </li>
            ))}
          </ul>

          {/* Wider screens */}
          <table className="hidden w-full text-left md:table">
            <thead className="label border-b-[1.5px] border-ink text-muted">
              <tr className="align-bottom">
                <th className="w-24 pr-3 pb-2.5 font-semibold">Kamar</th>
                <th className="px-3 pb-2.5 font-semibold">Penyewa</th>
                <th className="px-3 pb-2.5 font-semibold">
                  <MonthRule mondays={mondays} />8 minggu terakhir
                </th>
                <th className="hidden px-3 pb-2.5 font-semibold lg:table-cell">Frekuensi</th>
                <th className="pb-2.5 pl-3 text-right font-semibold">Tunggakan / lunas s/d</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {filtered.map((r) => (
                <tr key={r.id} className="group relative transition-colors hover:bg-well/70">
                  <td className="py-3.5 pr-3">
                    <RoomCode r={r} />
                  </td>
                  <td className="px-3 py-3.5">
                    <Link href={`${basePath}/${r.id}`} className="font-semibold after:absolute after:inset-0 group-hover:underline">
                      {r.nama}
                    </Link>
                    <div className="mt-0.5 text-[0.85rem] text-muted">
                      <span className="tabular">{formatMoney(r.tarif)}</span> / minggu
                    </div>
                    <div className="mt-1 empty:hidden">
                      <ExtraStatus r={r} />
                    </div>
                  </td>
                  <td className="px-3 py-3.5">
                    <MiniStrip weeks={r.recentWeeks} mondays={mondays} />
                  </td>
                  <td className="hidden px-3 py-3.5 text-[0.92rem] text-ink-2 lg:table-cell">{FREQUENCY_LABEL[r.frekuensi]}</td>
                  <td className="py-3.5 pl-3 text-right">
                    <Owed r={r} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      {status === "semua" && !query && hiddenOut ? (
        <p className="border-t border-line pt-3 text-[0.85rem] text-muted">
          Penyewa yang sudah keluar dan sudah lunas disembunyikan. Pilih status “Keluar” untuk melihat semuanya.
        </p>
      ) : null}
    </div>
  );
}
