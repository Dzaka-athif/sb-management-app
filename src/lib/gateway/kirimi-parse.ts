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
  /** Group name / subject: not in Kirimi's samples, read if present. */
  groupName?: string;
  groupSubject?: string;
  participant?: string;
  /** Tagged ids / quoted message: not in Kirimi's samples, read if present under any of the usual names. */
  mentions?: unknown;
  mentionedJid?: unknown;
  mentionedIds?: unknown;
  contextInfo?: { mentionedJid?: unknown; participant?: unknown } | null;
  quotedParticipant?: string;
  quoted?: { participant?: unknown; sender?: unknown; from?: unknown } | null;
  timestamp?: string | number;
  status?: string;
  /** message.sent / .ack / .failed: the recipient and our own id, echoed back. */
  to?: string;
  clientMsgId?: string;
  error?: string;
}

export type KirimiEvent =
  | { kind: "message"; message: GatewayIncoming }
  | { kind: "status"; status: "sent" | "delivered" | "read" | "failed"; clientMsgId?: string; msgId?: string; to: string; at: string; error?: string }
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
  if (event === "message.sent" || event === "message.ack" || event === "message.failed") {
    const status = event === "message.sent" ? "sent" : event === "message.failed" ? "failed" : ackStatus(str(body.status));
    if (!status) return { kind: "ignored", reason: `ack ${str(body.status) || "?"}` };
    const seconds = Number(body.timestamp);
    return {
      kind: "status",
      status,
      clientMsgId: str(body.clientMsgId) || undefined,
      msgId: str(body.msgId) || undefined,
      to: kirimiReceiver(str(body.to).replace(/@s\.whatsapp\.net$/, "")),
      at: Number.isFinite(seconds) && seconds > 0 ? new Date(seconds * 1000).toISOString() : new Date().toISOString(),
      error: event === "message.failed" ? str(body.error) || str(body.message) || undefined : undefined,
    };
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
  const mentions = isGroup ? kirimiMentions(body) : [];
  const quotedFrom = isGroup ? str(body.quotedParticipant) || str(body.contextInfo?.participant) || str(body.quoted?.participant) || str(body.quoted?.sender) || str(body.quoted?.from) : "";
  const groupName = isGroup ? str(body.groupName) || str(body.groupSubject) : "";
  return {
    kind: "message",
    message: {
      id,
      from: isGroup ? groupSender(body) || from : from,
      name: str(body.name) || undefined,
      text: text || undefined,
      mediaUrl: mediaUrl || undefined,
      filename: fileName || undefined,
      extension: extension || undefined,
      groupId: isGroup ? str(body.groupId) || (str(body.from).endsWith("@g.us") ? str(body.from) : "group") : undefined,
      ...(groupName ? { groupName } : {}),
      ...(mentions.length ? { mentions } : {}),
      ...(quotedFrom ? { quotedFrom } : {}),
      timestamp: timestamp || undefined,
    },
  };
}

/**
 * Who wrote a group message: the real number when Kirimi mapped it
 * (`senderAlt`), else the participant, a "…@lid" kept as is (its digits are
 * not a phone number).
 */
function groupSender(body: KirimiWebhookBody): string {
  const alt = normalizePhone(str(body.senderAlt));
  if (alt) return alt;
  const p = str(body.participant);
  if (p.endsWith("@lid")) return p;
  return normalizePhone(p.split("@")[0]);
}

/** Tagged ids, from whichever field this payload uses. */
function kirimiMentions(body: KirimiWebhookBody): string[] {
  for (const v of [body.mentions, body.mentionedJid, body.mentionedIds, body.contextInfo?.mentionedJid]) {
    if (Array.isArray(v)) {
      const ids = v
        .map((x) => (typeof x === "string" ? x : x && typeof x === "object" ? str((x as Record<string, unknown>).id ?? (x as Record<string, unknown>).jid) : ""))
        .filter(Boolean);
      if (ids.length) return ids;
    }
  }
  return [];
}

/**
 * Kirimi signs each delivery: HMAC-SHA256 of "<X-Kirimi-Timestamp>.<raw body>"
 * with the device's signing key, sent in X-Kirimi-Signature. The exact
 * encoding isn't documented, so accept hex or base64, with or without a
 * "sha256=" / "v1=" prefix, and the body alone as a fallback.
 */
export function verifyKirimiSignature(rawBody: string, timestamp: string | null, signature: string | null, key: string): boolean {
  return kirimiSignatureMatch(rawBody, timestamp, signature, key) !== null;
}

/** Which signing variant matched (for logs), or null. */
export function kirimiSignatureMatch(rawBody: string, timestamp: string | null, signature: string | null, key: string): string | null {
  if (!key || !signature) return null;
  const given = signature.trim().replace(/^(sha256|v1)=/i, "");
  const inputs: [string, string][] = [];
  if (timestamp) inputs.push(["ts.body", `${timestamp}.${rawBody}`]);
  inputs.push(["body", rawBody]);
  for (const [label, input] of inputs) {
    const mac = crypto.createHmac("sha256", key).update(input).digest();
    for (const [enc, value] of [["hex", mac.toString("hex")], ["base64", mac.toString("base64")]] as const) {
      const a = Buffer.from(enc === "hex" ? given.toLowerCase() : given);
      const b = Buffer.from(value);
      if (a.length === b.length && crypto.timingSafeEqual(a, b)) return `${label}/${enc}`;
    }
  }
  return null;
}

/** Kirimi's ack status → the delivery ticks the WA log keeps (Meta's names). */
function ackStatus(s: string): "sent" | "delivered" | "read" | null {
  switch (s.toLowerCase()) {
    case "server":
    case "sent":
      return "sent";
    case "delivery":
    case "delivered":
      return "delivered";
    case "read":
    case "played":
      return "read";
    default:
      return null;
  }
}

/** Kirimi's `receiver`: digits for a number, group ids and LIDs as they are. */
export function kirimiReceiver(to: string): string {
  return to.endsWith("@g.us") || to.endsWith("@lid") ? to : normalizePhone(to);
}
