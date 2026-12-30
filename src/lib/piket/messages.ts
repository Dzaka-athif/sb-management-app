/**
 * Announcement texts in the owner's own format (pure). The group
 * announcements go to the owner to forward; the private messages use the
 * templates in `./templates.ts`.
 */
import type { DateStr } from "../dates";
import { type Lang, monthNameLong, weekdayName } from "../format";
import { fillTeks, TEKS_BAWAAN, TEKS_LAIN, TEKS_LAIN_PRIBADI, TEKS_INGATKAN_PRIBADI } from "./teks";

export const BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];

const parts = (d: DateStr) => {
  const [y, m, day] = d.split("-").map(Number);
  return { y, m, day };
};
const pad = (n: number) => String(n).padStart(2, "0");

/** "13-11-2026" */
export function dmy(d: DateStr): string {
  const { y, m, day } = parts(d);
  return `${pad(day)}-${pad(m)}-${y}`;
}

/** "20 November 2026" (withYear) or "20 November" */
export function tanggalPanjang(d: DateStr, withYear = true, lang: Lang = "id"): string {
  const { y, m, day } = parts(d);
  return `${day} ${monthNameLong(m - 1, lang)}${withYear ? ` ${y}` : ""}`;
}

export const HARI = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"];

/** "Jumat, 20 November 2026" */
export function hariTanggal(d: DateStr, lang: Lang = "id"): string {
  return `${weekdayName(d, lang)}, ${tanggalPanjang(d, true, lang)}`;
}

/** "November 2026" for a "YYYY-MM" month. */
export function bulanTahun(month: string, lang: Lang = "id"): string {
  const [y, m] = month.split("-").map(Number);
  return `${monthNameLong(m - 1, lang)} ${y}`;
}

/** Weekend label as in the announcement: "14/15-11-2026", or "31-10/01-11-2026" across months. */
export function weekendDmy(saturday: DateStr, sunday: DateStr): string {
  const a = parts(saturday);
  const b = parts(sunday);
  if (a.m === b.m) return `${pad(a.day)}/${pad(b.day)}-${pad(a.m)}-${a.y}`;
  if (a.y === b.y) return `${pad(a.day)}-${pad(a.m)}/${pad(b.day)}-${pad(b.m)}-${b.y}`;
  return `${dmy(saturday)}/${dmy(sunday)}`;
}

/** Weekend label for private messages: "21/22 November 2026" or "31 Oktober/1 November 2026". */
export function weekendPanjang(saturday: DateStr, sunday: DateStr, lang: Lang = "id"): string {
  const a = parts(saturday);
  const b = parts(sunday);
  if (a.m === b.m) return `${a.day}/${b.day} ${monthNameLong(a.m - 1, lang)} ${a.y}`;
  return `${a.day} ${monthNameLong(a.m - 1, lang)}/${b.day} ${monthNameLong(b.m - 1, lang)} ${b.y}`;
}

export function temaLine(tema: string, jilidHalaman: string): string {
  const t = tema.trim();
  const j = jilidHalaman.trim();
  if (!t) return j || "-";
  return j ? `${t}, ${j}` : t;
}

const numbered = (items: string[]) => items.map((s, i) => `${i + 1}. ${s}`);

// ---------------------------------------------------------------------------
// Group announcements

export interface JumatAnnouncement {
  friday: DateStr;
  jamKhotbah: string;
  khotib: string;
  tema: string;
  jilidHalaman: string;
  muadzin: string;
  jamPiket: string;
  team: string[];
  tugas: string[];
}

export function jumatAnnouncement(a: JumatAnnouncement, teks = TEKS_BAWAAN.jumat): string {
  return fillTeks(teks || TEKS_BAWAAN.jumat, {
    tanggal: dmy(a.friday),
    jam_khotbah: a.jamKhotbah,
    khotib: a.khotib || "-",
    tema: temaLine(a.tema, a.jilidHalaman),
    muadzin: a.muadzin || "-",
    jam_piket: a.jamPiket,
    petugas: numbered(a.team).join("\n"),
    tugas: numbered(a.tugas).join("\n"),
  });
}

export interface BersihAnnouncement {
  saturday: DateStr;
  sunday: DateStr;
  members: string[];
  leader: string;
  tugas: string;
  catatanDalamMasjid: string;
  kafaroh: string;
}

export function bersihAnnouncement(a: BersihAnnouncement, teks = TEKS_BAWAAN.bersih): string {
  return fillTeks(teks || TEKS_BAWAAN.bersih, {
    tanggal: weekendDmy(a.saturday, a.sunday),
    petugas: numbered(a.members).join("\n"),
    leader: a.leader || "-",
    tugas: a.tugas,
    catatan: a.catatanDalamMasjid,
    kafaroh: a.kafaroh,
  });
}

export interface KhotbahMonthDay {
  tanggal: DateStr;
  khotib: string;
  tema: string;
  jilidHalaman: string;
  muadzin: string;
}

export function khotbahMonthAnnouncement(month: string, days: KhotbahMonthDay[], teks = TEKS_BAWAAN.khotbah): string {
  const blocks = days.map((d) =>
    [`*${tanggalPanjang(d.tanggal, false)}*`, `Khotbah : ${d.khotib || "-"}`, `Tema : ${temaLine(d.tema, d.jilidHalaman)}`, `Muadzin : ${d.muadzin || "-"}`].join("\n"),
  );
  return fillTeks(teks || TEKS_BAWAAN.khotbah, { bulan: bulanTahun(month), jadwal: blocks.join("\n\n") });
}

/** The announcement of a pengingat made in chat. */
export interface LainAnnouncement {
  nama: string;
  tanggal: DateStr;
  petugas: string[];
  grup: string;
  keterangan: string;
  /** Teams take turns. */
  bergilir: boolean;
}

export function lainAnnouncement(a: LainAnnouncement, teks = ""): string {
  return fillTeks(teks || TEKS_LAIN, { nama: a.nama, tanggal: hariTanggal(a.tanggal), petugas: numbered(a.petugas).join("\n"), grup: a.grup, keterangan: a.keterangan });
}

/** Its private message to one person. */
export function lainPribadi(panggilan: string, a: LainAnnouncement, teks = ""): string {
  return fillTeks(teks || (a.bergilir ? TEKS_LAIN_PRIBADI : TEKS_INGATKAN_PRIBADI), { panggilan, nama: a.nama, tanggal: hariTanggal(a.tanggal), petugas: a.petugas.join(", "), grup: a.grup, keterangan: a.keterangan });
}

// ---------------------------------------------------------------------------
// Template values (keep the order of {{n}} in ./templates.ts)

export const KHOTIB_NOTE = "Jazakumullohu khoiro atas kesediaannya menyampaikan khotbah.";
export const MUADZIN_NOTE = "Amal sholih muadzin untuk datang 30 menit sebelum khotbah dimulai dan langsung adzan pertama.";

export function jumatTugasParams(name: string, friday: DateStr, jamPiket: string, tugas: string[]): string[] {
  return [name, tanggalPanjang(friday), jamPiket, tugas.map((t) => t.replace(/\.$/, "")).join("; ")];
}

export function khotbahPengingatParams(name: string, role: "khotib" | "muadzin", friday: DateStr, jam: string, tema: string, jilidHalaman: string): string[] {
  return [name, role, tanggalPanjang(friday), jam, temaLine(tema, jilidHalaman), role === "khotib" ? KHOTIB_NOTE : MUADZIN_NOTE];
}

export function bersihLeaderParams(name: string, saturday: DateStr, sunday: DateStr, others: string[], deadline: DateStr): string[] {
  return [name, weekendPanjang(saturday, sunday), others.join(", ") || "-", tanggalPanjang(deadline, false)];
}

export function bersihAnggotaParams(name: string, saturday: DateStr, sunday: DateStr, leader: string, deadline: DateStr, kafaroh: string): string[] {
  return [name, weekendPanjang(saturday, sunday), leader || "-", tanggalPanjang(deadline, false), kafaroh];
}

export function cekParams(name: string, what: string): string[] {
  return [name, what];
}
