"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { DisplayStatus } from "@/lib/billing/engine";
import { formatDate, formatMoney } from "@/lib/format";
import { FREQUENCY_LABEL } from "@/lib/types";
import type { PublicRenterRow } from "@/lib/view";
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
      <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="flex rounded-xl border border-line bg-white p-1" role="group" aria-label="Pilih rumah">
          {(["Semua", "SB3", "SB7"] as const).map((h) => (
            <button
              key={h}
              type="button"
              onClick={() => setHouse(h)}
              aria-pressed={house === h}
              className={`flex-1 rounded-lg px-4 py-2 font-semibold sm:flex-none ${house === h ? "bg-brand text-white" : "text-ink hover:bg-paper"}`}
            >
              {h}
            </button>
          ))}
        </div>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value as StatusFilter)}
          className="rounded-xl border border-line bg-white px-3 py-3"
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
          className="flex-1 rounded-xl border border-line bg-white px-3 py-3"
          aria-label="Cari nama"
        />
      </div>

      {filtered.length === 0 ? (
        <p className="rounded-2xl border border-line bg-white p-6 text-center text-muted">Tidak ada penyewa yang cocok.</p>
      ) : (
        <>
          {/* Mobile: cards */}
          <ul className="space-y-3 md:hidden">
            {filtered.map((r) => (
              <li key={r.id}>
                <Link
                  href={`${basePath}/${r.id}`}
                  className="block rounded-2xl border border-line bg-white p-4 shadow-sm active:bg-paper"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-lg font-bold">{r.nama}</div>
                      <div className="text-muted">
                        {r.rumah} · {r.kamar} · {formatMoney(r.tarif)}/minggu
                      </div>
                    </div>
                    <StatusBadge status={r.status} />
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2 text-base">
                    <div>
                      <div className="text-sm text-muted">Lunas s/d</div>
                      <div className="font-semibold">{r.paidUntil ? formatDate(r.paidUntil) : "Belum ada"}</div>
                    </div>
                    <div>
                      <div className="text-sm text-muted">Tunggakan</div>
                      <div className={`tabular font-semibold ${r.overdue > 0 ? "text-late" : ""}`}>
                        {r.overdue > 0 ? `${formatMoney(r.overdue)} (${r.overdueWeeks} mgg)` : "-"}
                      </div>
                    </div>
                  </div>
                </Link>
              </li>
            ))}
          </ul>

          {/* Desktop: table */}
          <div className="hidden overflow-hidden rounded-2xl border border-line bg-white shadow-sm md:block">
            <table className="w-full text-left">
              <thead className="bg-paper text-sm text-muted">
                <tr>
                  <th className="px-4 py-3 font-semibold">Nama</th>
                  <th className="px-4 py-3 font-semibold">Rumah / Kamar</th>
                  <th className="px-4 py-3 font-semibold">Tarif</th>
                  <th className="px-4 py-3 font-semibold">Frekuensi</th>
                  <th className="px-4 py-3 font-semibold">Lunas s/d</th>
                  <th className="px-4 py-3 text-right font-semibold">Tunggakan</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((r) => (
                  <tr key={r.id} className="border-t border-line hover:bg-paper">
                    <td className="px-4 py-3">
                      <Link href={`${basePath}/${r.id}`} className="font-semibold text-brand underline-offset-2 hover:underline">
                        {r.nama}
                      </Link>
                    </td>
                    <td className="px-4 py-3">
                      {r.rumah} – {r.kamar}
                    </td>
                    <td className="tabular px-4 py-3">{formatMoney(r.tarif)}</td>
                    <td className="px-4 py-3">{FREQUENCY_LABEL[r.frekuensi]}</td>
                    <td className="px-4 py-3">{r.paidUntil ? formatDate(r.paidUntil) : "Belum ada"}</td>
                    <td className={`tabular px-4 py-3 text-right font-semibold ${r.overdue > 0 ? "text-late" : "text-muted"}`}>
                      {r.overdue > 0 ? (
                        <>
                          {formatMoney(r.overdue)}
                          <span className="block text-sm font-normal">{r.overdueWeeks} minggu</span>
                        </>
                      ) : r.credit > 0 ? (
                        <span className="font-normal text-ok">kredit {formatMoney(r.credit)}</span>
                      ) : (
                        "-"
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={r.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <p className="mt-2 text-sm text-muted">
        {status === "semua" && !query ? "Penyewa yang sudah keluar disembunyikan. Pilih status “Keluar” untuk melihatnya." : null}
      </p>
    </div>
  );
}
