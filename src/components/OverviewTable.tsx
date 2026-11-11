"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { DisplayStatus } from "@/lib/billing/engine";
import { formatDate, formatMoney } from "@/lib/format";
import { FREQUENCY_LABEL } from "@/lib/types";
import type { PublicRenterRow } from "@/lib/view";
import { inputCls, selectCls } from "./styles";
import { StatusIcon, statusLabel } from "./ui";
import { MiniStrip } from "./WeekStrip";

const ICON_BG: Record<DisplayStatus, string> = {
  lunas: "bg-ok-soft text-ok-ink",
  terlambat: "bg-late-soft text-late-ink",
  menunggu: "bg-wait-soft text-wait-ink",
  keluar: "bg-out-soft text-out-ink",
};

type HouseFilter = "Semua" | "SB3" | "SB7";
type StatusFilter = "semua" | DisplayStatus;

const STATUS_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: "semua", label: "Semua status" },
  { value: "terlambat", label: "Terlambat" },
  { value: "menunggu", label: "Menunggu verifikasi" },
  { value: "lunas", label: "Lunas" },
  { value: "keluar", label: "Keluar" },
];

export function OverviewTable({ rows, basePath = "/penyewa" }: { rows: PublicRenterRow[]; basePath?: string }) {
  const [house, setHouse] = useState<HouseFilter>("Semua");
  const [status, setStatus] = useState<StatusFilter>("semua");
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter(
      (r) =>
        (house === "Semua" || r.rumah === house) &&
        (status === "semua" ? r.status !== "keluar" || q !== "" : r.status === status) &&
        (!q || r.nama.toLowerCase().includes(q)),
    );
  }, [rows, house, status, query]);

  return (
    <div>
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="flex rounded-lg border border-line bg-white p-1" role="group" aria-label="Pilih rumah">
          {(["Semua", "SB3", "SB7"] as const).map((h) => (
            <button
              key={h}
              type="button"
              onClick={() => setHouse(h)}
              aria-pressed={house === h}
              className={`flex-1 rounded-md px-4 py-2 font-medium transition sm:flex-none ${
                house === h ? "bg-ink text-white" : "text-muted hover:text-ink"
              }`}
            >
              {h}
            </button>
          ))}
        </div>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value as StatusFilter)}
          className={`${selectCls} sm:w-auto`}
          aria-label="Filter status"
        >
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
          className={`${inputCls} sm:flex-1`}
          aria-label="Cari nama"
        />
      </div>

      {filtered.length === 0 ? (
        <p className="rounded-xl border border-line bg-white py-10 text-center text-muted">Tidak ada penyewa yang cocok.</p>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-white">
          {filtered.map((r) => (
            <li key={r.id}>
              <Link
                href={`${basePath}/${r.id}`}
                className="flex items-center gap-3 px-3.5 py-3.5 transition-colors hover:bg-paper active:bg-paper sm:gap-4 sm:px-4 sm:py-4"
              >
                <span className={`grid size-8 shrink-0 place-items-center self-start rounded-full sm:size-9 sm:self-center ${ICON_BG[r.status]}`}>
                  <StatusIcon status={r.status} className="size-[1.1rem] sm:size-5" />
                  <span className="sr-only">{statusLabel(r.status)}</span>
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    <span className="text-lg leading-snug font-semibold">{r.nama}</span>
                  </div>
                  <div className="text-[0.95rem] text-muted">
                    {r.rumah} · {r.kamar}
                    <span className="hidden sm:inline">
                      {" "}
                      · {formatMoney(r.tarif)}/minggu · {FREQUENCY_LABEL[r.frekuensi]}
                    </span>
                  </div>
                  <div className="mt-2 md:hidden">
                    <MiniStrip weeks={r.recentWeeks} />
                  </div>
                </div>
                <div className="hidden shrink-0 md:block">
                  <MiniStrip weeks={r.recentWeeks} />
                </div>
                <div className="shrink-0 self-start text-right sm:w-32 sm:self-center">
                  {r.overdue > 0 ? (
                    <>
                      <div className="tabular text-lg font-semibold text-late">{formatMoney(r.overdue)}</div>
                      <div className="text-sm text-late-ink">{r.overdueWeeks} minggu</div>
                    </>
                  ) : r.status === "keluar" ? (
                    <div className="text-[0.95rem] text-muted">Keluar</div>
                  ) : (
                    <>
                      <div className="text-sm text-muted">Lunas s/d</div>
                      <div className="font-medium">{r.paidUntil ? formatDate(r.paidUntil) : "–"}</div>
                    </>
                  )}
                  {r.status === "menunggu" ? <div className="text-sm text-wait-ink">menunggu cek</div> : null}
                </div>
                <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" className="hidden size-5 shrink-0 text-muted sm:block">
                  <path
                    fillRule="evenodd"
                    d="M6.22 4.22a.75.75 0 0 1 1.06 0l3.25 3.25a.75.75 0 0 1 0 1.06l-3.25 3.25a.75.75 0 0 1-1.06-1.06L8.94 8 6.22 5.28a.75.75 0 0 1 0-1.06Z"
                    clipRule="evenodd"
                  />
                </svg>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-sm text-muted">
        {status === "semua" && !query ? "Penyewa yang sudah keluar disembunyikan. Pilih status “Keluar” untuk melihatnya." : null}
      </p>
    </div>
  );
}
