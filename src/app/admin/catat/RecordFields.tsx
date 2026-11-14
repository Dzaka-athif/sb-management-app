"use client";

import { useState } from "react";
import { RowField } from "@/components/ActionForm";
import { inputCls, selectCls } from "@/components/styles";
import { formatDate, formatMoney } from "@/lib/format";

/** What the form needs to know about each renter (computed on the server). */
export interface RenterOption {
  id: string;
  label: string;
  tarif: number;
  overdue: number;
  overdueWeeks: number;
  credit: number;
  paidUntil: string | null;
  oldDebt: number;
  /** Unpaid amounts in the order a rent payment fills them: earlier arrears first, then week by week. */
  queue: { label: string; remaining: number }[];
}

/** Which weeks a rent payment of `amount` would cover (oldest first), like the billing engine. */
function preview(queue: RenterOption["queue"], amount: number) {
  let left = Math.round(amount * 100);
  const lines: { label: string; state: string }[] = [];
  for (const q of queue) {
    if (left <= 0) break;
    const need = Math.round(q.remaining * 100);
    const take = Math.min(need, left);
    left -= take;
    lines.push({ label: q.label, state: take >= need ? "lunas" : `kurang ${formatMoney((need - take) / 100)}` });
  }
  return { lines, credit: left > 0 ? left / 100 : 0 };
}

function Chip({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-full border border-line-strong bg-white px-3 py-1.5 text-sm font-medium text-ink-2 hover:bg-paper"
    >
      {children}
    </button>
  );
}

/** Renter, "untuk" and amount, with the renter's balance, quick amounts and a preview of the weeks covered. */
export function RecordFields({ renters, preselect, oldDebtHint }: { renters: RenterOption[]; preselect: string; oldDebtHint: string }) {
  const [renterId, setRenterId] = useState(preselect);
  const [untuk, setUntuk] = useState("sewa");
  const [amount, setAmount] = useState("");
  const r = renters.find((x) => x.id === renterId);
  const value = Number(amount.replace(",", "."));
  const p = r && untuk === "sewa" && value > 0 ? preview(r.queue, value) : null;

  return (
    <>
      <RowField label="Penyewa">
        <select name="penyewa_id" required value={renterId} onChange={(e) => setRenterId(e.target.value)} className={selectCls}>
          <option value="">— Pilih penyewa —</option>
          {renters.map((x) => (
            <option key={x.id} value={x.id}>
              {x.label}
            </option>
          ))}
        </select>
      </RowField>

      {r ? (
        <div className="py-5 sm:grid sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:gap-8">
          <span className="hidden sm:block" />
          <div className="rounded-xl bg-paper px-4 py-3 text-[0.95rem]">
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              <span>
                Lunas s/d <strong>{r.paidUntil ? formatDate(r.paidUntil) : "belum ada"}</strong>
              </span>
              <span className={r.overdue > 0 ? "text-late" : "text-ink-2"}>
                Tunggakan <strong>{r.overdue > 0 ? `${formatMoney(r.overdue)} (${r.overdueWeeks} minggu)` : "tidak ada"}</strong>
              </span>
              {r.credit > 0 ? <span className="text-ok">Kredit {formatMoney(r.credit)}</span> : null}
              {r.oldDebt > 0 ? <span className="text-ink-2">Tunggakan lama {formatMoney(r.oldDebt)}</span> : null}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <Chip onClick={() => (setUntuk("sewa"), setAmount(String(r.tarif)))}>1 minggu {formatMoney(r.tarif)}</Chip>
              {r.overdue > 0 && r.overdue !== r.tarif ? (
                <Chip onClick={() => (setUntuk("sewa"), setAmount(String(r.overdue)))}>Semua tunggakan {formatMoney(r.overdue)}</Chip>
              ) : null}
              {r.oldDebt > 0 ? (
                <Chip onClick={() => (setUntuk("utang_lama"), setAmount(String(r.oldDebt)))}>Lunasi tunggakan lama {formatMoney(r.oldDebt)}</Chip>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      <RowField label="Untuk" hint={oldDebtHint}>
        <select name="untuk" value={untuk} onChange={(e) => setUntuk(e.target.value)} className={selectCls}>
          <option value="sewa">Sewa</option>
          <option value="utang_lama">Tunggakan lama</option>
        </select>
      </RowField>
      <RowField label="Jumlah ($)" hint="Untuk sewa: dipakai untuk minggu tertua yang belum lunas lebih dulu.">
        <input name="jumlah" required inputMode="decimal" placeholder="120" value={amount} onChange={(e) => setAmount(e.target.value)} className={inputCls} />
      </RowField>

      {p ? (
        <div className="py-5 sm:grid sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:gap-8">
          <span className="hidden text-sm text-muted sm:block">Perkiraan yang ditutup</span>
          <ul className="space-y-1 rounded-xl border border-line px-4 py-3 text-[0.95rem]">
            <li className="text-sm text-muted sm:hidden">Perkiraan yang ditutup:</li>
            {p.lines.map((l) => (
              <li key={l.label} className="flex justify-between gap-3">
                <span>{l.label}</span>
                <span className={l.state === "lunas" ? "text-ok" : "text-wait-ink"}>{l.state}</span>
              </li>
            ))}
            {p.credit > 0 ? (
              <li className="flex justify-between gap-3">
                <span>Sisa jadi kredit</span>
                <span className="text-ok">{formatMoney(p.credit)}</span>
              </li>
            ) : null}
          </ul>
        </div>
      ) : null}
    </>
  );
}
