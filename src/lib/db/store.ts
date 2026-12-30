import "server-only";
import { todaySydney, nowIso } from "../dates";
import { env, isAdminPhone } from "../env";
import { normalizePhone, samePhone } from "../phone";
import type {
  BotSession,
  CashHandover,
  HistoryWeek,
  OtherCash,
  Payment,
  ReminderLog,
  Renter,
  Room,
  Snapshot,
  WaLog,
} from "../types";
import type { Backend } from "./backend";
import { deliveryCells } from "../wa-log-view";
import { MemoryBackend } from "./memory-backend";
import {
  COLUMNS,
  type Cell,
  type DataTab,
  TABS,
  formatCashParts,
  parseCash,
  parseCore,
  parseHistory,
  parseReminderLogs,
  parseSessions,
  parseWaLogs,
  recordToRow,
  rowToRecord,
} from "./schema";

/**
 * High-level data access. Every function here reads fresh data from the
 * backend (no caching) — use `getSnapshotCached()` from `./cached` in pages.
 */

let backend: Promise<Backend> | null = null;

export function getBackend(): Promise<Backend> {
  backend ??= createBackend().catch((err) => {
    backend = null; // allow a retry on the next request
    throw err;
  });
  return backend;
}

async function createBackend(): Promise<Backend> {
  if (env.demoMode) return new MemoryBackend();
  const { SheetsBackend } = await import("./sheets-backend");
  const b = new SheetsBackend(env.sheetId, env.serviceAccountJson);
  // First connection on this server instance: make sure the app's tabs and
  // headers exist, so a fresh Sheet works without pressing "Siapkan tab Sheet".
  // Only adds missing tabs/headers; never rewrites a mismatched header.
  try {
    const done = await b.ensureSchema(COLUMNS, [TABS.rekap]);
    if (done.length) console.log("Sheet schema:", done.join("; "));
  } catch (err) {
    console.error("Sheet schema check failed", err);
  }
  return b;
}

export function newId(prefix: string): string {
  const t = Date.now().toString(36).toUpperCase();
  const r = Math.random().toString(36).slice(2, 5).toUpperCase();
  return `${prefix}-${t}${r}`;
}

export async function readSnapshot(): Promise<Snapshot> {
  const b = await getBackend();
  const raw = await b.readTabs([TABS.kamar, TABS.penyewa, TABS.pembayaran]);
  return parseCore(
    {
      [TABS.kamar]: raw[TABS.kamar],
      [TABS.penyewa]: raw[TABS.penyewa],
      [TABS.pembayaran]: raw[TABS.pembayaran],
    },
    todaySydney(),
  );
}

async function insert(tab: DataTab, record: object) {
  const b = await getBackend();
  await b.appendRows(tab, [recordToRow(tab, record)]);
}

/** Update the row whose first column equals `key`, merging `patch`. */
async function updateByKey(tab: DataTab, key: string, patch: Record<string, unknown>): Promise<boolean> {
  const b = await getBackend();
  const rows = (await b.readTabs([tab]))[tab];
  const idx = rows.findIndex((r) => String(r[0] ?? "").trim() === key);
  if (idx < 0) return false;
  const merged = { ...rowToRecord(tab, rows[idx]), ...patch };
  await b.updateRow(tab, idx, recordToRow(tab, merged));
  return true;
}

// ---------- Rooms ----------
export async function addRoom(room: Omit<Room, "id">): Promise<Room> {
  const r = { ...room, id: newId("K") };
  await insert(TABS.kamar, r);
  return r;
}
export async function updateRoom(id: string, patch: Partial<Room>) {
  return updateByKey(TABS.kamar, id, patch);
}

// ---------- Renters ----------
export async function addRenter(renter: Omit<Renter, "id">): Promise<Renter> {
  const r = { ...renter, id: newId("P") };
  await insert(TABS.penyewa, r);
  return r;
}
export async function updateRenter(id: string, patch: Partial<Renter>) {
  return updateByKey(TABS.penyewa, id, patch);
}

// ---------- Payments ----------
export async function addPayment(
  p: Omit<Payment, "id" | "dibuat_pada"> & Partial<Pick<Payment, "id" | "dibuat_pada">>,
): Promise<Payment> {
  const rec: Payment = { ...p, id: p.id ?? newId("B"), dibuat_pada: p.dibuat_pada ?? nowIso() };
  await insert(TABS.pembayaran, rec);
  return rec;
}
export async function updatePayment(id: string, patch: Partial<Payment>) {
  return updateByKey(TABS.pembayaran, id, patch);
}

// ---------- Cash held and transferred (spec §7.5) ----------
export async function readCash() {
  const b = await getBackend();
  const raw = await b.readTabs([TABS.setoran, TABS.tunaiLain]);
  return parseCash({ handovers: raw[TABS.setoran], other: raw[TABS.tunaiLain] }, todaySydney());
}
/** One row per transfer, so it is saved whole or not at all. */
export async function addCashHandover(h: Omit<CashHandover, "id" | "dibuat_pada" | "dibatalkan_pada">) {
  await insert(TABS.setoran, { ...h, rincian: formatCashParts(h.rincian), id: newId("T"), dibuat_pada: nowIso() });
}
export async function cancelCashHandover(id: string) {
  return updateByKey(TABS.setoran, id, { dibatalkan_pada: nowIso() });
}
export async function addOtherCash(o: Omit<OtherCash, "id" | "dibuat_pada" | "dibatalkan_pada">) {
  await insert(TABS.tunaiLain, { ...o, id: newId("TL"), dibuat_pada: nowIso() });
}
export async function cancelOtherCash(id: string) {
  return updateByKey(TABS.tunaiLain, id, { dibatalkan_pada: nowIso() });
}

// ---------- Old-sheet history (RiwayatSewa) ----------
export async function readHistory(renterId?: string): Promise<HistoryWeek[]> {
  const b = await getBackend();
  const all = parseHistory((await b.readTabs([TABS.riwayat]))[TABS.riwayat], todaySydney());
  return (renterId ? all.filter((h) => h.penyewa_id === renterId) : all).sort((a, b) => a.minggu.localeCompare(b.minggu));
}
/**
 * Replace one renter's history: clears their existing rows, then appends the
 * new ones, so re-running an import never duplicates weeks.
 */
export async function replaceHistory(renterId: string, weeks: Omit<HistoryWeek, "penyewa_id">[]): Promise<{ removed: number; added: number }> {
  const b = await getBackend();
  const rows = (await b.readTabs([TABS.riwayat]))[TABS.riwayat];
  const mine = rows.map((r, i) => (String(r[0] ?? "").trim() === renterId ? i : -1)).filter((i) => i >= 0);
  await b.clearRows(TABS.riwayat, mine);
  if (weeks.length) await b.appendRows(TABS.riwayat, weeks.map((w) => recordToRow(TABS.riwayat, { ...w, penyewa_id: renterId })));
  return { removed: mine.length, added: weeks.length };
}

// ---------- Logs ----------
export async function readReminderLogs(): Promise<ReminderLog[]> {
  const b = await getBackend();
  return parseReminderLogs((await b.readTabs([TABS.logPengingat]))[TABS.logPengingat], todaySydney());
}
export async function addReminderLog(log: Omit<ReminderLog, "id" | "dibuat_pada">) {
  await insert(TABS.logPengingat, { ...log, id: newId("R"), dibuat_pada: nowIso() });
}

export async function readWaLogs(): Promise<WaLog[]> {
  const b = await getBackend();
  return parseWaLogs((await b.readTabs([TABS.logWa]))[TABS.logWa], todaySydney());
}
export async function addWaLog(log: Omit<WaLog, "id" | "dibuat_pada" | "status_wa" | "status_wa_pada" | "wa_diterima" | "wa_dibaca">) {
  // Admins' messages are kept longer: the assistant reads them back as context (spec §17.6), e.g. a piket draft.
  const max = isAdminPhone(log.no_wa) || env.paymentNotifyPhones.includes(normalizePhone(log.no_wa)) ? 2000 : 500;
  const isi = log.isi.length > max ? `${log.isi.slice(0, max - 3)}...` : log.isi;
  await insert(TABS.logWa, { ...log, isi, id: newId("W"), dibuat_pada: nowIso() });
}
/**
 * Record a delivery update from Meta (sent / delivered / read / failed) on
 * the outgoing message's log row, writing only that tick's own cells.
 * Returns false if the row isn't logged yet.
 */
export async function updateWaDelivery(waMessageId: string, status: string, at: string, error?: string): Promise<boolean> {
  if (!waMessageId) return false;
  const b = await getBackend();
  const rows = (await b.readTabs([TABS.logWa]))[TABS.logWa];
  const idx = rows.findIndex((r) => String(r[1] ?? "").trim() === waMessageId && String(r[2] ?? "").trim() === "keluar");
  if (idx < 0) return false;
  const [log] = parseWaLogs([rows[idx]], todaySydney());
  if (!log) return false;
  const patch = deliveryCells(log, status, at, error) as Record<string, string>;
  const cols: readonly string[] = COLUMNS[TABS.logWa];
  const cells = Object.entries(patch).map(([k, value]) => ({ col: cols.indexOf(k), value }));
  if (cells.length) await b.updateCells(TABS.logWa, idx, cells);
  return true;
}
/**
 * Delivery update for a broadcast message (no id of ours comes back): the
 * latest outgoing "broadcast:…" row to this number from the last two days.
 */
export async function updateWaDeliveryForBroadcast(phone: string, status: string, at: string, error?: string): Promise<boolean> {
  if (!phone) return false;
  const b = await getBackend();
  const rows = (await b.readTabs([TABS.logWa]))[TABS.logWa];
  const since = Date.now() - 2 * 24 * 60 * 60 * 1000;
  let best = -1;
  let bestAt = 0;
  rows.forEach((row, i) => {
    const [log] = parseWaLogs([row], todaySydney());
    if (!log || log.arah !== "keluar" || !log.jenis.startsWith("broadcast:") || !samePhone(log.no_wa, phone)) return;
    const t = Date.parse(log.dibuat_pada);
    if (t >= since && t >= bestAt) {
      best = i;
      bestAt = t;
    }
  });
  if (best < 0) return false;
  const [log] = parseWaLogs([rows[best]], todaySydney());
  const patch = deliveryCells(log, status, at, error) as Record<string, string>;
  const cols: readonly string[] = COLUMNS[TABS.logWa];
  const cells = Object.entries(patch).map(([k, value]) => ({ col: cols.indexOf(k), value }));
  if (cells.length) await b.updateCells(TABS.logWa, best, cells);
  return true;
}
/**
 * When this number last messaged the bot (ISO time), or null if never. Each
 * incoming message opens WhatsApp's 24-hour window for free-form replies.
 */
export async function lastIncomingAt(phone: string): Promise<string | null> {
  let last: string | null = null;
  for (const l of await readWaLogs()) {
    if (l.arah !== "masuk" || !samePhone(l.no_wa, phone)) continue;
    if (!last || Date.parse(l.dibuat_pada) > Date.parse(last)) last = l.dibuat_pada;
  }
  return last;
}
/** True if an incoming WhatsApp message id was already processed (Meta retries). */
export async function waMessageSeen(waMessageId: string): Promise<boolean> {
  if (!waMessageId) return false;
  const logs = await readWaLogs();
  return logs.some((l) => l.arah === "masuk" && l.wa_message_id === waMessageId);
}

// ---------- Bot sessions ----------
export async function getBotSession<T = unknown>(phone: string): Promise<T | null> {
  const b = await getBackend();
  const sessions = parseSessions((await b.readTabs([TABS.sesi]))[TABS.sesi], todaySydney());
  const s = sessions.find((x: BotSession) => x.no_wa === phone);
  if (!s || !s.state) return null;
  if (s.kedaluwarsa && new Date(s.kedaluwarsa).getTime() < Date.now()) return null;
  try {
    return JSON.parse(s.state) as T;
  } catch {
    return null;
  }
}
export async function setBotSession(phone: string, state: unknown, ttlMinutes = 30) {
  const rec: BotSession = {
    no_wa: phone,
    state: JSON.stringify(state),
    kedaluwarsa: new Date(Date.now() + ttlMinutes * 60_000).toISOString(),
  };
  const updated = await updateByKey(TABS.sesi, phone, rec as unknown as Record<string, unknown>);
  if (!updated) await insert(TABS.sesi, rec);
}
export async function clearBotSession(phone: string) {
  const b = await getBackend();
  const rows: Cell[][] = (await b.readTabs([TABS.sesi]))[TABS.sesi];
  const idx = rows.findIndex((r) => String(r[0] ?? "") === phone);
  if (idx >= 0) await b.clearRow(TABS.sesi, idx);
}

// ---------- Setup ----------
export async function ensureSchema(): Promise<string[]> {
  const b = await getBackend();
  return b.ensureSchema(COLUMNS, [TABS.rekap]);
}
