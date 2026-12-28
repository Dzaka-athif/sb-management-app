/**
 * Is a group message for the assistant, and what is it asking? Pure, for tests.
 *
 * WhatsApp puts a tag into the text as "@<number>" or "@<lid digits>" (the
 * name is only drawn by the phone), and a gateway may also pass the tagged ids
 * separately. Either counts when it is one of the assistant's own ids
 * (`identitas_bot`). A message that starts with a call word ("asisten, …",
 * "@asisten …") counts too, so it works before its ids are known.
 */
import { formatInTimeZone } from "./time";
import { type AsistenSettings, type HistoryMessage, idDigits } from "./schema";

export interface AddressInput {
  text: string;
  /** Ids the gateway says were tagged, if it says. */
  mentions?: string[];
  /** Sender of the message this one replies to, if the gateway says. */
  quotedFrom?: string;
}

export interface Addressed {
  addressed: boolean;
  /** How: "tag", "balasan" (a reply to its message) or "kata" (call word). */
  via?: "tag" | "balasan" | "kata";
  /** The request with the tag / call word taken out. */
  request: string;
}

const MENTION = /@(\d{5,20})\b/g;

export function addressedTo(input: AddressInput, settings: Pick<AsistenSettings, "identitas" | "kataPanggil">): Addressed {
  const text = input.text ?? "";
  const ids = new Set(settings.identitas.map(idDigits).filter(Boolean));

  const tagged = [...text.matchAll(MENTION)].some((m) => ids.has(m[1])) || (input.mentions ?? []).some((m) => ids.has(idDigits(m)));
  if (tagged) {
    const request = tidy(text.replace(MENTION, (all, d: string) => (ids.has(d) ? " " : all)));
    return { addressed: true, via: "tag", request };
  }

  if (input.quotedFrom && ids.has(idDigits(input.quotedFrom))) return { addressed: true, via: "balasan", request: tidy(text) };

  for (const word of settings.kataPanggil) {
    const w = word.trim().toLowerCase();
    if (!w) continue;
    const re = new RegExp(`^\\s*@?${escapeRe(w)}(?![\\p{L}\\p{N}])[\\s,.:!?-]*`, "iu");
    if (re.test(text)) return { addressed: true, via: "kata", request: tidy(text.replace(re, "")) };
  }
  return { addressed: false, request: text };
}

function tidy(s: string): string {
  return s
    .replace(/[ \t]+/g, " ")
    .replace(/^[\s,.:!?-]+/, "")
    .trim();
}

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Every "@digits" in a text: helps the admin find the assistant's own LID after a test tag. */
export function mentionTokens(text: string): string[] {
  return [...new Set([...(text ?? "").matchAll(MENTION)].map((m) => m[1]))];
}

/** Add messages to a group's short-term memory, keeping the newest `keep`. Long texts are cut. */
export function appendHistory(history: HistoryMessage[], add: HistoryMessage[], keep: number): HistoryMessage[] {
  if (keep <= 0) return [];
  const cut = add.map((m) => ({ ...m, text: m.text.length > 1500 ? `${m.text.slice(0, 1500)}…` : m.text }));
  const out = [...history, ...cut].slice(-keep);
  // The whole history is one Google Sheets cell (max 50,000 characters): drop the oldest until it fits.
  while (out.length > 1 && JSON.stringify(out).length > HISTORY_MAX_CHARS) out.shift();
  return out;
}

export const HISTORY_MAX_CHARS = 45_000;

/** Stored copies keep their extension. */
const isPdfUrl = (url: string) => /\.pdf($|[?#])/i.test(url);

/** "[gambar 3]" or "[PDF 3]" in front of a message's text: one numbering, for lihat_gambar. */
export function withMediaTag(m: HistoryMessage, n: number, text = m.text): string {
  const tag = `[${isPdfUrl(m.media ?? "") ? "PDF" : "gambar"} ${n}]`;
  return !text || text === "[lampiran]" ? tag : `${tag} ${text}`;
}

/** Pictures and PDFs in the remembered chat, oldest first: "gambar 1" is the first. */
export function pictures(history: HistoryMessage[]): HistoryMessage[] {
  return history.filter((m) => m.media);
}

/** The recent group chat as plain lines for the model: "[Sab 12 Des 14:03] Athif: …". Pictures show as "[gambar N]", PDFs as "[PDF N]". */
export function transcript(history: HistoryMessage[], botName = "Asisten"): string {
  let n = 0;
  return history
    .map((m) => {
      const when = m.at ? formatInTimeZone(m.at) : "";
      const who = m.from === "bot" ? botName : m.name || m.from;
      const text = m.media ? withMediaTag(m, ++n) : m.text;
      return `[${when}] ${who}: ${text}`;
    })
    .join("\n");
}

/** What came with the request itself, or a picture the same person sent in the 10 minutes before it. An earlier PDF is only opened when needed: every page costs. */
export function recentImageFor(incoming: Pick<HistoryMessage, "from" | "at" | "media">, history: HistoryMessage[]): string | undefined {
  if (incoming.media) return incoming.media;
  const since = Date.parse(incoming.at) - 10 * 60_000;
  for (let i = history.length - 1; i >= 0; i--) {
    const h = history[i];
    if (h.media && !isPdfUrl(h.media) && h.from === incoming.from && Date.parse(h.at) >= since) return h.media;
  }
  return undefined;
}

export interface ArchiveQuery {
  /** Every word must appear in the text or the sender's name (case and accents ignored). */
  kata?: string;
  pengirim?: string;
  /** Sydney dates, inclusive. */
  dari?: string;
  sampai?: string;
  /** Newest matches shown. */
  jumlah: number;
}

const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Messages of a group's full history that match, oldest first; the total before `jumlah` is applied. */
export function searchArchive(messages: HistoryMessage[], q: ArchiveQuery, dayOf: (iso: string) => string): { total: number; found: HistoryMessage[] } {
  const words = fold(q.kata ?? "").split(/\s+/).filter(Boolean);
  const who = fold(q.pengirim ?? "").trim();
  const hits = messages.filter((m) => {
    const day = dayOf(m.at);
    if (q.dari && day < q.dari) return false;
    if (q.sampai && day > q.sampai) return false;
    if (who && !fold(`${m.name ?? ""} ${m.from === "bot" ? "asisten" : m.from}`).includes(who)) return false;
    const hay = fold(`${m.name ?? ""} ${m.text}`);
    return words.every((w) => hay.includes(w));
  });
  return { total: hits.length, found: hits.slice(-Math.max(1, q.jumlah)) };
}
