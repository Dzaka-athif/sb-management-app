import type { Pair } from "./i18n/shared";
import { oldDebtStatus } from "./billing/engine";
import { normalizePhone, type NamedPhone } from "./phone";
import type { Payment, Renter } from "./types";

/**
 * One-off announcement (2026-11-26): the bot moved to the Kirimi number,
 * which also reaches Indonesian (+62) numbers. Goes to active renters, anyone
 * still paying off old debt (tunggakan lama), and the admins. Pure, for tests.
 */

export const BOT_NUMBER_DISPLAY = "+61 468 363 784";

/** Bot-session key set once the announcement has gone out (it is sent only once). */
export const NEW_NUMBER_SENT_KEY = "broadcast#nomor-baru-2026-11";

export const NEW_NUMBER_TEXT = {
  id: `Assalamu'alaikum. Mulai sekarang, kirim bukti pembayaran sewa Rumah Sabilillah ke nomor ini (${BOT_NUMBER_DISPLAY}). Nomor ini juga bisa dipakai dari nomor Indonesia. Mohon simpan nomor ini dan tidak lagi mengirim ke nomor bot yang lama. Alhamdulillahi jazakumullohu khoiro.`,
  en: `Assalamu'alaikum. From now on, please send your Rumah Sabilillah rent payment proof to this number (${BOT_NUMBER_DISPLAY}). It also works from Indonesian numbers. Please save this number and stop using the old bot number. Alhamdulillahi jazakumullohu khoiro.`,
  admin: `Info pengurus: mulai sekarang bot sewa Rumah Sabilillah memakai nomor ini (${BOT_NUMBER_DISPLAY}) untuk semua penyewa, termasuk nomor Indonesia. Bukti bayar, perintah admin (cash, transfer, dll.) dan notifikasi semuanya lewat nomor ini. Penyewa aktif dan yang masih punya tunggakan lama sudah diberi tahu.`,
} as const;

export interface BroadcastRecipient {
  phone: string;
  name: string;
  group: "id" | "en" | "admin";
  /** Why they're included, for the preview. */
  /** Why they are on the list, in both languages. */
  reason: Pair;
}

export function newNumberRecipients(renters: Renter[], payments: Payment[], admins: NamedPhone[], notify: NamedPhone[] = []): BroadcastRecipient[] {
  const out: BroadcastRecipient[] = [];
  const seen = new Set<string>();
  // Admins first, so an admin who is also a renter gets the admin version once.
  for (const a of admins) {
    const phone = normalizePhone(a.phone);
    if (!phone || seen.has(phone)) continue;
    seen.add(phone);
    out.push({ phone, name: a.name || phone, group: "admin", reason: ["admin", "admin"] });
  }
  // Payment-notification contacts (Pak Harun, Om Darto) get their alerts from the new number too.
  for (const n of notify) {
    const phone = normalizePhone(n.phone);
    if (!phone || seen.has(phone)) continue;
    seen.add(phone);
    out.push({ phone, name: n.name || phone, group: "admin", reason: ["notifikasi bayar", "payment notifications"] });
  }
  for (const r of renters) {
    const phone = normalizePhone(r.no_wa);
    if (!phone || seen.has(phone)) continue;
    const old = oldDebtStatus(r, payments);
    const owesOld = !!old && old.remaining > 0;
    if (r.status !== "aktif" && !owesOld) continue;
    seen.add(phone);
    out.push({
      phone,
      name: r.nama,
      group: r.bahasa === "en" ? "en" : "id",
      reason: r.status === "aktif" ? (owesOld ? ["aktif + tunggakan lama", "active + old arrears"] : ["aktif", "active"]) : ["tunggakan lama", "old arrears"],
    });
  }
  return out;
}
