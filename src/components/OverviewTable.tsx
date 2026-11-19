"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { DisplayStatus } from "@/lib/billing/engine";
import { formatDate, formatMoney } from "@/lib/format";
import { FREQUENCY_LABEL } from "@/lib/types";
import type { PublicRenterRow } from "@/lib/view";
import { inputCls, selectCls } from "./styles";
import { StatusBadge } from "./ui";
import { MiniStrip } from "./WeekStrip";

type HouseFilter = "Semua" | "SB3" | "SB7";
type StatusFilter = "semua" | DisplayStatus;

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
        <div className="tabular text-[1.05rem] font-bold text-late">{formatMoney(r.overdue)}</div>
        <div className="text-sm text-muted">{r.overdueWeeks} minggu</div>
        {r.oldDebt > 0 ? (
          <div className="text-sm text-muted">
            + tunggakan lama <span className="tabular">{formatMoney(r.oldDebt)}</span>
          </div>
        ) : null}
      </>
    );
  if (r.status === "keluar")
    return (
      <div className="text-sm text-muted">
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
      <div className="tabular font-bold text-figure">{r.paidUntil ? formatDate(r.paidUntil) : "–"}</div>
      <div className="text-sm text-muted">
        {r.credit > 0 ? (
          <>
            kredit <span className="tabular">{formatMoney(r.credit)}</span>
          </>
        ) : (
          "lunas s/d"
        )}
      </div>
      {r.oldDebt > 0 ? (
        <div className="text-sm text-muted">
          tunggakan lama <span className="tabular">{formatMoney(r.oldDebt)}</span>
        </div>
      ) : null}
    </>
  );
}

export function OverviewTable({ rows, basePath = "/sb-management/penyewa" }: { rows: PublicRenterRow[]; basePath?: string }) {
  const [house, setHouse] = useState<HouseFilter>("Semua");
  const [status, setStatus] = useState<StatusFilter>("semua");
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter(
      (r) =>
        (house === "Semua" || r.rumah === house) &&
        (status === "semua" ? r.status !== "keluar" || owesMoney(r) || q !== "" : r.status === status) &&
        (!q || r.nama.toLowerCase().includes(q)),
    );
  }, [rows, house, status, query]);
  const hiddenOut = rows.some((r) => r.status === "keluar" && !owesMoney(r));

  return (
    <div className="sheet overflow-hidden">
      {/* Toolbar */}
      <div className="flex flex-col gap-2 border-b border-line-strong bg-paper p-3 sm:flex-row sm:items-center">
        <div className="flex rounded-md border border-line-strong bg-slip p-1" role="group" aria-label="Pilih rumah">
          {(["Semua", "SB3", "SB7"] as const).map((h) => (
            <button
              key={h}
              type="button"
              onClick={() => setHouse(h)}
              aria-pressed={house === h}
              className={`min-h-9 flex-1 rounded-[4px] px-4 py-1.5 font-semibold transition sm:flex-none ${
                house === h ? "bg-sampul text-sampul-ink" : "text-ink-2 hover:text-sampul"
              }`}
            >
              {h}
            </button>
          ))}
        </div>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value as StatusFilter)}
          className={`${selectCls} sm:w-52`}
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
        <p className="py-12 text-center text-ink-2">Tidak ada penyewa yang cocok.</p>
      ) : (
        <>
          {/* Phones */}
          <ul className="divide-y divide-line md:hidden">
            {filtered.map((r) => (
              <li key={r.id}>
                <Link href={`${basePath}/${r.id}`} className="flex gap-3 px-4 py-4 active:bg-paper">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-[1.05rem] leading-snug font-semibold">{r.nama}</div>
                        <div className="text-[0.95rem] text-muted">
                          {r.rumah} · {r.kamar}
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <Owed r={r} />
                      </div>
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-3">
                      <MiniStrip weeks={r.recentWeeks} />
                      <StatusBadge status={r.status} oldDebt={r.oldDebt > 0} />
                    </div>
                  </div>
                </Link>
              </li>
            ))}
          </ul>

          {/* Wider screens */}
          <table className="hidden w-full text-left md:table">
            <thead className="border-b border-line-strong text-[0.8rem] tracking-wider text-muted uppercase">
              <tr>
                <th className="py-2.5 pr-4 pl-5 font-semibold">Penyewa</th>
                <th className="px-4 py-2.5 font-semibold">Status</th>
                <th className="px-4 py-2.5 font-semibold">8 minggu terakhir</th>
                <th className="px-4 py-2.5 font-semibold">Frekuensi</th>
                <th className="py-2.5 pr-5 pl-4 text-right font-semibold">Tunggakan / lunas s/d</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {filtered.map((r) => (
                <tr key={r.id} className="group relative hover:bg-paper/60">
                  <td className="py-3 pr-4 pl-5">
                    <Link href={`${basePath}/${r.id}`} className="text-[1.05rem] font-semibold after:absolute after:inset-0 group-hover:text-sampul group-hover:underline">
                      {r.nama}
                    </Link>
                    <div className="text-[0.95rem] text-muted">
                      {r.rumah} · {r.kamar} · <span className="tabular">{formatMoney(r.tarif)}</span>/mgg
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={r.status} oldDebt={r.oldDebt > 0} />
                  </td>
                  <td className="px-4 py-3">
                    <MiniStrip weeks={r.recentWeeks} />
                  </td>
                  <td className="px-4 py-3 text-ink-2">{FREQUENCY_LABEL[r.frekuensi]}</td>
                  <td className="py-3 pr-5 pl-4 text-right">
                    <Owed r={r} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      {status === "semua" && !query && hiddenOut ? (
        <p className="border-t border-line px-4 py-2.5 text-sm text-muted">
          Penyewa yang sudah keluar dan sudah lunas disembunyikan. Pilih status “Keluar” untuk melihat semuanya.
        </p>
      ) : null}
    </div>
  );
}
