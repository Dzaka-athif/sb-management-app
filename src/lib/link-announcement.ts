import { computeStatus } from "./billing/engine";
import type { DateStr } from "./dates";
import { greetingName, langOf } from "./messages";
import { normalizePhone, type NamedPhone } from "./phone";
import type { Payment, Renter } from "./types";

/**
 * One-off announcement (2026-12-14): renter pages now open only from a private
 * link, and the renter list from the admin login or a pengurus' view-only link (spec §7.1). Unlike
 * `broadcast.ts` every message is different, as each renter gets their own
 * link. Goes to renters, and with their view-only link to the payment-notification
 * contacts. Pure, for tests.
 */

/** Bot-session key holding who has had it, so a second press only sends to the rest. */
export const LINK_ANNOUNCEMENT_KEY = "broadcast#link-pribadi-2026-12";

/** The links hang on SESSION_SECRET: a short one should be replaced before they go out, not after. */
export const MIN_SECRET_LENGTH = 24;

export interface LinkAnnouncementState {
  /** Recipient key → when it was sent. */
  sent: Record<string, string>;
  failed: Record<string, string>;
  /** A run is busy until then (ISO), so two presses never send twice. */
  busyUntil?: string;
}

export interface LinkRecipient {
  key: string;
  phone: string;
  name: string;
  group: "id" | "en" | "notif";
  text: string;
}

export function renterLinkText(renter: Pick<Renter, "nama" | "sapaan" | "bahasa">, url: string): string {
  if (langOf(renter) === "en") {
    return `Assalamualaikum wr wb, ${greetingName(renter)},\n\nFrom now on, your Rumah Sabilillah rent page only opens from your own private link. Each renter can only see their own page, and the old links no longer work.\n\nYour private link:\n${url}\n\nPlease keep this link and don't share it, because anyone who has it can open your page. If you lose it, send the word *status* to this number.\n\nAlhamdulillahi jazakumullohu khoiro.`;
  }
  return `Assalamualaikum wr wb, ${greetingName(renter)},\n\nMulai sekarang halaman status sewa Rumah Sabilillah hanya bisa dibuka lewat link pribadi. Setiap penyewa hanya bisa melihat halamannya sendiri, dan link yang lama sudah tidak berlaku.\n\nLink pribadi Anda:\n${url}\n\nMohon simpan link ini dan jangan dibagikan, karena siapa pun yang punya link ini bisa membuka halaman Anda. Kalau link hilang, kirim kata *status* ke nomor ini.\n\nAlhamdulillahi jazakumullohu khoiro.`;
}

/** For the payment-notification contacts, with their own view-only link to the renter list. */
export function notifyLinkText(name: string, url: string): string {
  return `Assalamualaikum wr wb${name ? `, ${name}` : ""},\n\nInfo dari Rumah Sabilillah: mulai sekarang halaman status penyewa hanya bisa dibuka lewat link pribadi yang dikirim ke masing-masing penyewa. Setiap penyewa hanya bisa melihat halamannya sendiri.\n\nDaftar semua penyewa sekarang juga dikunci.${name ? ` ${name}` : " Anda"} bisa membukanya tanpa kata sandi lewat link khusus ini:\n${url}\n\nDari daftar itu, halaman setiap penyewa juga bisa dibuka. Link ini hanya untuk melihat, jadi tidak bisa mengubah data.\n\nMohon simpan link ini dan jangan dibagikan, karena siapa pun yang punya link ini bisa melihat data semua penyewa.\n\nAlhamdulillahi jazakumullohu khoiro.`;
}

/**
 * Renters who live here or still owe anything, then the notification contacts.
 * Two renters on one number each get their own link. `missing`: renters who
 * should get it but have no WhatsApp number.
 */
export function linkRecipients(input: {
  renters: Renter[];
  payments: Payment[];
  today: DateStr;
  notify: NamedPhone[];
  linkOf: (renter: Renter) => string;
  viewerLinkOf: (contact: NamedPhone) => string;
}): { list: LinkRecipient[]; missing: string[] } {
  const list: LinkRecipient[] = [];
  const missing: string[] = [];
  for (const r of input.renters) {
    const s = computeStatus(r, input.payments, input.today);
    if (r.status !== "aktif" && s.overdue <= 0 && (s.oldDebt?.remaining ?? 0) <= 0) continue;
    const phone = normalizePhone(r.no_wa);
    if (!phone) {
      missing.push(r.nama);
      continue;
    }
    list.push({ key: `penyewa:${r.id}`, phone, name: r.nama, group: langOf(r), text: renterLinkText(r, input.linkOf(r)) });
  }
  const seen = new Set<string>();
  for (const n of input.notify) {
    const phone = normalizePhone(n.phone);
    if (!phone || seen.has(phone)) continue;
    seen.add(phone);
    list.push({ key: `notif:${phone}`, phone, name: n.name || phone, group: "notif", text: notifyLinkText(n.name ?? "", input.viewerLinkOf(n)) });
  }
  return { list, missing };
}
