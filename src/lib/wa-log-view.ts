import { normalizePhone } from "./phone";
import { WA_DELIVERY, type Renter, type WaDelivery, type WaLog } from "./types";

const RANK: Record<WaLog["status_wa"], number> = { "": 0, sent: 1, delivered: 2, read: 3, failed: 0 };

/**
 * The delivery state to store after Meta reports `incoming`. Webhooks can
 * arrive out of order, so ticks only move forward (sent → delivered → read);
 * "failed" replaces anything short of read. Returns null when nothing changes.
 */
export function nextDelivery(current: WaLog["status_wa"], incoming: string): WaDelivery | null {
  if (!(WA_DELIVERY as readonly string[]).includes(incoming)) return null;
  const s = incoming as WaDelivery;
  if (s === current) return null;
  if (s === "failed") return current === "read" ? null : "failed";
  if (current === "failed") return null;
  return RANK[s] > RANK[current] ? s : null;
}

/** One WhatsApp contact's messages, for the admin log page. */
export interface WaThread {
  phone: string;
  /** Renter names using this number (usually one). */
  names: string[];
  isAdmin: boolean;
  /** Newest last, at most `perThread` messages. */
  messages: WaLog[];
  total: number;
  errors: number;
  lastAt: string;
}

/**
 * Group the WhatsApp log by phone number, newest conversation first. Each
 * thread keeps its latest `perThread` messages in chronological order.
 */
export function groupWaLogs(
  logs: WaLog[],
  renters: Pick<Renter, "nama" | "no_wa" | "status">[],
  adminPhones: string[],
  perThread = 50,
  /** Names for staff numbers (admins, notify-only), used when no renter matches. */
  contactNames: Map<string, string> = new Map(),
): WaThread[] {
  const byPhone = new Map<string, WaLog[]>();
  for (const l of logs) {
    const phone = normalizePhone(l.no_wa) || l.no_wa;
    const list = byPhone.get(phone);
    if (list) list.push(l);
    else byPhone.set(phone, [l]);
  }

  const admins = new Set(adminPhones.map(normalizePhone));
  const threads: WaThread[] = [];
  for (const [phone, list] of byPhone) {
    const sorted = [...list].sort((a, b) => a.dibuat_pada.localeCompare(b.dibuat_pada));
    const names = renters
      .filter((r) => r.no_wa && normalizePhone(r.no_wa) === phone)
      .sort((a, b) => Number(b.status === "aktif") - Number(a.status === "aktif"))
      .map((r) => r.nama);
    const staffName = contactNames.get(phone);
    if (!names.length && staffName) names.push(staffName);
    threads.push({
      phone,
      names: [...new Set(names)],
      isAdmin: admins.has(phone),
      messages: sorted.slice(-perThread),
      total: sorted.length,
      errors: sorted.filter((l) => l.status === "error").length,
      lastAt: sorted[sorted.length - 1]?.dibuat_pada ?? "",
    });
  }
  return threads.sort((a, b) => b.lastAt.localeCompare(a.lastAt));
}
