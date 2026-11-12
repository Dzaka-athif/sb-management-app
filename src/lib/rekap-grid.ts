/**
 * Pure builder for the `Rekap Mingguan` tab (spec §8). No I/O, so it is unit-tested.
 * The final layout will follow the admin's current sheet (Q5): adjust
 * LEFT_COLUMNS / RIGHT_COLUMNS / COLORS here.
 */
import { computeStatus, type StatusResult, type Week } from "./billing/engine";
import { addDays, type DateStr, mondayOf } from "./dates";
import type { RekapCell } from "./db/backend";
import { formatDate, formatDateShort } from "./format";
import { HOUSES, type Renter, type Room, type Snapshot } from "./types";

export const REKAP_COLORS = {
  paid: "#c6efce", // green: fully paid
  partial: "#ffeb9c", // yellow: partly paid
  unpaid: "#ffc7ce", // red: unpaid and due
  free: "#e7e6e6", // grey: free / before start / after move-out
  open: "#ffffff", // white: not yet due
  header: "#d9d9d9",
  house: "#bdd7ee",
} as const;

/** Weeks shown after the current week. */
export const REKAP_FUTURE_WEEKS = 4;

const STATUS_LABEL: Record<StatusResult["status"], string> = {
  lunas: "Lunas",
  terlambat: "Terlambat",
  menunggu: "Menunggu verifikasi",
  keluar: "Keluar",
};

interface RowCtx {
  renter: Renter;
  room: Room | undefined;
  status: StatusResult;
}

type Column = { header: string; cell: (ctx: RowCtx) => RekapCell };

const LEFT_COLUMNS: Column[] = [
  { header: "Nama", cell: ({ renter }) => ({ value: renter.nama }) },
  { header: "Kamar", cell: ({ room }) => ({ value: room?.nama_kamar ?? "-" }) },
  { header: "Tarif", cell: ({ renter }) => ({ value: renter.tarif_mingguan }) },
];

const RIGHT_COLUMNS: Column[] = [
  { header: "Lunas s/d", cell: ({ status }) => ({ value: status.paidUntil ? formatDate(status.paidUntil) : "-" }) },
  {
    header: "Tunggakan",
    cell: ({ status }) => ({
      value: status.overdue,
      bg: status.overdue > 0 ? REKAP_COLORS.unpaid : undefined,
    }),
  },
  { header: "Status", cell: ({ status }) => ({ value: STATUS_LABEL[status.status] }) },
  {
    header: "Tunggakan lama",
    cell: ({ status }) => ({
      value: status.oldDebt ? status.oldDebt.remaining : "",
      bg: status.oldDebt && status.oldDebt.remaining > 0 ? REKAP_COLORS.unpaid : undefined,
    }),
  },
];

/** Monday dates from the earliest billing start to the current week + REKAP_FUTURE_WEEKS. */
export function rekapWeekColumns(renters: Renter[], today: DateStr): DateStr[] {
  const last = addDays(mondayOf(today), 7 * REKAP_FUTURE_WEEKS);
  if (!renters.length) return [];
  const first = renters.reduce((min, r) => (r.mulai_tagih < min ? r.mulai_tagih : min), renters[0].mulai_tagih);
  const out: DateStr[] = [];
  for (let w = mondayOf(first); w <= last && out.length < 520; w = addDays(w, 7)) out.push(w);
  return out;
}

function weekCell(renter: Renter, week: Week | undefined, monday: DateStr): RekapCell {
  if (monday < renter.mulai_tagih) return { value: "", bg: REKAP_COLORS.free };
  if (renter.tanggal_keluar && monday > mondayOf(renter.tanggal_keluar)) return { value: "", bg: REKAP_COLORS.free };
  if (!week) return { value: "", bg: REKAP_COLORS.open };
  switch (week.state) {
    case "lunas":
      return { value: week.paid, bg: REKAP_COLORS.paid };
    case "sebagian":
      return { value: week.paid, bg: REKAP_COLORS.partial };
    case "belum":
      return { value: "", bg: REKAP_COLORS.unpaid };
    default:
      return { value: "", bg: REKAP_COLORS.open };
  }
}

function sortRenters(a: RowCtx, b: RowCtx): number {
  const aOut = a.status.movedOut ? 1 : 0;
  const bOut = b.status.movedOut ? 1 : 0;
  if (aOut !== bOut) return aOut - bOut;
  const room = (a.room?.nama_kamar ?? "").localeCompare(b.room?.nama_kamar ?? "", "id", { numeric: true });
  return room || a.renter.nama.localeCompare(b.renter.nama, "id");
}

export function buildRekapGrid(snapshot: Snapshot, today: DateStr): RekapCell[][] {
  const weeks = rekapWeekColumns(snapshot.renters, today);
  const roomsById = new Map(snapshot.rooms.map((r) => [r.id, r]));
  const width = LEFT_COLUMNS.length + weeks.length + RIGHT_COLUMNS.length;

  const header: RekapCell[] = [
    ...LEFT_COLUMNS.map((c) => c.header),
    ...weeks.map((w) => formatDateShort(w)),
    ...RIGHT_COLUMNS.map((c) => c.header),
  ].map((value) => ({ value, bold: true, bg: REKAP_COLORS.header }));

  const grid: RekapCell[][] = [header];

  const ctxs: RowCtx[] = snapshot.renters.map((renter) => ({
    renter,
    room: roomsById.get(renter.kamar_id),
    status: computeStatus(renter, snapshot.payments, today, REKAP_FUTURE_WEEKS),
  }));

  const houses: string[] = [...HOUSES];
  // Renters whose room is missing or in an unknown house are listed at the end.
  const houseOf = (c: RowCtx) => (c.room && houses.includes(c.room.rumah) ? c.room.rumah : "Lainnya");
  if (ctxs.some((c) => houseOf(c) === "Lainnya")) houses.push("Lainnya");

  for (const house of houses) {
    const rows = ctxs.filter((c) => houseOf(c) === house).sort(sortRenters);
    if (!rows.length) continue;
    grid.push(
      Array.from({ length: width }, (_, i) =>
        i === 0 ? { value: house, bold: true, bg: REKAP_COLORS.house } : { value: "", bg: REKAP_COLORS.house },
      ),
    );
    for (const ctx of rows) {
      const byStart = new Map(ctx.status.weeks.map((w) => [w.start, w]));
      grid.push([
        ...LEFT_COLUMNS.map((c) => c.cell(ctx)),
        ...weeks.map((w) => weekCell(ctx.renter, byStart.get(w), w)),
        ...RIGHT_COLUMNS.map((c) => c.cell(ctx)),
      ]);
    }
  }

  // Legend
  grid.push([]);
  grid.push([
    { value: "Keterangan:", bold: true },
    { value: "Lunas", bg: REKAP_COLORS.paid },
    { value: "Sebagian", bg: REKAP_COLORS.partial },
    { value: "Belum bayar", bg: REKAP_COLORS.unpaid },
    { value: "Gratis / belum mulai / keluar", bg: REKAP_COLORS.free },
    { value: "Belum jatuh tempo", bg: REKAP_COLORS.open },
  ]);
  grid.push([{ value: "Tab ini dibuat otomatis oleh aplikasi; perubahan manual akan tertimpa." }]);

  return grid;
}
