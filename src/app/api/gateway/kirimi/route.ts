import { after } from "next/server";
import { invalidateFromRoute } from "@/lib/db/cached";
import { env } from "@/lib/env";
import { activeProvider, providerGateway } from "@/lib/gateway";
import { processGatewayIncoming } from "@/lib/gateway/inbound";
import { updateWaDelivery, updateWaDeliveryForBroadcast } from "@/lib/db/store";
import { alertFailedSend } from "@/lib/whatsapp/handler";
import { parseKirimiWebhook, verifyKirimiSignature, type KirimiWebhookBody } from "@/lib/gateway/kirimi-parse";

/** Screenshot → AI → Sheet work, and the assistant's answers (up to 200 s), run after the response; allow time for it. */
export const maxDuration = 300;

/**
 * Kirimi webhook (spec §16). Add it on dash.kirimi.id → Akun WhatsApp → Detail
 * → Webhook → Tambah URL, with the "Pesan Masuk" (message) event:
 *   https://<site>/api/gateway/kirimi?secret=<GATEWAY_WEBHOOK_SECRET>
 * Kirimi also signs each delivery (X-Kirimi-Signature); with KIRIMI_WEBHOOK_KEY
 * set, unsigned or wrongly signed posts are refused too.
 */
function urlSecretOk(request: Request): boolean {
  const secret = env.gatewayWebhookSecret;
  // Without a secret only local demo data may be touched; with the real Sheet a forged post could record payments.
  if (!secret) return env.demoMode && !env.kirimiEnabled;
  return new URL(request.url).searchParams.get("secret") === secret;
}

export async function GET(request: Request) {
  if (!urlSecretOk(request)) return new Response("Forbidden", { status: 403 });
  return Response.json({ ok: true, gateway: env.kirimiEnabled ? "kirimi" : "not configured" });
}

export async function POST(request: Request) {
  if (!urlSecretOk(request)) return new Response("Forbidden", { status: 403 });

  const raw = await request.text();
  const signed = !!request.headers.get("x-kirimi-signature");
  // Kirimi's "Tambah URL" test arrives unsigned (only X-Kirimi-Event-Id), so a missing signature
  // falls back to the URL secret, which is checked above; a signature that's present must match.
  if (env.kirimiWebhookKey && !signed) {
    console.warn(`[gateway:kirimi] unsigned delivery (event-id ${request.headers.get("x-kirimi-event-id") ?? "-"}, ${raw.length} chars), accepted on the URL secret`);
  }
  if (env.kirimiWebhookKey && signed) {
    const ok = verifyKirimiSignature(
      raw,
      request.headers.get("x-kirimi-timestamp"),
      request.headers.get("x-kirimi-signature"),
      env.kirimiWebhookKey,
    );
    if (!ok) {
      // Shapes only, never the values: enough to see how Kirimi signs.
      const sig = request.headers.get("x-kirimi-signature");
      const kirimiHeaders = [...request.headers.keys()].filter((k) => k.startsWith("x-kirimi") || k.includes("signature"));
      console.warn(
        `[gateway:kirimi] bad signature: event=${request.headers.get("x-kirimi-event") ?? "-"} headers=${kirimiHeaders.join(",") || "none"} ` +
          `sig=${sig ? `${sig.length} chars, starts ${JSON.stringify(sig.slice(0, 7))}` : "missing"} ` +
          `ts=${request.headers.get("x-kirimi-timestamp") ?? "missing"} body=${raw.length} chars key=${env.kirimiWebhookKey.length} chars`,
      );
      return new Response("Bad signature", { status: 401 });
    }
  }

  let body: KirimiWebhookBody;
  try {
    body = JSON.parse(raw) as KirimiWebhookBody;
  } catch {
    // Kirimi's "test" when a URL is added may not be a message; answer 200 so the URL can be saved.
    return Response.json({ ok: true, ignored: "not json" });
  }

  const event = parseKirimiWebhook(body, request.headers.get("x-kirimi-event"));
  if (event.kind === "message" && event.message.groupId && /@\d/.test(event.message.text ?? "")) {
    // Kirimi doesn't document tags or replies in groups: the field names (never the values) show what it sends.
    console.info(`[gateway:kirimi] group message with a tag, payload fields: ${Object.keys(body).join(",")}`);
  }
  if (event.kind === "device") {
    // TODO(v2): alert the admin when the number disconnects or is logged out.
    console.warn(`[gateway:kirimi] ${event.event}${event.status ? ` ${event.status}` : ""}${event.detail ? ` (${event.detail})` : ""}`);
    return Response.json({ ok: true });
  }
  if (event.kind === "ignored") return Response.json({ ok: true, ignored: event.reason });
  if (event.kind === "status") {
    // Sent / delivered / read ticks on the outgoing log row, like Meta's status webhook.
    after(async () => {
      try {
        const s = event;
        let found = false;
        for (const id of [s.clientMsgId, s.msgId]) {
          if (!found && id) found = await updateWaDelivery(id, s.status, s.at, s.error);
        }
        if (!found && !s.clientMsgId) found = await updateWaDeliveryForBroadcast(s.to, s.status, s.at, s.error);
        if (found) invalidateFromRoute();
        if (s.status === "failed" && s.to) await alertFailedSend(s.to, s.clientMsgId ?? s.msgId ?? "", s.error ?? "gagal terkirim");
      } catch (err) {
        console.error("[gateway:kirimi] failed to record status", err);
      }
    });
    return Response.json({ ok: true });
  }

  const gateway = providerGateway("kirimi");
  if (!gateway) {
    console.error("[gateway:kirimi] message received but Kirimi isn't configured (KIRIMI_USER_CODE / KIRIMI_SECRET / KIRIMI_DEVICE_ID)");
    return Response.json({ ok: true, ignored: "kirimi not configured" });
  }
  // The admin switched to Fonnte (WhatsApp page): if the number is linked there too, Fonnte answers, not both.
  if ((await activeProvider()) !== "kirimi") {
    console.info("[gateway:kirimi] message ignored: the bot is switched to another provider");
    return Response.json({ ok: true, ignored: "not the active provider" });
  }

  after(async () => {
    await processGatewayIncoming(gateway, event.message);
    invalidateFromRoute();
  });
  return Response.json({ ok: true });
}
