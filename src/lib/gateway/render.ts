import type { IncomingMessage } from "../whatsapp/handler";
import type { GatewayChoice, GatewayIncoming } from "./types";

/**
 * Gateways send plain text only. These pure helpers turn the Cloud API
 * payloads the bot already builds (buttons, lists, link buttons) into text, and
 * turn a numbered reply back into the button press the bot expects, so
 * `handleIncoming` works unchanged on either transport.
 */

export interface RenderedText {
  text: string;
  /** Numbered options offered, to remember until the next reply. */
  choices: GatewayChoice[];
}

/** Lines appended under a message that offered buttons or a list. */
export function choicesFooter(choices: GatewayChoice[], lang?: "id" | "en"): string {
  if (!choices.length) return "";
  // Without a known language (raw Cloud API payloads), say it both ways.
  const head = lang === "en" ? "Reply with a number:" : lang === "id" ? "Balas dengan angka:" : "Balas dengan angka / Reply with a number:";
  return [head, ...choices.map((c, i) => `${i + 1}. ${c.title}`)].join("\n");
}

interface InteractivePayload {
  type?: string;
  body?: { text?: string };
  action?: {
    buttons?: { reply?: { id?: string; title?: string } }[];
    sections?: { rows?: { id?: string; title?: string; description?: string }[] }[];
    parameters?: { display_text?: string; url?: string };
  };
}

/**
 * The text a gateway should send for one Cloud API message payload (the
 * object `client.ts` would POST to Meta, minus `messaging_product`).
 * Returns null for payloads with nothing to show (e.g. read receipts).
 */
export function renderPayload(payload: Record<string, unknown>): RenderedText | null {
  const type = payload.type as string | undefined;
  if (type === "text") {
    const text = (payload.text as { body?: string } | undefined)?.body ?? "";
    return text ? { text, choices: [] } : null;
  }
  if (type === "image") {
    const caption = (payload.image as { caption?: string } | undefined)?.caption ?? "";
    return { text: caption ? `[gambar] ${caption}` : "[gambar]", choices: [] };
  }
  if (type === "interactive") {
    const it = (payload.interactive ?? {}) as InteractivePayload;
    const body = it.body?.text ?? "";
    if (it.type === "button") {
      const choices = (it.action?.buttons ?? [])
        .map((b) => ({ id: b.reply?.id ?? "", title: b.reply?.title ?? "" }))
        .filter((c) => c.id && c.title);
      return { text: [body, choicesFooter(choices)].filter(Boolean).join("\n\n"), choices };
    }
    if (it.type === "list") {
      const rows = (it.action?.sections ?? []).flatMap((s) => s.rows ?? []);
      const choices = rows
        .map((r) => ({ id: r.id ?? "", title: r.description ? `${r.title} (${r.description})` : (r.title ?? "") }))
        .filter((c) => c.id && c.title);
      return { text: [body, choicesFooter(choices)].filter(Boolean).join("\n\n"), choices };
    }
    if (it.type === "cta_url") {
      const p = it.action?.parameters;
      return { text: p?.url ? `${body}\n\n${p.display_text ?? "Buka"}: ${p.url}` : body, choices: [] };
    }
    return body ? { text: body, choices: [] } : null;
  }
  return null;
}

/**
 * Convert a gateway message into the Cloud API shape `handleIncoming` reads.
 * A bare number that matches a remembered choice becomes that button press.
 * Media gets the id `gw:<url>`, which `downloadMedia` fetches directly.
 */
export function toIncomingMessage(m: GatewayIncoming, pending: GatewayChoice[] | null): { msg: IncomingMessage; usedChoice: boolean } {
  const base = { id: m.id, from: m.from, timestamp: m.timestamp };
  const text = (m.text ?? "").trim();

  const pick = /^\d{1,2}$/.test(text) && pending?.length ? pending[Number(text) - 1] : undefined;
  if (pick) {
    return { msg: { ...base, type: "interactive", interactive: { type: "button_reply", button_reply: { id: pick.id, title: pick.title } } }, usedChoice: true };
  }

  if (m.mediaUrl) {
    const ext = m.extension ?? m.filename?.split(".").pop()?.toLowerCase() ?? "";
    const mime = mimeFor(ext);
    const caption = text || undefined;
    if (mime.startsWith("image/")) return { msg: { ...base, type: "image", image: { id: `gw:${m.mediaUrl}`, mime_type: mime, caption } }, usedChoice: false };
    return { msg: { ...base, type: "document", document: { id: `gw:${m.mediaUrl}`, mime_type: mime, caption, filename: m.filename } }, usedChoice: false };
  }

  return { msg: { ...base, type: "text", text: { body: text } }, usedChoice: false };
}

export function mimeFor(ext: string): string {
  switch (ext.toLowerCase()) {
    case "jpg":
    case "jpeg":
      return "image/jpeg";
    case "png":
      return "image/png";
    case "webp":
      return "image/webp";
    case "pdf":
      return "application/pdf";
    default:
      return "application/octet-stream";
  }
}
