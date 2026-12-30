"use client";

import Link from "next/link";
import { useRef, useState, type ReactNode } from "react";
import { formatDateShort, formatMoney, monthName } from "@/lib/format";
import type { Linked, PublicPaymentRow, PublicRenterRow } from "@/lib/view";
import { useLang, useT } from "./Lang";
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
 * The overview (admin login): the totals and the renter table under them.
 * Each total is a shortcut: it filters the table to the renters behind the
 * figure, or (money collected) opens the list of payments that add up to it.
 */
export function OverviewBoard({
  rows,
  totals,
  monthPayments,
  month,
}: {
  rows: Linked<PublicRenterRow>[];
  totals: OverviewTotals;
  monthPayments: Linked<PublicPaymentRow>[];
  /** This month, "2026-12". */
  month: string;
}) {
  const t = useT();
  const lang = useLang();
  const monthLabel = `${monthName(Number(month.slice(5)) - 1, lang)} ${month.slice(0, 4)}`;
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
    setShowCollected(false);
    reveal(tableRef, "start");
  };
  // A figure stays "on" while its filter is, whichever house tab is picked; a house part only for its house.
  const isFocus = (focus: OverviewFocus, house?: HouseFilter) => filters.focus === focus && (house === undefined || filters.house === house);

  const pendingOn = !filters.focus && filters.status === "menunggu";
  const togglePending = () => {
    if (pendingOn) return setFilters(NO_FILTERS);
    setFilters({ ...NO_FILTERS, status: "menunggu" });
    setShowCollected(false);
    reveal(tableRef, "start");
  };

  const toggleCollected = () => {
    setShowCollected((open) => !open);
    if (!showCollected) reveal(collectedRef, "nearest");
  };

  const unpaid = Math.round((totals.overdue + totals.oldDebt) * 100) / 100;
  const collectedOpen = showCollected && monthPayments.length > 0;

  return (
    <div className="space-y-10">
      <div className="space-y-3">
        {/* The figures as ruled lines on the sheet: one row each on a phone, columns wider up. */}
        <section
          aria-label={t("Ringkasan", "Overview")}
          className="grid border-t-[1.5px] border-b border-t-ink border-b-line sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr] [&>*]:border-line max-sm:[&>*+*]:border-t sm:max-lg:[&>*:nth-child(n+3)]:border-t sm:max-lg:[&>*:nth-child(even)]:border-l lg:[&>*+*]:border-l"
        >
          <Tile
            label={t("Belum dibayar", "Unpaid")}
            value={formatMoney(unpaid)}
            tone={unpaid > 0 ? "late" : "ok"}
            pressed={isFocus("berutang")}
            onClick={unpaid > 0 ? () => focusOn("berutang") : undefined}
            note={
              unpaid > 0 ? (
                <>
                  <Part label={t("Baru", "New")} amount={totals.overdue} pressed={isFocus("baru")} onClick={() => focusOn("baru")} />
                  <Part label={t("Lama", "Old")} amount={totals.oldDebt} pressed={isFocus("lama")} onClick={() => focusOn("lama")} />
                </>
              ) : (
                t("Alhamdulillah, semua lunas", "Alhamdulillah, all paid")
              )
            }
          />
          <Tile
            label={t("Terkumpul bulan ini", "Collected this month")}
            value={formatMoney(totals.collected)}
            expanded={monthPayments.length ? showCollected : undefined}
            controls="terkumpul terkumpul-hp"
            onClick={monthPayments.length ? toggleCollected : undefined}
            note={monthPayments.length ? t("Pembayaran yang sudah disetujui", "Approved payments") : t("Belum ada pembayaran disetujui", "No approved payments yet")}
            below={
              // On a phone the list opens right under its own row.
              collectedOpen ? (
                <CollectedPanel
                  id="terkumpul-hp"
                  className="mt-3 border-t border-line sm:hidden"
                  rule={false}
                  payments={monthPayments}
                  houses={totals.houses}
                  monthLabel={monthLabel}
                  onClose={() => setShowCollected(false)}
                />
              ) : null
            }
          />
          <Tile
            label={t("Penyewa aktif", "Active renters")}
            value={totals.active}
            // On for all houses; a house part carries the mark when one house is picked.
            pressed={isFocus("aktif", "Semua")}
            onClick={() => focusOn("aktif")}
            note={totals.houses.map((h) => (
              <Part key={h.key} label={h.key} count={h.active} pressed={isFocus("aktif", h.key)} onClick={() => focusOn("aktif", h.key)} />
            ))}
          />
          <Tile
            label={t("Menunggu verifikasi", "Awaiting verification")}
            value={totals.pending}
            tone={totals.pending > 0 ? "wait" : undefined}
            pressed={pendingOn}
            onClick={totals.pending > 0 ? togglePending : undefined}
            note={totals.pending > 0 ? t("Bukti transfer belum dicek", "Transfer proofs to check") : t("Tidak ada", "None")}
          />
        </section>

        {collectedOpen ? (
          <CollectedPanel
            id="terkumpul"
            ref={collectedRef}
            // Hangs straight off the band's bottom line: no second rule.
            className="-mt-3 mx-auto max-w-[44rem] max-sm:hidden"
            rule={false}
            payments={monthPayments}
            houses={totals.houses}
            monthLabel={monthLabel}
            onClose={() => setShowCollected(false)}
          />
        ) : null}
      </div>

      <section ref={tableRef} className="scroll-mt-4">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
          <h2 className="display text-[1.6rem] text-ink">{t("Penyewa", "Renters")}</h2>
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
  below,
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
  /** Rendered under the tile's figure, across it (the phone's Terkumpul list). */
  below?: ReactNode;
}) {
  const color = tone === "late" ? "text-late" : tone === "ok" ? "text-ok" : tone === "wait" ? "text-wait" : "text-ink";
  const on = pressed || expanded;
  // "On" (its filter applied, or its list open) is the well pill of the nav and house tabs, in ink; hover inks the label.
  const labelCls = `-ml-2 flex min-h-8 items-center gap-1.5 rounded-md px-2 text-left text-[0.85rem] font-medium ${
    pressed ? "bg-well font-semibold text-ink" : expanded ? "font-semibold text-ink" : tone === "late" ? "text-late" : onClick ? "text-muted group-hover/tile:text-ink" : "text-muted"
  }`;
  const labelBody = (
    <>
      {tone === "late" ? <span className="size-2 shrink-0 rounded-full border-2 border-late" aria-hidden="true" /> : null}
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
          className={`size-3 shrink-0 transition-transform motion-reduce:transition-none ${on ? "text-ink" : "text-faint group-hover/tile:text-ink"} ${
            expanded === undefined ? "" : expanded ? "-rotate-90" : "rotate-90"
          }`}
        >
          {/* A filter that is on clears with the same tap: its chevron becomes a cross. */}
          {pressed ? <path d="m4 4 8 8M12 4l-8 8" /> : <path d="m6 3 5 5-5 5" />}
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
        <div className="col-start-1 row-start-2 flex flex-wrap items-center gap-x-1 text-[0.85rem] leading-snug text-muted sm:row-start-3 sm:mt-1.5 [&>*]:relative [&>*+*]:before:absolute [&>*+*]:before:-left-[0.125rem] [&>*+*]:before:-translate-x-1/2 [&>*+*]:before:text-faint [&>*+*]:before:content-['·']">
          {note}
        </div>
      ) : null}
      {below ? <div className="relative z-10 col-span-2 row-start-3 sm:col-span-1 sm:row-start-4">{below}</div> : null}
    </div>
  );
}

/**
 * This month's approved payments, opened from the "Terkumpul" figure: ruled
 * lines hanging off the band (no card), newest first. The figure above already
 * gives the total, so the list ends without repeating it.
 */
function CollectedPanel({
  id,
  ref,
  className,
  payments,
  houses,
  monthLabel,
  onClose,
  rule = true,
}: {
  id: string;
  /** Its own ink rule on top; off where it sits on the band's bottom line. */
  rule?: boolean;
  ref?: React.Ref<HTMLElement>;
  className: string;
  payments: Linked<PublicPaymentRow>[];
  houses: OverviewTotals["houses"];
  monthLabel: string;
  onClose: () => void;
}) {
  const t = useT();
  const lang = useLang();
  const split = houses.filter((h) => h.collected > 0);
  const [all, setAll] = useState(false);
  const LATEST = 6;
  const shown = all ? payments : payments.slice(0, LATEST);
  return (
    <section id={id} ref={ref} className={`slip-in scroll-mt-4 ${rule ? "border-t-[1.5px] border-ink" : ""} ${className}`} aria-label={t(`Terkumpul ${monthLabel}`, `Collected in ${monthLabel}`)}>
      <div className="flex items-center justify-between gap-3 py-2.5">
        <p className="min-w-0 text-[0.9rem] text-muted">
          <span className="font-semibold text-ink">{t(`Terkumpul ${monthLabel}`, `Collected in ${monthLabel}`)}</span>
          {" · "}
          <span className="tabular">{payments.length}</span> {t("pembayaran", payments.length === 1 ? "payment" : "payments")}
          {split.length > 1
            ? split.map((h) => (
                <span key={h.key} className="whitespace-nowrap">
                  {" · "}
                  {h.key} <span className="tabular">{formatMoney(h.collected)}</span>
                </span>
              ))
            : null}
        </p>
        <button
          type="button"
          onClick={onClose}
          className="-mr-2 grid size-10 shrink-0 place-items-center rounded-md text-muted hover:bg-well hover:text-ink"
          aria-label={t("Tutup rincian", "Close details")}
        >
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true" className="size-4">
            <path d="m4 4 8 8M12 4l-8 8" />
          </svg>
        </button>
      </div>
      <ul className="divide-y divide-line border-t border-line sm:border-b">
        {shown.map((p) => (
          <li key={p.id}>
            <Link
              href={p.href}
              className="group grid grid-cols-[3.75rem_minmax(0,1fr)_auto] items-baseline gap-x-3 py-3 hover:bg-well/60 active:bg-well sm:grid-cols-[5rem_minmax(0,1fr)_auto]"
            >
              <span className="tabular text-[0.92rem] text-ink-2">{formatDateShort(p.tanggal, lang)}</span>
              <span className="min-w-0">
                <span className="block truncate font-semibold group-hover:underline">{p.nama}</span>
                <span className="block text-[0.85rem] text-muted">
                  {p.rumah !== "-" ? `${p.rumah} · ` : ""}
                  {p.untuk === "utang_lama" ? t("Cicilan tunggakan lama", "Old arrears instalment") : t("Sewa", "Rent")} · {p.metode === "tunai" ? t("tunai", "cash") : t("transfer", "transfer")}
                </span>
              </span>
              <span className="numeral text-[1.3rem] text-ok">{formatMoney(p.jumlah)}</span>
            </Link>
          </li>
        ))}
      </ul>
      {payments.length > LATEST && !all ? (
        <button type="button" onClick={() => setAll(true)} className="-ml-2 mt-1 inline-flex min-h-10 items-center rounded-md px-2 text-[0.92rem] font-semibold text-ink hover:bg-well">
          {t("Lihat semua", "See all")} ({payments.length})
        </button>
      ) : null}
    </section>
  );
}

/** A part of a summary figure ("Lama $600", "SB3 5") that filters the table to just that part. */
function Part({ label, amount, count, pressed, onClick }: { label: string; amount?: number; count?: number; pressed: boolean; onClick: () => void }) {
  const figure = <span className="tabular text-ink">{amount !== undefined ? formatMoney(amount) : count}</span>;
  if (!(amount ?? count))
    return (
      <span className="px-1.5 whitespace-nowrap first:-ml-1.5">
        {label} {figure}
      </span>
    );
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={pressed}
      className={`relative z-10 inline-flex min-h-8 items-center gap-1 rounded-md px-1.5 whitespace-nowrap transition-colors first:-ml-1.5 hover:text-ink ${
        pressed ? "bg-well font-semibold text-ink" : ""
      }`}
    >
      <span>{label}</span> {figure}
      {pressed ? (
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true" className="ml-0.5 size-3">
          <path d="m4 4 8 8M12 4l-8 8" />
        </svg>
      ) : null}
    </button>
  );
}
