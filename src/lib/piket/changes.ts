/**
 * Changes to the piket Sheet asked for in chat (pure). A list of changes is
 * worked out on a copy of the tabs: every rule is checked, and each change is
 * described as "before → after". The same list is worked out again when the
 * user answers "ya", and only saved if it still reads the same.
 */
import { z } from "zod";
import { addDays, type DateStr, isDateStr, isoWeekday, monthKey } from "../dates";
import type { Lang } from "../format";
import { normalizePhone } from "../phone";
import { bulanTahun, hariTanggal, lainAnnouncement, lainPribadi, tanggalPanjang } from "./messages";
import { awayOn, displayName, findPerson, nameKey, sameName } from "./people";
import { HARI_KEY, lainDraft, lainRecords, occurrences, repeatText, upcoming, validHari } from "./pengingat";
import { bersihDraft, findRecord, jumatDraft, khotbahDraft, lainValues, type PiketDraft, recordLabel, replanJumat, unavailableChange } from "./plan";
import { addRow, copyRaw, findRows, removeRow, setRow } from "./raw";
import { bersihMembers, formatCursor, parseCursor } from "./rotation";
import { cellStr, parsePiket, PIKET_TABS, type PiketRaw, rowToObject, SETTING_ROWS, splitList } from "./schema";
import { groupNameOf, KIND_NAME, LANGKAH_LABEL, LANGKAH_OF, langkahLabel } from "./steps";
import { ISIAN, TEKS_BAWAAN, unknownSlots } from "./teks";
import { BUILTIN_KINDS, type BuiltinKind, LANGKAH, type Langkah, type Pengingat, type Person, type PiketData, type PiketRecord, ULANG } from "./types";

// ---------------------------------------------------------------------------
// What can be asked. The same shapes are the assistant's tool inputs.

const NAMA = z.string().min(1).max(60);
const TGL = z.string().describe("Tanggal YYYY-MM-DD.");
const APA = z.string().min(1).max(80).describe('"jumat" (piket Jumatan), "bersih" (piket bersih masjid), "khotbah" (jadwal khotbah bulanan), atau nama pengingat lain.');

export const ORANG = z.object({
  orang: z
    .array(
      z.object({
        nama: NAMA.describe("Nama atau panggilan orang yang sudah ada, atau nama orang baru."),
        baru: z.boolean().optional().describe("true untuk menambah orang yang belum ada di daftar."),
        nama_baru: NAMA.optional().describe("Ganti namanya; ikut berubah di semua grup dan jadwal."),
        panggilan: z.string().max(60).optional().describe('Sapaan di pesan, mis. "Pak Budi".'),
        no_wa: z.string().max(30).optional().describe("Nomor WhatsApp, dengan kode negara bila ada. Kosong (\"\") = hapus nomornya."),
        catatan: z.string().max(300).optional(),
        hapus: z.boolean().optional().describe("true = keluarkan dari daftar dan dari semua grup piket."),
      }),
    )
    .min(1)
    .max(100),
});

export const GRUP = z.object({
  jenis: z.enum(["jumat", "bersih"]),
  grup: z
    .array(
      z.object({
        nomor: z.number().int().min(1).max(99),
        leader: NAMA.optional().describe("Hanya bersih masjid. Tanpa ini leader yang lama tetap."),
        anggota: z.array(NAMA).max(5).optional().describe("Susunan LENGKAP yang baru, berurutan (bersih masjid: tanpa leader). Bukan hanya yang berubah."),
        hapus: z.boolean().optional(),
      }),
    )
    .min(1)
    .max(40),
});

export const KHOTBAH = z.object({
  jumat: z
    .array(
      z.object({
        tanggal: TGL.describe("Tanggal Jumat, YYYY-MM-DD."),
        khotib: z.string().max(60).optional(),
        muadzin: z.string().max(60).optional(),
        tema: z.string().max(200).optional(),
        jilid_halaman: z.string().max(100).optional().describe('Mis. "Jilid 3, Halaman 258".'),
        jam: z.string().max(20).optional().describe("Hanya bila berbeda dari jam biasa."),
        hapus: z.boolean().optional().describe("true = hapus Jumat ini dari jadwal."),
      }),
    )
    .min(1)
    // A whole year at once.
    .max(60),
});

export const BERHALANGAN = z.object({
  tambah: z.array(z.object({ nama: NAMA, dari: TGL, sampai: TGL.optional().describe("Kosong = hanya tanggal itu."), catatan: z.string().max(200).optional() })).max(30).optional(),
  hapus: z.array(z.object({ nama: NAMA, dari: TGL.optional().describe("Kosong = semua yang belum lewat.") })).max(30).optional(),
});

/** Settings that can be changed in chat (steps and the target group have their own change). */
export const KUNCI = [
  "mode_uji",
  "jam_piket_jumat",
  "jam_khotbah",
  "tugas_jumat",
  "tugas_bersih",
  "catatan_dalam_masjid",
  "kafaroh",
  "jumat_mulai_tanggal",
  "jumat_mulai_grup",
  "jumat_mulai_urutan",
  "bersih_mulai_tanggal",
  "bersih_mulai_grup",
  "jumat_draf_hmin",
  "bersih_draf_hmin",
  "jumat_teks",
  "bersih_teks",
  "khotbah_teks",
] as const;

export const PENGATURAN = z.object({
  isi: z.array(z.object({ kunci: z.enum(KUNCI), nilai: z.string().max(3000).describe('Nilai baru. Untuk *_teks: "" = kembali ke teks bawaan.') })).min(1).max(20),
});

export const ALUR = z.object({
  apa: APA,
  matikan: z.array(z.enum(LANGKAH)).optional(),
  nyalakan: z.array(z.enum(LANGKAH)).optional(),
  ke_grup: z.string().max(200).optional().describe('Nama grup WhatsApp tujuan pengumuman; "" = tidak ada (diteruskan admin).'),
});

export const MINGGU = z.object({
  apa: APA,
  tanggal: TGL.describe("Jumat (jumat), Sabtu (bersih), tanggal 1 (khotbah), atau tanggal pengingatnya."),
  berhalangan: z.array(NAMA).max(10).optional(),
  batal_berhalangan: z.array(NAMA).max(10).optional(),
  petugas: z.array(NAMA).max(12).optional().describe("Ganti petugas tanggal itu saja, daftar LENGKAP (bersih masjid: leader dulu)."),
  pindah_ke_minggu_depan: z.boolean().optional().describe("Hanya jumat dengan petugas: yang diganti jadi yang pertama minggu depan. Tanpa ini gilirannya lewat."),
  batalkan: z.boolean().optional().describe("true = tanggal itu tidak ada; false = jadi lagi."),
});

const JAM = z.number().int().min(0).max(23).describe("Jam (0-23, waktu Sydney). Terkirim di antara jam itu dan sejam sesudahnya.");

export const PENGINGAT = z.object({
  pengingat: z.string().min(1).max(80).describe("Nama pengingat: yang baru, atau yang sudah ada untuk mengubahnya."),
  baru: z.boolean().optional().describe("true untuk membuat pengingat baru."),
  nama_baru: z.string().min(1).max(80).optional(),
  aktif: z.boolean().optional().describe("false = berhenti sementara."),
  hapus: z.boolean().optional(),
  ulang: z.enum(ULANG).optional().describe('"minggu" = tiap minggu, "bulan" = tiap bulan, "jadwal" = hanya tanggal yang diisi dengan ubah_tanggal_pengingat (juga untuk sekali saja).'),
  tiap: z.number().int().min(1).max(52).optional().describe("Untuk minggu: setiap berapa minggu (bawaan 1)."),
  hari: z.array(z.string().max(20)).max(7).optional().describe('minggu: "senin".."minggu". bulan: "15", "akhir", "jumat 1" (Jumat pertama), "jumat akhir".'),
  mulai: TGL.optional().describe("Tanggal mulai (bawaan hari ini)."),
  sampai: z.string().optional().describe('Tanggal terakhir; "" = tanpa akhir.'),
  grup: z.array(z.array(NAMA).max(12)).max(40).optional().describe("Daftar tim. Satu tim = selalu mereka; lebih dari satu = bergiliran, satu tim tiap tanggal. [] = tanpa petugas."),
  mulai_grup: z.number().int().min(1).optional().describe("Tim nomor berapa yang pertama."),
  keterangan: z.string().max(1500).optional().describe("Isi {keterangan} di teks, mis. tugasnya."),
  teks: z.string().max(3000).optional().describe(`Teks pengumuman; boleh memuat {${ISIAN.lain.join("}, {")}}. "" = teks bawaan.`),
  teks_pribadi: z.string().max(3000).optional().describe(`Teks pesan pribadi; boleh memuat {${ISIAN.lain_pribadi.join("}, {")}}. "" = teks bawaan.`),
  langkah: z.array(z.enum(LANGKAH)).optional().describe(`Langkah yang dipakai, daftar LENGKAP: ${LANGKAH_OF.lain.map((l) => `${l} (${LANGKAH_LABEL[l]})`).join("; ")}.`),
  tanggal: z.array(TGL).max(60).optional().describe('Untuk ulang "jadwal": tanggal-tanggalnya, mis. satu tanggal untuk sekali saja.'),
  sungguhan: z.boolean().optional().describe("true = pesannya langsung sampai ke orang dan grupnya walau mode uji aktif. Pakai bila penanya menyebut sendiri siapa yang harus diingatkan; untuk piket bergiliran yang masih dicoba biarkan mengikuti mode uji."),
  kirim_hmin: z.number().int().min(0).max(14).optional().describe("Dikirim (atau draf dibuat) berapa hari sebelumnya; 0 = hari itu. Bawaan: 0, atau 1 bila dicek admin dulu."),
  kirim_jam: JAM.optional(),
  cek_hplus: z.number().int().min(0).max(7).optional().describe("Sudah/Belum ditanyakan berapa hari sesudahnya; 0 = hari itu."),
  cek_jam: JAM.optional(),
  ke_grup: z.string().max(200).optional().describe('Nama grup WhatsApp tujuan pengumuman; "" = diteruskan admin.'),
});

export const TANGGAL = z.object({
  pengingat: z.string().min(1).max(80),
  tanggal: z
    .array(
      z.object({
        tanggal: TGL,
        petugas: z.array(NAMA).max(12).optional().describe("Petugas tanggal itu; kosong = menurut giliran."),
        keterangan: z.string().max(500).optional(),
        libur: z.boolean().optional().describe("true = tidak ada pada tanggal itu."),
        hapus: z.boolean().optional().describe("true = hapus isian khusus tanggal itu."),
      }),
    )
    .min(1)
    .max(60),
});

export type Change =
  | { ubah: "orang"; isi: z.infer<typeof ORANG> }
  | { ubah: "grup"; isi: z.infer<typeof GRUP> }
  | { ubah: "khotbah"; isi: z.infer<typeof KHOTBAH> }
  | { ubah: "berhalangan"; isi: z.infer<typeof BERHALANGAN> }
  | { ubah: "pengaturan"; isi: z.infer<typeof PENGATURAN> }
  | { ubah: "alur"; isi: z.infer<typeof ALUR> }
  | { ubah: "minggu"; isi: z.infer<typeof MINGGU> }
  | { ubah: "pengingat"; isi: z.infer<typeof PENGINGAT> }
  | { ubah: "tanggal"; isi: z.infer<typeof TANGGAL> };

export interface ChangeContext {
  today: DateStr;
  now: string;
  /** The hour in Sydney now. */
  hour: number;
  newId: (prefix: string) => string;
}

export type ChangePlan = { ok: true; raw: PiketRaw; lines: string[] } | { ok: false; message: string };

/** A rule that stops the change; its text goes to the assistant. */
class Stop extends Error {}
const stop = (message: string): never => {
  throw new Stop(message);
};

export function planChanges(raw: PiketRaw, changes: Change[], ctx: ChangeContext): ChangePlan {
  const w = new Work(copyRaw(raw), ctx);
  try {
    for (const c of changes) {
      const before = w.lines.length;
      const known = w.notes.length;
      switch (c.ubah) {
        case "orang":
          changePeople(w, c.isi);
          break;
        case "grup":
          changeGroups(w, c.isi);
          break;
        case "khotbah":
          changeKhotbah(w, c.isi);
          break;
        case "berhalangan":
          changeAway(w, c.isi);
          break;
        case "pengaturan":
          changeSettings(w, c.isi);
          break;
        case "alur":
          changeSteps(w, c.isi);
          break;
        case "minggu":
          changeWeek(w, c.isi);
          break;
        case "pengingat":
          changePengingat(w, c.isi);
          break;
        case "tanggal":
          changeDates(w, c.isi);
          break;
      }
      if (w.lines.length === before) stop(w.notes.slice(known).join(" ") || "Tidak ada yang berubah: datanya sudah seperti itu.");
    }
  } catch (err) {
    if (err instanceof Stop) return { ok: false, message: err.message };
    throw err;
  }
  return { ok: true, raw: w.raw, lines: [...w.lines, ...w.notes] };
}

// ---------------------------------------------------------------------------
// The working copy

class Work {
  lines: string[] = [];
  /** Things to know before saying yes, shown last. */
  notes: string[] = [];
  private parsed: PiketData | null = null;

  constructor(
    public raw: PiketRaw,
    public ctx: ChangeContext,
  ) {
    for (const t of Object.values(PIKET_TABS)) this.raw[t] ??= [];
  }

  /** The data as it is now, with the changes so far. */
  get data(): PiketData {
    return (this.parsed ??= parsePiket(this.raw, this.ctx.today));
  }
  say(line: string) {
    this.lines.push(`• ${line}`);
  }
  note(text: string) {
    const line = `⚠️ ${text}`;
    if (!this.notes.includes(line)) this.notes.push(line);
  }
  rows(tab: Tab, match: Parameters<typeof findRows>[2]) {
    return findRows(this.raw, tab, match);
  }
  set(tab: Tab, row: number, patch: object) {
    setRow(this.raw, tab, row, patch);
    this.parsed = null;
  }
  add(tab: Tab, rec: object) {
    addRow(this.raw, tab, rec);
    this.parsed = null;
  }
  remove(tab: Tab, row: number) {
    removeRow(this.raw, tab, row);
    this.parsed = null;
  }
  setting(kunci: string, nilai: string) {
    const row = this.rows(PIKET_TABS.pengaturan, (o) => cellStr(o.kunci).toLowerCase() === kunci).at(-1);
    if (row !== undefined) this.set(PIKET_TABS.pengaturan, row, { nilai });
    else this.add(PIKET_TABS.pengaturan, { kunci, nilai, keterangan: SETTING_ROWS.find((s) => s.kunci === kunci)?.keterangan ?? "" });
  }
  record(id: string, patch: Partial<PiketRecord>) {
    const row = this.rows(PIKET_TABS.piket, (o) => cellStr(o.id) === id)[0];
    this.set(PIKET_TABS.piket, row, patch);
  }
  addRecord(draft: PiketDraft) {
    const prefix = { jumat: "J", bersih: "S", khotbah: "K", lain: "L" }[draft.jenis];
    this.add(PIKET_TABS.piket, { ...draft, id: this.ctx.newId(prefix), dibuat_pada: this.ctx.now });
  }
  names(list: string[]): string {
    return list.map((n) => displayName(this.data.people, n)).join(", ") || "-";
  }
  person(typed: string): Person {
    const found = lookUp(this.data.people, typed);
    if (found.length === 1) return found[0];
    if (found.length > 1) return stop(`"${typed}" bisa ${found.map((p) => `${p.nama}${p.panggilan ? ` (${p.panggilan})` : ""}`).join(" atau ")}. Tanyakan yang mana, lalu pakai namanya persis.`);
    const near = this.data.people.filter((p) => [p.nama, p.panggilan].some((n) => n && (nameKey(n).includes(nameKey(typed)) || nameKey(typed).includes(nameKey(p.nama)))));
    return stop(
      `"${typed}" belum ada di daftar orang.${near.length ? ` Yang mirip: ${near.slice(0, 6).map((p) => p.nama).join(", ")}.` : ""} Bila memang orang baru, tambahkan dulu dengan ubah_orang (baru: true, dengan nomornya; tanyakan nomornya bila belum disebut), lalu ulangi.`,
    );
  }
  /** Names as the tabs use them, without repeats. */
  people(typed: string[]): string[] {
    const out: string[] = [];
    for (const t of typed) {
      const n = this.person(t).nama;
      if (out.includes(n)) stop(`${n} tertulis dua kali.`);
      out.push(n);
    }
    return out;
  }
  date(s: string): DateStr {
    return isDateStr(s) ? s : stop(`Tanggal "${s}" tidak valid (YYYY-MM-DD).`);
  }
}

type Tab = Parameters<typeof findRows>[1];

/** Everyone the typed name can mean: an exact name first, else a panggilan or a name without its title. */
function lookUp(people: Person[], typed: string): Person[] {
  const exact = people.filter((p) => sameName(p.nama, typed));
  if (exact.length) return exact;
  const calling = people.filter((p) => p.panggilan && sameName(p.panggilan, typed));
  if (calling.length) return calling;
  return people.filter((p) => findPerson([p], typed));
}

const show = (s: string) => s || "(kosong)";
const phoneText = (n: string) => (n ? `+${n}` : "(belum ada nomor)");

// ---------------------------------------------------------------------------
// People

function cleanName(s: string): string {
  const n = s.trim().replace(/\s+/g, " ");
  if (!n || /[,\n:<>{}]/.test(n)) stop(`Nama "${s}" tidak bisa dipakai (tanpa koma, titik dua atau kurung kurawal).`);
  return n;
}

function cleanPhone(s: string): string {
  if (!s.trim()) return "";
  const n = normalizePhone(s);
  if (!/^[1-9]\d{8,14}$/.test(n)) stop(`Nomor "${s}" tidak dikenali. Tulis dengan kode negara, mis. 61412345678 atau 6281234567890.`);
  return n;
}

function changePeople(w: Work, isi: z.infer<typeof ORANG>) {
  for (const c of isi.orang) {
    if (c.baru) {
      const nama = cleanName(c.nama);
      const clash = lookUp(w.data.people, nama);
      if (clash.some((p) => sameName(p.nama, nama))) stop(`${nama} sudah ada di daftar orang.`);
      const no_wa = cleanPhone(c.no_wa ?? "");
      w.add(PIKET_TABS.orang, { nama, panggilan: c.panggilan?.trim() ?? "", no_wa, catatan: c.catatan?.trim() ?? "" });
      w.say(`Orang baru: *${nama}*${c.panggilan ? ` (${c.panggilan.trim()})` : ""}, ${phoneText(no_wa)}`);
      if (clash.length) w.note(`Sudah ada ${clash.map((p) => `${p.nama}${p.panggilan ? ` (${p.panggilan})` : ""}`).join(", ")}; pastikan ${nama} orang yang berbeda.`);
      samePhoneNote(w, nama, no_wa);
      continue;
    }

    const p = w.person(c.nama);
    const row = w.rows(PIKET_TABS.orang, (o) => sameName(cellStr(o.nama), p.nama))[0];
    if (c.hapus) {
      removePerson(w, p, row);
      continue;
    }
    if (c.no_wa !== undefined) {
      const no_wa = cleanPhone(c.no_wa);
      if (no_wa !== p.no_wa) {
        w.set(PIKET_TABS.orang, row, { no_wa });
        w.say(`Nomor *${p.panggilan || p.nama}*: ${phoneText(p.no_wa)} → ${phoneText(no_wa)}`);
        samePhoneNote(w, p.nama, no_wa);
      }
    }
    if (c.panggilan !== undefined && c.panggilan.trim() !== p.panggilan) {
      w.set(PIKET_TABS.orang, row, { panggilan: c.panggilan.trim() });
      w.say(`Panggilan *${p.nama}*: ${show(p.panggilan)} → ${show(c.panggilan.trim())}`);
    }
    if (c.catatan !== undefined && c.catatan.trim() !== p.catatan) {
      w.set(PIKET_TABS.orang, row, { catatan: c.catatan.trim() });
      w.say(`Catatan *${p.nama}*: ${show(p.catatan)} → ${show(c.catatan.trim())}`);
    }
    if (c.nama_baru !== undefined && cleanName(c.nama_baru) !== p.nama) renamePerson(w, p, row, cleanName(c.nama_baru));
  }
}

function samePhoneNote(w: Work, nama: string, no_wa: string) {
  const other = no_wa ? w.data.people.find((x) => x.no_wa === no_wa && !sameName(x.nama, nama)) : undefined;
  if (other) w.note(`Nomor ${phoneText(no_wa)} juga dipakai ${other.nama}.`);
}

/** Lists of names in the bot's own rows. */
const NAME_LISTS = ["anggota", "ditunda_awal", "ditunda_akhir", "dilewati", "ditandai"] as const;

function renamePerson(w: Work, p: Person, row: number, baru: string) {
  const people = w.data.people;
  const clash = lookUp(people, baru).filter((x) => x.nama !== p.nama);
  if (clash.length) stop(`Nama ${baru} sudah dipakai ${clash[0].nama}.`);
  const swap = (n: string) => (n && findPerson(people, n)?.nama === p.nama ? baru : n);
  const swapList = (cell: unknown) => splitList(cell as string).map(swap).join(", ");
  let places = 0;
  /** Rewrite some columns of every row of a tab where the name occurs. */
  const each = (tab: Tab, cols: readonly string[], change: (v: string) => string) => {
    for (const i of w.rows(tab, () => true)) {
      const o = rowObject(w, tab, i);
      const patch: Record<string, string> = {};
      for (const col of cols) {
        const old = cellStr(o[col]);
        if (old && change(old) !== old && splitList(old.replace(/\n/g, ",")).some((n) => swap(n) !== n)) patch[col] = change(old);
      }
      if (!Object.keys(patch).length) continue;
      setRow(w.raw, tab, i, patch);
      places++;
    }
  };
  each(PIKET_TABS.grupJumat, ["anggota_1", "anggota_2", "anggota_3", "anggota_4", "anggota_5"], swap);
  each(PIKET_TABS.grupBersih, ["leader", "anggota_1", "anggota_2", "anggota_3", "anggota_4", "anggota_5"], swap);
  each(PIKET_TABS.khotbah, ["khotib", "muadzin"], swap);
  each(PIKET_TABS.berhalangan, ["nama"], swap);
  each(PIKET_TABS.piket, NAME_LISTS, swapList);
  each(PIKET_TABS.kehadiran, ["nama"], swap);
  each(PIKET_TABS.pengingat, ["grup"], (v) => v.split("\n").map(swapList).join("\n"));
  each(PIKET_TABS.jadwalPengingat, ["petugas"], swapList);
  w.set(PIKET_TABS.orang, row, { nama: baru });
  w.say(`Nama *${p.nama}* → *${baru}*${places ? ` (ikut diganti di ${places} baris grup dan jadwal)` : ""}`);
}

const rowObject = (w: Work, tab: Tab, row: number) => rowToObject(tab, w.raw[tab][row]);

function removePerson(w: Work, p: Person, row: number) {
  const before = w.data;
  const is = (n: string) => findPerson(before.people, n)?.nama === p.nama;
  const from: string[] = [];
  for (const g of before.jumatGroups.filter((g) => g.anggota.some(is))) {
    writeJumatGroup(w, g.grup, g.anggota.filter((n) => !is(n)));
    from.push(`grup Jumat ${g.grup}`);
  }
  for (const g of before.bersihGroups.filter((g) => [g.leader, ...g.anggota].some(is))) {
    const rest = g.anggota.filter((n) => !is(n));
    if (is(g.leader) && rest.length) stop(`${p.nama} leader grup bersih masjid ${g.grup}. Tentukan dulu leader penggantinya dengan ubah_grup_piket.`);
    writeBersihGroup(w, g.grup, is(g.leader) ? "" : g.leader, rest);
    from.push(`grup bersih masjid ${g.grup}`);
  }
  for (const x of before.pengingat.filter((x) => x.aktif !== "hapus" && x.grup.some((g) => g.some(is)))) {
    const at = w.rows(PIKET_TABS.pengingat, (o) => cellStr(o.id) === x.id)[0];
    // An emptied team disappears; the count of teams is part of whose turn it is.
    const grup = x.grup.map((g) => g.filter((n) => !is(n)));
    if (x.grup.length > 1 && grup.some((g) => !g.length)) stop(`${p.nama} satu-satunya di salah satu tim ${x.nama}. Atur dulu timnya dengan atur_pengingat.`);
    w.set(PIKET_TABS.pengingat, at, { grup: teamsCell(grup) });
    from.push(x.nama);
  }
  followQueue(w, before);
  // Someone postponed to next Friday would still be planned: they no longer are.
  const last = lastJumat(before);
  if (last?.ditunda_akhir.some(is)) w.record(last.id, { ditunda_akhir: last.ditunda_akhir.filter((n) => !is(n)) });
  for (const a of w.rows(PIKET_TABS.berhalangan, (o) => is(cellStr(o.nama)))) w.remove(PIKET_TABS.berhalangan, a);
  w.remove(PIKET_TABS.orang, row);
  w.say(`Hapus *${p.nama}* dari daftar orang${from.length ? ` dan dari ${from.join(", ")}` : ""}`);
  const ahead = [
    ...before.records.filter((r) => r.status === "menunggu" && r.anggota.some(is)).map((r) => recordLabel(r, before)),
    ...before.khotbah.filter((k) => k.tanggal >= w.ctx.today && (is(k.khotib) || is(k.muadzin))).map((k) => `khotbah ${tanggalPanjang(k.tanggal, false)}`),
    ...before.jadwalPengingat.filter((r) => r.tanggal >= w.ctx.today && r.petugas.some(is)).map((r) => `${before.pengingat.find((x) => x.id === r.pengingat)?.nama ?? "pengingat"} ${tanggalPanjang(r.tanggal, false)}`),
  ];
  if (ahead.length) w.note(`${p.nama} masih tercatat di ${ahead.join(", ")}; itu tidak ikut dihapus.`);
}

// ---------------------------------------------------------------------------
// Groups

const anggotaCells = (list: string[]) => Object.fromEntries([0, 1, 2, 3, 4].map((i) => [`anggota_${i + 1}`, list[i] ?? ""]));

function writeJumatGroup(w: Work, grup: number, anggota: string[]) {
  const row = w.rows(PIKET_TABS.grupJumat, (o) => Number(cellStr(o.grup)) === grup)[0];
  if (!anggota.length) {
    if (row !== undefined) w.remove(PIKET_TABS.grupJumat, row);
  } else if (row === undefined) w.add(PIKET_TABS.grupJumat, { grup, ...anggotaCells(anggota) });
  else w.set(PIKET_TABS.grupJumat, row, anggotaCells(anggota));
}

function writeBersihGroup(w: Work, grup: number, leader: string, anggota: string[]) {
  const row = w.rows(PIKET_TABS.grupBersih, (o) => Number(cellStr(o.grup)) === grup)[0];
  if (!leader && !anggota.length) {
    if (row !== undefined) w.remove(PIKET_TABS.grupBersih, row);
  } else if (row === undefined) w.add(PIKET_TABS.grupBersih, { grup, leader, ...anggotaCells(anggota) });
  else w.set(PIKET_TABS.grupBersih, row, { leader, ...anggotaCells(anggota) });
}

const lastJumat = (d: PiketData): PiketRecord | undefined =>
  d.records.filter((r) => r.jenis === "jumat" && r.status !== "batal" && r.tanggal >= d.settings.jumatMulai.tanggal).sort((a, b) => b.tanggal.localeCompare(a.tanggal))[0];

/**
 * The queue's place is a group and a position in it. When a group changes,
 * keep it on the same person, so nobody is skipped or doubled.
 */
function followQueue(w: Work, before: PiketData) {
  const after = w.data;
  const follow = (cursor: string): string => {
    const c = parseCursor(cursor);
    const name = c && before.jumatGroups.find((g) => g.grup === c.grup)?.anggota[c.idx];
    const at = name ? after.jumatGroups.find((g) => g.grup === c.grup)?.anggota.findIndex((n) => sameName(n, name)) : undefined;
    return c && at !== undefined && at >= 0 ? formatCursor({ grup: c.grup, idx: at }) : cursor;
  };
  const last = lastJumat(before);
  if (!last) {
    const s = before.settings.jumatMulai;
    const start = formatCursor({ grup: s.grup, idx: s.urutan - 1 });
    const next = parseCursor(follow(start));
    if (next && next.idx !== s.urutan - 1) w.setting("jumat_mulai_urutan", String(next.idx + 1));
    return;
  }
  const patch = { posisi_akhir: follow(last.posisi_akhir), ...(last.status === "menunggu" ? { posisi_awal: follow(last.posisi_awal) } : {}) };
  if (patch.posisi_akhir !== last.posisi_akhir || (patch.posisi_awal ?? last.posisi_awal) !== last.posisi_awal) w.record(last.id, patch);
}

function changeGroups(w: Work, isi: z.infer<typeof GRUP>) {
  const before = w.data;
  const touched: number[] = [];
  for (const g of isi.grup) {
    if (isi.jenis === "jumat") {
      const old = w.data.jumatGroups.find((x) => x.grup === g.nomor);
      if (g.leader) stop("Grup Jumat tidak punya leader.");
      if (g.hapus) {
        if (!old) stop(`Grup Jumat ${g.nomor} tidak ada.`);
        if (w.data.jumatGroups.length === 1) stop("Ini grup Jumat terakhir. Untuk menghentikan piketnya, matikan langkah otomatis dengan ubah_alur.");
        writeJumatGroup(w, g.nomor, []);
        w.say(`Hapus grup Jumat ${g.nomor} (${w.names(old!.anggota)})`);
        continue;
      }
      if (!g.anggota?.length) stop(`Isi anggota grup Jumat ${g.nomor}.`);
      const anggota = w.people(g.anggota!);
      if (old && old.anggota.join() === anggota.join()) continue;
      writeJumatGroup(w, g.nomor, anggota);
      w.say(old ? `Grup Jumat ${g.nomor}: ${w.names(old.anggota)} → ${w.names(anggota)}` : `Grup Jumat baru ${g.nomor}: ${w.names(anggota)}`);
    } else {
      const old = w.data.bersihGroups.find((x) => x.grup === g.nomor);
      if (g.hapus) {
        if (!old) stop(`Grup bersih masjid ${g.nomor} tidak ada.`);
        if (w.data.bersihGroups.length === 1) stop("Ini grup bersih masjid terakhir. Untuk menghentikan piketnya, matikan langkah otomatis dengan ubah_alur.");
        writeBersihGroup(w, g.nomor, "", []);
        w.say(`Hapus grup bersih masjid ${g.nomor} (${w.names(bersihMembers(old!))})`);
        continue;
      }
      const leader = g.leader ? w.person(g.leader).nama : (old?.leader ?? "");
      if (!leader) stop(`Isi leader grup bersih masjid ${g.nomor}.`);
      const anggota = g.anggota ? w.people(g.anggota) : (old?.anggota ?? []);
      if (anggota.some((n) => sameName(n, leader))) stop(`${leader} jadi leader grup ${g.nomor}, jadi tidak ditulis lagi di anggota.`);
      if (old && old.leader === leader && old.anggota.join() === anggota.join()) continue;
      writeBersihGroup(w, g.nomor, leader, anggota);
      const text = (l: string, a: string[]) => `${w.names([l])} (leader), ${w.names(a)}`;
      w.say(old ? `Grup bersih masjid ${g.nomor}: ${text(old.leader, old.anggota)} → ${text(leader, anggota)}` : `Grup bersih masjid baru ${g.nomor}: ${text(leader, anggota)}`);
    }
    touched.push(g.nomor);
  }
  if (isi.jenis === "jumat") followQueue(w, before);
  const after = w.data;
  const twice = new Set<string>();
  const seen = new Map<string, number>();
  for (const g of isi.jenis === "jumat" ? after.jumatGroups : after.bersihGroups.map((g) => ({ grup: g.grup, anggota: bersihMembers(g) }))) {
    for (const n of g.anggota) {
      if (seen.has(nameKey(n)) && (touched.includes(g.grup) || touched.includes(seen.get(nameKey(n))!))) twice.add(`${w.names([n])} (grup ${seen.get(nameKey(n))} dan ${g.grup})`);
      seen.set(nameKey(n), g.grup);
    }
  }
  if (twice.size) w.note(`Ada di dua grup: ${[...twice].join(", ")}.`);
  const waiting = after.records.filter((r) => r.jenis === isi.jenis && r.status === "menunggu");
  if (waiting.length) w.note(`Draf yang sudah dibuat (${waiting.map((r) => recordLabel(r)).join(", ")}) tidak ikut berubah.`);
}

// ---------------------------------------------------------------------------
// Khotbah schedule

function changeKhotbah(w: Work, isi: z.infer<typeof KHOTBAH>) {
  const told = new Set<string>();
  for (const c of isi.jumat) {
    const tanggal = w.date(c.tanggal);
    if (isoWeekday(tanggal) !== 4) stop(`${hariTanggal(tanggal)} bukan hari Jumat. Periksa tanggal dan tahunnya.`);
    const old = w.data.khotbah.find((k) => k.tanggal === tanggal);
    const row = w.rows(PIKET_TABS.khotbah, (o) => parsePiket({ [PIKET_TABS.khotbah]: [[o.tanggal]] }, w.ctx.today).khotbah[0]?.tanggal === tanggal)[0];
    const label = `Jumat ${tanggalPanjang(tanggal, tanggal.slice(0, 4) !== w.ctx.today.slice(0, 4))}`;
    if (c.hapus) {
      if (!old || row === undefined) stop(`${label} tidak ada di jadwal khotbah.`);
      w.remove(PIKET_TABS.khotbah, row);
      w.say(`Hapus jadwal khotbah ${label} (khotib ${show(old!.khotib)}, muadzin ${show(old!.muadzin)})`);
      continue;
    }
    const next = { tanggal, jam: old?.jam ?? "", khotib: old?.khotib ?? "", muadzin: old?.muadzin ?? "", tema: old?.tema ?? "", jilid_halaman: old?.jilid_halaman ?? "" };
    const parts: string[] = [];
    for (const [col, name] of [["khotib", "khotib"], ["muadzin", "muadzin"], ["tema", "tema"], ["jilid_halaman", "jilid/halaman"], ["jam", "jam"]] as const) {
      const v = c[col]?.trim().replace(/\s+/g, " ");
      if (v === undefined) continue;
      // A roster person is kept under their own name; a guest khotib stays as written.
      const known = col === "khotib" || col === "muadzin" ? lookUp(w.data.people, v) : [];
      if (known.length > 1) w.person(v);
      const value = known[0]?.nama ?? v;
      if (value === next[col]) continue;
      if (value && !known.length && (col === "khotib" || col === "muadzin")) w.note(`${value} belum ada di daftar orang, jadi tidak dapat pesan pribadi.`);
      parts.push(old && old[col] ? `${name} ${old[col]} → ${show(value)}` : `${name} ${show(value)}`);
      next[col] = value;
    }
    if (!parts.length) continue;
    if (row === undefined) w.add(PIKET_TABS.khotbah, next);
    else w.set(PIKET_TABS.khotbah, row, next);
    w.say(`${label}: ${parts.join("; ")}`);

    const people = (c.khotib !== undefined && next.khotib !== (old?.khotib ?? "")) || (c.muadzin !== undefined && next.muadzin !== (old?.muadzin ?? ""));
    const rec = people ? findRecord(w.data, "jumat", tanggal) : undefined;
    if (rec?.status === "terkirim") w.note(`Pesan ${recordLabel(rec)} sudah dikirim; yang baru tidak diberi tahu otomatis.`);
    if (rec?.status === "menunggu") {
      const again = replanJumat(w.data, rec);
      if (again.ok && again.patch.anggota!.join() !== rec.anggota.join()) {
        w.record(rec.id, again.patch);
        w.say(`Draf ${recordLabel(rec)}: petugas ${w.names(rec.anggota)} → ${w.names(again.patch.anggota!)} (khotib dan muadzin tidak ikut piket)`);
      } else if (!again.ok && [next.khotib, next.muadzin].some((n) => rec.anggota.some((a) => sameName(a, n)))) w.note(again.message);
    }
    const month = monthKey(tanggal);
    if (!told.has(month) && w.data.records.some((r) => r.jenis === "khotbah" && r.status === "terkirim" && monthKey(r.tanggal) === month)) {
      told.add(month);
      w.note(`Jadwal khotbah ${bulanTahun(month)} sudah diumumkan; perubahan ini tidak diumumkan ulang otomatis.`);
    }
  }
}

// ---------------------------------------------------------------------------
// Away

const days = (dari: DateStr, sampai: DateStr) => (dari === sampai ? tanggalPanjang(dari) : `${tanggalPanjang(dari, dari.slice(0, 4) !== sampai.slice(0, 4))} s/d ${tanggalPanjang(sampai)}`);

/** Waiting weeks that fall between two dates. A cleanup weekend counts on either day. */
function waitingBetween(d: PiketData, dari: DateStr, sampai: DateStr): PiketRecord[] {
  return d.records.filter((r) => r.status === "menunggu" && r.jenis !== "khotbah" && r.tanggal <= sampai && (r.jenis === "bersih" ? addDays(r.tanggal, 1) : r.tanggal) >= dari);
}

function markWaiting(w: Work, rec: PiketRecord, nama: string, away: boolean) {
  const r = unavailableChange(w.data, rec, nama, away);
  if (!r.ok) return w.note(`${recordLabel(rec, w.data)}: ${r.message}`);
  w.record(rec.id, r.patch);
  const team = r.patch.anggota;
  w.say(`Draf ${recordLabel(rec, w.data)}: ${r.message}${team && team.join() !== rec.anggota.join() ? ` Petugas: ${w.names(rec.anggota)} → ${w.names(team)}` : ""}`);
}

function changeAway(w: Work, isi: z.infer<typeof BERHALANGAN>) {
  for (const a of isi.tambah ?? []) {
    const nama = w.person(a.nama).nama;
    const dari = w.date(a.dari);
    const sampai = a.sampai ? w.date(a.sampai) : dari;
    if (sampai < dari) stop(`Tanggal berhalangan ${nama} terbalik (${dari} s/d ${sampai}).`);
    if (sampai < w.ctx.today) stop(`Tanggal berhalangan ${nama} sudah lewat (${days(dari, sampai)}). Periksa tahunnya.`);
    if (w.data.away.some((x) => sameName(x.nama, nama) && x.dari === dari && x.sampai === sampai)) continue;
    w.add(PIKET_TABS.berhalangan, { nama, dari, sampai, catatan: a.catatan?.trim() ?? "" });
    w.say(`Berhalangan: *${w.names([nama])}*, ${days(dari, sampai)}${a.catatan ? ` (${a.catatan.trim()})` : ""}`);
    for (const rec of waitingBetween(w.data, dari, sampai)) {
      if (rec.anggota.some((n) => sameName(n, nama)) && !rec.ditandai.some((n) => sameName(n, nama))) markWaiting(w, rec, nama, true);
    }
  }
  for (const h of isi.hapus ?? []) {
    const nama = w.person(h.nama).nama;
    const dari = h.dari ? w.date(h.dari) : null;
    const gone = w.data.away.filter((x) => findPerson(w.data.people, x.nama)?.nama === nama && (dari ? x.dari === dari : x.sampai >= w.ctx.today));
    if (!gone.length) stop(`${nama} tidak tercatat berhalangan${dari ? ` mulai ${tanggalPanjang(dari)}` : ""}.`);
    for (const x of gone) {
      const at = w.rows(PIKET_TABS.berhalangan, (o) => {
        const y = parsePiket({ [PIKET_TABS.berhalangan]: [[o.nama, o.dari, o.sampai, o.catatan]] }, w.ctx.today).away[0];
        return !!y && sameName(y.nama, x.nama) && y.dari === x.dari && y.sampai === x.sampai;
      })[0];
      if (at !== undefined) w.remove(PIKET_TABS.berhalangan, at);
      w.say(`Hapus berhalangan *${w.names([nama])}*, ${days(x.dari, x.sampai)}`);
      for (const rec of waitingBetween(w.data, x.dari, x.sampai)) {
        const out = [...rec.ditandai, ...(rec.jenis === "jumat" ? rec.dilewati : [])];
        if (out.some((n) => sameName(n, nama))) markWaiting(w, rec, nama, false);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Settings and steps

const KUNCI_LABEL: Record<(typeof KUNCI)[number], string> = {
  mode_uji: "Mode uji",
  jam_piket_jumat: "Jam mulai piket Jumatan",
  jam_khotbah: "Jam khotbah",
  tugas_jumat: "Tugas piket Jumatan",
  tugas_bersih: "Tugas piket bersih masjid",
  catatan_dalam_masjid: "Baris NB di pengumuman bersih masjid",
  kafaroh: "Besar kafaroh",
  jumat_mulai_tanggal: "Giliran Jumat dihitung mulai",
  jumat_mulai_grup: "Mulai dari grup Jumat",
  jumat_mulai_urutan: "Mulai dari anggota ke-",
  bersih_mulai_tanggal: "Giliran bersih masjid dihitung mulai",
  bersih_mulai_grup: "Mulai dari grup bersih masjid",
  jumat_draf_hmin: "Draf piket Jumatan dibuat (hari sebelum Jumat)",
  bersih_draf_hmin: "Draf bersih masjid dibuat (hari sebelum Sabtu)",
  jumat_teks: "Teks pengumuman piket Jumatan",
  bersih_teks: "Teks pengumuman bersih masjid",
  khotbah_teks: "Teks jadwal khotbah bulanan",
};

const block = (t: string) => `\n———\n${t}\n———`;

function changeSettings(w: Work, isi: z.infer<typeof PENGATURAN>) {
  settingValues(w, isi);
  const d = w.data;
  for (const kind of ["jumat", "bersih"] as const) {
    if (!isi.isi.some((i) => i.kunci.startsWith(`${kind}_mulai_`))) continue;
    const start = kind === "jumat" ? d.settings.jumatMulai.tanggal : d.settings.bersihMulai.tanggal;
    // Turns follow the last week made; a new start only counts from a date after it.
    if (d.records.some((r) => r.jenis === kind && r.status !== "batal" && r.tanggal >= start)) {
      stop(`Giliran mengikuti jadwal terakhir yang sudah dibuat. Untuk memulai dari grup lain, isi juga ${kind}_mulai_tanggal dengan ${kind === "jumat" ? "Jumat" : "Sabtu"} sesudahnya (${nextUnplanned(d, kind, w.ctx.today)}).`);
    }
    const first = kind === "jumat" ? jumatDraft(d, start) : bersihDraft(d, start);
    if (first) w.lines.push(`Petugas ${hariTanggal(start)}: ${w.names(first.anggota)}`);
  }
}

function settingValues(w: Work, isi: z.infer<typeof PENGATURAN>) {
  for (const { kunci, nilai: typed } of isi.isi) {
    const s = w.data.settings;
    const old = SETTING_ROWS.find((r) => r.kunci === kunci)!.nilai(s);
    let nilai = typed.replace(/\r\n/g, "\n").trim();
    const number = (max: number) => (/^\d+$/.test(nilai) && Number(nilai) >= 1 && Number(nilai) <= max ? (nilai = String(Number(nilai))) : stop(`${KUNCI_LABEL[kunci]}: isi angka 1-${max}.`));
    if (kunci.endsWith("_teks")) {
      const kind = kunci.replace("_teks", "") as BuiltinKind;
      checkSlots(nilai, ISIAN[kind]);
      if (nilai === TEKS_BAWAAN[kind]) nilai = "";
      if (nilai && !nilai.includes(kind === "khotbah" ? "{jadwal}" : "{petugas}")) w.note(`Teks baru ${KIND_NAME[kind].toLowerCase()} tidak memuat ${kind === "khotbah" ? "jadwalnya ({jadwal})" : "nama petugas ({petugas})"}.`);
    } else if (!nilai) stop(`${KUNCI_LABEL[kunci]} tidak boleh kosong.`);

    if (kunci === "mode_uji") {
      nilai = nilai.toLowerCase();
      if (nilai !== "ya" && nilai !== "tidak") stop('mode_uji diisi "ya" atau "tidak".');
    } else if (kunci === "jumat_draf_hmin") number(6);
    else if (kunci === "bersih_draf_hmin") number(5);
    else if (kunci === "jumat_mulai_urutan") number(5);
    else if (kunci === "jumat_mulai_grup" || kunci === "bersih_mulai_grup") {
      number(99);
      const groups = kunci === "jumat_mulai_grup" ? w.data.jumatGroups : w.data.bersihGroups;
      if (!groups.some((g) => g.grup === Number(nilai))) stop(`Grup ${nilai} tidak ada.`);
    } else if (kunci === "jumat_mulai_tanggal" || kunci === "bersih_mulai_tanggal") {
      const d = w.date(nilai);
      const jumat = kunci === "jumat_mulai_tanggal";
      if (isoWeekday(d) !== (jumat ? 4 : 5)) stop(`${hariTanggal(d)} bukan hari ${jumat ? "Jumat" : "Sabtu"}.`);
      const planned = w.data.records.filter((r) => r.jenis === (jumat ? "jumat" : "bersih") && r.status !== "batal" && r.tanggal >= d);
      if (planned.length) stop(`Jadwal ${recordLabel(planned.at(-1)!)} sudah dibuat. Pilih tanggal sesudahnya.`);
    }
    if (nilai === old) continue;
    w.setting(kunci, nilai);
    if (kunci === "mode_uji") {
      const n = w.data.people.filter((p) => p.no_wa).length;
      w.say(nilai === "tidak" ? "Mode uji: aktif → *mati*" : "Mode uji: mati → *aktif* (semua pesan pribadi ke nomor admin)");
      if (nilai === "tidak") w.note(`Mulai sekarang pesan benar-benar dikirim ke petugas (${n} orang punya nomor) dan ke grup, bukan lagi ke admin.`);
    } else if (/_teks$|^tugas_/.test(kunci)) w.say(`${KUNCI_LABEL[kunci]} ${nilai ? `menjadi:${block(nilai)}` : "kembali ke teks bawaan"}`);
    else {
      const view = (v: string) => (isDateStr(v) ? tanggalPanjang(v) : v);
      w.say(`${KUNCI_LABEL[kunci]}: ${show(view(old))} → ${view(nilai)}`);
    }
  }
}

function checkSlots(teks: string, allowed: readonly string[]) {
  const bad = unknownSlots(teks, allowed);
  if (bad.length) stop(`Isian {${bad.join("}, {")}} tidak dikenal. Yang ada: {${allowed.join("}, {")}}.`);
}

/** A built-in kind, or a pengingat by name. */
function subject(w: Work, apa: string): BuiltinKind | Pengingat {
  const k = nameKey(apa);
  return BUILTIN_KINDS.find((b) => b === k || nameKey(KIND_NAME[b]) === k) ?? pengingatNamed(w, apa);
}

function pengingatNamed(w: Work, name: string): Pengingat {
  const all = w.data.pengingat.filter((p) => p.aktif !== "hapus");
  const exact = all.filter((p) => p.id === name || sameName(p.nama, name));
  const found = exact.length ? exact : all.filter((p) => nameKey(p.nama).includes(nameKey(name)));
  if (found.length === 1) return found[0];
  return stop(`Pengingat "${name}" ${found.length ? `cocok dengan ${found.map((p) => p.nama).join(", ")}; tanyakan yang mana` : "tidak ada"}. Yang ada: ${[...Object.values(KIND_NAME), ...all.map((p) => p.nama)].join(", ")}.`);
}

function changeSteps(w: Work, isi: z.infer<typeof ALUR>) {
  const x = subject(w, isi.apa);
  const kind = typeof x === "string" ? x : "lain";
  const name = typeof x === "string" ? KIND_NAME[x] : x.nama;
  const mine = LANGKAH_OF[kind];
  for (const l of [...(isi.matikan ?? []), ...(isi.nyalakan ?? [])]) {
    if (!mine.includes(l)) stop(`${name} tidak punya langkah "${l}". Langkahnya: ${mine.join(", ")}.${kind === "lain" && l === "otomatis" ? " Untuk menghentikannya pakai atur_pengingat (aktif: false)." : ""}`);
    if (isi.matikan?.includes(l) && isi.nyalakan?.includes(l)) stop(`Langkah "${l}" tidak bisa dimatikan dan dinyalakan sekaligus.`);
  }
  const on = typeof x === "string" ? mine.filter((l) => !w.data.settings.tanpa[x].includes(l)) : x.langkah;
  const next = mine.filter((l) => (on.includes(l) || isi.nyalakan?.includes(l)) && !isi.matikan?.includes(l));
  const off = on.filter((l) => !next.includes(l));
  const added = next.filter((l) => !on.includes(l));
  if (off.length || added.length) {
    if (typeof x === "string") w.setting(`${x}_tanpa`, mine.filter((l) => !next.includes(l)).join(", "));
    else w.set(PIKET_TABS.pengingat, pengingatRow(w, x.id), { langkah: next.join(", ") });
    for (const l of off) w.say(`${name}: ❌ matikan "${LANGKAH_LABEL[l]}"`);
    for (const l of added) w.say(`${name}: ✅ nyalakan "${LANGKAH_LABEL[l]}"`);
  }
  if (isi.ke_grup !== undefined) {
    const old = typeof x === "string" ? w.data.settings.keGrup[x] : x.ke_grup;
    if (isi.ke_grup !== old) {
      if (typeof x === "string") w.setting(`${x}_ke_grup`, isi.ke_grup);
      else w.set(PIKET_TABS.pengingat, pengingatRow(w, x.id), { ke_grup: isi.ke_grup });
      const to = (g: string) => groupNameOf(g) || "diteruskan admin";
      w.say(`${name}, pengumuman ke grup: ${to(old)} → ${to(isi.ke_grup)}`);
    }
  }
  stepNotes(w, name, next, kind);
}

/** What a set of steps means that isn't obvious from its list. */
function stepNotes(w: Work, name: string, on: readonly Langkah[], kind: BuiltinKind | "lain", unchecked = true) {
  if (kind !== "khotbah" && on.includes("cek") && !on.includes("pesan_pribadi")) w.note(`${name}: pertanyaan Sudah/Belum tetap dikirim lewat pesan pribadi.`);
  if (kind === "bersih" && on.includes("kafaroh") && !on.includes("cek")) w.note(`${name}: tanpa Sudah/Belum, kafaroh hanya dicatat untuk yang ditandai berhalangan atau belum.`);
  if (unchecked && !on.includes("persetujuan") && (kind === "lain" || on.includes("otomatis"))) w.note(`${name}: dikirim langsung tanpa dicek admin${kind !== "lain" && w.data.settings.modeUji ? " (selama mode uji masih ke admin)" : ""}.`);
}

// ---------------------------------------------------------------------------
// One week

function changeWeek(w: Work, isi: z.infer<typeof MINGGU>) {
  const x = subject(w, isi.apa);
  const tanggal = w.date(isi.tanggal);
  const kind = typeof x === "string" ? x : "lain";
  if (kind === "jumat" && isoWeekday(tanggal) !== 4) stop(`${hariTanggal(tanggal)} bukan hari Jumat.`);
  if (kind === "bersih" && isoWeekday(tanggal) !== 5) stop(`${hariTanggal(tanggal)} bukan hari Sabtu.`);
  if (kind === "khotbah" && !tanggal.endsWith("-01")) stop("Untuk khotbah pakai tanggal 1 bulan itu.");
  if (typeof x !== "string" && !occurrences(x, w.data.jadwalPengingat, tanggal, tanggal).length) stop(`${x.nama} tidak jatuh pada ${hariTanggal(tanggal)}. Tanggal berikutnya: ${upcoming(w.data, x, w.ctx.today, 3).map((r) => tanggalPanjang(r.tanggal, false)).join(", ") || "-"}.`);
  const label = recordLabel({ jenis: kind, tanggal, pengingat: typeof x === "string" ? "" : x.id }, w.data);
  const find = (status: (s: PiketRecord["status"]) => boolean) =>
    (typeof x === "string" ? w.data.records.filter((r) => r.jenis === x) : lainRecords(w.data.records, x.id)).find((r) => r.tanggal === tanggal && status(r.status));
  if (find((s) => s === "terkirim")) stop(`Pesan ${label} sudah dikirim, jadi tidak bisa diubah lagi.`);
  if (kind !== "khotbah" && tanggal < w.ctx.today) stop(`${label} sudah lewat.`);

  const draft = (): PiketDraft => {
    if (typeof x !== "string") return lainDraft(w.data, x, tanggal);
    if (x === "khotbah") return khotbahDraft(monthKey(tanggal));
    return x === "jumat" ? jumatDraft(w.data, tanggal) : (bersihDraft(w.data, tanggal) ?? stop("Belum ada grup bersih masjid."));
  };

  if (isi.batalkan === true) {
    const rec = find((s) => s === "menunggu");
    if (rec) w.record(rec.id, { status: "batal" });
    else if (find((s) => s === "batal")) return;
    // Cancelled before its draft: the row keeps the job from making one. The queue doesn't move.
    else w.addRecord({ ...draft(), anggota: [], grup: "", posisi_awal: "", posisi_akhir: "", ditunda_awal: [], ditunda_akhir: [], dilewati: [], ditandai: [], status: "batal" });
    w.say(`Batalkan *${label}*${kind === "jumat" || kind === "bersih" ? "; giliran tidak maju, tim itu dapat minggu berikutnya" : ""}`);
    return;
  }
  if (isi.batalkan === false) {
    const rec = find((s) => s === "batal");
    if (!rec) stop(`${label} tidak sedang dibatalkan.`);
    w.remove(PIKET_TABS.piket, w.rows(PIKET_TABS.piket, (o) => cellStr(o.id) === rec!.id)[0]);
    w.say(`*${label}* jadi lagi`);
  }

  const edits = [...(isi.berhalangan ?? []), ...(isi.batal_berhalangan ?? [])];
  if (!edits.length && !isi.petugas) return;
  if (kind === "khotbah") stop("Isi jadwal khotbah diubah dengan ubah_jadwal_khotbah.");
  // Not drafted yet: make the draft now, so the change has something to change. Only the next one, or the turns would jump.
  if (!find((s) => s === "menunggu")) {
    const next = typeof x === "string" ? nextUnplanned(w.data, x as "jumat" | "bersih", w.ctx.today) : upcoming(w.data, x, w.ctx.today, 1)[0]?.tanggal;
    if (tanggal !== next) stop(`Yang bisa diatur sekarang baru ${next ? hariTanggal(next) : "-"}. Untuk tanggal lain, catat orangnya dengan ubah_berhalangan${kind === "lain" ? " atau isi petugasnya dengan ubah_tanggal_pengingat" : ""}.`);
    w.addRecord(draft());
  }
  const now = () => find((s) => s === "menunggu")!;
  for (const n of isi.berhalangan ?? []) markWaiting(w, now(), w.person(n).nama, true);
  for (const n of isi.batal_berhalangan ?? []) markWaiting(w, now(), w.person(n).nama, false);
  if (isi.petugas) {
    const rec = now();
    const anggota = w.people(isi.petugas);
    if (!anggota.length) stop("Isi petugasnya, atau pakai batalkan: true.");
    if (anggota.join() === rec.anggota.join()) return;
    const out = rec.anggota.filter((n) => !anggota.includes(n));
    let patch: Partial<PiketRecord> = { anggota, ditandai: rec.ditandai.filter((n) => !anggota.includes(n)) };
    if (kind === "jumat" && isi.pindah_ke_minggu_depan) {
      if (w.data.records.some((r) => r.jenis === "jumat" && r.status !== "batal" && r.tanggal > tanggal)) stop("Jadwal minggu depan sudah dibuat, jadi yang diganti tidak bisa dipindah ke sana.");
      patch = { ...patch, ditunda_akhir: [...rec.ditunda_akhir, ...out.filter((n) => !rec.ditunda_akhir.includes(n))] };
    }
    w.record(rec.id, patch);
    w.say(`Petugas *${label}*: ${w.names(rec.anggota)} → ${w.names(anggota)}`);
    if (kind === "jumat" && out.length) w.note(isi.pindah_ke_minggu_depan ? `${w.names(out)} jadi yang pertama Jumat berikutnya.` : `Giliran ${w.names(out)} lewat sampai putaran berikutnya.`);
    const away = awayOn(w.data.away, w.data.people, tanggal);
    const gone = anggota.filter((n) => away.has(nameKey(n)));
    if (gone.length) w.note(`${w.names(gone)} tercatat berhalangan pada tanggal itu.`);
  }
}

/** The first Friday (or Saturday) from today without a week yet. */
export function nextUnplanned(d: PiketData, kind: "jumat" | "bersih", today: DateStr): DateStr {
  const start = kind === "jumat" ? d.settings.jumatMulai.tanggal : d.settings.bersihMulai.tanggal;
  const wd = kind === "jumat" ? 4 : 5;
  let day = addDays(today, (wd - isoWeekday(today) + 7) % 7);
  while (day < start || d.records.some((r) => r.jenis === kind && r.tanggal === day)) day = addDays(day, 7);
  return day;
}

// ---------------------------------------------------------------------------
// Pengingat made in chat

const pengingatRow = (w: Work, id: string) => w.rows(PIKET_TABS.pengingat, (o) => cellStr(o.id) === id)[0];
const teamsCell = (grup: string[][]) => grup.filter((g) => g.length).map((g) => g.join(", ")).join("\n");
const jam = (h: number) => `${String(h).padStart(2, "0")}.00`;

/** The rules of a pengingat, one line per part, for the preview, for `lihat_pengingat` and (in either language) for the settings page. */
export function describePengingat(d: PiketData, p: Pengingat, lang: Lang = "id"): [string, string][] {
  if (lang === "en") return describePengingatEn(d, p);
  const dn = (n: string) => displayName(d.people, n);
  const on = (l: Langkah) => p.langkah.includes(l);
  return [
    ["Nama", p.nama],
    ["Status", p.aktif === "ya" ? "jalan" : p.aktif === "tidak" ? "berhenti sementara" : "dihapus"],
    ["Kapan", `${repeatText(p)}${p.ulang === "jadwal" ? "" : `, mulai ${tanggalPanjang(p.mulai)}`}${p.sampai ? ` sampai ${tanggalPanjang(p.sampai)}` : ""}`],
    [p.grup.length === 1 ? "Untuk" : "Petugas", !p.grup.length ? "-" : p.grup.length === 1 ? p.grup[0].map(dn).join(", ") : `bergiliran: ${p.grup.map((g, i) => `${i + 1}) ${g.map(dn).join(", ")}`).join("; ")}${p.mulai_grup > 1 ? `. Mulai dari tim ${p.mulai_grup}` : ""}`],
    ["Keterangan", p.keterangan || "-"],
    [on("persetujuan") ? "Draf ke admin" : "Dikirim", `${p.kirim_hmin === 0 ? "hari itu" : `${p.kirim_hmin} hari sebelumnya`} jam ${jam(p.kirim_jam)}`],
    ["Mode uji", p.sungguhan ? "tidak berlaku, langsung ke orangnya" : "ikut pengaturan umum"],
    ["Langkah", LANGKAH_OF.lain.map((l) => `${on(l) ? "✅" : "❌"} ${LANGKAH_LABEL[l]}`).join("; ")],
    ...(on("cek") ? ([["Tanya Sudah/Belum", `${p.cek_hplus === 0 ? "hari itu" : `${p.cek_hplus} hari sesudahnya`} jam ${jam(p.cek_jam)}`]] as [string, string][]) : []),
    ...(on("grup") ? ([["Grup tujuan", groupNameOf(p.ke_grup) || "diteruskan admin"]] as [string, string][]) : []),
    ["Teks pengumuman", p.teks || "teks bawaan"],
    ["Teks pesan pribadi", p.teks_pribadi || "teks bawaan"],
  ];
}

function describePengingatEn(d: PiketData, p: Pengingat): [string, string][] {
  const dn = (n: string) => displayName(d.people, n);
  const on = (l: Langkah) => p.langkah.includes(l);
  const long = (day: DateStr) => tanggalPanjang(day, true, "en");
  const days = (n: number) => `${n} day${n === 1 ? "" : "s"}`;
  return [
    ["Name", p.nama],
    ["Status", p.aktif === "ya" ? "running" : p.aktif === "tidak" ? "paused" : "deleted"],
    ["When", `${repeatText(p, "en")}${p.ulang === "jadwal" ? "" : `, from ${long(p.mulai)}`}${p.sampai ? ` until ${long(p.sampai)}` : ""}`],
    [p.grup.length === 1 ? "For" : "People on duty", !p.grup.length ? "-" : p.grup.length === 1 ? p.grup[0].map(dn).join(", ") : `taking turns: ${p.grup.map((g, i) => `${i + 1}) ${g.map(dn).join(", ")}`).join("; ")}${p.mulai_grup > 1 ? `. Starts with team ${p.mulai_grup}` : ""}`],
    ["Description", p.keterangan || "-"],
    [on("persetujuan") ? "Draft to admin" : "Sent", `${p.kirim_hmin === 0 ? "that day" : `${days(p.kirim_hmin)} before`} at ${jam(p.kirim_jam)}`],
    ["Test mode", p.sungguhan ? "doesn't apply, goes straight to the person" : "follows the general setting"],
    ["Steps", LANGKAH_OF.lain.map((l) => `${on(l) ? "✅" : "❌"} ${langkahLabel(l, "en")}`).join("; ")],
    ...(on("cek") ? ([["Asks Done / Not done", `${p.cek_hplus === 0 ? "that day" : `${days(p.cek_hplus)} after`} at ${jam(p.cek_jam)}`]] as [string, string][]) : []),
    ...(on("grup") ? ([["Sent to group", groupNameOf(p.ke_grup) || "forwarded by the admin"]] as [string, string][]) : []),
    ["Text of announcement", p.teks || "standard text"],
    ["Text of private message", p.teks_pribadi || "standard text"],
  ];
}

function changePengingat(w: Work, c: z.infer<typeof PENGINGAT>) {
  const old = c.baru ? null : pengingatNamed(w, c.pengingat);
  if (c.hapus && old) {
    w.set(PIKET_TABS.pengingat, pengingatRow(w, old.id), { aktif: "hapus" });
    for (const r of lainRecords(w.data.records, old.id).filter((x) => x.status === "menunggu")) w.record(r.id, { status: "batal" });
    w.say(`Hapus pengingat *${old.nama}*. Riwayatnya tetap ada.`);
    return;
  }
  const nama = (c.nama_baru ?? (old ? old.nama : c.pengingat)).trim().replace(/\s+/g, " ");
  if (/[\n{}<>]/.test(nama)) stop("Nama pengingat tidak boleh memuat baris baru atau kurung.");
  const taken = [...Object.values(KIND_NAME), ...BUILTIN_KINDS, ...w.data.pengingat.filter((p) => p.aktif !== "hapus" && p.id !== old?.id).map((p) => p.nama)];
  if (taken.some((t) => sameName(t, nama))) stop(`Sudah ada pengingat bernama ${nama}.`);
  if (!old && !c.ulang) stop("Isi ulang: minggu, bulan atau jadwal.");
  if (!old && !c.langkah) stop("Isi langkah yang dipakai. Bila penanya belum menyebut, tanyakan: dicek admin dulu atau langsung terkirim, pesan pribadi ke petugas atau tidak, pengumuman ke grup mana, dan perlu ditanya Sudah/Belum atau tidak.");

  const base: Pengingat = old ?? {
    id: w.ctx.newId("P"),
    nama,
    aktif: "ya",
    ulang: c.ulang!,
    tiap: 1,
    hari: [],
    mulai: w.ctx.today,
    sampai: "",
    grup: [],
    mulai_grup: 1,
    keterangan: "",
    teks: "",
    teks_pribadi: "",
    langkah: [],
    kirim_hmin: c.langkah?.includes("persetujuan") ? 1 : 0,
    kirim_jam: 9,
    cek_hplus: 0,
    cek_jam: 19,
    ke_grup: "",
    sungguhan: false,
  };
  const p: Pengingat = {
    ...base,
    nama,
    aktif: c.aktif === undefined ? base.aktif : c.aktif ? "ya" : "tidak",
    ulang: c.ulang ?? base.ulang,
    tiap: c.tiap ?? base.tiap,
    hari: c.hari ? [...new Set(c.hari.map((h) => h.trim().toLowerCase().replace(/^jum'?at/, "jumat").replace(/^ahad/, "minggu")))] : base.hari,
    mulai: c.mulai ? w.date(c.mulai) : base.mulai,
    sampai: c.sampai === undefined ? base.sampai : c.sampai ? w.date(c.sampai) : "",
    grup: c.grup ? c.grup.filter((g) => g.length).map((g) => w.people(g)) : base.grup,
    mulai_grup: c.mulai_grup ?? base.mulai_grup,
    keterangan: c.keterangan?.trim() ?? base.keterangan,
    teks: c.teks?.trim() ?? base.teks,
    teks_pribadi: c.teks_pribadi?.trim() ?? base.teks_pribadi,
    langkah: c.langkah ? LANGKAH_OF.lain.filter((l) => c.langkah!.includes(l)) : base.langkah,
    kirim_hmin: c.kirim_hmin ?? base.kirim_hmin,
    kirim_jam: c.kirim_jam ?? base.kirim_jam,
    cek_hplus: c.cek_hplus ?? base.cek_hplus,
    cek_jam: c.cek_jam ?? base.cek_jam,
    ke_grup: c.ke_grup ?? base.ke_grup,
    sungguhan: c.sungguhan ?? base.sungguhan,
  };
  const passed = (d: DateStr) => addDays(d, -p.kirim_hmin) < w.ctx.today || (addDays(d, -p.kirim_hmin) === w.ctx.today && p.kirim_jam < w.ctx.hour);
  // Made after today's hour: it starts with the next time, not with a late message today.
  if (!old && p.ulang !== "jadwal") {
    for (const d of occurrences(p, [], w.ctx.today, addDays(w.ctx.today, p.kirim_hmin)).filter(passed)) {
      const next = addDays(d, 1);
      // A new week, with weeks in between: on to the next one that counts.
      p.mulai = p.ulang === "minggu" && p.tiap > 1 && isoWeekday(next) === 0 ? addDays(next, 7 * (p.tiap - 1)) : next;
    }
  }
  if (c.tanggal?.length && p.ulang !== "jadwal") stop('Isian tanggal hanya untuk ulang "jadwal".');
  if (p.ulang === "jadwal") p.hari = [];
  else {
    if (!p.hari.length) stop(p.ulang === "minggu" ? "Isi harinya, mis. [\"sabtu\"]." : 'Isi harinya, mis. ["1"] atau ["jumat 1"].');
    const bad = p.hari.filter((h) => !validHari(p.ulang, h));
    if (bad.length) stop(`Hari "${bad.join('", "')}" tidak dikenali untuk ulang ${p.ulang}. ${p.ulang === "minggu" ? `Pakai ${HARI_KEY.join(", ")}.` : 'Pakai "15", "akhir", "jumat 1" atau "jumat akhir".'}`);
  }
  if (p.sampai && p.sampai < p.mulai) stop("Tanggal akhirnya sebelum tanggal mulai.");
  if (p.grup.length && p.mulai_grup > p.grup.length) stop(`Hanya ada ${p.grup.length} tim.`);
  if (!p.langkah.some((l) => l === "grup" || l === "pesan_pribadi")) stop("Pengingat ini tidak mengirim apa-apa: pakai grup, pesan_pribadi, atau keduanya.");
  checkSlots(p.teks, ISIAN.lain);
  checkSlots(p.teks_pribadi, ISIAN.lain_pribadi);

  const cells = { ...p, hari: p.hari.join(", "), grup: teamsCell(p.grup), langkah: p.langkah.join(", "), sungguhan: p.sungguhan ? "ya" : "" };
  if (!old) w.add(PIKET_TABS.pengingat, cells);
  else w.set(PIKET_TABS.pengingat, pengingatRow(w, old.id), cells);
  const extra: DateStr[] = [];
  for (const t of c.tanggal ?? []) {
    const d = w.date(t);
    if (passed(d)) stop(`Waktu kirim untuk ${hariTanggal(d)} jam ${jam(p.kirim_jam)} sudah lewat (sekarang ${hariTanggal(w.ctx.today)} jam ${jam(w.ctx.hour)}).`);
    if (w.data.jadwalPengingat.some((r) => r.pengingat === p.id && r.tanggal === d)) continue;
    w.add(PIKET_TABS.jadwalPengingat, { pengingat: p.id, tanggal: d, petugas: [], keterangan: "", libur: false });
    extra.push(d);
  }

  const d = w.data;
  const after = describePengingat(d, p);
  if (!old) {
    w.say(`Pengingat baru: *${p.nama}*\n${after.filter(([k, v]) => k !== "Nama" && k !== "Status" && v !== "-" && !k.startsWith("Teks") && (k !== "Mode uji" || (p.sungguhan && d.settings.modeUji))).map(([k, v]) => `   ${k}: ${v}`).join("\n")}`);
  } else {
    const was = new Map(describePengingat(d, old));
    const changed = after.filter(([k, v]) => was.get(k) !== v);
    if (!changed.length && !extra.length) return;
    const line = ([k, v]: [string, string]) => {
      const o = was.get(k);
      return k.startsWith("Teks") ? `   ${k} menjadi:${block(v)}` : `   ${k}: ${o ? `${o} → ` : ""}${v}`;
    };
    w.say(`Pengingat *${old.nama}*:\n${changed.map(line).join("\n")}`);
  }
  if (p.aktif === "ya") {
    dateLines(w, p);
    const next = upcoming(d, p, w.ctx.today, 1)[0];
    const texts = !old || c.teks !== undefined || c.teks_pribadi !== undefined || c.keterangan !== undefined;
    if (next && texts) {
      const v = lainValues(d, next);
      if (p.langkah.includes("grup")) w.lines.push(`Contoh pengumumannya:${block(lainAnnouncement(v, p.teks))}`);
      if (p.langkah.includes("pesan_pribadi") && v.petugas.length) w.lines.push(`Contoh pesan pribadinya:${block(lainPribadi(v.petugas[0], v, p.teks_pribadi))}`);
    }
  }
  if (extra.length && old) w.say(`${p.nama}: tambah ${extra.map((d) => hariTanggal(d)).join("; ")}`);
  const direct = p.grup.length === 1 && p.langkah.includes("pesan_pribadi");
  // Named people: show the numbers, so a namesake is noticed before "ya".
  if (direct && (!old || c.grup)) w.lines.push(`Dikirim ke: ${p.grup[0].map((n) => `${w.names([n])} (${phoneText(findPerson(d.people, n)?.no_wa ?? "")})`).join(", ")}`);
  if (d.settings.modeUji && !p.sungguhan) w.note(`Mode uji aktif: pesan ${p.nama} masuk ke nomor admin dulu, belum ke orang atau grupnya.`);
  const noPhone = p.grup.flat().filter((n) => !findPerson(d.people, n)?.no_wa);
  if (noPhone.length && (p.langkah.includes("pesan_pribadi") || p.langkah.includes("cek"))) w.note(`Belum ada nomor WA: ${w.names([...new Set(noPhone)])}.`);
  if (!p.grup.length && p.langkah.includes("pesan_pribadi")) w.note(`${p.nama} mengirim pesan pribadi tapi belum ada petugasnya.`);
  if (old && lainRecords(d.records, p.id).some((r) => r.status === "menunggu")) w.note("Draf yang sudah dibuat tetap dengan petugasnya; teks dan langkahnya ikut yang baru.");
  stepNotes(w, p.nama, p.langkah, "lain", !direct || p.langkah.includes("grup"));
}

/** The next dates with who is on, so a wrong day or order is seen before "ya". */
function dateLines(w: Work, p: Pengingat) {
  const next = upcoming(w.data, p, w.ctx.today, 4);
  if (!next.length) return w.note(`${p.nama} belum punya tanggal ke depan${p.ulang === "jadwal" ? "; isi tanggalnya" : ""}.`);
  w.lines.push(`Tanggal berikutnya: ${next.map((r) => `${hariTanggal(r.tanggal)}${r.anggota.length ? ` (${w.names(r.anggota)})` : ""}`).join("; ")}`);
}

function changeDates(w: Work, isi: z.infer<typeof TANGGAL>) {
  const p = pengingatNamed(w, isi.pengingat);
  let changed = false;
  for (const c of isi.tanggal) {
    const tanggal = w.date(c.tanggal);
    if (tanggal < w.ctx.today) stop(`${hariTanggal(tanggal)} sudah lewat. Periksa tahunnya.`);
    const old = w.data.jadwalPengingat.find((r) => r.pengingat === p.id && r.tanggal === tanggal);
    const row = w.rows(PIKET_TABS.jadwalPengingat, (o) => cellStr(o.pengingat) === p.id && parsePiket({ [PIKET_TABS.jadwalPengingat]: [[p.id, o.tanggal]] }, w.ctx.today).jadwalPengingat[0]?.tanggal === tanggal)[0];
    const text = (r: { petugas: string[]; keterangan: string; libur: boolean } | undefined) => (!r ? "" : r.libur ? "libur" : [r.petugas.length ? w.names(r.petugas) : "menurut giliran", r.keterangan].filter(Boolean).join("; "));
    const label = `${p.nama}, ${hariTanggal(tanggal)}`;
    if (c.hapus) {
      if (row === undefined) stop(`Tidak ada isian khusus untuk ${label}.`);
      w.remove(PIKET_TABS.jadwalPengingat, row);
      w.say(`${label}: hapus isian khusus (${text(old)})`);
    } else {
      const next = { pengingat: p.id, tanggal, petugas: c.petugas ? w.people(c.petugas) : (old?.petugas ?? []), keterangan: c.keterangan?.trim() ?? old?.keterangan ?? "", libur: c.libur ?? false };
      if (old && text(old) === text(next)) continue;
      if (row === undefined) w.add(PIKET_TABS.jadwalPengingat, next);
      else w.set(PIKET_TABS.jadwalPengingat, row, next);
      w.say(`${label}: ${old ? `${text(old)} → ` : ""}${text(next)}`);
    }
    changed = true;
    const rec = lainRecords(w.data.records, p.id).find((r) => r.tanggal === tanggal && r.status !== "batal");
    if (rec?.status === "terkirim") stop(`Pesan ${label} sudah dikirim, jadi tidak bisa diubah lagi.`);
    if (rec) {
      // Its draft exists: make it again from the new entry.
      const left = w.data.records.filter((r) => r !== rec);
      if (occurrences(p, w.data.jadwalPengingat, tanggal, tanggal).length) {
        const d = lainDraft({ ...w.data, records: left }, p, tanggal);
        w.record(rec.id, { anggota: d.anggota, grup: d.grup, ditandai: d.ditandai });
      } else w.record(rec.id, { status: "batal" });
    }
  }
  if (changed && p.aktif === "ya") dateLines(w, p);
}
