import type { HistoryWeek, Payment } from "./types";

/** A history week after old-debt payments are applied, with how it got paid. */
export interface FilledHistoryWeek extends HistoryWeek {
  /** Dates of the old-debt payments that paid (part of) this week, oldest first. */
  dibayar_cicilan: string[];
}

const cents = (n: number) => Math.round(n * 100);

/**
 * Apply a renter's approved old-debt payments (`untuk: "utang_lama"`) to their
 * unpaid old-sheet weeks, oldest week first and oldest payment first, as the
 * admin used to do by hand in the sheet. Display only: the stored history and
 * the old-debt balance are not changed. Money beyond the unpaid weeks is left over.
 */
export function applyOldDebtPayments(history: HistoryWeek[], payments: Payment[]): FilledHistoryWeek[] {
  const pool = payments
    .filter((p) => p.status === "disetujui" && p.untuk === "utang_lama")
    .sort((a, b) => a.tanggal_bayar.localeCompare(b.tanggal_bayar) || a.dibuat_pada.localeCompare(b.dibuat_pada))
    .map((p) => ({ date: p.tanggal_bayar, left: cents(p.jumlah) }));
  let i = 0;
  return [...history]
    .sort((a, b) => a.minggu.localeCompare(b.minggu))
    .map((w) => {
      if (w.status !== "belum" && w.status !== "sebagian") return { ...w, dibayar_cicilan: [] };
      let paid = cents(w.dibayar);
      const due = cents(w.tarif);
      const dates: string[] = [];
      while (paid < due && i < pool.length) {
        const take = Math.min(due - paid, pool[i].left);
        if (take > 0) {
          paid += take;
          pool[i].left -= take;
          if (!dates.includes(pool[i].date)) dates.push(pool[i].date);
        }
        if (pool[i].left <= 0) i++;
      }
      if (!dates.length) return { ...w, dibayar_cicilan: [] };
      return {
        ...w,
        dibayar: paid / 100,
        status: paid >= due ? "lunas" : "sebagian",
        tanggal_bayar: dates[dates.length - 1],
        dibayar_cicilan: dates,
      };
    });
}
