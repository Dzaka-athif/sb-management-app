/**
 * Device tokens for Dzaka's WhatsApp Mac sync API (spec §17.10). Each device
 * gets its own token, made on /asisten/pengaturan/whatsapp-mac and shown once;
 * the Sheet keeps only its SHA-256 hash. A token may only read the chosen
 * groups' names and add messages to their chat tabs. Pure, for tests.
 */
import crypto from "node:crypto";
import type { Cell } from "../db/schema";
import { ASISTEN_COLUMNS, ASISTEN_TABS } from "./schema";

const DEVICE_COLUMNS = ASISTEN_COLUMNS[ASISTEN_TABS.perangkat];

export interface SyncDevice {
  id: string;
  /** What the device is, e.g. "MacBook Dzaka". */
  nama: string;
  /** SHA-256 of the token, hex. The token itself is never stored. */
  hash: string;
  dibuat_pada: string;
  /** ISO time of the last request, updated at most every `MARK_USED_MINUTES`. */
  terakhir_dipakai: string;
  /** Set when revoked: the token stops working, the row stays as a record. */
  dicabut_pada: string;
}

/** Recognisable in a leaked file or log. */
export const TOKEN_PREFIX = "sbm_sinkron_";
export const MARK_USED_MINUTES = 10;

export const newToken = () => TOKEN_PREFIX + crypto.randomBytes(32).toString("base64url");
export const hashToken = (token: string) => crypto.createHash("sha256").update(token).digest("hex");

/** The token in an `Authorization: Bearer …` header, or null. */
export function bearerToken(header: string | null): string | null {
  const m = /^Bearer\s+(\S+)\s*$/i.exec(header ?? "");
  return m ? m[1] : null;
}

/** The device a token belongs to, or null when it's unknown or revoked. Compared in constant time. */
export function deviceForToken(devices: SyncDevice[], token: string | null): SyncDevice | null {
  if (!token || !token.startsWith(TOKEN_PREFIX)) return null;
  const want = Buffer.from(hashToken(token), "hex");
  let found: SyncDevice | null = null;
  for (const d of devices) {
    if (!/^[0-9a-f]{64}$/.test(d.hash)) continue;
    if (crypto.timingSafeEqual(want, Buffer.from(d.hash, "hex")) && !d.dicabut_pada) found = d;
  }
  return found;
}

/** Whether to write `terakhir_dipakai` now (a Sheet write on every request would be wasteful). */
export function shouldMarkUsed(d: SyncDevice, now = new Date()): boolean {
  const last = Date.parse(d.terakhir_dipakai);
  return !Number.isFinite(last) || now.getTime() - last >= MARK_USED_MINUTES * 60_000;
}

const str = (v: Cell) => (v === null || v === undefined ? "" : String(v).trim());

export function parseDevice(row: Cell[]): SyncDevice | null {
  const [id, nama, hash, dibuat_pada, terakhir_dipakai, dicabut_pada] = DEVICE_COLUMNS.map((_, i) => str(row[i]));
  if (!id || !hash) return null;
  return { id, nama, hash, dibuat_pada, terakhir_dipakai, dicabut_pada };
}

export const deviceRow = (d: SyncDevice) => DEVICE_COLUMNS.map((c) => d[c]);
