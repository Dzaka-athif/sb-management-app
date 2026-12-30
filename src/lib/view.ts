import { computeStatus, type DisplayStatus, type StatusResult } from "./billing/engine";
import { addDays, mondayOf, monthKey, nextMondayOnOrAfter, type DateStr } from "./dates";
import { applyOldDebtPayments } from "./history";
import { HOUSES, type HistoryState, type HistoryWeek, type Frequency, type House, type PaymentMethod, type PaymentPurpose, type Renter, type Room, type Snapshot } from "./types";

/**
 * View models for the overview. They are passed to Client Components, so they
 * must NEVER contain phone numbers or receipt links.
 */
export interface PublicRenterRow {
  id: string;
  nama: string;
  rumah: House | "-";
  kamar: string;
  tarif: number;
  frekuensi: Frequency;
  paidUntil: DateStr | null;
  overdue: number;
  overdueWeeks: number;
  credit: number;
  /** Remaining old debt (separate from rent), 0 if none. */
  oldDebt: number;
  status: DisplayStatus;
  /**
   * Last few weeks up to the current one, oldest first (for the row's week strip):
   * the old sheet's weeks, the free days after move-in, then the billed weeks, as on the renter page.
   */
  recentWeeks: {
    start: DateStr;
    end: DateStr;
    state: StatusResult["weeks"][number]["state"] | HistoryState | "gratis";
    amount: number;
    paid: number;
  }[];
}

const RECENT_WEEKS = 8;

/** The row's strip weeks, built like the renter page's grid (old sheet, free days, billed). */
function recentWeeks(r: Renter, s: StatusResult, snap: Snapshot, history: HistoryWeek[], today: DateStr): PublicRenterRow["recentWeeks"] {
  const weeks: PublicRenterRow["recentWeeks"] = s.weeks.map(({ start, end, state, amount, paid }) => ({ start, end, state, amount, paid }));
  // Free days between move-in and the first billed Monday (not for renters entered at go-live).
  if (r.tanggal_masuk < r.mulai_tagih && nextMondayOnOrAfter(r.tanggal_masuk) === r.mulai_tagih) {
    weeks.unshift({ start: r.tanggal_masuk, end: addDays(r.mulai_tagih, -1), state: "gratis", amount: 0, paid: 0 });
  }
  const mine = history.filter((h) => h.penyewa_id === r.id);
  if (mine.length) {
    const firstBilled = weeks[0]?.start ?? r.mulai_tagih;
    const before = firstBilled < r.mulai_tagih ? firstBilled : r.mulai_tagih;
    const old = applyOldDebtPayments(mine, snap.payments.filter((p) => p.penyewa_id === r.id))
      .filter((h) => h.minggu < before)
      .map((h) => ({
        start: h.minggu,
        end: addDays(h.minggu, 6),
        state: h.status,
        amount: h.tarif,
        paid: h.status === "lunas" ? h.tarif : h.dibayar,
      }));
    weeks.unshift(...old);
  }
  return weeks.filter((w) => w.start <= mondayOf(today)).slice(-RECENT_WEEKS);
}

/** One approved payment, as listed under "Terkumpul bulan ini" on the overview. */
export interface PublicPaymentRow {
  id: string;
  penyewaId: string;
  nama: string;
  rumah: House | "-";
  tanggal: DateStr;
  jumlah: number;
  metode: PaymentMethod;
  untuk: PaymentPurpose;
}

/** A row plus the renter page it opens. The page adds it, as making the private link needs the server's secret. */
export type Linked<T> = T & { href: string };

export interface HouseSummary {
  key: House | "Semua";
  activeRenters: number;
  lateCount: number;
  totalOverdue: number;
  collectedThisMonth: number;
  pendingCount: number;
}

export function roomOf(renter: Renter, rooms: Room[]): Room | undefined {
  return rooms.find((r) => r.id === renter.kamar_id);
}

export function roomLabel(renter: Renter, rooms: Room[]): string {
  const room = roomOf(renter, rooms);
  return room ? `${room.rumah} – ${room.nama_kamar}` : "-";
}

/** A warning about a Sheet row (db/schema.ts) in English. Column names and values stay as they are in the Sheet. */
export function sheetWarningEn(message: string): string {
  return message
    .replace(/ kosong(?=; |$)/g, " is empty")
    .replace(/ bukan angka: /g, " isn't a number: ")
    .replace(/ bukan tanggal: /g, " isn't a date: ")
    .replace(/ tidak valid: /g, " isn't valid: ")
    .replace(/^id ganda: /, "duplicate id: ")
    .replace(/^pembayaran (.+): penyewa_id (.+) tidak ditemukan$/, "payment $1: penyewa_id $2 not found");
}

/**
 * `history`: the old sheet's weeks (RiwayatSewa) for all renters, so the week
 * strips show the weeks before each renter's billing start as the renter page does.
 * Display only: nothing here changes what is owed.
 */
export function buildOverview(snap: Snapshot, today: DateStr, history: HistoryWeek[] = []) {
  const statuses = new Map<string, StatusResult>();
  const rows: PublicRenterRow[] = snap.renters.map((r) => {
    const s = computeStatus(r, snap.payments, today);
    statuses.set(r.id, s);
    const room = roomOf(r, snap.rooms);
    return {
      id: r.id,
      nama: r.nama,
      rumah: room?.rumah ?? "-",
      kamar: room?.nama_kamar ?? "-",
      tarif: r.tarif_mingguan,
      frekuensi: r.frekuensi,
      paidUntil: s.paidUntil,
      overdue: s.overdue,
      overdueWeeks: s.overdueWeeks,
      credit: s.credit,
      oldDebt: s.oldDebt?.remaining ?? 0,
      status: s.status,
      recentWeeks: recentWeeks(r, s, snap, history, today),
    };
  });

  // Moved-out renters who still owe sit after the late/pending ones, before the paid-up ones.
  const order = (r: PublicRenterRow) =>
    r.status === "keluar" ? (r.overdue > 0 || r.oldDebt > 0 ? 1.5 : 3) : { terlambat: 0, menunggu: 1, lunas: 2 }[r.status];
  rows.sort(
    (a, b) =>
      order(a) - order(b) ||
      b.overdue - a.overdue ||
      a.rumah.localeCompare(b.rumah) ||
      a.nama.localeCompare(b.nama),
  );

  const month = monthKey(today);
  const summarise = (key: HouseSummary["key"]): HouseSummary => {
    const inHouse = rows.filter((r) => key === "Semua" || r.rumah === key);
    const ids = new Set(inHouse.map((r) => r.id));
    const active = inHouse.filter((r) => r.status !== "keluar");
    return {
      key,
      activeRenters: active.length,
      lateCount: active.filter((r) => r.overdue > 0).length,
      totalOverdue: inHouse.reduce((s, r) => s + r.overdue, 0),
      collectedThisMonth: snap.payments
        .filter((p) => ids.has(p.penyewa_id) && p.status === "disetujui" && monthKey(p.tanggal_bayar) === month)
        .reduce((s, p) => s + p.jumlah, 0),
      pendingCount: snap.payments.filter((p) => ids.has(p.penyewa_id) && p.status === "menunggu").length,
    };
  };

  // The payments behind "Terkumpul bulan ini" (same filter as collectedThisMonth), newest first.
  const byId = new Map(rows.map((r) => [r.id, r]));
  const monthPayments: PublicPaymentRow[] = snap.payments
    .filter((p) => byId.has(p.penyewa_id) && p.status === "disetujui" && monthKey(p.tanggal_bayar) === month)
    .sort((a, b) => b.tanggal_bayar.localeCompare(a.tanggal_bayar) || b.dibuat_pada.localeCompare(a.dibuat_pada))
    .map((p) => ({
      id: p.id,
      penyewaId: p.penyewa_id,
      nama: byId.get(p.penyewa_id)!.nama,
      rumah: byId.get(p.penyewa_id)!.rumah,
      tanggal: p.tanggal_bayar,
      jumlah: p.jumlah,
      metode: p.metode,
      untuk: p.untuk,
    }));

  return {
    rows,
    statuses,
    monthPayments,
    summaries: [summarise("Semua"), ...HOUSES.map((h) => summarise(h))],
  };
}
