/**
 * Tabs of the piket Google Sheet and tolerant row parsing. A row that can't be
 * read is skipped and reported as a warning instead of crashing the job.
 */
import { type DateStr, parseLooseDate } from "../dates";
import { normalizePhone } from "../phone";
import type { Cell } from "../db/schema";
import {
  type Attendance,
  type Away,
  BUILTIN_KINDS,
  type BuiltinKind,
  type BersihGroup,
  HADIR_STATUSES,
  type HadirStatus,
  type JumatGroup,
  KAFAROH_STATUSES,
  type KafarohStatus,
  type JadwalPengingat,
  type KhotbahDay,
  LANGKAH,
  type Langkah,
  type Pengingat,
  PERAN,
  type Peran,
  type Person,
  PIKET_KINDS,
  PIKET_STATUSES,
  type PiketData,
  type PiketKind,
  type PiketRecord,
  type PiketSettings,
  type PiketStatus,
  type PiketWarning,
  ULANG,
  type Ulang,
} from "./types";

export const PIKET_TABS = {
  orang: "Orang",
  grupJumat: "GrupJumat",
  grupBersih: "GrupBersih",
  khotbah: "JadwalKhotbah",
  berhalangan: "Berhalangan",
  piket: "Piket",
  kehadiran: "Kehadiran",
  pengaturan: "Pengaturan",
  pengingat: "Pengingat",
  jadwalPengingat: "JadwalPengingat",
} as const;

export const PIKET_COLUMNS = {
  [PIKET_TABS.orang]: ["nama", "panggilan", "no_wa", "catatan"],
  [PIKET_TABS.grupJumat]: ["grup", "anggota_1", "anggota_2", "anggota_3", "anggota_4", "anggota_5"],
  [PIKET_TABS.grupBersih]: ["grup", "leader", "anggota_1", "anggota_2", "anggota_3", "anggota_4", "anggota_5"],
  [PIKET_TABS.khotbah]: ["tanggal", "jam", "khotib", "muadzin", "tema", "jilid_halaman"],
  [PIKET_TABS.berhalangan]: ["nama", "dari", "sampai", "catatan"],
  [PIKET_TABS.piket]: [
    "id",
    "jenis",
    "tanggal",
    "grup",
    "anggota",
    "posisi_awal",
    "ditunda_awal",
    "posisi_akhir",
    "ditunda_akhir",
    "dilewati",
    "ditandai",
    "status",
    "dibuat_pada",
    "diberitahu_pada",
    "diingatkan_pada",
    "dikirim_pada",
    "catatan",
    "pengingat",
  ],
  [PIKET_TABS.kehadiran]: [
    "id",
    "piket_id",
    "jenis",
    "tanggal",
    "nama",
    "peran",
    "status",
    "kafaroh",
    "kafaroh_lunas_pada",
    "dicek_pada",
    "kafaroh_diingatkan",
    "diperbarui_pada",
    "catatan",
  ],
  [PIKET_TABS.pengaturan]: ["kunci", "nilai", "keterangan"],
  [PIKET_TABS.pengingat]: [
    "id",
    "nama",
    "aktif",
    "ulang",
    "tiap",
    "hari",
    "mulai",
    "sampai",
    "grup",
    "mulai_grup",
    "keterangan",
    "teks",
    "teks_pribadi",
    "langkah",
    "kirim_hmin",
    "kirim_jam",
    "cek_hplus",
    "cek_jam",
    "ke_grup",
    "sungguhan",
  ],
  [PIKET_TABS.jadwalPengingat]: ["pengingat", "tanggal", "petugas", "keterangan", "libur"],
} as const;

export type PiketTab = keyof typeof PIKET_COLUMNS;

/** Default texts, taken from the owner's own announcements. */
export const DEFAULT_TUGAS_JUMAT = ["Menjaga Toilet.", "Mengatur parkir belakang SB.", "Menata Sandal/Sepatu"];

export const DEFAULT_TUGAS_BERSIH = [
  "Job 1 :",
  "1. Membersihkan teras, veranda, halaman sekitar masjid, taman masjid dan luar pagar masjid.",
  "2. Potong rumput halaman masjid dan Luar Pagar masjid jika diperlukan.",
  "",
  "Job 2",
  "1. Membersihkan Halaman  SB 1, SB 3, SB 5 serta Luar pagar depan & belakang.",
  "2 , Memotong rumput dari halaman sb 1 , sb 3 dan sb 5 termasuk luar pagar depan .",
  "",
  "Job 3 :",
  "1. Membersihkan ruang generus SB 3 dan SB 4 termasuk terasnya dan mengosongkan BIN sampahnya.",
  "2. Membersihkan ruang generus belakang SB 1  ( SEMUA Container ) ",
  "3. Membersihkan toilet belakang sb 3 . ",
  "",
  "Job 4",
  "1. Membersihkan TOILET laki2, tempat wudhu samping dan kitchen-nya.",
  "2. Mengganti Toilet Tisu apabila habis. Mengisi Paper Towel dan mengosongkan bin sampahnya.",
  "",
  "Job 5",
  "1. Membersihkan Toilet perempuan, tempat wudu, kitchen. Mengganti Toilet Tisu jika habis.",
  "2. Mengisi Paper Towel dan mengosongkan BIN sampah, dan membersihkan bagian luar belakang toilet perempuan.",
].join("\n");

export const DEFAULT_SETTINGS: PiketSettings = {
  modeUji: true,
  jamPiketJumat: "12.30 PM",
  jamKhotbah: "13:05",
  tugasJumat: DEFAULT_TUGAS_JUMAT,
  tugasBersih: DEFAULT_TUGAS_BERSIH,
  catatanDalamMasjid: "NB : DALAM MASJID ( vakum karpet ) : pengurus.",
  kafaroh: "$50",
  jumatMulai: { tanggal: "2026-11-20", grup: 17, urutan: 1 },
  bersihMulai: { tanggal: "2026-11-21", grup: 12 },
  tanpa: { jumat: [], bersih: [], khotbah: [] },
  teks: { jumat: "", bersih: "", khotbah: "" },
  keGrup: { jumat: "", bersih: "", khotbah: "" },
  jumatHmin: 2,
  bersihHmin: 1,
};

const KIND_LABEL: Record<BuiltinKind, string> = { jumat: "piket Jumatan", bersih: "piket bersih masjid", khotbah: "jadwal khotbah bulanan" };

/** Pengaturan rows: key, value, and a note for the owner. */
export const SETTING_ROWS: { kunci: string; nilai: (s: PiketSettings) => string; keterangan: string }[] = [
  { kunci: "mode_uji", nilai: (s) => (s.modeUji ? "ya" : "tidak"), keterangan: "ya = semua pesan pribadi dikirim ke nomor admin dulu (uji coba). Ganti ke tidak untuk mulai sungguhan." },
  { kunci: "jam_piket_jumat", nilai: (s) => s.jamPiketJumat, keterangan: "Jam mulai piket Jumatan" },
  { kunci: "jam_khotbah", nilai: (s) => s.jamKhotbah, keterangan: "Jam khotbah bawaan (bisa diubah per tanggal di JadwalKhotbah)" },
  { kunci: "tugas_jumat", nilai: (s) => s.tugasJumat.join("\n"), keterangan: "Tugas piket Jumatan, satu per baris" },
  { kunci: "tugas_bersih", nilai: (s) => s.tugasBersih, keterangan: "Teks job 1-5 di pengumuman bersih masjid" },
  { kunci: "catatan_dalam_masjid", nilai: (s) => s.catatanDalamMasjid, keterangan: "Baris NB di pengumuman bersih masjid" },
  { kunci: "kafaroh", nilai: (s) => s.kafaroh, keterangan: "Besar kafaroh piket bersih masjid" },
  { kunci: "jumat_mulai_tanggal", nilai: (s) => s.jumatMulai.tanggal, keterangan: "Jumat pertama yang diatur bot" },
  { kunci: "jumat_mulai_grup", nilai: (s) => String(s.jumatMulai.grup), keterangan: "Grup piket Jumat pada tanggal itu" },
  { kunci: "jumat_mulai_urutan", nilai: (s) => String(s.jumatMulai.urutan), keterangan: "Mulai dari anggota ke berapa di grup itu (1 = pertama)" },
  { kunci: "bersih_mulai_tanggal", nilai: (s) => s.bersihMulai.tanggal, keterangan: "Sabtu pertama yang diatur bot" },
  { kunci: "bersih_mulai_grup", nilai: (s) => String(s.bersihMulai.grup), keterangan: "Grup bersih masjid pada weekend itu" },
  { kunci: "jumat_draf_hmin", nilai: (s) => String(s.jumatHmin), keterangan: "Draf piket Jumatan dibuat berapa hari sebelum Jumat (1-6)" },
  { kunci: "bersih_draf_hmin", nilai: (s) => String(s.bersihHmin), keterangan: "Draf piket bersih masjid dibuat berapa hari sebelum Sabtu (1-5)" },
  ...BUILTIN_KINDS.flatMap((k) => [
    { kunci: `${k}_tanpa`, nilai: (s: PiketSettings) => s.tanpa[k].join(", "), keterangan: `Langkah ${KIND_LABEL[k]} yang dimatikan (kosong = semua jalan): ${LANGKAH.join(", ")}` },
    { kunci: `${k}_teks`, nilai: (s: PiketSettings) => s.teks[k], keterangan: `Teks pengumuman ${KIND_LABEL[k]} sendiri (kosong = teks bawaan)` },
    { kunci: `${k}_ke_grup`, nilai: (s: PiketSettings) => s.keGrup[k], keterangan: `Grup WhatsApp tujuan pengumuman ${KIND_LABEL[k]}: Nama <id@g.us> (kosong = diteruskan admin)` },
  ]),
];

// ---------------------------------------------------------------------------
// Helpers

export const cellStr = (v: Cell): string => (v === null || v === undefined ? "" : String(v).trim());

export function splitList(v: Cell): string[] {
  return cellStr(v)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

export function joinList(list: string[]): string {
  return list.join(", ");
}

function isBlank(row: Cell[]): boolean {
  return row.every((c) => cellStr(c) === "");
}

function pick<T extends string>(values: readonly T[], v: Cell, fallback: T): T | null {
  const s = cellStr(v).toLowerCase();
  if (s === "") return fallback;
  return (values as readonly string[]).includes(s) ? (s as T) : null;
}

export function rowToObject(tab: PiketTab, row: Cell[]): Record<string, Cell> {
  const out: Record<string, Cell> = {};
  PIKET_COLUMNS[tab].forEach((c, i) => (out[c] = row[i]));
  return out;
}

/** A record as a sheet row (lists joined with ", "). */
export function objectToRow(tab: PiketTab, rec: object): (string | number)[] {
  const r = rec as Record<string, unknown>;
  return PIKET_COLUMNS[tab].map((c) => {
    const v = r[c];
    if (v === null || v === undefined) return "";
    if (Array.isArray(v)) return joinList(v.map(String));
    if (typeof v === "number") return v;
    if (typeof v === "boolean") return v ? "ya" : "tidak";
    return String(v);
  });
}

// ---------------------------------------------------------------------------
// Parsing

export type PiketRaw = Record<string, Cell[][]>;

export function parsePiket(raw: PiketRaw, today: DateStr): PiketData {
  const warnings: PiketWarning[] = [];
  const warn = (tab: string, i: number, message: string, en: string) => warnings.push({ tab, row: i + 2, message, en });
  const rows = (tab: PiketTab) => (raw[tab] ?? []).map((r, i) => ({ r, i })).filter(({ r }) => !isBlank(r));

  const people: Person[] = [];
  const seen = new Set<string>();
  for (const { r, i } of rows(PIKET_TABS.orang)) {
    const o = rowToObject(PIKET_TABS.orang, r);
    const nama = cellStr(o.nama);
    if (!nama) {
      warn(PIKET_TABS.orang, i, "nama kosong", "no name");
      continue;
    }
    if (seen.has(nama.toLowerCase())) warn(PIKET_TABS.orang, i, `nama ganda: ${nama}`, `duplicate name: ${nama}`);
    seen.add(nama.toLowerCase());
    people.push({ nama, panggilan: cellStr(o.panggilan), no_wa: normalizePhone(cellStr(o.no_wa)), catatan: cellStr(o.catatan) });
  }

  const groupNumber = (tab: string, v: Cell, i: number): number | null => {
    const n = Number(cellStr(v));
    if (!Number.isInteger(n) || n <= 0) {
      warn(tab, i, `grup bukan angka: "${cellStr(v)}"`, `group isn't a number: "${cellStr(v)}"`);
      return null;
    }
    return n;
  };

  const jumatGroups: JumatGroup[] = [];
  for (const { r, i } of rows(PIKET_TABS.grupJumat)) {
    const grup = groupNumber(PIKET_TABS.grupJumat, r[0], i);
    if (grup === null) continue;
    const anggota = r.slice(1).map(cellStr).filter(Boolean);
    if (anggota.length) jumatGroups.push({ grup, anggota });
  }
  jumatGroups.sort((a, b) => a.grup - b.grup);

  const bersihGroups: BersihGroup[] = [];
  for (const { r, i } of rows(PIKET_TABS.grupBersih)) {
    const grup = groupNumber(PIKET_TABS.grupBersih, r[0], i);
    if (grup === null) continue;
    const leader = cellStr(r[1]);
    const anggota = r.slice(2).map(cellStr).filter(Boolean);
    if (!leader && !anggota.length) continue;
    if (!leader) warn(PIKET_TABS.grupBersih, i, `grup ${grup} belum punya leader`, `group ${grup} has no leader yet`);
    bersihGroups.push({ grup, leader, anggota });
  }
  bersihGroups.sort((a, b) => a.grup - b.grup);

  const khotbah: KhotbahDay[] = [];
  for (const { r, i } of rows(PIKET_TABS.khotbah)) {
    const o = rowToObject(PIKET_TABS.khotbah, r);
    const tanggal = parseLooseDate(o.tanggal, today);
    if (!tanggal) {
      warn(PIKET_TABS.khotbah, i, `tanggal tidak dikenali: "${cellStr(o.tanggal)}"`, `date not recognised: "${cellStr(o.tanggal)}"`);
      continue;
    }
    khotbah.push({
      tanggal,
      jam: cellStr(o.jam),
      khotib: cellStr(o.khotib),
      muadzin: cellStr(o.muadzin),
      tema: cellStr(o.tema),
      jilid_halaman: cellStr(o.jilid_halaman),
    });
  }
  khotbah.sort((a, b) => a.tanggal.localeCompare(b.tanggal));

  const away: Away[] = [];
  for (const { r, i } of rows(PIKET_TABS.berhalangan)) {
    const o = rowToObject(PIKET_TABS.berhalangan, r);
    const nama = cellStr(o.nama);
    const dari = parseLooseDate(o.dari, today);
    const sampai = cellStr(o.sampai) ? parseLooseDate(o.sampai, today) : dari;
    if (!nama || !dari || !sampai) {
      warn(PIKET_TABS.berhalangan, i, "isi nama, dari dan sampai (tanggal)", "fill in nama, dari and sampai (dates)");
      continue;
    }
    away.push({ nama, dari, sampai, catatan: cellStr(o.catatan) });
  }

  const records: PiketRecord[] = [];
  for (const { r, i } of rows(PIKET_TABS.piket)) {
    const o = rowToObject(PIKET_TABS.piket, r);
    const jenis = pick<PiketKind>(PIKET_KINDS, o.jenis, "jumat");
    const status = pick<PiketStatus>(PIKET_STATUSES, o.status, "menunggu");
    const tanggal = parseLooseDate(o.tanggal, today);
    if (!cellStr(o.id) || !jenis || !status || !tanggal) {
      warn(PIKET_TABS.piket, i, "baris tidak lengkap (id, jenis, tanggal, status)", "incomplete row (id, jenis, tanggal, status)");
      continue;
    }
    records.push({
      id: cellStr(o.id),
      jenis,
      tanggal,
      grup: cellStr(o.grup),
      anggota: splitList(o.anggota),
      posisi_awal: cellStr(o.posisi_awal),
      ditunda_awal: splitList(o.ditunda_awal),
      posisi_akhir: cellStr(o.posisi_akhir),
      ditunda_akhir: splitList(o.ditunda_akhir),
      dilewati: splitList(o.dilewati),
      ditandai: splitList(o.ditandai),
      status,
      dibuat_pada: cellStr(o.dibuat_pada),
      diberitahu_pada: cellStr(o.diberitahu_pada),
      diingatkan_pada: cellStr(o.diingatkan_pada),
      dikirim_pada: cellStr(o.dikirim_pada),
      catatan: cellStr(o.catatan),
      pengingat: cellStr(o.pengingat),
    });
  }

  const attendance: Attendance[] = [];
  for (const { r, i } of rows(PIKET_TABS.kehadiran)) {
    const o = rowToObject(PIKET_TABS.kehadiran, r);
    const jenis = pick<PiketKind>(PIKET_KINDS, o.jenis, "jumat");
    const peran = pick<Peran>(PERAN, o.peran, "piket");
    const status = pick<HadirStatus>(HADIR_STATUSES, o.status, "");
    const kafaroh = pick<KafarohStatus>(KAFAROH_STATUSES, o.kafaroh, "");
    const tanggal = parseLooseDate(o.tanggal, today);
    if (!cellStr(o.id) || !jenis || !peran || status === null || kafaroh === null || !tanggal) {
      warn(PIKET_TABS.kehadiran, i, "baris tidak lengkap atau isinya tidak dikenali", "incomplete row, or a value isn't recognised");
      continue;
    }
    attendance.push({
      id: cellStr(o.id),
      piket_id: cellStr(o.piket_id),
      jenis,
      tanggal,
      nama: cellStr(o.nama),
      peran,
      status,
      kafaroh,
      kafaroh_lunas_pada: cellStr(o.kafaroh_lunas_pada),
      dicek_pada: cellStr(o.dicek_pada),
      kafaroh_diingatkan: cellStr(o.kafaroh_diingatkan),
      diperbarui_pada: cellStr(o.diperbarui_pada),
      catatan: cellStr(o.catatan),
    });
  }

  const pengingat: Pengingat[] = [];
  for (const { r, i } of rows(PIKET_TABS.pengingat)) {
    const o = rowToObject(PIKET_TABS.pengingat, r);
    const ulang = pick<Ulang>(ULANG, o.ulang, "minggu");
    const mulai = parseLooseDate(o.mulai, today);
    if (!cellStr(o.id) || !cellStr(o.nama) || !ulang || !mulai) {
      warn(PIKET_TABS.pengingat, i, "baris tidak lengkap (id, nama, ulang, mulai)", "incomplete row (id, nama, ulang, mulai)");
      continue;
    }
    const int = (v: Cell, fallback: number, min: number, max: number) => {
      const n = cellStr(v) === "" ? fallback : Number(cellStr(v));
      return Number.isInteger(n) && n >= min && n <= max ? n : fallback;
    };
    const aktif = cellStr(o.aktif).toLowerCase();
    pengingat.push({
      id: cellStr(o.id),
      nama: cellStr(o.nama),
      aktif: aktif === "hapus" ? "hapus" : aktif === "ya" ? "ya" : "tidak",
      ulang,
      tiap: int(o.tiap, 1, 1, 52),
      hari: splitList(o.hari).map((h) => h.toLowerCase()),
      mulai,
      sampai: parseLooseDate(o.sampai, today) ?? "",
      grup: cellStr(o.grup)
        .split("\n")
        .map(splitList)
        .filter((g) => g.length),
      mulai_grup: int(o.mulai_grup, 1, 1, 99),
      keterangan: cellStr(o.keterangan),
      teks: cellStr(o.teks),
      teks_pribadi: cellStr(o.teks_pribadi),
      langkah: parseLangkah(o.langkah),
      kirim_hmin: int(o.kirim_hmin, 1, 0, 14),
      kirim_jam: int(o.kirim_jam, 9, 0, 23),
      cek_hplus: int(o.cek_hplus, 0, 0, 7),
      cek_jam: int(o.cek_jam, 19, 0, 23),
      ke_grup: cellStr(o.ke_grup),
      sungguhan: cellStr(o.sungguhan).toLowerCase() === "ya",
    });
  }

  const jadwalPengingat: JadwalPengingat[] = [];
  for (const { r, i } of rows(PIKET_TABS.jadwalPengingat)) {
    const o = rowToObject(PIKET_TABS.jadwalPengingat, r);
    const tanggal = parseLooseDate(o.tanggal, today);
    if (!cellStr(o.pengingat) || !tanggal) {
      warn(PIKET_TABS.jadwalPengingat, i, "isi pengingat (id) dan tanggal", "fill in pengingat (id) and tanggal");
      continue;
    }
    jadwalPengingat.push({ pengingat: cellStr(o.pengingat), tanggal, petugas: splitList(o.petugas), keterangan: cellStr(o.keterangan), libur: cellStr(o.libur).toLowerCase() === "ya" });
  }
  jadwalPengingat.sort((a, b) => a.tanggal.localeCompare(b.tanggal));

  const settings = parseSettings(raw[PIKET_TABS.pengaturan] ?? [], today, (i, m, en) => warn(PIKET_TABS.pengaturan, i, m, en));

  // Cross-checks: every roster name should be in Orang.
  const known = new Set(people.map((p) => p.nama.toLowerCase()));
  const missing = new Set<string>();
  for (const g of jumatGroups) for (const n of g.anggota) if (!known.has(n.toLowerCase())) missing.add(n);
  for (const g of bersihGroups) for (const n of [g.leader, ...g.anggota]) if (n && !known.has(n.toLowerCase())) missing.add(n);
  for (const n of missing) warnings.push({ tab: PIKET_TABS.orang, row: 0, message: `${n} ada di grup tapi belum ada di tab Orang`, en: `${n} is in a group but not on the Orang tab yet` });

  return { people, jumatGroups, bersihGroups, khotbah, away, records, attendance, pengingat, jadwalPengingat, settings, warnings };
}

export function parseLangkah(v: Cell): Langkah[] {
  const on = splitList(v).map((s) => s.toLowerCase());
  return LANGKAH.filter((l) => on.includes(l));
}

export function parseSettings(rows: Cell[][], today: DateStr, warn: (i: number, m: string, en: string) => void = () => {}): PiketSettings {
  const map = new Map<string, string>();
  rows.forEach((r, i) => {
    const k = cellStr(r[0]).toLowerCase();
    if (!k) return;
    if (map.has(k)) warn(i, `kunci ganda: ${k}`, `duplicate key: ${k}`);
    map.set(k, r[1] === null || r[1] === undefined ? "" : String(r[1]));
  });
  const d = DEFAULT_SETTINGS;
  const text = (k: string, fallback: string) => {
    const v = map.get(k);
    return v !== undefined && v.trim() !== "" ? v : fallback;
  };
  const num = (k: string, fallback: number) => {
    const n = Number(text(k, String(fallback)).trim());
    return Number.isInteger(n) && n > 0 ? n : fallback;
  };
  const perKind = <T>(suffix: string, read: (v: string) => T) =>
    Object.fromEntries(BUILTIN_KINDS.map((k) => [k, read(text(`${k}_${suffix}`, ""))])) as Record<BuiltinKind, T>;
  const between = (n: number, max: number, fallback: number) => (n <= max ? n : fallback);
  const date = (k: string, fallback: DateStr) => parseLooseDate(text(k, fallback).trim(), today) ?? fallback;
  const yes = (k: string, fallback: boolean) => {
    const v = text(k, fallback ? "ya" : "tidak").trim().toLowerCase();
    return ["ya", "y", "yes", "true", "1", "on"].includes(v);
  };
  return {
    modeUji: yes("mode_uji", d.modeUji),
    jamPiketJumat: text("jam_piket_jumat", d.jamPiketJumat).trim(),
    jamKhotbah: text("jam_khotbah", d.jamKhotbah).trim(),
    tugasJumat: text("tugas_jumat", d.tugasJumat.join("\n"))
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean),
    tugasBersih: text("tugas_bersih", d.tugasBersih).replace(/\r\n/g, "\n").replace(/\s+$/, ""),
    catatanDalamMasjid: text("catatan_dalam_masjid", d.catatanDalamMasjid).trim(),
    kafaroh: text("kafaroh", d.kafaroh).trim(),
    jumatMulai: {
      tanggal: date("jumat_mulai_tanggal", d.jumatMulai.tanggal),
      grup: num("jumat_mulai_grup", d.jumatMulai.grup),
      urutan: num("jumat_mulai_urutan", d.jumatMulai.urutan),
    },
    bersihMulai: {
      tanggal: date("bersih_mulai_tanggal", d.bersihMulai.tanggal),
      grup: num("bersih_mulai_grup", d.bersihMulai.grup),
    },
    tanpa: perKind("tanpa", parseLangkah),
    teks: perKind("teks", (v) => v.replace(/\r\n/g, "\n").trim()),
    keGrup: perKind("ke_grup", (v) => v.trim()),
    jumatHmin: between(num("jumat_draf_hmin", d.jumatHmin), 6, d.jumatHmin),
    bersihHmin: between(num("bersih_draf_hmin", d.bersihHmin), 5, d.bersihHmin),
  };
}
