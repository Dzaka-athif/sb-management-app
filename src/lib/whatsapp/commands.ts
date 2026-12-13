/**
 * Pure parsing of WhatsApp text commands (spec §5.1 B, §5.2). Case-insensitive.
 */
import { parseLooseDate, type DateStr } from "../dates";
import type { Frequency, PaymentMethod } from "../types";

export type Command =
  /**
   * Admin records a payment: `cash`/`tunai` (method "tunai") or `transfer`/`tf`
   * (method "transfer", e.g. a transfer seen in the bank app without a screenshot
   * sent to the bot). `oldDebt`: the trailing word "utang" sends it to the separate old debt.
   */
  | { type: "cash"; method: PaymentMethod; name: string; amount: number; date: DateStr | null; oldDebt: boolean }
  /** `frekuensi` (show options) or `frekuensi <pilihan>`; value null = not recognised. */
  | { type: "frequency"; value: Frequency | null; given: string }
  /** `bahasa` / `language` (show options) or with a choice; value null = not recognised. */
  | { type: "language"; value: "id" | "en" | null; given: string }
  | { type: "cash_invalid"; method: PaymentMethod; reason: string }
  | { type: "status"; name: string | null }
  | { type: "help" }
  | { type: "yes" }
  | { type: "no" }
  /** A bare number: a list selection or an amount, depending on context. */
  | { type: "number"; value: number }
  /** An amount with a "$" or decimals, e.g. "$120" / "120.50". */
  | { type: "amount"; value: number }
  | { type: "unknown"; text: string };

const AMOUNT_RE = /^\$?(\d{1,6}(?:[.,]\d{1,2})?)$/;

/** Parse a money amount: "120", "$120", "120.50", "120,50". Returns null if invalid or ≤ 0. */
export function parseAmount(token: string): number | null {
  const m = token.trim().match(AMOUNT_RE);
  if (!m) return null;
  const n = Number(m[1].replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : null;
}

const YES = new Set(["ya", "y", "yes", "iya", "ok", "oke", "betul", "benar"]);
const NO = new Set(["tidak", "tdk", "no", "n", "batal", "cancel", "gak", "nggak", "ga"]);
const HELP = new Set(["bantuan", "help", "menu", "?", "info"]);

/** "mingguan", "2 mingguan", "dua mingguan", "bulanan", "per bulan", … → Frequency. */
export function parseFrequency(text: string): Frequency | null {
  const t = text.toLowerCase().replace(/[-_]/g, " ").replace(/\s+/g, " ").trim();
  if (/^(per )?bulan(an)?$|^monthly$|^(every|per|each|a) month$/.test(t)) return "bulanan";
  if (
    /^(2|dua) ?(mingguan|minggu|minggu sekali)$|^(per )?2 minggu$|^fortnightly$|^dwimingguan$|^bi ?weekly$|^(every|per) (2|two) weeks$/.test(t)
  )
    return "2-mingguan";
  if (/^(per )?minggu(an)?$|^weekly$|^(every|per|each|a) week$/.test(t)) return "mingguan";
  return null;
}

/**
 * Renter cash report: "tunai 120", "cash $120", "bayar tunai 120", "paid cash 120",
 * optionally ending with "utang" / "tunggakan lama" for the old arrears.
 * Returns null if the text isn't a cash report; amount null = "tunai" without a valid amount.
 */
export function parseRenterCash(text: string): { amount: number | null; oldDebt: boolean } | null {
  const t = text.trim().toLowerCase().replace(/\s+/g, " ").replace(/[.!]+$/, "");
  const m = t.match(/^(?:(?:sudah |udah )?bayar |paid |pay )?(?:tunai|cash)(?: (.*))?$/);
  if (!m) return null;
  let rest = (m[1] ?? "").trim();
  let oldDebt = false;
  const od = rest.match(/^(.*?)\s*(?:untuk |for )?(?:(?:h?utang|tunggakan)(?: lama)?|(?:the )?old (?:arrears|debt)|arrears)$/);
  if (od) {
    oldDebt = true;
    rest = od[1].trim();
  }
  if (!rest) return { amount: null, oldDebt };
  const amount = parseAmount(rest.split(" ")[0]);
  // Anything else after the amount (e.g. a name) means it's not a renter cash report.
  if (amount === null || rest.split(" ").length > 1) return { amount: null, oldDebt };
  return { amount, oldDebt };
}

/** "english", "inggris", "indonesia", "indonesian", … → message language. */
export function parseLanguage(text: string): "id" | "en" | null {
  const t = text.toLowerCase().replace(/[.!]+$/, "").replace(/\s+/g, " ").trim();
  if (/^(bahasa )?(inggris|english|eng|en)$/.test(t)) return "en";
  if (/^(bahasa )?(indonesia|indonesian|indo|id)$/.test(t)) return "id";
  return null;
}

/**
 * `mode penyewa` / `mode admin`: lets a number that is both an admin and a
 * renter switch which side of the bot it talks to (§5.2). Null if not a switch.
 */
/**
 * "asisten, rangkum grup X" → "rangkum grup X": a private message meant for the
 * assistant even if it looks like a command (spec §17.6). Null when it doesn't
 * start with the call word.
 */
export function parseAsistenPrefix(input: string): string | null {
  const re = /^\s*@?asisten(?![\p{L}\p{N}])[\s,.:!?-]*/iu;
  return re.test(input) ? input.replace(re, "").trim() : null;
}

export function parseModeSwitch(input: string): "penyewa" | "admin" | "admin2" | null {
  const t = input.trim().toLowerCase().replace(/\s+/g, " ").replace(/[.!]+$/, "");
  if (/^mode (penyewa|tenant|renter)$/.test(t)) return "penyewa";
  if (/^mode admin$/.test(t)) return "admin";
  if (/^mode admin ?2$/.test(t)) return "admin2";
  return null;
}

export function parseCommand(input: string, today: DateStr): Command {
  const text = input.trim().replace(/\s+/g, " ");
  const lower = text.toLowerCase().replace(/[.!]+$/, "");
  if (!lower) return { type: "unknown", text };

  if (YES.has(lower)) return { type: "yes" };
  if (NO.has(lower)) return { type: "no" };
  if (HELP.has(lower)) return { type: "help" };

  if (/^\d{1,3}$/.test(lower)) return { type: "number", value: Number(lower) };
  const amt = parseAmount(lower);
  if (amt !== null) return /^\d+$/.test(lower) ? { type: "number", value: amt } : { type: "amount", value: amt };

  const freq =
    lower.match(/^(?:ganti |ubah )?frekuensi(?: bayar)?(?: (?:ke|jadi|menjadi))?(?: (.+))?$/) ??
    lower.match(/^(?:change |set )?(?:my )?(?:payment )?frequency(?: (?:to|=))?(?: (.+))?$/);
  if (freq) {
    const given = (freq[1] ?? "").trim();
    return { type: "frequency", value: given ? parseFrequency(given) : null, given };
  }

  const lang =
    lower.match(/^(?:ganti |ubah )?bahasa(?: (?:ke|jadi|menjadi))?(?: (.+))?$/) ??
    lower.match(/^(?:change |set )?(?:my )?language(?: (?:to|=))?(?: (.+))?$/);
  if (lang) {
    const given = (lang[1] ?? "").trim();
    return { type: "language", value: given ? parseLanguage(given) : null, given };
  }
  // A bare "english" / "in english" / "indonesian" also switches.
  if (/^(in )?(english|indonesian)$/.test(lower)) {
    return { type: "language", value: parseLanguage(lower.replace(/^in /, "")), given: lower };
  }

  const [head, ...rest] = text.split(" ");
  const verb = head.toLowerCase();

  if (verb === "status" || verb === "cek") {
    const name = rest.join(" ").trim();
    return { type: "status", name: name || null };
  }

  if (verb === "cash" || verb === "tunai" || verb === "transfer" || verb === "tf" || verb === "trf") {
    const method: PaymentMethod = verb === "cash" || verb === "tunai" ? "tunai" : "transfer";
    const tokens = [...rest];
    // Optional trailing "utang" / "hutang" / "tunggakan lama": pay the separate old debt.
    let oldDebt = false;
    if (tokens.length && /^lama$/i.test(tokens[tokens.length - 1]) && /^(h?utang|tunggakan)$/i.test(tokens[tokens.length - 2] ?? "")) {
      tokens.splice(-2, 2);
      oldDebt = true;
    } else if (tokens.length && /^(h?utang|tunggakan)$/i.test(tokens[tokens.length - 1])) {
      tokens.pop();
      oldDebt = true;
    }
    if (tokens.length < 2) return { type: "cash_invalid", method, reason: "format" };
    let date: DateStr | null = null;
    const last = tokens[tokens.length - 1];
    // Optional trailing date (must not itself look like an amount)
    if (parseAmount(last) === null) {
      const d = parseLooseDate(last, today);
      if (!d) return { type: "cash_invalid", method, reason: "date" };
      date = d;
      tokens.pop();
    }
    if (tokens.length < 2) return { type: "cash_invalid", method, reason: "format" };
    const amount = parseAmount(tokens[tokens.length - 1]);
    if (amount === null) return { type: "cash_invalid", method, reason: "amount" };
    tokens.pop();
    const name = tokens.join(" ").trim();
    if (!name) return { type: "cash_invalid", method, reason: "format" };
    return { type: "cash", method, name, amount, date, oldDebt };
  }

  return { type: "unknown", text };
}
