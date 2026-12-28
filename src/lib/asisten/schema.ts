/**
 * Tabs of the WhatsApp group assistant (spec §17) and tolerant row parsing.
 * They live in the piket Google Sheet, next to the piket tabs. Pure, for tests.
 */
import type { Cell } from "../db/schema";
import { normalizePhone } from "../phone";

export const ASISTEN_TABS = {
  grup: "AsistenGrup",
  riwayat: "AsistenRiwayat",
  catatan: "AsistenCatatan",
  log: "AsistenLog",
  pengaturan: "AsistenPengaturan",
  kalender: "AsistenKalender",
  pengguna: "AsistenPengguna",
  info: "AsistenInfoGrup",
  /** Khusus Dzaka (§17.10): devices allowed to call the WhatsApp Mac sync API. */
  perangkat: "AsistenPerangkat",
  /** Google Sheets the assistant may open (spec §17.12), see `sheet-list.ts`. */
  sheet: "AsistenSheet",
} as const;

export type AsistenTab = (typeof ASISTEN_TABS)[keyof typeof ASISTEN_TABS];

export const ASISTEN_COLUMNS = {
  [ASISTEN_TABS.grup]: ["id", "nama", "aktif", "siapa", "riwayat", "instruksi", "ditemukan_pada", "diperbarui_pada", "tab_chat", "pribadi", "baca_semua"],
  [ASISTEN_TABS.riwayat]: ["grup_id", "pesan_json", "diperbarui_pada"],
  [ASISTEN_TABS.catatan]: ["id", "grup_id", "isi", "oleh", "dibuat_pada"],
  [ASISTEN_TABS.log]: ["id", "grup_id", "dari", "permintaan", "jawaban", "alat", "status", "token_masuk", "token_keluar", "dibuat_pada"],
  [ASISTEN_TABS.pengaturan]: ["kunci", "nilai", "catatan"],
  /** One row per event; a calendar is all rows with the same grup_id and bulan. */
  [ASISTEN_TABS.kalender]: ["grup_id", "bulan", "judul", "tanggal", "acara", "warna", "diperbarui_pada"],
  /** People who may use the assistant in a private chat (besides ADMIN_PHONES and the extra pengurus ids). */
  [ASISTEN_TABS.pengguna]: ["id", "nama", "grup", "izin", "diperbarui_pada", "id_wa"],
  /** What each WhatsApp group is for, written by hand; also groups the assistant isn't in (spec §17.7). */
  [ASISTEN_TABS.info]: ["nama", "nama_lain", "ringkasan", "anggota", "pengumuman", "id_grup", "tab_chat", "chat_sampai"],
  /** One row per device token (only its SHA-256 hash), see `sync-token.ts`. */
  [ASISTEN_TABS.perangkat]: ["id", "nama", "hash", "dibuat_pada", "terakhir_dipakai", "dicabut_pada"],
  [ASISTEN_TABS.sheet]: ["nama", "link", "untuk", "siapa", "akses", "jenis", "status", "dicek_pada"],
} as const satisfies Record<AsistenTab, readonly string[]>;

/** Who may give the assistant requests in a group. */
export type Siapa = "admin" | "semua";

export interface AsistenGroup {
  /** WhatsApp group id, "…@g.us". */
  id: string;
  /** Name the admin gave it (Kirimi doesn't say). */
  nama: string;
  /** Off until the admin switches it on: the assistant answers and remembers only in active groups. */
  aktif: boolean;
  siapa: Siapa;
  /** How many recent group messages it keeps as short-term memory (0 = none). */
  riwayat: number;
  /** Extra instructions for this group (tone, what it's for). */
  instruksi: string;
  ditemukan_pada: string;
  diperbarui_pada: string;
  /** The tab holding this group's full chat history ("Chat · …"); set when the first message is archived. */
  tab_chat: string;
  /** Members of this group (everyone seen writing in it) may use the assistant in a private chat. */
  pribadi: boolean;
  /** A pengurus asking in this group may have every other group read too (spec §17.8). Everyone here sees the answer. */
  baca_semua: boolean;
}

/**
 * Someone allowed to use the assistant in a private chat: added by hand on the
 * website, or seen writing in a group marked `pribadi`. Switching `izin` off
 * keeps the row, so the group doesn't add them back.
 */
export interface AsistenUser {
  /** Phone number in international digits, or "<digits>@lid" (see `userKey`). Compare with `idDigits`. */
  id: string;
  nama: string;
  /** Groups they were seen in (ids); a non-admin may read only these from the private chat. */
  grup: string[];
  izin: boolean;
  diperbarui_pada: string;
  /**
   * The hidden WhatsApp id (LID) they write with in groups, when `id` is their
   * phone number: a group may show one and a private chat the other.
   */
  id_wa: string;
}

/** What a WhatsApp group is for (spec §17.7). `nama` is the key. */
export interface GroupInfo {
  nama: string;
  /** Other names for it: its exact WhatsApp name, short forms. */
  nama_lain: string[];
  ringkasan: string;
  anggota: string;
  /** What is usually announced there, when, in what style. */
  pengumuman: string;
  /** "…@g.us" once the assistant is in the group; a group with the same name is also recognised without it. */
  id_grup: string;
  /** Tab with an imported chat, until the group's own AsistenGrup row takes it over. */
  tab_chat: string;
  /**
   * What the chat tab holds, as text: until when the import is complete, then
   * since when messages come in live, e.g. "13 Des 2026 14.31 AEDT; pesan
   * langsung (live) sejak 20 Des 2026 09.00 AEDT". Set by imports and by the
   * first live message (see `chatSpan`), editable by hand.
   */
  chat_sampai: string;
}

/** One message of a group's short-term memory. */
export interface HistoryMessage {
  /** Gateway message id, to skip a delivery the gateway retries. */
  id?: string;
  /** ISO time. */
  at: string;
  /** Sender id (number or "…@lid"); "bot" for the assistant's own replies. */
  from: string;
  name?: string;
  text: string;
  /** URL of a picture sent with the message (gateway media URLs may expire). */
  media?: string;
}

export interface AsistenNote {
  id: string;
  /** Group id, or "*" for a note every group sees. */
  grup_id: string;
  isi: string;
  oleh: string;
  dibuat_pada: string;
}

export type LogStatus = "ok" | "ditolak" | "batas" | "error" | "demo";

export interface AsistenLogEntry {
  id: string;
  grup_id: string;
  dari: string;
  permintaan: string;
  jawaban: string;
  /** Tools it used, comma-separated. */
  alat: string;
  status: LogStatus;
  token_masuk: number;
  token_keluar: number;
  dibuat_pada: string;
}

export interface AsistenSettings {
  /** The assistant's own WhatsApp ids: its number and, once seen, its "@lid" digits. Mentions of these address it. */
  identitas: string[];
  /** Words that address it at the start of a message ("asisten, …"), as a fallback for mentions. */
  kataPanggil: string[];
  /** Extra sender ids allowed in "admin" groups, besides ADMIN_PHONES (e.g. a pengurus who shows up as a LID). */
  pengirimTambahan: string[];
  /** Most answers per group per Sydney day. */
  batasHarian: number;
  /** Photos from groups are kept this many days in Blob storage (the text stays in the chat tab). */
  simpanFotoHari: number;
  /** Teachers' schedules set before AsistenSheet existed; moved there the first time the list is written. */
  jadwalPengajar: string[];
}

export const DEFAULT_SETTINGS: AsistenSettings = {
  identitas: [],
  kataPanggil: ["asisten"],
  pengirimTambahan: [],
  batasHarian: 40,
  simpanFotoHari: 180,
  jadwalPengajar: [],
};

/** Recent messages the assistant reads with every request; older ones only through cari_riwayat. */
export const DEFAULT_RIWAYAT = 50;
export const MAX_RIWAYAT = 100;
/** Photos kept per group per Sydney day (Blob storage is shared with the receipt photos). */
export const MAX_FOTO_HARIAN = 30;

/** Columns of a group's full chat history tab, one row per message, oldest first. */
export const ARSIP_COLUMNS = ["id", "waktu", "dari", "nama", "teks", "foto", "sumber"] as const;
/** "wa" = received live, "impor" = from a WhatsApp chat export, "mac" = from Dzaka's WhatsApp Mac sync (§17.10). */
export type ArsipSumber = "wa" | "impor" | "mac";

/** "Chat · Pengurus Sydney 2 · 4821": readable, unique, and safe as a tab name. */
export function chatTabName(group: Pick<AsistenGroup, "id" | "nama">): string {
  const nama = chatTabSafe(group.nama);
  const digits = group.id.replace(/\D/g, "");
  return `Chat · ${nama} · ${digits.slice(-4) || "0000"}`;
}

/** A name without the characters a Sheets tab can't have. */
export function chatTabSafe(nama: string): string {
  return nama.replace(/['[\]*?\/\\:]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60) || "Grup";
}

export function archiveRow(m: HistoryMessage, sumber: ArsipSumber): (string | number)[] {
  return [m.id ?? "", m.at, m.from, m.name ?? "", m.text, m.media ?? "", sumber];
}

export function parseArchive(rows: Cell[][]): (HistoryMessage & { sumber: ArsipSumber })[] {
  const out: (HistoryMessage & { sumber: ArsipSumber })[] = [];
  for (const r of rows) {
    const at = str(r[1]);
    const text = str(r[4]);
    const media = str(r[5]);
    if (!at || (!text && !media)) continue;
    out.push({
      ...(str(r[0]) ? { id: str(r[0]) } : {}),
      at,
      from: str(r[2]),
      ...(str(r[3]) ? { name: str(r[3]) } : {}),
      text,
      ...(media ? { media } : {}),
      sumber: str(r[6]) === "impor" ? "impor" : str(r[6]) === "mac" ? "mac" : "wa",
    });
  }
  return out;
}

const str = (v: Cell) => (v === null || v === undefined ? "" : String(v).trim());
const num = (v: Cell, d: number) => {
  const n = typeof v === "number" ? v : Number(String(v ?? "").trim());
  return Number.isFinite(n) && String(v ?? "").trim() !== "" ? n : d;
};
const yes = (v: Cell) => /^(ya|y|yes|true|1|aktif|on)$/i.test(str(v));
const list = (v: Cell) =>
  str(v)
    .split(/[,\n;]/)
    .map((s) => s.trim())
    .filter(Boolean);
const blank = (row: Cell[]) => !row.some((c) => str(c) !== "");

export function rowToObject(tab: AsistenTab, row: Cell[]): Record<string, Cell> {
  const out: Record<string, Cell> = {};
  ASISTEN_COLUMNS[tab].forEach((c, i) => (out[c] = row[i]));
  return out;
}

export function objectToRow(tab: AsistenTab, rec: object): (string | number)[] {
  const r = rec as Record<string, unknown>;
  return ASISTEN_COLUMNS[tab].map((c) => {
    const v = r[c];
    if (v === null || v === undefined) return "";
    if (typeof v === "number") return v;
    if (typeof v === "boolean") return v ? "ya" : "tidak";
    return String(v);
  });
}

export function parseGroup(row: Cell[]): AsistenGroup | null {
  if (blank(row)) return null;
  const o = rowToObject(ASISTEN_TABS.grup, row);
  const id = str(o.id);
  if (!id) return null;
  return {
    id,
    nama: str(o.nama),
    aktif: yes(o.aktif),
    siapa: str(o.siapa).toLowerCase() === "semua" ? "semua" : "admin",
    riwayat: Math.max(0, Math.min(MAX_RIWAYAT, Math.round(num(o.riwayat, DEFAULT_RIWAYAT)))),
    instruksi: str(o.instruksi),
    ditemukan_pada: str(o.ditemukan_pada),
    diperbarui_pada: str(o.diperbarui_pada),
    tab_chat: str(o.tab_chat),
    pribadi: yes(o.pribadi),
    baca_semua: yes(o.baca_semua),
  };
}

export function parseGroupInfo(row: Cell[]): GroupInfo | null {
  if (blank(row)) return null;
  const o = rowToObject(ASISTEN_TABS.info, row);
  const nama = str(o.nama);
  if (!nama) return null;
  return {
    nama,
    // Not split on commas: WhatsApp names have them ("KHOTBAH , MUADZIN & piket JUMATAN").
    nama_lain: str(o.nama_lain).split(/[;\n]/).map((s) => s.trim()).filter(Boolean),
    ringkasan: str(o.ringkasan),
    anggota: str(o.anggota),
    pengumuman: str(o.pengumuman),
    id_grup: str(o.id_grup),
    tab_chat: str(o.tab_chat),
    chat_sampai: str(o.chat_sampai),
  };
}

export function parseUser(row: Cell[]): AsistenUser | null {
  if (blank(row)) return null;
  const o = rowToObject(ASISTEN_TABS.pengguna, row);
  const id = userKey(str(o.id));
  if (!id) return null;
  return { id, nama: str(o.nama), grup: list(o.grup), izin: str(o.izin) === "" ? true : yes(o.izin), diperbarui_pada: str(o.diperbarui_pada), id_wa: userKey(str(o.id_wa)) };
}

/** How a person is kept on the permit list: their number, or "<digits>@lid" so a message can still reach them. */
export function userKey(id: string): string {
  const d = idDigits(id);
  if (!d) return "";
  return /@lid$/i.test(String(id).trim()) ? `${d}@lid` : d;
}

/**
 * A hidden WhatsApp id rather than a phone number. Fonnte sends a LID as bare
 * digits; those have 14 or more, while the numbers used here have at most 13.
 */
export function isHiddenId(id: string): boolean {
  return /@lid$/i.test(String(id).trim()) || idDigits(id).length >= 14;
}

/** The person a WhatsApp id belongs to: by number first, else by the hidden id linked to it. */
export function findUser<T extends Pick<AsistenUser, "id" | "id_wa">>(users: T[], id: string): T | undefined {
  const d = idDigits(id);
  return d ? (users.find((u) => idDigits(u.id) === d) ?? users.find((u) => idDigits(u.id_wa) === d)) : undefined;
}

/** Key of a private chat in the memory, notes and log tabs: "pribadi:<digits>". */
export function privateChatId(from: string): string {
  return `pribadi:${idDigits(from)}`;
}

export function isPrivateChatId(id: string): boolean {
  return id.startsWith("pribadi:");
}

export function parseHistory(json: Cell): HistoryMessage[] {
  const raw = str(json);
  if (!raw) return [];
  try {
    const v = JSON.parse(raw) as unknown;
    if (!Array.isArray(v)) return [];
    return v
      .filter((m): m is HistoryMessage => !!m && typeof m === "object" && typeof (m as HistoryMessage).text === "string")
      .map((m) => ({
        ...(m.id ? { id: String(m.id) } : {}),
        at: String(m.at ?? ""),
        from: String(m.from ?? ""),
        ...(m.name ? { name: String(m.name) } : {}),
        text: m.text,
        ...(m.media ? { media: String(m.media) } : {}),
      }));
  } catch {
    return [];
  }
}

export function parseNote(row: Cell[]): AsistenNote | null {
  if (blank(row)) return null;
  const o = rowToObject(ASISTEN_TABS.catatan, row);
  const isi = str(o.isi);
  if (!isi) return null;
  return { id: str(o.id), grup_id: str(o.grup_id) || "*", isi, oleh: str(o.oleh), dibuat_pada: str(o.dibuat_pada) };
}

export function parseLog(row: Cell[]): AsistenLogEntry | null {
  if (blank(row)) return null;
  const o = rowToObject(ASISTEN_TABS.log, row);
  const status = str(o.status) as LogStatus;
  return {
    id: str(o.id),
    grup_id: str(o.grup_id),
    dari: str(o.dari),
    permintaan: str(o.permintaan),
    jawaban: str(o.jawaban),
    alat: str(o.alat),
    status: (["ok", "ditolak", "batas", "error", "demo"] as const).includes(status) ? status : "ok",
    token_masuk: num(o.token_masuk, 0),
    token_keluar: num(o.token_keluar, 0),
    dibuat_pada: str(o.dibuat_pada),
  };
}

/** Settings keys in the AsistenPengaturan tab. */
export const SETTING_KEYS = {
  identitas: "identitas_bot",
  kataPanggil: "kata_panggil",
  pengirimTambahan: "pengirim_tambahan",
  batasHarian: "batas_harian",
  simpanFotoHari: "simpan_foto_hari",
  jadwalPengajar: "jadwal_pengajar",
} as const;

export function parseSettings(rows: Cell[][]): AsistenSettings {
  const kv = new Map<string, Cell>();
  for (const r of rows) {
    const k = str(r[0]).toLowerCase();
    if (k) kv.set(k, r[1]);
  }
  const has = (k: string) => kv.has(k);
  return {
    identitas: has(SETTING_KEYS.identitas) ? list(kv.get(SETTING_KEYS.identitas)).map(idDigits).filter(Boolean) : DEFAULT_SETTINGS.identitas,
    kataPanggil: has(SETTING_KEYS.kataPanggil) ? list(kv.get(SETTING_KEYS.kataPanggil)).map((w) => w.toLowerCase()) : DEFAULT_SETTINGS.kataPanggil,
    pengirimTambahan: has(SETTING_KEYS.pengirimTambahan) ? list(kv.get(SETTING_KEYS.pengirimTambahan)).map(idDigits).filter(Boolean) : DEFAULT_SETTINGS.pengirimTambahan,
    batasHarian: Math.max(1, Math.round(num(kv.get(SETTING_KEYS.batasHarian), DEFAULT_SETTINGS.batasHarian))),
    simpanFotoHari: Math.max(1, Math.round(num(kv.get(SETTING_KEYS.simpanFotoHari), DEFAULT_SETTINGS.simpanFotoHari))),
    jadwalPengajar: has(SETTING_KEYS.jadwalPengajar) ? list(kv.get(SETTING_KEYS.jadwalPengajar)) : DEFAULT_SETTINGS.jadwalPengajar,
  };
}

/**
 * The digits of a WhatsApp id: "61412345678", "+61 412 345 678",
 * "123456789012345@lid" and "61412345678@s.whatsapp.net" all reduce to their
 * digits, so a number and a LID can be compared the same way.
 */
export function idDigits(id: string): string {
  const s = String(id ?? "").trim();
  if (/@lid$/i.test(s)) return s.split("@")[0].replace(/\D/g, "");
  return normalizePhone(s.split("@")[0]);
}
