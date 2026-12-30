/**
 * Sheet tab definitions (spec §8) and tolerant row parsing.
 * A malformed row is skipped and reported as a warning instead of crashing.
 */
import { z } from "zod";
import { isDateStr, mondayOf, nextMondayOnOrAfter, parseLooseDate, type DateStr } from "../dates";
import {
  FREQUENCIES,
  HISTORY_STATES,
  HOUSES,
  PAYMENT_PURPOSES,
  type BotSession,
  type CashHandover,
  type HistoryWeek,
  type OtherCash,
  type Payment,
  type ReminderLog,
  type Renter,
  type Room,
  type SheetWarning,
  type WaLog,
} from "../types";
import { normalizePhone } from "../phone";

export const TABS = {
  kamar: "Kamar",
  penyewa: "Penyewa",
  pembayaran: "Pembayaran",
  logPengingat: "LogPengingat",
  logWa: "LogWA",
  sesi: "SesiBot",
  rekap: "Rekap Mingguan",
  riwayat: "RiwayatSewa",
  setoran: "SetoranTunai",
  tunaiLain: "TunaiLain",
} as const;

export const COLUMNS = {
  [TABS.kamar]: ["id", "rumah", "nama_kamar", "tarif_mingguan", "catatan"],
  [TABS.penyewa]: [
    "id",
    "nama",
    "sapaan",
    "no_wa",
    "kamar_id",
    "tarif_mingguan",
    "frekuensi",
    "tanggal_masuk",
    "mulai_tagih",
    "tanggal_keluar",
    "saldo_awal",
    "status",
    "catatan",
    "frekuensi_sebelumnya",
    "frekuensi_berlaku_mulai",
    "utang_lama",
    "bahasa",
  ],
  [TABS.pembayaran]: [
    "id",
    "penyewa_id",
    "tanggal_bayar",
    "jumlah",
    "metode",
    "status",
    "bukti_url",
    "ai_jumlah",
    "ai_tanggal",
    "ai_keyakinan",
    "sumber",
    "dibuat_pada",
    "disetujui_pada",
    "catatan",
    "untuk",
  ],
  [TABS.logPengingat]: ["id", "penyewa_id", "tanggal", "jenis", "jumlah", "periode", "status", "catatan", "dibuat_pada"],
  [TABS.logWa]: ["id", "wa_message_id", "arah", "no_wa", "jenis", "isi", "status", "catatan", "dibuat_pada", "status_wa", "status_wa_pada", "wa_diterima", "wa_dibaca"],
  [TABS.sesi]: ["no_wa", "state", "kedaluwarsa"],
  [TABS.riwayat]: ["penyewa_id", "minggu", "tarif", "dibayar", "status", "tanggal_bayar", "catatan"],
  [TABS.setoran]: ["id", "tanggal", "jumlah", "penerima", "rincian", "catatan", "dibuat_pada", "dibatalkan_pada"],
  [TABS.tunaiLain]: ["id", "penyewa_id", "tanggal", "jumlah", "catatan", "dibuat_pada", "dibatalkan_pada"],
} as const;

export type DataTab = keyof typeof COLUMNS;
export type Cell = string | number | boolean | null | undefined;

/** Parse a money cell. Accepts 80, "80", "$80", "80.50", "1,200". Rejects "80 dollar". */
export function parseMoney(v: Cell): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (v === null || v === undefined) return null;
  const s = String(v).trim().replace(/^\$/, "").replace(/,/g, "");
  if (s === "") return null;
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  return Number(s);
}

const str = z.preprocess((v) => (v === null || v === undefined ? "" : String(v).trim()), z.string());
const reqStr = (label: string) => str.pipe(z.string().min(1, `${label} kosong`));

function moneyCore(label: string, optional: boolean) {
  return z.any().transform((v, ctx): number | null => {
    const n = parseMoney(v as Cell);
    if (n === null) {
      if (optional && (v === "" || v === null || v === undefined)) return null;
      ctx.addIssue({ code: "custom", message: `${label} bukan angka: "${String(v ?? "")}"` });
      return z.NEVER;
    }
    return n;
  });
}
const moneyField = (label: string) => moneyCore(label, false) as unknown as z.ZodType<number>;
const optMoneyField = (label: string) => moneyCore(label, true) as unknown as z.ZodType<number | null>;

function dateCore(label: string, today: DateStr, optional: boolean) {
  return z.any().transform((v, ctx): DateStr | null => {
    if (optional && (v === "" || v === null || v === undefined)) return null;
    const d = parseLooseDate(v, today);
    if (!d) {
      ctx.addIssue({ code: "custom", message: `${label} bukan tanggal: "${String(v ?? "")}"` });
      return z.NEVER;
    }
    return d;
  });
}
const dateField = (label: string, today: DateStr) => dateCore(label, today, false) as unknown as z.ZodType<DateStr>;
const optDateField = (label: string, today: DateStr) =>
  dateCore(label, today, true) as unknown as z.ZodType<DateStr | null>;

function enumField<T extends readonly [string, ...string[]]>(values: T, label: string, fallback?: T[number]) {
  return z.any().transform((v, ctx): T[number] => {
    const s = String(v ?? "").trim().toLowerCase();
    if (s === "" && fallback) return fallback;
    if ((values as readonly string[]).includes(s)) return s as T[number];
    // Houses are upper-case
    const upper = String(v ?? "").trim().toUpperCase();
    if ((values as readonly string[]).includes(upper)) return upper as T[number];
    ctx.addIssue({ code: "custom", message: `${label} tidak valid: "${String(v ?? "")}"` });
    return z.NEVER;
  });
}

function schemas(today: DateStr) {
  const room = z.object({
    id: reqStr("id"),
    rumah: enumField(HOUSES, "rumah"),
    nama_kamar: reqStr("nama_kamar"),
    tarif_mingguan: moneyField("tarif_mingguan"),
    catatan: str,
  });

  const renter = z
    .object({
      id: reqStr("id"),
      nama: reqStr("nama"),
      sapaan: str.transform((s) => s || "Bapak/Ibu"),
      no_wa: str.transform((s) => normalizePhone(s)),
      kamar_id: str,
      tarif_mingguan: moneyField("tarif_mingguan"),
      frekuensi: enumField(FREQUENCIES, "frekuensi", "mingguan"),
      tanggal_masuk: dateField("tanggal_masuk", today),
      mulai_tagih: optDateField("mulai_tagih", today),
      tanggal_keluar: optDateField("tanggal_keluar", today),
      saldo_awal: optMoneyField("saldo_awal").transform((n) => n ?? 0),
      status: enumField(["aktif", "keluar"] as const, "status", "aktif"),
      catatan: str,
      frekuensi_sebelumnya: z
        .any()
        .transform((v) => {
          const s = String(v ?? "").trim().toLowerCase();
          return (FREQUENCIES as readonly string[]).includes(s) ? (s as Renter["frekuensi"]) : null;
        }),
      frekuensi_berlaku_mulai: optDateField("frekuensi_berlaku_mulai", today),
      utang_lama: optMoneyField("utang_lama").transform((n) => Math.abs(n ?? 0)),
      bahasa: enumField(["id", "en"] as const, "bahasa", "id"),
    })
    .transform((r): Renter => {
      // mulai_tagih defaults to the first Monday on/after move-in, and must be a Monday.
      const start = r.mulai_tagih ?? r.tanggal_masuk;
      return { ...r, mulai_tagih: nextMondayOnOrAfter(start) };
    });

  const payment = z.object({
    id: reqStr("id"),
    penyewa_id: reqStr("penyewa_id"),
    tanggal_bayar: dateField("tanggal_bayar", today),
    jumlah: moneyField("jumlah"),
    metode: enumField(["transfer", "tunai"] as const, "metode", "transfer"),
    status: enumField(["menunggu", "disetujui", "ditolak"] as const, "status", "menunggu"),
    bukti_url: str,
    ai_jumlah: optMoneyField("ai_jumlah"),
    ai_tanggal: optDateField("ai_tanggal", today),
    ai_keyakinan: optMoneyField("ai_keyakinan"),
    sumber: enumField(["wa", "web"] as const, "sumber", "web"),
    dibuat_pada: str,
    disetujui_pada: str,
    catatan: str,
    untuk: enumField(PAYMENT_PURPOSES, "untuk", "sewa"),
  });

  const reminder = z.object({
    id: str,
    penyewa_id: str,
    tanggal: str,
    jenis: enumField(["pengingat", "ringkasan_admin", "pengingat_utang_lama"] as const, "jenis", "pengingat"),
    jumlah: optMoneyField("jumlah").transform((n) => n ?? 0),
    periode: str,
    status: enumField(["terkirim", "gagal"] as const, "status", "terkirim"),
    catatan: str,
    dibuat_pada: str,
  });

  const wa = z.object({
    id: str,
    wa_message_id: str,
    arah: enumField(["masuk", "keluar"] as const, "arah", "masuk"),
    no_wa: str,
    jenis: str,
    isi: str,
    status: enumField(["ok", "error"] as const, "status", "ok"),
    catatan: str,
    dibuat_pada: str,
    status_wa: str,
    status_wa_pada: str,
    wa_diterima: str,
    wa_dibaca: str,
  });

  const session = z.object({ no_wa: str, state: str, kedaluwarsa: str });

  return { room, renter, payment, reminder, wa, session };
}

export function rowToRecord(tab: DataTab, row: Cell[]): Record<string, Cell> {
  const cols = COLUMNS[tab];
  const rec: Record<string, Cell> = {};
  cols.forEach((c, i) => (rec[c] = row[i]));
  return rec;
}

export function recordToRow(tab: DataTab, rec: object): (string | number)[] {
  const r = rec as Record<string, unknown>;
  return COLUMNS[tab].map((c) => {
    const v = r[c];
    if (v === null || v === undefined) return "";
    if (typeof v === "number") return v;
    return String(v);
  });
}

function isBlank(row: Cell[]): boolean {
  return row.every((c) => c === "" || c === null || c === undefined);
}

function parseRows<T>(
  tab: DataTab,
  rows: Cell[][],
  schema: z.ZodType<T>,
  warnings: SheetWarning[],
): T[] {
  const out: T[] = [];
  rows.forEach((row, i) => {
    if (isBlank(row)) return;
    const res = schema.safeParse(rowToRecord(tab, row));
    if (res.success) out.push(res.data);
    else
      warnings.push({
        tab,
        row: i + 2, // +1 for header, +1 for 1-based rows
        message: res.error.issues.map((iss) => iss.message).join("; "),
      });
  });
  return out;
}

export interface RawTabs {
  [TABS.kamar]: Cell[][];
  [TABS.penyewa]: Cell[][];
  [TABS.pembayaran]: Cell[][];
}

export function parseCore(raw: RawTabs, today: DateStr) {
  const s = schemas(today);
  const warnings: SheetWarning[] = [];
  const rooms = parseRows<Room>(TABS.kamar, raw[TABS.kamar], s.room as z.ZodType<Room>, warnings);
  const renters = parseRows<Renter>(TABS.penyewa, raw[TABS.penyewa], s.renter as z.ZodType<Renter>, warnings);
  const payments = parseRows<Payment>(TABS.pembayaran, raw[TABS.pembayaran], s.payment as z.ZodType<Payment>, warnings);

  // Cross-checks
  const renterIds = new Set<string>();
  for (const r of renters) {
    if (renterIds.has(r.id)) warnings.push({ tab: TABS.penyewa, row: 0, message: `id ganda: ${r.id}` });
    renterIds.add(r.id);
  }
  for (const p of payments) {
    if (!renterIds.has(p.penyewa_id))
      warnings.push({ tab: TABS.pembayaran, row: 0, message: `pembayaran ${p.id}: penyewa_id ${p.penyewa_id} tidak ditemukan` });
  }
  return { rooms, renters, payments, warnings };
}

export function parseReminderLogs(rows: Cell[][], today: DateStr): ReminderLog[] {
  return parseRows<ReminderLog>(TABS.logPengingat, rows, schemas(today).reminder as z.ZodType<ReminderLog>, []);
}

export function parseWaLogs(rows: Cell[][], today: DateStr): WaLog[] {
  return parseRows<WaLog>(TABS.logWa, rows, schemas(today).wa as z.ZodType<WaLog>, []);
}

export function parseSessions(rows: Cell[][], today: DateStr): BotSession[] {
  return parseRows<BotSession>(TABS.sesi, rows, schemas(today).session as z.ZodType<BotSession>, []);
}

export { isDateStr };

/** Old-sheet history rows (RiwayatSewa). A `minggu` that isn't a Monday is moved to its week's Monday. */
export function parseHistory(rows: Cell[][], today: DateStr): HistoryWeek[] {
  const schema = z.object({
    penyewa_id: reqStr("penyewa_id"),
    minggu: dateField("minggu", today).transform((d) => mondayOf(d)),
    tarif: optMoneyField("tarif").transform((n) => n ?? 0),
    dibayar: optMoneyField("dibayar").transform((n) => n ?? 0),
    status: enumField(HISTORY_STATES, "status"),
    tanggal_bayar: optDateField("tanggal_bayar", today),
    catatan: str,
  });
  return parseRows<HistoryWeek>(TABS.riwayat, rows, schema as z.ZodType<HistoryWeek>, []);
}

/** "B-1=120; B-2=400": what a cash transfer was made up of, readable in the Sheet. */
export function formatCashParts(parts: CashHandover["rincian"]): string {
  return parts.map((p) => `${p.id}=${p.jumlah}`).join("; ");
}

/** Cash transfers and cash from outside the app. Skipped rows are reported, as they would change the total. */
export function parseCash(raw: { handovers: Cell[][]; other: Cell[][] }, today: DateStr) {
  const warnings: SheetWarning[] = [];
  const handover = z.object({
    id: reqStr("id"),
    tanggal: dateField("tanggal", today),
    jumlah: moneyField("jumlah"),
    penerima: str,
    rincian: str.transform((s, ctx) =>
      s
        .split(";")
        .map((x) => x.trim())
        .filter(Boolean)
        .map((x) => {
          const at = x.lastIndexOf("=");
          const jumlah = parseMoney(x.slice(at + 1));
          if (at < 1 || jumlah === null) {
            ctx.addIssue({ code: "custom", message: `rincian tidak valid: "${x}"` });
            return z.NEVER;
          }
          return { id: x.slice(0, at).trim(), jumlah };
        }),
    ),
    catatan: str,
    dibuat_pada: str,
    dibatalkan_pada: str,
  });
  const other = z.object({
    id: reqStr("id"),
    penyewa_id: str,
    tanggal: dateField("tanggal", today),
    jumlah: moneyField("jumlah"),
    catatan: str,
    dibuat_pada: str,
    dibatalkan_pada: str,
  });
  return {
    handovers: parseRows<CashHandover>(TABS.setoran, raw.handovers, handover as unknown as z.ZodType<CashHandover>, warnings),
    other: parseRows<OtherCash>(TABS.tunaiLain, raw.other, other as unknown as z.ZodType<OtherCash>, warnings),
    warnings,
  };
}
