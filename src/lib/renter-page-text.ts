import type { DisplayStatus, WeekState } from "./billing/engine";
import type { Lang } from "./format";
import type { Frequency } from "./types";

/**
 * The words for a renter's rent (spec §7.1): their own page, and the same
 * blocks in the overview, admin and demo. Kept together, unlike the rest of the
 * site's text (i18n/shared.ts), so both languages use one set of terms. The
 * English words match the WhatsApp messages' (messages.ts), so "Old arrears"
 * in a reminder is "Old arrears" on the page. A plain module: the week strip
 * reads it in the browser.
 */

export type WeekTileState = WeekState | "gratis" | "dibebaskan" | "tidak_tinggal";

const id = {
  title: "Status sewa Anda",
  description: "Status pembayaran sewa Rumah Sabilillah SB3 & SB7",

  status: { lunas: "Lunas", terlambat: "Terlambat", menunggu: "Menunggu verifikasi", keluar: "Keluar" } as Record<DisplayStatus, string>,
  perWeek: "/ minggu",
  pays: { mingguan: "Bayar mingguan", "2-mingguan": "Bayar 2 mingguan", bulanan: "Bayar bulanan" } as Record<Frequency, string>,

  unpaid: "Belum dibayar",
  unpaidCurrent: "Belum dibayar (sewa berjalan)",
  oldDebt: "Tunggakan lama",
  oldDebtShort: "tunggakan lama",
  statusLabel: "Status",
  paidUntil: "Lunas sampai",
  movedOut: "Sudah keluar",
  weeks: (n: number) => `${n} minggu`,
  movedOutNote: (date: string) => `Sudah keluar${date ? ` ${date}` : ""} · tidak ada tunggakan baru`,
  currentPaidNote: (date: string) => `Sewa berjalan lunas s/d ${date} · tidak ada tunggakan baru`,
  noNewDebt: "Tidak ada tunggakan baru",
  credit: (amount: string) => `Kredit ${amount} untuk minggu berikutnya`,
  noDebt: "Tidak ada tunggakan",
  nextBill: "Tagihan berikutnya",
  alreadyPaid: "Sudah dibayar",
  totalUnpaid: "Total belum dibayar",
  pending: "Menunggu verifikasi",
  openingIncluded: "Termasuk tunggakan sebelumnya",
  oldDebtSeparate: "(dicicil terpisah)",
  oldDebtLeft: (amount: string) => `sisa ${amount}`,
  oldDebtCleared: "lunas",
  oldDebtPaid: (paid: string, total: string) => `dibayar ${paid} dari ${total}`,
  moveOutDate: "Tanggal keluar",

  weekState: {
    lunas: "Lunas",
    sebagian: "Sebagian",
    belum: "Belum dibayar",
    berjalan: "Periode berjalan",
    mendatang: "Mendatang",
    gratis: "Gratis",
    dibebaskan: "Dibebaskan",
    tidak_tinggal: "Tidak di SB",
  } as Record<WeekTileState, string>,
  weeksTitle: "Pembayaran per minggu",
  weeksHint: "Satu kotak = satu minggu (Senin – Minggu). Ketuk kotak untuk melihat detail.",
  weeksFromSheet: (date: string) => `Minggu sebelum ${date} dari catatan lama (sheet).`,
  thisWeek: "Minggu ini",
  allWeeks: "Lihat semua minggu",
  hide: "Sembunyikan",
  noWeeks: "Belum ada minggu yang ditagih.",
  partOf: (paid: string, total: string) => `${paid} dari ${total}`,
  paidOn: (date: string) => `dibayar ${date}`,
  paidByInstalments: (dates: string) => `dicicil (tunggakan lama) ${dates}`,

  paymentsTitle: "Buku pembayaran",
  paymentCount: (n: number) => `${n} pembayaran`,
  noPayments: "Belum ada pembayaran.",
  rent: "Sewa",
  oldDebtInstalment: "Cicilan tunggakan lama",
  cash: "Tunai",
  transfer: "Transfer",
  cancelled: "Dibatalkan",
};

export type RenterPageText = typeof id;

const en: RenterPageText = {
  title: "Your rent status",
  description: "Rent payment status for Rumah Sabilillah SB3 & SB7",

  status: { lunas: "Paid", terlambat: "Overdue", menunggu: "Awaiting verification", keluar: "Moved out" },
  perWeek: "/ week",
  pays: { mingguan: "Pays weekly", "2-mingguan": "Pays fortnightly", bulanan: "Pays monthly" },

  unpaid: "Unpaid",
  unpaidCurrent: "Unpaid (current rent)",
  oldDebt: "Old arrears",
  oldDebtShort: "old arrears",
  statusLabel: "Status",
  paidUntil: "Paid up to",
  movedOut: "Moved out",
  weeks: (n) => `${n} week${n === 1 ? "" : "s"}`,
  movedOutNote: (date) => `Moved out${date ? ` ${date}` : ""} · nothing new overdue`,
  currentPaidNote: (date) => `Current rent paid up to ${date} · nothing new overdue`,
  noNewDebt: "Nothing new overdue",
  credit: (amount) => `Credit of ${amount} for the coming weeks`,
  noDebt: "Nothing overdue",
  nextBill: "Next bill",
  alreadyPaid: "Already paid",
  totalUnpaid: "Total unpaid",
  pending: "Awaiting verification",
  openingIncluded: "Includes earlier arrears",
  oldDebtSeparate: "(paid off separately)",
  oldDebtLeft: (amount) => `${amount} left`,
  oldDebtCleared: "paid off",
  oldDebtPaid: (paid, total) => `paid ${paid} of ${total}`,
  moveOutDate: "Move-out date",

  weekState: {
    lunas: "Paid",
    sebagian: "Partly paid",
    belum: "Unpaid",
    berjalan: "Current period",
    mendatang: "Upcoming",
    gratis: "Free",
    dibebaskan: "Waived",
    tidak_tinggal: "Not at SB",
  },
  weeksTitle: "Payments by week",
  weeksHint: "One box = one week (Monday – Sunday). Tap a box to see the details.",
  weeksFromSheet: (date) => `Weeks before ${date} come from the old records.`,
  thisWeek: "This week",
  allWeeks: "See all weeks",
  hide: "Hide",
  noWeeks: "No weeks billed yet.",
  partOf: (paid, total) => `${paid} of ${total}`,
  paidOn: (date) => `paid ${date}`,
  paidByInstalments: (dates) => `paid in instalments (old arrears) ${dates}`,

  paymentsTitle: "Payment history",
  paymentCount: (n) => `${n} payment${n === 1 ? "" : "s"}`,
  noPayments: "No payments yet.",
  rent: "Rent",
  oldDebtInstalment: "Old arrears instalment",
  cash: "Cash",
  transfer: "Transfer",
  cancelled: "Cancelled",
};

export const RENTER_PAGE_TEXT: Record<Lang, RenterPageText> = { id, en };
