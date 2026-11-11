"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { DisplayStatus } from "@/lib/billing/engine";
import { formatDate, formatMoney } from "@/lib/format";
import { FREQUENCY_LABEL } from "@/lib/types";
import type { PublicRenterRow } from "@/lib/view";
import { inputCls } from "./ActionForm";
import { StatusBadge } from "./ui";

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
        <div className="flex rounded-lg bg-paper p-1" role="group" aria-label="Pilih rumah">
          {(["Semua", "SB3", "SB7"] as const).map((h) => (
            <button
              key={h}
              type="button"
              onClick={() => setHouse(h)}
              aria-pressed={house === h}
              className={`flex-1 rounded-md px-4 py-2 font-medium transition sm:flex-none ${
                house === h ? "bg-white text-ink shadow-sm ring-1 ring-line" : "text-muted hover:text-ink"
              }`}
            >
              {h}
            </button>
          ))}
        </div>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value as StatusFilter)}
          className={`${inputCls} sm:w-auto`}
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
        <p className="border-y border-line py-10 text-center text-muted">Tidak ada penyewa yang cocok.</p>
      ) : (
        <>
          {/* Mobile: divided list */}
          <ul className="divide-y divide-line border-y border-line md:hidden">
            {filtered.map((r) => (
              <li key={r.id}>
                <Link href={`${basePath}/${r.id}`} className="-mx-2 flex flex-col gap-2 rounded-lg px-2 py-4 active:bg-paper">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-lg font-semibold">{r.nama}</div>
                      <div className="text-muted">
                        {r.rumah} · {r.kamar} · {formatMoney(r.tarif)}/minggu
                      </div>
                    </div>
                    {r.overdue > 0 ? (
                      <div className="shrink-0 text-right">
                        <div className="tabular text-lg font-semibold text-late">{formatMoney(r.overdue)}</div>
                        <div className="text-sm text-late">{r.overdueWeeks} minggu</div>
                      </div>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
                    <StatusBadge status={r.status} />
                    <span>
                      Lunas s/d <span className="font-medium text-ink-2">{r.paidUntil ? formatDate(r.paidUntil) : "belum ada"}</span>
                      {r.credit > 0 ? <span className="text-ok"> · kredit {formatMoney(r.credit)}</span> : null}
                    </span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>

          {/* Desktop: table */}
          <div className="hidden md:block">
            <table className="w-full text-left">
              <thead className="text-muted">
                <tr className="border-b border-line-strong">
                  <th className="py-3 pr-4 font-medium">Nama</th>
                  <th className="px-4 py-3 font-medium">Rumah / Kamar</th>
                  <th className="px-4 py-3 font-medium">Tarif</th>
                  <th className="px-4 py-3 font-medium">Frekuensi</th>
                  <th className="px-4 py-3 font-medium">Lunas s/d</th>
                  <th className="px-4 py-3 text-right font-medium">Tunggakan</th>
                  <th className="py-3 pl-4 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filtered.map((r) => (
                  <tr key={r.id} className="group">
                    <td className="py-4 pr-4">
                      <Link href={`${basePath}/${r.id}`} className="font-semibold group-hover:underline underline-offset-4">
                        {r.nama}
                      </Link>
                    </td>
                    <td className="px-4 py-4 text-ink-2">
                      {r.rumah} · {r.kamar}
                    </td>
                    <td className="tabular px-4 py-4 text-ink-2">{formatMoney(r.tarif)}</td>
                    <td className="px-4 py-4 text-ink-2">{FREQUENCY_LABEL[r.frekuensi]}</td>
                    <td className="px-4 py-4 text-ink-2">{r.paidUntil ? formatDate(r.paidUntil) : "Belum ada"}</td>
                    <td className={`tabular px-4 py-4 text-right font-semibold ${r.overdue > 0 ? "text-late" : "text-muted"}`}>
                      {r.overdue > 0 ? (
                        <>
                          {formatMoney(r.overdue)}
                          <span className="block text-sm font-normal">{r.overdueWeeks} minggu</span>
                        </>
                      ) : r.credit > 0 ? (
                        <span className="font-normal text-ok">kredit {formatMoney(r.credit)}</span>
                      ) : (
                        "–"
                      )}
                    </td>
                    <td className="py-4 pl-4">
                      <StatusBadge status={r.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <p className="mt-3 text-sm text-muted">
        {status === "semua" && !query ? "Penyewa yang sudah keluar disembunyikan. Pilih status “Keluar” untuk melihatnya." : null}
      </p>
    </div>
  );
}
