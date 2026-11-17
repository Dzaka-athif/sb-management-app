import crypto from "node:crypto";
import { normalizePhone } from "../phone";
import type { GatewayIncoming } from "./types";

/**
 * Fonnte webhook payload (docs.fonnte.com/webhook-reply-message). Fonnte posts
 * JSON with these fields; none are guaranteed, so everything is optional.
 * Attachments (`url`, `filename`, `extension`) only arrive on the
 * super/advanced/ultra packages.
 */
export interface FonnteWebhookBody {
  device?: string;
  sender?: string;
  message?: string;
  /** Button text (Fonnte's own buttons; unused here). */
  text?: string;
  /** Group member who wrote the message, when it came from a group. */
  member?: string;
  name?: string;
  pushname?: string;
  location?: string;
  timestamp?: string | number;
  inboxid?: string | number;
  url?: string;
  filename?: string;
  extension?: string;
  /** Device-status webhook: "connect" / "disconnect". */
  status?: string;
  reason?: string;
}

export type FonnteEvent =
  | { kind: "message"; message: GatewayIncoming }
  | { kind: "device"; device: string; status: string; reason?: string }
  | { kind: "ignored"; reason: string };

const str = (v: unknown) => (v === undefined || v === null ? "" : String(v).trim());

/** Turn one Fonnte webhook body into a normalised event. Pure, for tests. */
export function parseFonnteWebhook(body: FonnteWebhookBody | null | undefined): FonnteEvent {
  if (!body || typeof body !== "object") return { kind: "ignored", reason: "empty body" };
  const sender = str(body.sender);
  const device = normalizePhone(str(body.device));

  // Device status webhook: no sender, just connect/disconnect.
  if (!sender && (body.status === "connect" || body.status === "disconnect")) {
    return { kind: "device", device, status: body.status, reason: str(body.reason) || undefined };
  }
  if (!sender) return { kind: "ignored", reason: "no sender" };

  const member = str(body.member);
  const isGroup = sender.endsWith("@g.us") || !!member;
  const from = normalizePhone(isGroup ? member || sender : sender);
  if (!from) return { kind: "ignored", reason: "no sender number" };
  if (device && from === device) return { kind: "ignored", reason: "own message" };

  const text = str(body.message);
  const mediaUrl = str(body.url);
  if (!text && !mediaUrl && !str(body.location)) return { kind: "ignored", reason: "no content" };

  const timestamp = str(body.timestamp);
  const inbox = str(body.inboxid);
  // Fonnte sends no message id unless the device inbox is on; fall back to a content hash.
  const id = inbox
    ? `fonnte:${inbox}`
    : `fonnte:${crypto.createHash("sha1").update([from, timestamp, text, mediaUrl].join("|")).digest("hex").slice(0, 20)}`;

  return {
    kind: "message",
    message: {
      id,
      from,
      name: str(body.name) || str(body.pushname) || undefined,
      text: text || (body.location ? `[lokasi] ${str(body.location)}` : undefined),
      mediaUrl: mediaUrl || undefined,
      filename: str(body.filename) || undefined,
      extension: str(body.extension).replace(/^\./, "").toLowerCase() || undefined,
      // Fonnte doesn't document whether `sender` is the group id when `member` is set.
      groupId: isGroup ? (sender.endsWith("@g.us") ? sender : "group") : undefined,
      timestamp: timestamp || undefined,
    },
  };
}

/** Fonnte's send API wants a string `target`; we always pass full international digits with countryCode "0". */
export function fonnteTarget(to: string): string {
  return to.endsWith("@g.us") ? to : normalizePhone(to);
}
