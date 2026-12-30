import type { Lang } from "./format";
import type { DateStr } from "./dates";

export const HOUSES = ["SB3", "SB7"] as const;
export type House = (typeof HOUSES)[number];

export const FREQUENCIES = ["mingguan", "2-mingguan", "bulanan"] as const;
export type Frequency = (typeof FREQUENCIES)[number];

const FREQUENCY_LABEL_EN: Record<Frequency, string> = {
  mingguan: "Weekly",
  "2-mingguan": "Fortnightly",
  bulanan: "Monthly",
};
export function frequencyLabel(f: Frequency, lang: Lang): string {
  return (lang === "en" ? FREQUENCY_LABEL_EN : FREQUENCY_LABEL)[f];
}
export const FREQUENCY_LABEL: Record<Frequency, string> = {
  mingguan: "Mingguan",
  "2-mingguan": "2 Mingguan",
  bulanan: "Bulanan",
};

export interface Room {
  id: string;
  rumah: House;
  nama_kamar: string;
  tarif_mingguan: number;
  catatan: string;
}

export type RenterStatus = "aktif" | "keluar";

export interface Renter {
  id: string;
  nama: string;
  sapaan: string;
  no_wa: string;
  kamar_id: string;
  tarif_mingguan: number;
  frekuensi: Frequency;
  /** Previous frequency, used for weeks before `frekuensi_berlaku_mulai`. */
  frekuensi_sebelumnya: Frequency | null;
  /** Monday from which `frekuensi` applies (empty = since billing start). */
  frekuensi_berlaku_mulai: DateStr | null;
  tanggal_masuk: DateStr;
  mulai_tagih: DateStr;
  tanggal_keluar: DateStr | null;
  /** Opening balance at go-live: negative = owes, positive = credit. */
  saldo_awal: number;
  /**
   * Old debt tracked apart from rent (dollars, ≥ 0). Paid by payments marked
   * `untuk: "utang_lama"`; never makes the renter late and has no reminders.
   */
  utang_lama: number;
  /** Language for WhatsApp messages to this renter: Indonesian (default) or English. */
  bahasa: "id" | "en";
  status: RenterStatus;
  catatan: string;
}

export type PaymentMethod = "transfer" | "tunai";
export type PaymentStatus = "menunggu" | "disetujui" | "ditolak";
export type PaymentSource = "wa" | "web";
/** What a payment pays for: rent (default) or the separate old debt. */
export const PAYMENT_PURPOSES = ["sewa", "utang_lama"] as const;
export type PaymentPurpose = (typeof PAYMENT_PURPOSES)[number];
export const PAYMENT_PURPOSE_LABEL: Record<PaymentPurpose, string> = { sewa: "Sewa", utang_lama: "Tunggakan lama" };

export interface Payment {
  id: string;
  penyewa_id: string;
  tanggal_bayar: DateStr;
  jumlah: number;
  metode: PaymentMethod;
  status: PaymentStatus;
  bukti_url: string;
  ai_jumlah: number | null;
  ai_tanggal: DateStr | null;
  ai_keyakinan: number | null;
  sumber: PaymentSource;
  dibuat_pada: string;
  disetujui_pada: string;
  catatan: string;
  untuk: PaymentPurpose;
}

/** Cash the admin passed on (e.g. to Keuangan Staff), one row per transfer. */
export interface CashHandover {
  id: string;
  tanggal: DateStr;
  jumlah: number;
  penerima: string;
  /** What it was made up of: ids of cash payments (or TunaiLain rows) and the amount taken from each. */
  rincian: { id: string; jumlah: number }[];
  catatan: string;
  dibuat_pada: string;
  /** Set when undone: the row stays as history, its cash counts as held again. */
  dibatalkan_pada: string;
}

/** Cash received outside the app's payments (e.g. before go-live). Only tracked as cash, never counted as rent. */
export interface OtherCash {
  id: string;
  penyewa_id: string;
  tanggal: DateStr;
  jumlah: number;
  catatan: string;
  dibuat_pada: string;
  dibatalkan_pada: string;
}

export interface ReminderLog {
  id: string;
  penyewa_id: string;
  tanggal: DateStr;
  jenis: "pengingat" | "ringkasan_admin" | "pengingat_utang_lama";
  jumlah: number;
  periode: string;
  status: "terkirim" | "gagal";
  catatan: string;
  dibuat_pada: string;
}

export interface WaLog {
  id: string;
  wa_message_id: string;
  arah: "masuk" | "keluar";
  no_wa: string;
  jenis: string;
  isi: string;
  status: "ok" | "error";
  catatan: string;
  dibuat_pada: string;
  /**
   * Delivery ticks Meta reported for an outgoing message. Each tick has its own
   * cell so simultaneous webhooks never overwrite each other: "sent" + time,
   * then the delivered and read times. A failure sets `status` = "error".
   */
  status_wa: string;
  status_wa_pada: string;
  wa_diterima: string;
  wa_dibaca: string;
}

/** WhatsApp delivery ticks: ✓ sent, ✓✓ delivered, blue ✓✓ read. */
export const WA_DELIVERY = ["sent", "delivered", "read", "failed"] as const;
export type WaDelivery = (typeof WA_DELIVERY)[number];

/** Short-lived conversational state for the bot (e.g. "awaiting YA"). */
export interface BotSession {
  no_wa: string;
  state: string; // JSON
  kedaluwarsa: string; // ISO timestamp
}

export interface SheetWarning {
  tab: string;
  row: number;
  message: string;
}

/**
 * One week from before the app took over billing (`mulai_tagih`), imported
 * from the old per-renter sheet tabs. Read-only history: it is shown on the
 * renter pages but never used for billing, reminders or balances.
 */
export const HISTORY_STATES = ["lunas", "sebagian", "belum", "dibebaskan", "tidak_tinggal"] as const;
export type HistoryState = (typeof HISTORY_STATES)[number];

export interface HistoryWeek {
  penyewa_id: string;
  /** Monday of the week. */
  minggu: DateStr;
  /** What the week cost then (0 for `tidak_tinggal`). */
  tarif: number;
  /** Paid towards this week (equals `tarif` when lunas). */
  dibayar: number;
  status: HistoryState;
  /** When it was paid, if the old sheet noted it. */
  tanggal_bayar: DateStr | null;
  /** Note from the old sheet (admin only). */
  catatan: string;
}

export interface Snapshot {
  rooms: Room[];
  renters: Renter[];
  payments: Payment[];
  warnings: SheetWarning[];
}
