import { computeStatus, type DisplayStatus, type StatusResult } from "./billing/engine";
import { mondayOf, monthKey, type DateStr } from "./dates";
import { HOUSES, type Frequency, type House, type PaymentMethod, type PaymentPurpose, type Renter, type Room, type Snapshot } from "./types";

/**
 * Public view models. These are passed to Client Components and rendered on
 * public pages, so they must NEVER contain phone numbers or receipt links.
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
  /** Last few billed weeks up to the current one, oldest first (for the row's week strip). */
  recentWeeks: { start: DateStr; end: DateStr; state: StatusResult["weeks"][number]["state"]; amount: number; paid: number }[];
}

const RECENT_WEEKS = 8;

/** One approved payment, as listed under "Terkumpul bulan ini" on the public overview. */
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

export function buildOverview(snap: Snapshot, today: DateStr) {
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
      recentWeeks: s.weeks
        .filter((w) => w.start <= mondayOf(today))
        .slice(-RECENT_WEEKS)
        .map(({ start, end, state, amount, paid }) => ({ start, end, state, amount, paid })),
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
