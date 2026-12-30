"use client";

import Link from "next/link";
import { useState } from "react";
import { inputCls } from "@/components/styles";
import { useLang, useT } from "@/components/Lang";
import { RoomCode } from "@/components/OverviewTable";
import { Panel, StatusBadge, tableCls, tdCls, thCls, theadCls } from "@/components/ui";
import { formatDate, formatMoney } from "@/lib/format";
import { frequencyLabel } from "@/lib/types";
import type { Translate } from "@/lib/i18n/shared";
import type { PublicRenterRow } from "@/lib/view";

/** Admin list rows: the public row plus the WhatsApp number. */
export type AdminRenterRow = PublicRenterRow & { noWa: string };

function Amount({ r }: { r: AdminRenterRow }) {
  const t = useT();
  const old =
    r.oldDebt > 0 ? (
      <span className="block text-sm font-normal text-muted">
        {t("tunggakan lama", "old arrears")} <span className="tabular">{formatMoney(r.oldDebt)}</span>
      </span>
    ) : null;
  if (r.overdue > 0)
    return (
      <span>
        <span className="numeral block text-[1.3rem] text-late">{formatMoney(r.overdue)}</span>
        <span className="mt-0.5 block text-sm text-muted">{t(`${r.overdueWeeks} minggu`, `${r.overdueWeeks} week${r.overdueWeeks === 1 ? "" : "s"}`)}</span>
        {old}
      </span>
    );
  if (r.credit > 0)
    return (
      <span className="text-ok">
        {t("kredit", "credit")} <span className="numeral text-[1.3rem]">{formatMoney(r.credit)}</span>
        {old}
      </span>
    );
  return old ? <span>–{old}</span> : <span className="text-muted">–</span>;
}

function phoneText(r: AdminRenterRow, t: Translate) {
  return r.noWa ? `+${r.noWa}` : t("tanpa nomor WA", "no WhatsApp number");
}

function RenterTable({ rows }: { rows: AdminRenterRow[] }) {
  const t = useT();
  const lang = useLang();
  return (
    <Panel className="overflow-hidden">
      {/* Phones: stacked rows */}
      <ul className="divide-y divide-line md:hidden">
        {rows.map((r) => (
          <li key={r.id}>
            <Link href={`/sb-management/admin/penyewa/${r.id}`} className="block px-4 py-3.5 active:bg-well">
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-3">
                  <RoomCode r={r} className="mt-0.5" />
                  <div className="min-w-0">
                    <div className="font-semibold">{r.nama}</div>
                    <div className="text-sm text-muted">
                      <span className="tabular">{formatMoney(r.tarif)}</span>{t("/mgg", "/wk")} · {frequencyLabel(r.frekuensi, lang)}
                    </div>
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <Amount r={r} />
                </div>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted">
                <StatusBadge status={r.status} oldDebt={r.oldDebt > 0} />
                <span>{phoneText(r, t)}</span>
              </div>
            </Link>
          </li>
        ))}
      </ul>

      {/* Wider screens: four columns, room/rate/frequency under the name so nothing is cut off */}
      <table className={`${tableCls} hidden table-fixed md:table`}>
        <colgroup>
          <col className="w-[6.5rem]" />
          <col />
          <col className="w-[9rem]" />
          <col className="w-[11rem]" />
          <col className="w-[13rem]" />
        </colgroup>
        <thead className={theadCls}>
          <tr>
            <th className={thCls}>{t("Kamar", "Room")}</th>
            <th className={thCls}>{t("Penyewa", "Renter")}</th>
            <th className={`${thCls} whitespace-nowrap`}>{t("Lunas s/d", "Paid up to")}</th>
            <th className={`${thCls} text-right`}>{t("Tunggakan", "Overdue")}</th>
            <th className={thCls}>Status</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((r) => (
            <tr key={r.id} className="group relative hover:bg-well/70">
              <td className={tdCls}>
                <RoomCode r={r} />
              </td>
              <td className={tdCls}>
                <Link href={`/sb-management/admin/penyewa/${r.id}`} className="font-semibold after:absolute after:inset-0 group-hover:text-ink">
                  {r.nama}
                </Link>
                <div className="text-sm text-muted">
                  <span className="tabular">{formatMoney(r.tarif)}</span>{t("/mgg", "/wk")} · {frequencyLabel(r.frekuensi, lang)}
                </div>
                <div className="text-sm text-muted">{phoneText(r, t)}</div>
              </td>
              <td className={`${tdCls} tabular whitespace-nowrap text-ink`}>{r.paidUntil ? formatDate(r.paidUntil, lang) : "–"}</td>
              <td className={`${tdCls} text-right`}>
                <Amount r={r} />
              </td>
              <td className={`${tdCls} whitespace-nowrap`}>
                <StatusBadge status={r.status} oldDebt={r.oldDebt > 0} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  );
}

/** The admin renter list with a name/number search; moved-out renters in their own section. */
export function RenterList({ rows }: { rows: AdminRenterRow[] }) {
  const t = useT();
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const digits = q.replace(/\D/g, "");
  const shown = q ? rows.filter((r) => r.nama.toLowerCase().includes(q) || (digits.length >= 3 && r.noWa.includes(digits))) : rows;
  const active = shown.filter((r) => r.status !== "keluar");
  const left = shown.filter((r) => r.status === "keluar");

  return (
    <div className="space-y-8">
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={t("Cari nama atau nomor WA…", "Search name or number…")}
        aria-label={t("Cari penyewa", "Search renters")}
        className={`${inputCls} sm:max-w-sm`}
      />
      {active.length ? (
        <RenterTable rows={active} />
      ) : (
        <Panel className="px-5 py-10 text-center text-muted">
          {q ? t("Tidak ada penyewa yang cocok.", "No matching renters.") : t("Belum ada penyewa.", "No renters yet.")}
        </Panel>
      )}
      {left.length ? (
        <section>
          <h2 className="mb-3 display text-[1.45rem] text-ink-2">{t(`Sudah keluar (${left.length})`, `Moved out (${left.length})`)}</h2>
          <RenterTable rows={left} />
        </section>
      ) : null}
    </div>
  );
}
