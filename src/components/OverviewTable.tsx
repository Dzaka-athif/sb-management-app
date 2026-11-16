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

const AVATAR: Record<DisplayStatus, string> = {
  lunas: "bg-ok-soft text-ok-ink",
  terlambat: "bg-late-soft text-late-ink",
  menunggu: "bg-wait-soft text-wait-ink",
  keluar: "bg-out-soft text-out-ink",
};

/** Moved-out renters stay in the default list while they still owe rent or old debt. */
function owesMoney(r: PublicRenterRow) {
  return r.overdue > 0 || r.oldDebt > 0;
}

function initials(name: string) {
  const parts = name.replace(/[()]/g, " ").split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase();
}

function Avatar({ r }: { r: PublicRenterRow }) {
  return (
    <span className={`grid size-9 shrink-0 place-items-center rounded-full text-sm font-semibold ${AVATAR[r.status]}`} aria-hidden="true">
      {initials(r.nama)}
    </span>
  );
}

function Owed({ r }: { r: PublicRenterRow }) {
  if (r.overdue > 0)
    return (
      <>
        <div className="tabular font-semibold text-late">{formatMoney(r.overdue)}</div>
        <div className="text-sm text-muted">{r.overdueWeeks} minggu</div>
        {r.oldDebt > 0 ? <div className="text-sm text-muted">+ tunggakan lama {formatMoney(r.oldDebt)}</div> : null}
      </>
    );
  if (r.status === "keluar") return <div className="text-sm text-muted">Keluar{r.oldDebt > 0 ? ` · tunggakan lama ${formatMoney(r.oldDebt)}` : ""}</div>;
  return (
    <>
      <div className="tabular font-medium text-ink">{r.paidUntil ? formatDate(r.paidUntil) : "–"}</div>
      <div className="text-sm text-muted">{r.credit > 0 ? `kredit ${formatMoney(r.credit)}` : "lunas s/d"}</div>
      {r.oldDebt > 0 ? <div className="text-sm text-muted">tunggakan lama {formatMoney(r.oldDebt)}</div> : null}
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
    <div className="overflow-hidden rounded-xl border border-line bg-white">
      {/* Toolbar */}
      <div className="flex flex-col gap-2 border-b border-line p-3 sm:flex-row sm:items-center">
        <div className="flex rounded-lg bg-paper p-1" role="group" aria-label="Pilih rumah">
          {(["Semua", "SB3", "SB7"] as const).map((h) => (
            <button
              key={h}
              type="button"
              onClick={() => setHouse(h)}
              aria-pressed={house === h}
              className={`flex-1 rounded-md px-3.5 py-1.5 text-sm font-medium transition sm:flex-none ${
                house === h ? "bg-white text-ink shadow-xs ring-1 ring-line" : "text-muted hover:text-ink"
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
        <p className="py-12 text-center text-muted">Tidak ada penyewa yang cocok.</p>
      ) : (
        <>
          {/* Phones */}
          <ul className="divide-y divide-line md:hidden">
            {filtered.map((r) => (
              <li key={r.id}>
                <Link href={`${basePath}/${r.id}`} className="flex gap-3 px-4 py-3.5 active:bg-paper">
                  <Avatar r={r} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="leading-snug font-semibold">{r.nama}</div>
                        <div className="text-sm text-muted">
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
            <thead className="border-b border-line text-sm text-muted">
              <tr>
                <th className="py-2.5 pr-4 pl-5 font-medium">Penyewa</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
                <th className="px-4 py-2.5 font-medium">8 minggu terakhir</th>
                <th className="px-4 py-2.5 font-medium">Frekuensi</th>
                <th className="py-2.5 pr-5 pl-4 text-right font-medium">Tunggakan / lunas s/d</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {filtered.map((r) => (
                <tr key={r.id} className="group relative hover:bg-paper/60">
                  <td className="py-3 pr-4 pl-5">
                    <div className="flex items-center gap-3">
                      <Avatar r={r} />
                      <div className="min-w-0">
                        <Link href={`${basePath}/${r.id}`} className="font-semibold after:absolute after:inset-0 group-hover:text-brand">
                          {r.nama}
                        </Link>
                        <div className="text-sm text-muted">
                          {r.rumah} · {r.kamar} · {formatMoney(r.tarif)}/mgg
                        </div>
                      </div>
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
