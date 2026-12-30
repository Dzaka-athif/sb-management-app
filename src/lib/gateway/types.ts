/**
 * Third-party WhatsApp gateway (v2, spec §16). A gateway sends plain WhatsApp
 * messages from a normal number (scanned with a QR code), so there are no Meta
 * templates, no 24-hour window and no country limits, but also no interactive
 * buttons or lists: those are turned into numbered text (see `render.ts`).
 */

export type GatewayName = "kirimi" | "fonnte" | "demo";

export interface GatewaySendResult {
  ok: boolean;
  id?: string;
  error?: string;
}

export interface GatewayStatus {
  connected: boolean;
  /** e.g. "Fonnte: 61412345678, paket Reguler, kuota 78" or "Mode demo". */
  detail: string;
  /** The same in English, for the website. */
  detailEn?: string;
  /** False when the provider's own server didn't answer properly (an outage, not a logged-out number). */
  reachable?: boolean;
  /** The linked number, international digits, when the provider says. */
  number?: string;
}

export interface GatewayGroup {
  id: string;
  name: string;
}

export interface Gateway {
  name: GatewayName;
  /** False in demo mode: messages are only logged (and kept in the demo outbox). */
  live: boolean;
  /** `to` is a phone number in international digits ("6281234567890") or a group id ("…@g.us"). */
  sendText(to: string, body: string): Promise<GatewaySendResult>;
  /** Send a file by public URL (Fonnte: paid packages only). */
  sendMedia(to: string, url: string, caption?: string): Promise<GatewaySendResult>;
  /** Send a file from bytes (no public URL needed). Optional: gateways without it get a text note instead. */
  sendFile?(to: string, file: { bytes: Uint8Array; mime: string; filename?: string }, caption?: string): Promise<GatewaySendResult>;
  /** Send one text to many numbers, paced by the gateway itself (Kirimi: 30–60 s apart). Optional. */
  broadcast?(numbers: string[], message: string, label: string): Promise<GatewaySendResult>;
  status(): Promise<GatewayStatus>;
  listGroups(): Promise<GatewayGroup[]>;
  /** Fonnte only: have it reload the number's groups. Sparingly (ban risk), see `register-group.ts`. */
  refreshGroups?(): Promise<{ ok: boolean; error?: string }>;
}

/** One incoming message, normalised from the gateway's webhook. */
export interface GatewayIncoming {
  /** Stable id for deduplication (gateways retry deliveries). */
  id: string;
  /** Sender's number, international digits. For a group message, the member who wrote it. */
  from: string;
  name?: string;
  text?: string;
  /** Attachment URL (Fonnte: paid packages only). */
  mediaUrl?: string;
  filename?: string;
  extension?: string;
  /** Set when the message was written in a group. */
  groupId?: string;
  /** The group's name, when the gateway sends it. */
  groupName?: string;
  /** Ids tagged in the message, when the gateway lists them (the text also carries "@<id>"). */
  mentions?: string[];
  /** Sender of the message this one replies to, when the gateway says. */
  quotedFrom?: string;
  timestamp?: string;
}

/** A numbered option the bot offered in place of a button or list row. */
export interface GatewayChoice {
  /** What the button/list row would have sent back (e.g. "approve:B-123"). */
  id: string;
  title: string;
}
