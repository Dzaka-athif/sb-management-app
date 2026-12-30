import type { DateStr } from "./dates";
import type { CashHandover, OtherCash, Payment } from "./types";

/**
 * Cash the admin holds (spec §7.5): every approved cash payment, plus cash
 * noted by hand from outside the app, minus what was marked as transferred.
 *
 * A transfer keeps the amount it took from each item, so a payment that is
 * corrected, split or cancelled afterwards leaves the difference here (negative
 * when more was transferred than the payment is now worth).
 */
export interface CashItem {
  id: string;
  renterId: string;
  date: DateStr;
  note: string;
  /** From outside the app (TunaiLain), so it can be removed here. */
  other: boolean;
  /** What the item is worth now (0 once cancelled). */
  amount: number;
  /** Already marked as transferred. */
  transferred: number;
  /** Still held: `amount - transferred`, never 0 in `held`. */
  remaining: number;
}

const cents = (n: number) => Math.round(n * 100);

export function sumMoney(amounts: number[]): number {
  return amounts.reduce((s, n) => s + cents(n), 0) / 100;
}

export function cashHeld(payments: Payment[], other: OtherCash[], handovers: CashHandover[]): { items: CashItem[]; total: number } {
  const taken = new Map<string, number>();
  for (const h of handovers) {
    if (h.dibatalkan_pada) continue;
    for (const part of h.rincian) taken.set(part.id, (taken.get(part.id) ?? 0) + cents(part.jumlah));
  }
  const item = (x: Omit<CashItem, "transferred" | "remaining">): CashItem => {
    const t = taken.get(x.id) ?? 0;
    return { ...x, transferred: t / 100, remaining: (cents(x.amount) - t) / 100 };
  };
  const items = [
    ...payments.map((p) =>
      item({
        id: p.id,
        renterId: p.penyewa_id,
        date: p.tanggal_bayar,
        note: "",
        other: false,
        amount: p.metode === "tunai" && p.status === "disetujui" ? p.jumlah : 0,
      }),
    ),
    ...other.map((o) =>
      item({ id: o.id, renterId: o.penyewa_id, date: o.tanggal, note: o.catatan, other: true, amount: o.dibatalkan_pada ? 0 : o.jumlah }),
    ),
  ]
    .filter((x) => x.remaining !== 0)
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  return { items, total: sumMoney(items.map((x) => x.remaining)) };
}
