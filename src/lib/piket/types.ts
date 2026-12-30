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

/** "lain" is a pengingat made in chat with the assistant (`Pengingat`, tab Pengingat). */
export const PIKET_KINDS = ["jumat", "bersih", "khotbah", "lain"] as const;
export type PiketKind = (typeof PIKET_KINDS)[number];

/** The kinds with their own rules in the code; their steps can be switched off but not removed. */
export const BUILTIN_KINDS = ["jumat", "bersih", "khotbah"] as const;
export type BuiltinKind = (typeof BUILTIN_KINDS)[number];

/** Steps of a workflow that can be switched on and off (see `./steps.ts`). */
export const LANGKAH = ["otomatis", "persetujuan", "ingat_admin", "pesan_pribadi", "pesan_khotib", "grup", "cek", "kafaroh"] as const;
export type Langkah = (typeof LANGKAH)[number];

export const ULANG = ["minggu", "bulan", "jadwal"] as const;
export type Ulang = (typeof ULANG)[number];

/**
 * A pengingat made in chat: a new piket, or any repeating reminder, with its
 * own days, people, texts and steps. One row in the Pengingat tab.
 */
export interface Pengingat {
  id: string;
  nama: string;
  /** "hapus": removed, kept so old weeks still have their name. */
  aktif: "ya" | "tidak" | "hapus";
  /** Every week, every month, or only the dates in JadwalPengingat. */
  ulang: Ulang;
  /** Every n weeks (from the week of `mulai`). */
  tiap: number;
  /** minggu: "senin". bulan: "15", "akhir", "jumat 1" (first Friday), "jumat akhir". */
  hari: string[];
  mulai: DateStr;
  sampai: DateStr | "";
  /** Teams: with more than one they take turns, one per date. Empty = nobody in particular. */
  grup: string[][];
  mulai_grup: number;
  /** Extra text for {keterangan}. */
  keterangan: string;
  /** Announcement and private message; empty = the standard text (./teks.ts). */
  teks: string;
  teks_pribadi: string;
  /** Steps that are on. */
  langkah: Langkah[];
  /** When it goes out: this many days before, in this hour (0-23, Sydney). */
  kirim_hmin: number;
  kirim_jam: number;
  /** When Sudah/Belum is asked: this many days after, in this hour. */
  cek_hplus: number;
  cek_jam: number;
  /** "Nama grup <id@g.us>": the WhatsApp group the announcement goes to. */
  ke_grup: string;
  /** Reaches its people and group even while test mode is on. */
  sungguhan: boolean;
}

/** One date of a pengingat: its own team or note, an extra date, or a day off. */
export interface JadwalPengingat {
  pengingat: string;
  tanggal: DateStr;
  petugas: string[];
  keterangan: string;
  libur: boolean;
}

export const PIKET_STATUSES = ["menunggu", "terkirim", "batal"] as const;
export type PiketStatus = (typeof PIKET_STATUSES)[number];

/**
 * One week's duty (or one month's khotbah schedule). Written by the bot.
 * - jumat: `tanggal` is the Friday. `posisi_awal`/`ditunda_awal` are the queue
 *   state before this week, `posisi_akhir`/`ditunda_akhir` after it, so a
 *   week can be recomputed when the owner marks someone unavailable.
 * - bersih: `tanggal` is the Saturday; `grup` is the cleanup group.
 * - khotbah: `tanggal` is the 1st of the month.
 * - lain: `pengingat` is the Pengingat's id, `grup` the number of the team whose turn it is.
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
  /** Id of the Pengingat, for jenis "lain". */
  pengingat: string;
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
  /** Steps switched off, per built-in kind. */
  tanpa: Record<BuiltinKind, Langkah[]>;
  /** Own announcement text per built-in kind, with {placeholders}; empty = the standard one. */
  teks: Record<BuiltinKind, string>;
  /** "Nama grup <id@g.us>" the announcement goes to; empty = PIKET_GROUP_ID, or forwarded by hand. */
  keGrup: Record<BuiltinKind, string>;
  /** Days before the Friday / Saturday the draft is made. */
  jumatHmin: number;
  bersihHmin: number;
}

export interface PiketWarning {
  tab: string;
  row: number;
  message: string;
  /** The same in English, for the settings page. */
  en: string;
}

export interface PiketData {
  people: Person[];
  jumatGroups: JumatGroup[];
  bersihGroups: BersihGroup[];
  khotbah: KhotbahDay[];
  away: Away[];
  records: PiketRecord[];
  attendance: Attendance[];
  pengingat: Pengingat[];
  jadwalPengingat: JadwalPengingat[];
  settings: PiketSettings;
  warnings: PiketWarning[];
}
