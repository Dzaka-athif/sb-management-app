import { fillTemplate, TEMPLATE_TEXT, type TemplateName } from "./messages";
import { normalizePhone } from "./phone";
import type { Renter, WaDelivery, WaLog } from "./types";

/**
 * The message text as the recipient saw it. Template rows logged before
 * 14 Nov 2026 only kept the values ("a | b | c"); fill them into the template.
 */
export function displayText(m: WaLog): string {
  const name = m.jenis.startsWith("template:") ? m.jenis.slice("template:".length) : "";
  if (!(name in TEMPLATE_TEXT) || m.isi.includes("\n")) return m.isi;
  const params = m.isi.split(" | ");
  const english = /\b(Brother|Sister|paid|arrears|overdue|earlier)\b/.test(m.isi) && !!TEMPLATE_TEXT[name as TemplateName].en;
  return fillTemplate(name as TemplateName, english ? "en" : "id", params);
}

/**
 * The tick to show for a bot message: the furthest state Meta reported.
 * `status_wa` may also hold "delivered"/"read" from the first release, which
 * kept every tick in that one cell.
 */
export function deliveryOf(m: WaLog): { state: WaDelivery; at: string } | null {
  if (m.arah !== "keluar") return null;
  if (m.status === "error") return { state: "failed", at: "" };
  if (m.wa_dibaca) return { state: "read", at: m.wa_dibaca };
  if (m.status_wa === "read") return { state: "read", at: m.status_wa_pada };
  if (m.wa_diterima) return { state: "delivered", at: m.wa_diterima };
  if (m.status_wa === "delivered") return { state: "delivered", at: m.status_wa_pada };
  if (m.status_wa) return { state: "sent", at: m.status_wa_pada };
  return null;
}

/**
 * The cells to write for one Meta delivery update. Every tick writes only its
 * own cells, so updates that arrive together can't erase each other. Returns
 * an empty list when there is nothing new to write.
 */
export function deliveryCells(
  m: WaLog,
  status: string,
  at: string,
  error?: string,
): Partial<Pick<WaLog, "status_wa" | "status_wa_pada" | "wa_diterima" | "wa_dibaca" | "status" | "catatan">> {
  switch (status) {
    case "sent":
      return m.status_wa ? {} : { status_wa: "sent", status_wa_pada: at };
    case "delivered":
      return m.wa_diterima ? {} : { wa_diterima: at };
    case "read":
      return m.wa_dibaca ? {} : { wa_dibaca: at };
    case "failed":
      return m.status === "error" ? {} : { status: "error", catatan: [m.catatan, error || "gagal terkirim"].filter(Boolean).join(" | ") };
    default:
      return {};
  }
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
