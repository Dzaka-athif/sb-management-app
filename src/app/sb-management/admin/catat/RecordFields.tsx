"use client";

import { useState, type ReactNode } from "react";
import { RowField } from "@/components/ActionForm";
import { useLang, useT } from "@/components/Lang";
import { inputCls, selectCls } from "@/components/styles";
import { formatDate, formatMoney } from "@/lib/format";
import type { Pair } from "@/lib/i18n/shared";

/** What the form needs to know about each renter (computed on the server). */
export interface RenterOption {
  id: string;
  label: string;
  movedOut: boolean;
  tarif: number;
  overdue: number;
  overdueWeeks: number;
  credit: number;
  paidUntil: string | null;
  oldDebt: number;
  /** Unpaid amounts in the order a rent payment fills them: earlier arrears first, then week by week. */
  queue: { label: Pair; remaining: number }[];
}

/** Which weeks a rent payment of `amount` would cover (oldest first), like the billing engine. */
function preview(queue: RenterOption["queue"], amount: number) {
  let left = Math.round(amount * 100);
  const lines: { label: Pair; short: number }[] = [];
  for (const q of queue) {
    if (left <= 0) break;
    const need = Math.round(q.remaining * 100);
    const take = Math.min(need, left);
    left -= take;
    lines.push({ label: q.label, short: (need - take) / 100 });
  }
  return { lines, credit: left > 0 ? left / 100 : 0 };
}

function Chip({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-md border border-line-strong bg-surface px-3 py-2 text-sm font-medium text-ink-2 hover:bg-well"
    >
      {children}
    </button>
  );
}

/** Renter, "untuk" and amount, with the renter's balance, quick amounts and a preview of the weeks covered. */
export function RecordFields({ renters, preselect, oldDebtHint }: { renters: RenterOption[]; preselect: string; oldDebtHint: ReactNode }) {
  const t = useT();
  const lang = useLang();
  const [renterId, setRenterId] = useState(preselect);
  const [untuk, setUntuk] = useState("sewa");
  const [amount, setAmount] = useState("");
  const r = renters.find((x) => x.id === renterId);
  const value = Number(amount.replace(",", "."));
  const p = r && untuk === "sewa" && value > 0 ? preview(r.queue, value) : null;

  return (
    <>
      <RowField label={t("Penyewa", "Renter")}>
        <select name="penyewa_id" required value={renterId} onChange={(e) => setRenterId(e.target.value)} className={selectCls}>
          <option value="">{t("— Pilih penyewa —", "Choose a renter")}</option>
          {renters.map((x) => (
            <option key={x.id} value={x.id}>
              {x.label}
              {x.movedOut ? t(" — keluar", " · moved out") : ""}
            </option>
          ))}
        </select>
      </RowField>

      {r ? (
        <div className="py-5 sm:grid sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:gap-8">
          <span className="hidden sm:block" />
          <div className="rounded-md bg-well px-4 py-3 text-[0.95rem]">
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              <span>
                {t("Lunas s/d", "Paid up to")} <strong>{r.paidUntil ? formatDate(r.paidUntil, lang) : t("belum ada", "nothing yet")}</strong>
              </span>
              <span className={r.overdue > 0 ? "text-late" : "text-ink-2"}>
                {t("Tunggakan", "Overdue")}{" "}
                <strong>
                  {r.overdue > 0
                    ? t(
                        `${formatMoney(r.overdue)} (${r.overdueWeeks} minggu)`,
                        `${formatMoney(r.overdue)} (${r.overdueWeeks} week${r.overdueWeeks === 1 ? "" : "s"})`,
                      )
                    : t("tidak ada", "none")}
                </strong>
              </span>
              {r.credit > 0 ? <span className="text-ok">{t(`Kredit ${formatMoney(r.credit)}`, `Credit ${formatMoney(r.credit)}`)}</span> : null}
              {r.oldDebt > 0 ? <span className="text-ink-2">{t(`Tunggakan lama ${formatMoney(r.oldDebt)}`, `Old arrears ${formatMoney(r.oldDebt)}`)}</span> : null}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <Chip onClick={() => (setUntuk("sewa"), setAmount(String(r.tarif)))}>{t(`1 minggu ${formatMoney(r.tarif)}`, `1 week ${formatMoney(r.tarif)}`)}</Chip>
              {r.overdue > 0 && r.overdue !== r.tarif ? (
                <Chip onClick={() => (setUntuk("sewa"), setAmount(String(r.overdue)))}>
                  {t(`Semua tunggakan ${formatMoney(r.overdue)}`, `All overdue ${formatMoney(r.overdue)}`)}
                </Chip>
              ) : null}
              {r.oldDebt > 0 ? (
                <Chip onClick={() => (setUntuk("utang_lama"), setAmount(String(r.oldDebt)))}>
                  {t(`Lunasi tunggakan lama ${formatMoney(r.oldDebt)}`, `Pay off old arrears ${formatMoney(r.oldDebt)}`)}
                </Chip>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      <RowField label={t("Untuk", "For")} hint={oldDebtHint}>
        <select name="untuk" value={untuk} onChange={(e) => setUntuk(e.target.value)} className={selectCls}>
          <option value="sewa">{t("Sewa", "Rent")}</option>
          <option value="utang_lama">{t("Tunggakan lama", "Old arrears")}</option>
        </select>
      </RowField>
      <RowField
        label={t("Jumlah ($)", "Amount ($)")}
        hint={t("Untuk sewa: dipakai untuk minggu tertua yang belum lunas lebih dulu.", "For rent: goes to the oldest unpaid weeks first.")}
      >
        <input name="jumlah" required inputMode="decimal" placeholder="120" value={amount} onChange={(e) => setAmount(e.target.value)} className={inputCls} />
      </RowField>

      {p ? (
        <div className="py-5 sm:grid sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:gap-8">
          <span className="hidden text-sm text-muted sm:block">{t("Perkiraan yang ditutup", "What it should cover")}</span>
          <ul className="space-y-1 rounded-md border border-line px-4 py-3 text-[0.95rem]">
            <li className="text-sm text-muted sm:hidden">{t("Perkiraan yang ditutup:", "What it should cover:")}</li>
            {p.lines.map((l) => (
              <li key={l.label[0]} className="flex justify-between gap-3">
                <span>{t(...l.label)}</span>
                <span className={l.short ? "text-wait-ink" : "text-ok"}>
                  {l.short ? t(`kurang ${formatMoney(l.short)}`, `${formatMoney(l.short)} short`) : t("lunas", "paid")}
                </span>
              </li>
            ))}
            {p.credit > 0 ? (
              <li className="flex justify-between gap-3">
                <span>{t("Sisa jadi kredit", "Left over as credit")}</span>
                <span className="text-ok">{formatMoney(p.credit)}</span>
              </li>
            ) : null}
          </ul>
        </div>
      ) : null}
    </>
  );
}

/** Cash or transfer: a client component, as its options need the visitor's language as plain text. */
export function MethodSelect() {
  const t = useT();
  return (
    <select name="metode" defaultValue="tunai" className={selectCls}>
      <option value="tunai">{t("Tunai", "Cash")}</option>
      <option value="transfer">Transfer</option>
    </select>
  );
}
