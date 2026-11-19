import type { StatusResult } from "./billing/engine";
import type { Payment } from "./types";

/**
 * Old-debt part when nothing else is possible: a renter who has moved out and
 * owes no rent can only be paying their old debt, whatever the transfer
 * description says ("Rent SB7 …"). Null = let the AI and the renter's message decide.
 */
export function movedOutOldDebtPart(status: StatusResult, amount: number): number | null {
  const old = status.oldDebt?.remaining ?? 0;
  if (!status.movedOut || status.overdue > 0 || old <= 0 || amount <= 0) return null;
  return Math.round(Math.min(amount, old) * 100) / 100;
}

const OLD_WORDS = String.raw`(?:h?utang(?:\s+lama)?|cicil(?:an)?|nyicil|mencicil|tunggakan(?:\s+lama)?|old\s+debt|arrears)`;
const RENT_WORDS = String.raw`(?:sewa|rent|kos|shodaqoh|sodaqoh)`;
const NUM = String.raw`\$?\s?(\d{1,5}(?:[.,]\d{1,2})?)`;
const toNum = (s: string) => Number(s.replace(",", "."));

/** True if a renter's message talks about the old debt at all. */
export function mentionsOldDebt(text: string): boolean {
  return new RegExp(OLD_WORDS, "i").test(text);
}

/**
 * How much of a transfer the renter's own words give to the old debt, e.g.
 * "100 sewa 100 nyicil" → 100, "cicil utang" → everything, "sewa 150 sisanya
 * utang" → total − 150. Null when the message doesn't say (leave it as is).
 * Always between 0 and the transfer amount.
 */
export function oldDebtPartFromMessage(text: string, total: number): number | null {
  if (!mentionsOldDebt(text) || total <= 0) return null;
  const t = text.toLowerCase();
  // People write either "100 sewa 100 nyicil" or "sewa 100 nyicil 100"; read the
  // whole message one way, or "sewa 100 nyicil 100" would give nyicil both 100s.
  const before = (words: string) => [...t.matchAll(new RegExp(String.raw`${NUM}\s*(?:untuk|buat|for|utk)?\s*${words}`, "gi"))].map((m) => toNum(m[1]));
  const after = (words: string) => [...t.matchAll(new RegExp(String.raw`${words}\s*(?:nya|sebesar|=|:)?\s*${NUM}`, "gi"))].map((m) => toNum(m[1]));
  const numberFirst = before(OLD_WORDS).length + before(RENT_WORDS).length > after(OLD_WORDS).length + after(RENT_WORDS).length;
  const near = numberFirst ? before : after;
  const clamp = (n: number) => Math.round(Math.max(0, Math.min(n, total)) * 100) / 100;
  const old = near(OLD_WORDS);
  if (old.length) return clamp(old.reduce((a, b) => a + b, 0));
  const rent = near(RENT_WORDS);
  if (rent.length) return clamp(total - rent.reduce((a, b) => a + b, 0));
  return clamp(total); // "nyicil utang", no amount: all of it
}

/** The renter's text messages from the last `minutes` before `now` (oldest first), to read with a screenshot. */
export function recentTexts(
  logs: { arah: string; jenis: string; no_wa: string; isi: string; dibuat_pada: string }[],
  samePhone: (a: string, b: string) => boolean,
  phone: string,
  now: number,
  minutes = 10,
): string[] {
  return logs
    .filter((l) => l.arah === "masuk" && l.jenis === "text" && samePhone(l.no_wa, phone))
    .filter((l) => {
      const at = Date.parse(l.dibuat_pada);
      return Number.isFinite(at) && at <= now && now - at <= minutes * 60_000;
    })
    .sort((a, b) => a.dibuat_pada.localeCompare(b.dibuat_pada))
    .map((l) => l.isi.trim())
    .filter(Boolean);
}

/** The recent WhatsApp payment a follow-up message can still re-split: approved, from this renter, recorded in the last `minutes`. */
export function recentSplittablePayment(payments: Payment[], renterId: string, now: number, minutes = 15): Payment | null {
  const childOf = (p: Payment) => /^bagian tunggakan lama dari /.test(p.catatan);
  const recent = payments
    .filter((p) => p.penyewa_id === renterId && p.sumber === "wa" && p.status === "disetujui" && !childOf(p))
    .filter((p) => {
      const at = Date.parse(p.dibuat_pada);
      return Number.isFinite(at) && now - at >= 0 && now - at <= minutes * 60_000;
    })
    .sort((a, b) => b.dibuat_pada.localeCompare(a.dibuat_pada));
  return recent[0] ?? null;
}
