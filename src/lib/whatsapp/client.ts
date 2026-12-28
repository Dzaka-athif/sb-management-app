import "server-only";
import crypto from "node:crypto";
import { env } from "../env";
import { addWaLog, lastIncomingAt } from "../db/store";
import { fillTemplate, TEMPLATE_LINKS, TEMPLATE_TEXT, templateLink, type TemplateName } from "../messages";
import { fillPiketTemplate, PIKET_TEMPLATES, type PiketTemplateName } from "../piket/templates";
import { activeGateway, gatewayFor, rememberChoices, type Gateway, type GatewayChoice } from "../gateway";
import { choicesFooter, renderPayload } from "../gateway/render";

const GRAPH = "https://graph.facebook.com/v23.0";

export interface SendResult {
  ok: boolean;
  id?: string;
  error?: string;
  /** Meta error code, e.g. 131047 = outside the 24-hour window. */
  code?: number;
}

/**
 * v2 (spec §16): messages for numbers Meta can't reach (+62), replies to
 * people who wrote to the gateway number, and everything inside a forced
 * `runWithGateway` go out through the third-party gateway as plain text;
 * buttons and lists become numbered options.
 */
async function postViaGateway(gw: Gateway, payload: Record<string, unknown>): Promise<SendResult> {
  const to = String(payload.to ?? "");
  // An image kept by `uploadMedia` (proof screenshots for the admin): send the file itself first.
  const imageId = imageIdOf(payload);
  const file = imageId?.startsWith("gwfile:") ? heldFiles.get(imageId) : undefined;
  if (file && gw.sendFile) {
    const caption = payload.type === "image" ? ((payload.image as { caption?: string } | undefined)?.caption ?? "") : "";
    const r = await gw.sendFile(to, file, caption || undefined);
    if (payload.type === "image" && r.ok) return { ok: r.ok, id: r.id };
    // E.g. Fonnte refuses files on its cheaper packages: the caption still goes out as text below.
    if (!r.ok) console.error(`[gateway] image to ${to} failed: ${r.error}`);
  }
  const rendered = renderPayload(payload);
  if (!rendered) return { ok: true };
  return gatewaySend(gw, to, rendered.text, rendered.choices);
}

function imageIdOf(payload: Record<string, unknown>): string | undefined {
  if (payload.type === "image") return (payload.image as { id?: string } | undefined)?.id;
  const header = (payload.interactive as { header?: { type?: string; image?: { id?: string } } } | undefined)?.header;
  return header?.type === "image" ? header.image?.id : undefined;
}

/**
 * Files `uploadMedia` holds for gateway sends ("gwfile:<uuid>"). They only live
 * for the request that uploads and sends them, so a short expiry is plenty.
 */
const heldFiles = new Map<string, { bytes: Uint8Array; mime: string; at: number }>();
const HELD_MS = 10 * 60 * 1000;

function holdFile(bytes: Uint8Array, mime: string): string {
  const now = Date.now();
  for (const [k, v] of heldFiles) if (now - v.at > HELD_MS) heldFiles.delete(k);
  const id = `gwfile:${crypto.randomUUID()}`;
  heldFiles.set(id, { bytes, mime, at: now });
  return id;
}

async function gatewaySend(gw: Gateway, to: string, text: string, choices: GatewayChoice[]): Promise<SendResult> {
  const r = await gw.sendText(to, text);
  if (r.ok && choices.length) await rememberChoices(to, choices);
  return { ok: r.ok, id: r.id, error: r.error };
}

async function post(payload: Record<string, unknown>): Promise<SendResult> {
  const gw = await gatewayFor(String(payload.to ?? ""));
  if (gw) return postViaGateway(gw, payload);
  if (!env.waEnabled) {
    console.log("[whatsapp:demo] would send", JSON.stringify(payload));
    return { ok: true, id: `demo-${Date.now()}` };
  }
  const res = await fetch(`${GRAPH}/${env.waPhoneNumberId}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${env.waAccessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", ...payload }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    messages?: { id: string }[];
    error?: { message?: string; code?: number };
  };
  if (!res.ok) return { ok: false, error: data.error?.message ?? `HTTP ${res.status}`, code: data.error?.code };
  return { ok: true, id: data.messages?.[0]?.id };
}

async function logOut(to: string, jenis: string, isi: string, r: SendResult) {
  try {
    const gw = r.error ? undefined : await gatewayFor(to);
    await addWaLog({
      wa_message_id: r.id ?? "",
      arah: "keluar",
      no_wa: to,
      jenis,
      isi,
      status: r.ok ? "ok" : "error",
      catatan: r.error ?? (gw ? `via ${gw.name}` : ""),
    });
  } catch (err) {
    console.error("failed to log outgoing WA message", err);
  }
}

/** Free-form text (works inside the 24-hour customer service window). `jenis` is its kind in the WA log. */
export async function sendText(to: string, body: string, jenis = "text"): Promise<SendResult> {
  const r = await post({ to, type: "text", text: { body, preview_url: false } });
  await logOut(to, jenis, body, r);
  return r;
}

/** An approved template to fall back to: name, language ("id" / "en") and its {{1}}, {{2}}… values. */
export interface TemplateFallback {
  name: string;
  lang: "id" | "en";
  params: string[];
  /** Value for the template's link button, e.g. the renter's link code in .../penyewa/{{1}}. */
  urlParam?: string;
  /** Payloads for the template's quick-reply buttons, in button order (come back as `button.payload`). */
  quickReplies?: string[];
}

/** Template parameters may not contain newlines, tabs or long runs of spaces. */
function templateParam(text: string): string {
  return text.replace(/[\n\t]+/g, " ").replace(/ {4,}/g, "   ").trim().slice(0, 1000) || "-";
}

/** What the recipient sees, for the WA log: the filled template text and its button. */
function templateLogText(t: TemplateFallback, withButton: boolean): string {
  if (t.name in PIKET_TEMPLATES) {
    const def = PIKET_TEMPLATES[t.name as PiketTemplateName];
    const text = fillPiketTemplate(def.name, t.params);
    return def.quickReplies.length ? `${text} [${def.quickReplies.join(" | ")}]` : text;
  }
  if (!(t.name in TEMPLATE_TEXT)) return t.params.join(" | ");
  const name = t.name as TemplateName;
  const text = fillTemplate(name, t.lang, t.params);
  const link = templateLink(name, t.lang, env.publicBaseUrl, t.urlParam);
  const hasButton = name in TEMPLATE_LINKS && (withButton || !TEMPLATE_LINKS[name].path.includes("{{1}}"));
  return link && hasButton ? `${text} [${link.text} → ${link.url}]` : text;
}

/**
 * v2: a gateway has no templates, so send the template's text itself, with
 * its link written out and its quick replies as numbered options.
 */
async function sendTemplateViaGateway(gw: Gateway, to: string, t: TemplateFallback): Promise<SendResult> {
  let text: string;
  let choices: GatewayChoice[] = [];
  if (t.name in PIKET_TEMPLATES) {
    const def = PIKET_TEMPLATES[t.name as PiketTemplateName];
    text = fillPiketTemplate(def.name, t.params);
    choices = (t.quickReplies ?? []).map((id, i) => ({ id, title: def.quickReplies[i] ?? id }));
  } else if (t.name in TEMPLATE_TEXT) {
    const name = t.name as TemplateName;
    text = fillTemplate(name, t.lang, t.params);
    const link = templateLink(name, t.lang, env.publicBaseUrl, t.urlParam);
    const usable = name in TEMPLATE_LINKS && (!!t.urlParam || !TEMPLATE_LINKS[name].path.includes("{{1}}"));
    if (link && usable) text += `\n\n${link.text}: ${link.url}`;
  } else {
    text = t.params.join("\n");
  }
  const full = [text, choicesFooter(choices, t.lang)].filter(Boolean).join("\n\n");
  const r = await gatewaySend(gw, to, full, choices);
  await logOut(to, `gateway:${t.name}`, full, r);
  return r;
}

/** Approved template message (works outside the 24-hour window). */
export async function sendTemplate(to: string, t: TemplateFallback): Promise<SendResult> {
  const gw = await gatewayFor(to);
  if (gw) return sendTemplateViaGateway(gw, to, t);
  const send =(params: string[], withButton: boolean) => {
    const components: Record<string, unknown>[] = [];
    if (params.length) {
      components.push({ type: "body", parameters: params.map((text) => ({ type: "text", text: templateParam(text) })) });
    }
    if (withButton && t.urlParam) {
      components.push({ type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: t.urlParam }] });
    }
    (t.quickReplies ?? []).forEach((payload, i) => {
      components.push({ type: "button", sub_type: "quick_reply", index: String(i), parameters: [{ type: "payload", payload: payload.slice(0, 256) }] });
    });
    return post({ to, type: "template", template: { name: t.name, language: { code: t.lang }, components } });
  };
  // Shape the send like Meta's approved version (it may lag behind the bot's text while an
  // edit is in review): as many {{n}} values as it takes, the link value only if it has one.
  const { metaTemplateShape } = await import("./templates");
  const fit = async (fresh: boolean) => {
    const shape = await metaTemplateShape(t.name, t.lang, fresh).catch(() => null);
    return shape
      ? { params: t.params.slice(0, shape.params), withButton: !!t.urlParam && shape.urlButton }
      : { params: t.params, withButton: !!t.urlParam };
  };
  let { params, withButton } = await fit(false);
  let r = await send(params, withButton);
  if (!r.ok) {
    // Meta may have just approved a newer version: look again and retry once. Only the final try is logged.
    const again = await fit(true);
    if (again.params.length !== params.length || again.withButton !== withButton) {
      ({ params, withButton } = again);
      r = await send(params, withButton);
    } else if (withButton) {
      withButton = false;
      r = await send(params, withButton);
    }
  }
  await logOut(to, `template:${t.name}`, templateLogText({ ...t, params }, withButton), r);
  return r;
}

/** A little under 24 hours, so a message sent near the end still lands inside the window. */
const WINDOW_MS = (24 * 60 - 15) * 60 * 1000;

/**
 * True if this number messaged the bot within the last 24 hours, so free-form
 * messages (text, buttons) will be delivered. If the log can't be read, assume
 * it's open, so the Meta error fallback below still applies.
 */
export async function insideWindow(to: string): Promise<boolean> {
  // A gateway has no 24-hour window: free-form messages always go through.
  if (await gatewayFor(to)) return true;
  try {
    const at = await lastIncomingAt(to);
    return !!at && Date.now() - Date.parse(at) < WINDOW_MS;
  } catch (err) {
    console.error("could not check the 24-hour window", to, err);
    return true;
  }
}

/** Meta's "re-engagement / outside the 24-hour window" errors. */
const OUTSIDE_WINDOW_CODES = new Set([131047, 131026]);

export function isOutsideWindow(r: SendResult): boolean {
  return !r.ok && r.code !== undefined && OUTSIDE_WINDOW_CODES.has(r.code);
}

/**
 * Business-initiated message: send the full text first (free inside the
 * 24-hour window); if Meta refuses it because the window is closed, send the
 * approved template instead (when one is given).
 */
export async function sendNotice(
  to: string,
  body: string,
  fallback?: TemplateFallback | null,
  /** Link button shown under the normal message, matching the template's. */
  link?: { text: string; url: string } | null,
): Promise<SendResult> {
  // Meta usually accepts a free-form text outside the window and only fails it
  // later (status webhook), so check the window ourselves first.
  if (fallback?.name && !(await insideWindow(to))) return sendTemplate(to, fallback);
  const r = link ? await sendLinkButton(to, body, link) : await sendText(to, body);
  if (r.ok || !fallback || !fallback.name || !isOutsideWindow(r)) return r;
  return sendTemplate(to, fallback);
}

// ---------- Media & interactive messages ----------

export interface ReplyButton {
  /** Up to 256 chars, e.g. "approve:B-123". */
  id: string;
  /** Up to 20 chars. */
  title: string;
}

/**
 * Message with up to 3 reply buttons, optionally with an image header
 * (a WhatsApp media id from `uploadMedia`). Body max 1024 chars.
 */
export async function sendButtons(
  to: string,
  body: string,
  buttons: ReplyButton[],
  imageMediaId?: string,
): Promise<SendResult> {
  const interactive: Record<string, unknown> = {
    type: "button",
    body: { text: body.slice(0, 1024) },
    action: {
      buttons: buttons.slice(0, 3).map((b) => ({ type: "reply", reply: { id: b.id.slice(0, 256), title: b.title.slice(0, 20) } })),
    },
  };
  if (imageMediaId) interactive.header = { type: "image", image: { id: imageMediaId } };
  const r = await post({ to, type: "interactive", interactive });
  await logOut(to, "buttons", `${body} [${buttons.map((b) => b.title).join(" | ")}]`, r);
  return r;
}

export interface ListRow {
  /** Up to 200 chars, comes back as `list_reply.id`. */
  id: string;
  /** Up to 24 chars. */
  title: string;
  /** Up to 72 chars. */
  description?: string;
}

/**
 * Interactive list (inside the 24-hour window only): a button that opens up
 * to 10 rows to pick from. Body max 1024 chars.
 */
export async function sendList(to: string, body: string, buttonText: string, rows: ListRow[], sectionTitle = "Pilihan"): Promise<SendResult> {
  const r = await post({
    to,
    type: "interactive",
    interactive: {
      type: "list",
      body: { text: body.slice(0, 1024) },
      action: {
        button: buttonText.slice(0, 20),
        sections: [
          {
            title: sectionTitle.slice(0, 24),
            rows: rows.slice(0, 10).map((x) => ({
              id: x.id.slice(0, 200),
              title: x.title.slice(0, 24),
              ...(x.description ? { description: x.description.slice(0, 72) } : {}),
            })),
          },
        ],
      },
    },
  });
  await logOut(to, "list", `${body} [${rows.map((x) => x.title).join(" | ")}]`, r);
  return r;
}

/**
 * Text with one link button under it (inside the 24-hour window only), like
 * a template's URL button. Body max 1024 chars; longer texts go as plain text
 * with the link at the end.
 */
export async function sendLinkButton(to: string, body: string, link: { text: string; url: string }): Promise<SendResult> {
  if (body.length > 1024) return sendText(to, `${body}\n\n${link.text}: ${link.url}`);
  const r = await post({
    to,
    type: "interactive",
    interactive: {
      type: "cta_url",
      body: { text: body },
      action: { name: "cta_url", parameters: { display_text: link.text.slice(0, 20), url: link.url } },
    },
  });
  await logOut(to, "link", `${body} [${link.text} → ${link.url}]`, r);
  return r;
}

/** Upload bytes to WhatsApp and return a media id usable for sending (keeps blobs private). */
export async function uploadMedia(bytes: Uint8Array, mime: string, forRecipients: string[] = []): Promise<string | null> {
  // Recipients on a gateway get the file sent directly (Kirimi uploads bytes); Fonnte can't, so they get the link instead.
  const gateways = forRecipients.length ? await Promise.all(forRecipients.map((to) => gatewayFor(to))) : [activeGateway()];
  if (gateways.some(Boolean)) {
    if (gateways.every((g) => g?.sendFile)) return holdFile(bytes, mime);
    if (gateways.every(Boolean)) {
      console.log(`[gateway] no file sending on this gateway (${bytes.byteLength} bytes, ${mime})`);
      return null;
    }
    // TODO(v2): mixed recipients (some Meta, some gateway); Meta gets the upload, the gateway side a note.
  }
  if (!env.waEnabled) {
    console.log(`[whatsapp:demo] would upload ${bytes.byteLength} bytes (${mime})`);
    return `demo-media-${Date.now()}`;
  }
  const form = new FormData();
  form.append("messaging_product", "whatsapp");
  form.append("type", mime);
  form.append("file", new Blob([new Uint8Array(bytes)], { type: mime }), `bukti.${mime.split("/")[1] ?? "jpg"}`);
  const res = await fetch(`${GRAPH}/${env.waPhoneNumberId}/media`, {
    method: "POST",
    headers: { Authorization: `Bearer ${env.waAccessToken}` },
    body: form,
  });
  const data = (await res.json().catch(() => ({}))) as { id?: string; error?: { message?: string } };
  if (!res.ok || !data.id) {
    console.error("WhatsApp media upload failed", data.error?.message ?? res.status);
    return null;
  }
  return data.id;
}

export async function sendImage(to: string, mediaId: string, caption?: string, jenis = "image"): Promise<SendResult> {
  const r = await post({ to, type: "image", image: { id: mediaId, ...(caption ? { caption: caption.slice(0, 1024) } : {}) } });
  await logOut(to, jenis, caption ?? "", r);
  return r;
}

/** Download an incoming media file (WhatsApp media URLs expire, so copy it right away). */
export async function downloadMedia(mediaId: string): Promise<{ bytes: Uint8Array; mime: string } | null> {
  // v2: gateway attachments arrive as a plain URL (see gateway/render.ts).
  if (mediaId.startsWith("gw:")) {
    try {
      const file = await fetch(mediaId.slice(3));
      if (!file.ok) return null;
      const bytes = new Uint8Array(await file.arrayBuffer());
      return { bytes, mime: (file.headers.get("content-type") ?? "image/jpeg").split(";")[0].trim() };
    } catch (err) {
      console.error("gateway media download failed", err);
      return null;
    }
  }
  if (!env.waEnabled) {
    console.log(`[whatsapp:demo] cannot download media ${mediaId} without WA credentials`);
    return null;
  }
  const meta = await fetch(`${GRAPH}/${mediaId}`, { headers: { Authorization: `Bearer ${env.waAccessToken}` } });
  const info = (await meta.json().catch(() => ({}))) as { url?: string; mime_type?: string };
  if (!meta.ok || !info.url) return null;
  const file = await fetch(info.url, { headers: { Authorization: `Bearer ${env.waAccessToken}` } });
  if (!file.ok) return null;
  const bytes = new Uint8Array(await file.arrayBuffer());
  return { bytes, mime: (info.mime_type ?? file.headers.get("content-type") ?? "image/jpeg").split(";")[0].trim() };
}

/** Mark an incoming message as read (blue ticks). Best effort. */
export async function markRead(messageId: string): Promise<void> {
  // Gateway messages carry their own ids ("kirimi:…", "fonnte:…"); Meta only knows wamid ids.
  if (!env.waEnabled || !messageId || activeGateway() || !messageId.startsWith("wamid.")) return;
  try {
    await post({ status: "read", message_id: messageId });
  } catch {
    // ignore
  }
}
