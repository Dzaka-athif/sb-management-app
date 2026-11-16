import "server-only";
import { nowIso, todaySydney } from "../dates";
import type { Backend } from "../db/backend";
import { MemoryBackend } from "../db/memory-backend";
import { newId } from "../db/store";
import { env } from "../env";
import { PIKET_COLUMNS, PIKET_TABS, type PiketTab, objectToRow, parsePiket, rowToObject } from "./schema";
import { buildPiketSeed } from "./seed";
import type { Attendance, PiketData, PiketRecord } from "./types";

/**
 * Data access for the piket sheet. Every function reads fresh data (no
 * caching); pages use `getPiketCached()` from `./cached`.
 */

let backend: Promise<Backend> | null = null;

export function getPiketBackend(): Promise<Backend> {
  backend ??= createBackend().catch((err) => {
    backend = null;
    throw err;
  });
  return backend;
}

async function createBackend(): Promise<Backend> {
  if (env.piketDemoMode) return new MemoryBackend({ store: "piket", seed: () => buildPiketSeed({ withDemoPhones: true }) });
  const { SheetsBackend } = await import("../db/sheets-backend");
  const b = new SheetsBackend(env.piketSheetId, env.serviceAccountJson);
  try {
    const done = await b.ensureSchema(PIKET_COLUMNS, []);
    if (done.length) console.log("Piket sheet schema:", done.join("; "));
  } catch (err) {
    console.error("Piket sheet schema check failed", err);
  }
  return b;
}

const ALL_TABS = Object.values(PIKET_TABS);

export async function readPiket(): Promise<PiketData> {
  const b = await getPiketBackend();
  return parsePiket(await b.readTabs(ALL_TABS), todaySydney());
}

async function insert(tab: PiketTab, rows: object[]) {
  if (!rows.length) return;
  const b = await getPiketBackend();
  await b.appendRows(tab, rows.map((r) => objectToRow(tab, r)));
}

/** Merge `patch` into the row whose first column (id) equals `id`. */
async function updateById(tab: PiketTab, id: string, patch: Record<string, unknown>): Promise<boolean> {
  const b = await getPiketBackend();
  const rows = (await b.readTabs([tab]))[tab];
  const idx = rows.findIndex((r) => String(r[0] ?? "").trim() === id);
  if (idx < 0) return false;
  const merged = { ...rowToObject(tab, rows[idx]), ...patch };
  await b.updateRow(tab, idx, objectToRow(tab, merged));
  return true;
}

// ---------- Weeks ----------
export async function addRecord(rec: Omit<PiketRecord, "id" | "dibuat_pada"> & Partial<Pick<PiketRecord, "id">>): Promise<PiketRecord> {
  const full: PiketRecord = { ...rec, id: rec.id ?? newId(rec.jenis === "jumat" ? "J" : rec.jenis === "bersih" ? "S" : "K"), dibuat_pada: nowIso() };
  await insert(PIKET_TABS.piket, [full]);
  return full;
}
export async function updateRecord(id: string, patch: Partial<PiketRecord>) {
  return updateById(PIKET_TABS.piket, id, patch);
}

// ---------- Attendance ----------
export async function addAttendance(rows: Omit<Attendance, "id" | "diperbarui_pada">[]): Promise<Attendance[]> {
  const full = rows.map((r) => ({ ...r, id: newId("H"), diperbarui_pada: nowIso() }));
  await insert(PIKET_TABS.kehadiran, full);
  return full;
}
export async function updateAttendance(id: string, patch: Partial<Attendance>) {
  return updateById(PIKET_TABS.kehadiran, id, { ...patch, diperbarui_pada: nowIso() });
}

// ---------- Setup ----------
/**
 * Create missing tabs and headers, then fill every tab that is still empty
 * with the starting data. Never overwrites a tab that already has rows.
 */
export async function setupPiketSheet(): Promise<string[]> {
  const b = await getPiketBackend();
  const done = await b.ensureSchema(PIKET_COLUMNS, []);
  const current = await b.readTabs(ALL_TABS);
  const seed = buildPiketSeed();
  for (const tab of ALL_TABS) {
    const hasRows = (current[tab] ?? []).some((r) => r.some((c) => String(c ?? "").trim() !== ""));
    const rows = seed[tab] ?? [];
    if (hasRows || !rows.length) continue;
    await b.appendRows(tab, rows.map((r) => r.map((c) => (c === null || c === undefined || typeof c === "boolean" ? String(c ?? "") : c))));
    done.push(`Data awal diisi: ${tab} (${rows.length} baris)`);
  }
  return done;
}

export function piketSheetUrl(): string | null {
  return env.piketSheetId ? `https://docs.google.com/spreadsheets/d/${env.piketSheetId}/edit` : null;
}
