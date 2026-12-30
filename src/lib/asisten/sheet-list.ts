import type { Cell } from "../db/schema";
import { spreadsheetId } from "./pengajar";
import { fold } from "./private-logic";
import { ASISTEN_TABS, objectToRow, rowToObject } from "./schema";

/**
 * The Google Sheets the assistant may open (spec §17.12): tab `AsistenSheet`,
 * one row per sheet, filled in on the website or by hand. `akses` is what the
 * assistant is allowed to do; `status` what the app's Google account turned
 * out to be able to do. Pure, for tests.
 */

/** Who may ask about it: ADMIN_PHONES, every pengurus, or everyone the assistant answers (groups too). */
export type SheetSiapa = "admin" | "pengurus" | "semua";
export type SheetAkses = "baca" | "ubah";
/** Two layouts have tools of their own; anything else is read as a plain table. "aplikasi": the app's own data, listed so everything is in one place. */
export type SheetJenis = "umum" | "jadwal_pengajar" | "absensi" | "aplikasi";
/** "" = not checked yet. */
export type SheetStatus = "ubah" | "baca" | "tidak" | "";

export interface AsistenSheet {
  /** The key: what people call it. */
  nama: string;
  link: string;
  /** What is in it and when to look there, for the assistant. */
  untuk: string;
  siapa: SheetSiapa;
  akses: SheetAkses;
  jenis: SheetJenis;
  status: SheetStatus;
  dicek_pada: string;
}

export const SIAPA_LABEL: Record<SheetSiapa, string> = { admin: "admin saja", pengurus: "pengurus", semua: "semua" };
export const AKSES_LABEL: Record<SheetAkses, string> = { baca: "baca", ubah: "baca dan ubah" };
export const JENIS_LABEL: Record<SheetJenis, string> = { umum: "tabel biasa", jadwal_pengajar: "jadwal pengajar", absensi: "absensi kelompok", aplikasi: "sheet aplikasi" };
/** The English labels are for the website only: the sheet keeps the Indonesian ones. */
export const JENIS_LABEL_EN: Record<SheetJenis, string> = { umum: "plain table", jadwal_pengajar: "teachers' schedule", absensi: "attendance list", aplikasi: "app sheet" };
/** In `akses` for the app's own data: the list says nothing about it, its tools have their own rules. */
export const OWN_AKSES = "lewat alatnya sendiri";
export const STATUS_LABEL: Record<SheetStatus, string> = { ubah: "bisa dibaca dan diubah", baca: "hanya bisa dibaca", tidak: "belum bisa dibuka", "": "" };
export const STATUS_LABEL_EN: Record<SheetStatus, string> = { ubah: "can be read and edited", baca: "can only be read", tidak: "can't be opened yet", "": "" };

const str = (v: Cell) => String(v ?? "").trim();

/** Rows are also typed by hand: anything unclear becomes the careful choice (admin only, reading only). */
export function parseSheet(row: Cell[]): AsistenSheet | null {
  const o = rowToObject(ASISTEN_TABS.sheet, row);
  const nama = str(o.nama);
  const link = str(o.link);
  if (!nama || !link) return null;
  const siapa = fold(str(o.siapa));
  const jenis: SheetJenis = /aplikasi/i.test(str(o.jenis)) ? "aplikasi" : /absen/i.test(str(o.jenis)) ? "absensi" : /pengajar/i.test(str(o.jenis)) ? "jadwal_pengajar" : "umum";
  const status = str(o.status).toLowerCase();
  return {
    nama,
    link,
    untuk: str(o.untuk),
    // Attendance holds phone numbers and reasons like illness.
    siapa: jenis === "absensi" || jenis === "aplikasi" ? "admin" : siapa === "semua" ? "semua" : siapa === "pengurus" ? "pengurus" : "admin",
    akses: jenis !== "aplikasi" && /^(baca (dan|&) )?ubah$|^(baca (dan|&) )?tulis$|^edit(or)?$/i.test(str(o.akses)) ? "ubah" : "baca",
    jenis,
    status: (Object.keys(STATUS_LABEL) as SheetStatus[]).find((k) => STATUS_LABEL[k] === status) ?? "",
    dicek_pada: str(o.dicek_pada),
  };
}

export const sheetRow = (s: AsistenSheet) =>
  objectToRow(ASISTEN_TABS.sheet, { ...s, siapa: SIAPA_LABEL[s.siapa], akses: s.jenis === "aplikasi" ? OWN_AKSES : AKSES_LABEL[s.akses], jenis: JENIS_LABEL[s.jenis], status: STATUS_LABEL[s.status] });

function freeName(want: string, sheets: AsistenSheet[]): string {
  let nama = want;
  for (let n = 2; sheets.some((s) => fold(s.nama) === fold(nama)); n++) nama = `${want} ${n}`;
  return nama;
}

/**
 * The app's own sheets, always in the list and always as such, whatever a row
 * says: the general tools must never reach them. `own` comes from the
 * website's settings, so the links are the ones really in use.
 */
export function withOwnSheets(sheets: AsistenSheet[], own: { id: string; nama: string; untuk: string }[]): AsistenSheet[] {
  const ids = new Set(own.map((o) => o.id).filter(Boolean));
  const out = sheets.map((s): AsistenSheet => (ids.has(spreadsheetId(s.link)) ? { ...s, jenis: "aplikasi", siapa: "admin", akses: "baca" } : s));
  for (const o of own) {
    if (!o.id || out.some((s) => spreadsheetId(s.link) === o.id)) continue;
    out.push({ nama: freeName(o.nama, out), link: `https://docs.google.com/spreadsheets/d/${o.id}/edit`, untuk: o.untuk, siapa: "admin", akses: "baca", jenis: "aplikasi", status: "", dicek_pada: "" });
  }
  return out;
}

/** The list, plus teachers' schedules still in the old setting `jadwal_pengajar`. */
export function withOldLinks(sheets: AsistenSheet[], links: string[]): AsistenSheet[] {
  const known = new Set(sheets.map((s) => spreadsheetId(s.link)));
  const out = [...sheets];
  for (const link of links) {
    const id = spreadsheetId(link);
    if (!id || known.has(id)) continue;
    known.add(id);
    out.push({ nama: freeName("Jadwal pengajar", out), link, untuk: "", siapa: "semua", akses: "baca", jenis: "jadwal_pengajar", status: "", dicek_pada: "" });
  }
  return out;
}

/** The sheets someone may ask about. In a group everyone reads the answer, so only those for everyone. */
export function sheetsFor(sheets: AsistenSheet[], who: "admin" | "pengurus" | "anggota"): AsistenSheet[] {
  return sheets.filter((s) => s.siapa === "semua" || who === "admin" || (s.siapa === "pengurus" && who === "pengurus"));
}

/** Sheets for the general tools: the plain ones, and a teachers' schedule only when it may be edited. */
export const plainSheets = (sheets: AsistenSheet[]) => sheets.filter((s) => s.jenis === "umum" || (s.jenis === "jadwal_pengajar" && s.akses === "ubah"));

/** One line per sheet for the assistant's context. */
export function sheetLines(sheets: AsistenSheet[], mayEdit: boolean): string {
  return plainSheets(sheets)
    .map((s) => `- ${s.nama} (${s.akses === "ubah" && mayEdit ? "bisa dibaca dan diubah" : "hanya dibaca"})${s.untuk ? `: ${s.untuk}` : ""}`)
    .join("\n");
}

/** The sheets with tools of their own, and which: so the assistant knows where everything is. */
export function ownToolLines(sheets: AsistenSheet[], mayEdit: boolean): string {
  return sheets
    .flatMap((s) => {
      const tools = s.jenis === "absensi" ? `lihat_absensi, cari_nomor${s.akses === "ubah" && mayEdit ? ", ubah_absensi" : ""}` : s.jenis === "jadwal_pengajar" ? "jadwal_pengajar" : "";
      if (!tools && s.jenis !== "aplikasi") return [];
      return [`- ${s.nama}${tools ? ` (alat: ${tools})` : " (data aplikasi)"}${s.untuk ? `: ${s.untuk}` : ""}`];
    })
    .join("\n");
}
