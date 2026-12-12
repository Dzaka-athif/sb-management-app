/**
 * WhatsApp "Export chat" (.txt, without media) → messages for a group's chat
 * tab (spec §17). Handles the iPhone and Android formats in Indonesian and
 * English. Times in an export are the phone's local time; they are read as
 * Sydney time. Pure, for tests.
 */
import crypto from "node:crypto";
import { TIMEZONE } from "../dates";
import type { HistoryMessage } from "./schema";

// iPhone: "[12/12/26, 14.03.21] Name: text" or "[12/12/2026, 2:03:21 PM] Name: text"
const IOS = /^\[(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4}),?\s+(\d{1,2})[.:](\d{2})(?:[.:](\d{2}))?\s*([AaPp]\.?\s?[Mm]\.?)?\]\s?(.*)$/;
// Android: "12/12/26 14.03 - Name: text", "12/12/2026, 2:03 PM - Name: text"
const ANDROID = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4}),?\s+(\d{1,2})[.:](\d{2})(?:[.:](\d{2}))?\s*([AaPp]\.?\s?[Mm]\.?)?\s+-\s(.*)$/;
const SENDER = /^([^:\n]{1,80}?):\s([\s\S]*)$/;

const MEDIA = [
  /^<attached: .*>$/i,
  /^<lampiran: .*>$/i,
  /^<media (omitted|tidak disertakan|dihilangkan)>$/i,
  /^(image|video|audio|sticker|gif|document|gambar|stiker|dokumen) (omitted|tidak disertakan|dihilangkan)$/i,
  /\.(jpg|jpeg|png|webp|opus|mp4|pdf) \((file attached|file terlampir)\)$/i,
];
const DELETED = /^(this message was deleted|you deleted this message|pesan ini (telah )?dihapus|anda menghapus pesan ini)\.?$/i;
const EDITED = /\s*<(this message was edited|pesan ini diedit)>\s*$/i;
// Invisible marks WhatsApp puts around names and attachments.
const MARKS = /[‎‏‪-‮⁦-⁩﻿]/g;

export interface ExportResult {
  messages: HistoryMessage[];
  /** Lines that started a message but had no sender (joins, subject changes, encryption notice). */
  system: number;
  dateOrder: "dmy" | "mdy";
}

interface Raw {
  a: number;
  b: number;
  y: number;
  h: number;
  mi: number;
  s: number;
  ampm: string;
  rest: string;
}

export function parseWhatsAppExport(text: string): ExportResult {
  const raws: Raw[] = [];
  for (const rawLine of text.replace(/\r\n?/g, "\n").split("\n")) {
    const line = rawLine.replace(MARKS, "").replace(/ | /g, " ");
    const m = IOS.exec(line) ?? ANDROID.exec(line);
    if (m) {
      raws.push({
        a: Number(m[1]),
        b: Number(m[2]),
        y: Number(m[3]),
        h: Number(m[4]),
        mi: Number(m[5]),
        s: Number(m[6] ?? 0),
        ampm: (m[7] ?? "").replace(/[.\s]/g, "").toLowerCase(),
        rest: m[8],
      });
    } else if (raws.length) {
      raws[raws.length - 1].rest += `\n${line}`;
    }
  }

  // Day/month order: Indonesian and Australian phones write day first; a US phone month first.
  const dateOrder = raws.some((r) => r.a > 12) ? "dmy" : raws.some((r) => r.b > 12) ? "mdy" : "dmy";
  const messages: HistoryMessage[] = [];
  let system = 0;
  for (const r of raws) {
    const sender = SENDER.exec(r.rest);
    if (!sender) {
      system++;
      continue;
    }
    const name = sender[1].trim();
    let body = sender[2].replace(EDITED, "").trim();
    if (!body || DELETED.test(body)) continue;
    body = markAttachment(body);
    const day = dateOrder === "dmy" ? r.a : r.b;
    const month = dateOrder === "dmy" ? r.b : r.a;
    const year = r.y < 100 ? 2000 + r.y : r.y;
    let hour = r.h;
    if (r.ampm === "pm" && hour < 12) hour += 12;
    if (r.ampm === "am" && hour === 12) hour = 0;
    const at = sydneyToIso(year, month, day, hour, r.mi, r.s);
    if (!at) continue;
    const phone = /^\+?[\d\s()-]{8,}$/.test(name) ? name.replace(/\D/g, "") : "";
    const id = `imp:${crypto.createHash("sha1").update(`${at}|${name}|${body}`).digest("hex").slice(0, 16)}`;
    messages.push({ id, at, from: phone, name, text: body });
  }
  return { messages, system, dateOrder };
}

/** An attachment line ("<attached: …>", "IMG-….jpg (file attached)", "<Media omitted>") becomes "[lampiran]"; a caption after it is kept. */
function markAttachment(body: string): string {
  const [first, ...rest] = body.split("\n");
  if (!MEDIA.some((re) => re.test(first.trim()))) return body;
  const caption = rest.join("\n").trim();
  return caption ? `[lampiran] ${caption}` : "[lampiran]";
}

/**
 * Which file in an export .zip is the chat: "_chat.txt" (iPhone) or
 * "WhatsApp Chat with ….txt" (Android); otherwise the largest .txt. A zip with
 * media also holds shared documents, which may be .txt too.
 */
export function chatFileIn(entries: { name: string; size: number }[]): string | null {
  const txt = entries.filter((e) => /\.txt$/i.test(e.name) && !e.name.startsWith("__MACOSX/"));
  const base = (n: string) => n.split("/").pop() ?? n;
  return (
    txt.find((e) => base(e.name) === "_chat.txt")?.name ??
    txt.find((e) => /^(whatsapp chat|chat whatsapp)/i.test(base(e.name)))?.name ??
    txt.sort((a, b) => b.size - a.size)[0]?.name ??
    null
  );
}

/** A Sydney wall-clock time as an ISO instant (daylight saving included). */
export function sydneyToIso(y: number, mo: number, d: number, h: number, mi: number, s = 0): string | null {
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59) return null;
  const wall = Date.UTC(y, mo - 1, d, h, mi, s);
  // The offset at the guessed instant, then again at the corrected one (DST edges).
  let t = wall - offsetMs(wall);
  t = wall - offsetMs(t);
  return new Date(t).toISOString();
}

function offsetMs(instant: number): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: TIMEZONE,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(instant));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const local = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return local - Math.floor(instant / 1000) * 1000;
}
