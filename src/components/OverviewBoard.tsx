"use client";

import Link from "next/link";
import { useRef, useState, type ReactNode } from "react";
import { formatDateShort, formatMoney } from "@/lib/format";
import type { PublicPaymentRow, PublicRenterRow } from "@/lib/view";
import { StripLegend } from "./WeekStrip";
import { NO_FILTERS, OverviewTable, type HouseFilter, type OverviewFilters, type OverviewFocus } from "./OverviewTable";

export interface OverviewTotals {
  /** Unpaid rent (all renters, moved-out included). */
  overdue: number;
  /** Remaining old debt (tracked apart from rent). */
  oldDebt: number;
  collected: number;
  active: number;
  pending: number;
  houses: { key: "SB3" | "SB7"; active: number; collected: number }[];
}

/**
 * The public overview: the totals and the renter table under them.
 * Each total is a shortcut: it filters the table to the renters behind the
 * figure, or (money collected) opens the list of payments that add up to it.
 */
export function OverviewBoard({
  rows,
  totals,
  monthPayments,
  monthLabel,
}: {
  rows: PublicRenterRow[];
  totals: OverviewTotals;
  monthPayments: PublicPaymentRow[];
  monthLabel: string;
}) {
  const [filters, setFilters] = useState<OverviewFilters>(NO_FILTERS);
  const [showCollected, setShowCollected] = useState(false);
  const tableRef = useRef<HTMLElement>(null);
  const collectedRef = useRef<HTMLElement>(null);

  const reveal = (ref: React.RefObject<HTMLElement | null>, block: ScrollLogicalPosition) => {
    // After React has painted the new state.
    requestAnimationFrame(() => {
      const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      ref.current?.scrollIntoView({ block, behavior: smooth ? "smooth" : "auto" });
    });
  };

  const focusOn = (focus: OverviewFocus, house: HouseFilter = "Semua") => {
    if (filters.focus === focus && filters.house === house) return setFilters(NO_FILTERS);
    setFilters({ ...NO_FILTERS, focus, house });
    reveal(tableRef, "start");
  };
  const isFocus = (focus: OverviewFocus, house: HouseFilter = "Semua") => filters.focus === focus && filters.house === house;

  const pendingOn = !filters.focus && filters.status === "menunggu";
  const togglePending = () => {
    if (pendingOn) return setFilters(NO_FILTERS);
    setFilters({ ...NO_FILTERS, status: "menunggu" });
    reveal(tableRef, "start");
  };

  const toggleCollected = () => {
    setShowCollected((open) => !open);
    if (!showCollected) reveal(collectedRef, "nearest");
  };

  const unpaid = Math.round((totals.overdue + totals.oldDebt) * 100) / 100;

  return (
    <div className="space-y-10">
      <div className="space-y-3">
        {/* The figures as ruled lines on the sheet: one row each on a phone, columns wider up. */}
        <section
          aria-label="Ringkasan"
          className="grid border-t-[1.5px] border-b border-t-ink border-b-line sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr] [&>*]:border-line max-sm:[&>*+*]:border-t sm:max-lg:[&>*:nth-child(n+3)]:border-t sm:max-lg:[&>*:nth-child(even)]:border-l lg:[&>*+*]:border-l"
        >
          <Tile
            label="Belum dibayar"
            value={formatMoney(unpaid)}
            tone={unpaid > 0 ? "late" : "ok"}
            pressed={isFocus("berutang")}
            onClick={unpaid > 0 ? () => focusOn("berutang") : undefined}
            note={
              unpaid > 0 ? (
                <>
                  <Part label="Baru" amount={totals.overdue} pressed={isFocus("baru")} onClick={() => focusOn("baru")} />
                  <Part label="Lama" amount={totals.oldDebt} pressed={isFocus("lama")} onClick={() => focusOn("lama")} />
                </>
              ) : (
                "Alhamdulillah, semua lunas"
              )
            }
          />
          <Tile
            label="Terkumpul bulan ini"
            value={formatMoney(totals.collected)}
            expanded={monthPayments.length ? showCollected : undefined}
            controls="terkumpul"
            onClick={monthPayments.length ? toggleCollected : undefined}
            note={monthPayments.length ? "Pembayaran yang sudah disetujui" : "Belum ada pembayaran disetujui"}
          />
          <Tile
            label="Penyewa aktif"
            value={totals.active}
            pressed={isFocus("aktif")}
            onClick={() => focusOn("aktif")}
            note={totals.houses.map((h) => (
              <Part key={h.key} label={h.key} count={h.active} pressed={isFocus("aktif", h.key)} onClick={() => focusOn("aktif", h.key)} />
            ))}
          />
          <Tile
            label="Menunggu verifikasi"
            value={totals.pending}
            tone={totals.pending > 0 ? "wait" : undefined}
            pressed={pendingOn}
            onClick={totals.pending > 0 ? togglePending : undefined}
            note={totals.pending > 0 ? "Bukti transfer belum dicek" : "Tidak ada"}
          />
        </section>

        {showCollected && monthPayments.length ? (
          <section id="terkumpul" ref={collectedRef} className="slip-in sheet scroll-mt-4 overflow-hidden" aria-label={`Terkumpul ${monthLabel}`}>
            <div className="flex items-center justify-between gap-3 border-b border-line py-3 pr-2 pl-4 sm:pl-5">
              <div className="min-w-0">
                <h2 className="display text-[1.3rem] text-ink">Terkumpul {monthLabel}</h2>
                <p className="mt-0.5 text-[0.88rem] text-muted">
                  <span className="tabular">{monthPayments.length}</span> pembayaran
                  {totals.houses.map((h) => (
                    <span key={h.key}>
                      {" · "}
                      <span className="whitespace-nowrap">
                        {h.key} <span className="tabular">{formatMoney(h.collected)}</span>
                      </span>
                    </span>
                  ))}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCollected(false)}
                className="grid size-10 shrink-0 place-items-center rounded-md text-muted hover:bg-well hover:text-ink"
                aria-label="Tutup rincian"
              >
                <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true" className="size-4">
                  <path d="m4 4 8 8M12 4l-8 8" />
                </svg>
              </button>
            </div>
            {monthPayments.length === 0 ? (
              <p className="px-4 py-6 text-muted sm:px-5">Belum ada pembayaran yang disetujui bulan ini.</p>
            ) : (
              <>
                <ul className="divide-y divide-line">
                  {monthPayments.map((p) => (
                    <li key={p.id}>
                      <Link href={`/sb-management/penyewa/${p.penyewaId}`} className="group flex items-center gap-3.5 px-4 py-3 hover:bg-well/60 active:bg-well sm:px-5">
                        <span className="grid w-10 shrink-0 grid-rows-[auto_auto] place-items-center rounded-[3px] border border-line-strong py-1">
                          <span className="numeral text-[1.15rem]">{Number(p.tanggal.slice(8, 10))}</span>
                          <span className="label text-[0.55rem] text-muted">{formatDateShort(p.tanggal).split(" ")[1]}</span>
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block font-semibold group-hover:underline">{p.nama}</span>
                          <span className="block text-[0.85rem] text-muted">
                            {p.rumah !== "-" ? `${p.rumah} · ` : ""}
                            {p.untuk === "utang_lama" ? "Cicilan tunggakan lama" : "Sewa"} · {p.metode === "tunai" ? "tunai" : "transfer"}
                          </span>
                        </span>
                        <span className="numeral shrink-0 text-[1.3rem] text-ok">{formatMoney(p.jumlah)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
                <div className="flex items-baseline justify-between gap-3 border-t-[1.5px] border-ink px-4 py-3 sm:px-5">
                  <span className="label text-muted">Jumlah</span>
                  <span className="numeral text-[1.5rem] text-ink">{formatMoney(totals.collected)}</span>
                </div>
              </>
            )}
          </section>
        ) : null}
      </div>

      <section ref={tableRef} className="scroll-mt-4">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
          <h2 className="display text-[1.6rem] text-ink">Penyewa</h2>
          <StripLegend states={["lunas", "sebagian", "belum", "berjalan"]} className="" />
        </div>
        <OverviewTable rows={rows} filters={filters} onChange={setFilters} />
      </section>
    </div>
  );
}

/**
 * One summary figure: a small label over its numeral, as on the landing page;
 * on a phone the numeral sits at the right of its row. With `onClick` the whole
 * figure is the tap target (the label is the button, stretched over it); the
 * parts in `note` stay separately tappable above it.
 */
function Tile({
  label,
  value,
  note,
  tone,
  onClick,
  pressed,
  expanded,
  controls,
}: {
  label: string;
  value: ReactNode;
  note?: ReactNode;
  tone?: "late" | "ok" | "wait";
  onClick?: () => void;
  /** Filter shortcut: is its filter on? */
  pressed?: boolean;
  /** Disclosure: is its panel open? */
  expanded?: boolean;
  controls?: string;
}) {
  const color = tone === "late" ? "text-late" : tone === "ok" ? "text-ok" : tone === "wait" ? "text-wait" : "text-ink";
  const on = pressed || expanded;
  // Hover and "on" mark the label like a link (underline, ink), as the parts under it do; nothing fills.
  const labelCls = `flex items-center gap-1.5 text-left text-[0.85rem] font-medium underline-offset-4 ${tone === "late" ? "text-late" : on ? "text-ink" : "text-muted"} ${
    on ? "underline decoration-[1.5px]" : onClick ? "decoration-line-strong group-hover/tile:underline" : ""
  }`;
  const labelBody = (
    <>
      {tone === "late" ? <span className="size-2 shrink-0 rounded-full border-2 border-current" aria-hidden="true" /> : null}
      {label}
      {onClick ? (
        <svg
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className={`size-3 shrink-0 transition-transform motion-reduce:transition-none ${on ? "text-ink" : "text-faint"} ${
            expanded === undefined ? "" : expanded ? "-rotate-90" : "rotate-90"
          }`}
        >
          <path d="m6 3 5 5-5 5" />
        </svg>
      ) : null}
    </>
  );
  return (
    <div
      className="group/tile relative grid min-w-0 grid-cols-[1fr_auto] items-center gap-x-4 py-3 sm:grid-cols-1 sm:content-start sm:items-start sm:px-5 sm:py-4 sm:first:pl-0 sm:last:pr-0 sm:max-lg:[&:nth-child(odd)]:pl-0 sm:max-lg:[&:nth-child(even)]:pr-0"
    >
      <div className="col-start-1 row-start-1">
        {onClick ? (
          <button
            type="button"
            onClick={onClick}
            aria-pressed={expanded === undefined ? !!pressed : undefined}
            aria-expanded={expanded}
            aria-controls={expanded ? controls : undefined}
            className={`${labelCls} after:absolute after:inset-0 focus-visible:outline-none! focus-visible:after:outline-2 focus-visible:after:outline-offset-4 focus-visible:after:outline-ink`}
          >
            {labelBody}
          </button>
        ) : (
          <div className={labelCls}>{labelBody}</div>
        )}
      </div>
      <div className={`numeral col-start-2 row-span-2 row-start-1 text-[2rem] sm:col-start-1 sm:row-span-1 sm:row-start-2 sm:mt-1 sm:text-[2.6rem] ${color}`}>
        {value}
      </div>
      {note ? (
        <div className="col-start-1 row-start-2 flex flex-wrap items-center gap-x-1 text-[0.85rem] leading-snug text-muted sm:row-start-3 sm:mt-1.5 [&>*+*]:before:mr-1 [&>*+*]:before:text-faint [&>*+*]:before:content-['·']">
          {note}
        </div>
      ) : null}
    </div>
  );
}

/** A part of a summary figure ("Lama $600", "SB3 5") that filters the table to just that part. */
function Part({ label, amount, count, pressed, onClick }: { label: string; amount?: number; count?: number; pressed: boolean; onClick: () => void }) {
  const figure = <span className="tabular text-ink">{amount !== undefined ? formatMoney(amount) : count}</span>;
  if (!(amount ?? count))
    return (
      <span className="whitespace-nowrap">
        {label} {figure}
      </span>
    );
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={pressed}
      className={`relative z-10 inline-flex min-h-8 items-center gap-1 whitespace-nowrap underline-offset-4 transition-colors hover:text-ink hover:underline ${
        pressed ? "font-semibold text-ink underline decoration-[1.5px]" : "decoration-line-strong"
      }`}
    >
      <span>{label}</span> {figure}
    </button>
  );
}
