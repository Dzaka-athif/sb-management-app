import { normalizePhone } from "./phone";
import type { Renter, WaLog } from "./types";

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
