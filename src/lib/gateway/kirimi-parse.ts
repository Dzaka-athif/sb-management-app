import crypto from "node:crypto";
import { normalizePhone } from "../phone";
import type { GatewayIncoming } from "./types";

/**
 * Kirimi webhook payloads (dash.kirimi.id → device → Webhook → Contoh Payload).
 * Every event is a JSON POST with headers X-Kirimi-Event, X-Kirimi-Event-Id,
 * X-Kirimi-Timestamp and X-Kirimi-Signature. Fields are optional here because
 * only the samples are documented.
 */
export interface KirimiWebhookBody {
  event?: string;
  deviceId?: string;
  msgId?: string;
  /** Sender: "6281234567890", or "<digits>@lid" when WhatsApp hides the number. */
  from?: string;
  /** The number behind a LID sender, when Kirimi could map it. */
  senderAlt?: string;
  originLid?: string;
  addressingMode?: string;
  name?: string;
  message?: string;
  caption?: string;
  isFromGroup?: boolean;
  isFromMe?: boolean;
  /** "text", "image", "document", … */
  messageType?: string;
  mediaUrl?: string;
  fileName?: string;
  mimetype?: string;
  mimeType?: string;
  groupId?: string;
  participant?: string;
  timestamp?: string | number;
  status?: string;
}

export type KirimiEvent =
  | { kind: "message"; message: GatewayIncoming }
  | { kind: "device"; event: string; status?: string; detail?: string }
  | { kind: "ignored"; reason: string };

const str = (v: unknown) => (v === undefined || v === null ? "" : String(v).trim());

/** Extension for a mime type, so the receipt reader knows an image from a PDF. */
function extFromMime(mime: string): string {
  const m = mime.toLowerCase().split(";")[0].trim();
  if (m === "image/jpeg" || m === "image/jpg") return "jpg";
  if (m === "image/png") return "png";
  if (m === "image/webp") return "webp";
  if (m === "application/pdf") return "pdf";
  return "";
}

function extFromUrl(url: string): string {
  const last = url.split("?")[0].split("#")[0].split("/").pop() ?? "";
  return last.includes(".") ? (last.split(".").pop() ?? "").toLowerCase() : "";
}

/**
 * Sender to use for the bot: the real number when Kirimi knows it. An unmapped
 * LID ("…@lid") is kept as is, so replies still reach the person (Kirimi
 * accepts it as `receiver`), but it won't match any renter's number.
 */
export function kirimiSender(body: KirimiWebhookBody): string {
  const alt = normalizePhone(str(body.senderAlt));
  if (alt) return alt;
  const from = str(body.from);
  if (from.endsWith("@lid")) return from;
  return normalizePhone(from.split("@")[0]);
}

/** Turn one Kirimi webhook body into a normalised event. Pure, for tests. */
export function parseKirimiWebhook(body: KirimiWebhookBody | null | undefined, headerEvent?: string | null): KirimiEvent {
  if (!body || typeof body !== "object") return { kind: "ignored", reason: "empty body" };
  const event = str(body.event) || str(headerEvent);

  if (/^(connection\.|logged_out|device\.|qr$)/.test(event)) {
    return { kind: "device", event, status: str(body.status) || undefined, detail: str(body.message) || undefined };
  }
  if (event !== "message") return { kind: "ignored", reason: `event ${event || "?"}` };
  if (body.isFromMe) return { kind: "ignored", reason: "own message" };

  const from = kirimiSender(body);
  if (!from) return { kind: "ignored", reason: "no sender" };

  const type = str(body.messageType).toLowerCase();
  const mediaUrl = str(body.mediaUrl);
  const text = str(body.message) || str(body.caption);
  if (!text && !mediaUrl) return { kind: "ignored", reason: `no content (${type || "?"})` };

  const fileName = str(body.fileName);
  const mime = str(body.mimetype) || str(body.mimeType);
  const extension =
    extFromMime(mime) ||
    (fileName.includes(".") ? (fileName.split(".").pop() ?? "").toLowerCase() : "") ||
    extFromUrl(mediaUrl) ||
    (type === "image" ? "jpg" : type === "document" ? "pdf" : "");

  const timestamp = str(body.timestamp);
  const msgId = str(body.msgId);
  const id = msgId
    ? `kirimi:${msgId}`
    : `kirimi:${crypto.createHash("sha1").update([from, timestamp, text, mediaUrl].join("|")).digest("hex").slice(0, 20)}`;

  const isGroup = !!body.isFromGroup || str(body.from).endsWith("@g.us");
  return {
    kind: "message",
    message: {
      id,
      from: isGroup ? normalizePhone(str(body.participant)) || from : from,
      name: str(body.name) || undefined,
      text: text || undefined,
      mediaUrl: mediaUrl || undefined,
      filename: fileName || undefined,
      extension: extension || undefined,
      groupId: isGroup ? str(body.groupId) || (str(body.from).endsWith("@g.us") ? str(body.from) : "group") : undefined,
      timestamp: timestamp || undefined,
    },
  };
}

/**
 * Kirimi signs each delivery: HMAC-SHA256 of "<X-Kirimi-Timestamp>.<raw body>"
 * with the device's signing key, sent in X-Kirimi-Signature. Accepts a bare
 * hex digest or one prefixed "sha256=".
 */
export function verifyKirimiSignature(rawBody: string, timestamp: string | null, signature: string | null, key: string): boolean {
  if (!key || !timestamp || !signature) return false;
  const expected = crypto.createHmac("sha256", key).update(`${timestamp}.${rawBody}`).digest("hex");
  const given = signature.trim().replace(/^sha256=/i, "").toLowerCase();
  if (given.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(given), Buffer.from(expected));
}

/** Kirimi's `receiver`: digits for a number, group ids and LIDs as they are. */
export function kirimiReceiver(to: string): string {
  return to.endsWith("@g.us") || to.endsWith("@lid") ? to : normalizePhone(to);
}
