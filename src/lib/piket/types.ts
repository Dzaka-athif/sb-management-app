import type { DateStr } from "../dates";

/**
 * Piket module (Jumatan + bersih-bersih masjid). Its data lives in its own
 * Google Sheet (PIKET_SHEET_ID); see `./schema.ts` for the tabs.
 */

/** Someone on a roster, or a khotib/muadzin. `nama` is the key the other tabs use. */
export interface Person {
  nama: string;
  /** How messages address them, e.g. "Mas Jefri". Falls back to `nama`. */
  panggilan: string;
  no_wa: string;
  catatan: string;
}

/** One Jumat piket group, members in roster order. */
export interface JumatGroup {
  grup: number;
  anggota: string[];
}

/** One cleanup group: its leader plus the other members. */
export interface BersihGroup {
  grup: number;
  leader: string;
  anggota: string[];
}

/** One Friday in the khotbah schedule. Khotib/muadzin are typed by the owner (name or panggilan). */
export interface KhotbahDay {
  tanggal: DateStr;
  jam: string;
  khotib: string;
  muadzin: string;
  tema: string;
  jilid_halaman: string;
}

/** Someone out of town between two dates (inclusive). */
export interface Away {
  nama: string;
  dari: DateStr;
  sampai: DateStr;
  catatan: string;
}

export const PIKET_KINDS = ["jumat", "bersih", "khotbah"] as const;
export type PiketKind = (typeof PIKET_KINDS)[number];

export const PIKET_STATUSES = ["menunggu", "terkirim", "batal"] as const;
export type PiketStatus = (typeof PIKET_STATUSES)[number];

/**
 * One week's duty (or one month's khotbah schedule). Written by the bot.
 * - jumat: `tanggal` is the Friday. `posisi_awal`/`ditunda_awal` are the queue
 *   state before this week, `posisi_akhir`/`ditunda_akhir` after it, so a
 *   week can be recomputed when the owner marks someone unavailable.
 * - bersih: `tanggal` is the Saturday; `grup` is the cleanup group.
 * - khotbah: `tanggal` is the 1st of the month.
 */
export interface PiketRecord {
  id: string;
  jenis: PiketKind;
  tanggal: DateStr;
  grup: string;
  /** Names on duty (comma separated in the sheet). */
  anggota: string[];
  posisi_awal: string;
  ditunda_awal: string[];
  posisi_akhir: string;
  ditunda_akhir: string[];
  /** Names skipped this week because they were away (Berhalangan tab or marked by the owner). */
  dilewati: string[];
  /** Names the owner marked unavailable for this week. */
  ditandai: string[];
  status: PiketStatus;
  dibuat_pada: string;
  /** When the owner was told the draft is ready, and when they were nudged. */
  diberitahu_pada: string;
  diingatkan_pada: string;
  dikirim_pada: string;
  catatan: string;
}

export const PERAN = ["piket", "leader", "anggota", "khotib", "muadzin"] as const;
export type Peran = (typeof PERAN)[number];

export const HADIR_STATUSES = ["", "berhalangan", "sudah", "belum"] as const;
export type HadirStatus = (typeof HADIR_STATUSES)[number];

export const KAFAROH_STATUSES = ["", "perlu", "lunas"] as const;
export type KafarohStatus = (typeof KAFAROH_STATUSES)[number];

/** One person's duty in one week, with their Sudah/Belum answer and kafaroh. */
export interface Attendance {
  id: string;
  piket_id: string;
  jenis: PiketKind;
  tanggal: DateStr;
  nama: string;
  peran: Peran;
  status: HadirStatus;
  kafaroh: KafarohStatus;
  kafaroh_lunas_pada: string;
  /** Last date a Sudah/Belum check was sent (YYYY-MM-DD), so a re-run doesn't repeat it. */
  dicek_pada: string;
  /** Last date a kafaroh reminder was sent. */
  kafaroh_diingatkan: string;
  diperbarui_pada: string;
  catatan: string;
}

export interface PiketSettings {
  /** Send every DM to the admin numbers instead, labelled with the intended person. */
  modeUji: boolean;
  jamPiketJumat: string;
  jamKhotbah: string;
  tugasJumat: string[];
  tugasBersih: string;
  catatanDalamMasjid: string;
  kafaroh: string;
  jumatMulai: { tanggal: DateStr; grup: number; urutan: number };
  bersihMulai: { tanggal: DateStr; grup: number };
}

export interface PiketWarning {
  tab: string;
  row: number;
  message: string;
}

export interface PiketData {
  people: Person[];
  jumatGroups: JumatGroup[];
  bersihGroups: BersihGroup[];
  khotbah: KhotbahDay[];
  away: Away[];
  records: PiketRecord[];
  attendance: Attendance[];
  settings: PiketSettings;
  warnings: PiketWarning[];
}
