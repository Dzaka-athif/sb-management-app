import { after } from "next/server";
import { invalidateFromRoute } from "@/lib/db/cached";
import { env } from "@/lib/env";
import { activeProvider, providerGateway } from "@/lib/gateway";
import { createDemoGateway } from "@/lib/gateway/demo";
import { parseFonnteWebhook, type FonnteWebhookBody } from "@/lib/gateway/fonnte-parse";
import { processGatewayIncoming } from "@/lib/gateway/inbound";

/** Screenshot → AI → Sheet work, and the assistant's answers (up to 200 s), run after the response; allow time for it. */
export const maxDuration = 300;

/**
 * Fonnte webhook (spec §16), the backup provider. Set it in Fonnte → device →
 * edit (webhook, and "connect" webhook for device status):
 *   https://<site>/api/gateway/fonnte?secret=<GATEWAY_WEBHOOK_SECRET>
 * Fonnte signs nothing, so the secret in the URL is the only check. Messages
 * are only answered while Fonnte is the active provider (WhatsApp page), so a
 * number linked to both Kirimi and Fonnte never gets two replies.
 */
function authorized(request: Request): boolean {
  const secret = env.gatewayWebhookSecret;
  // Without a secret only local demo data may be touched; with the real Sheet a forged post could record payments.
  if (!secret) return env.demoMode && !env.fonnteToken;
  return new URL(request.url).searchParams.get("secret") === secret;
}

export async function GET(request: Request) {
  if (!authorized(request)) return new Response("Forbidden", { status: 403 });
  return Response.json({ ok: true, gateway: env.fonnteToken ? "fonnte" : "demo" });
}

export async function POST(request: Request) {
  if (!authorized(request)) return new Response("Forbidden", { status: 403 });

  const raw = await request.text();
  let body: FonnteWebhookBody;
  try {
    body = JSON.parse(raw) as FonnteWebhookBody;
  } catch {
    // Not documented, but accept form posts too.
    body = Object.fromEntries(new URLSearchParams(raw)) as FonnteWebhookBody;
  }

  const event = parseFonnteWebhook(body);
  if (event.kind === "message" && event.message.groupId) {
    // Fonnte doesn't document group payloads: the field names (never the values) show what it sends.
    console.info(`[gateway:fonnte] group message, payload fields: ${Object.keys(body).join(",")}, sender is ${String(body.sender ?? "").endsWith("@g.us") ? "a group id" : "a number"}`);
  }
  if (event.kind === "device") {
    // TODO(v2): alert the admin (and show it in the console) when the number disconnects.
    console.warn(`[gateway:fonnte] device ${event.device} ${event.status}${event.reason ? ` (${event.reason})` : ""}`);
    return Response.json({ ok: true });
  }
  if (event.kind === "ignored") return Response.json({ ok: true, ignored: event.reason });

  const fonnte = providerGateway("fonnte");
  if (fonnte && (await activeProvider()) !== "fonnte") {
    console.info("[gateway:fonnte] message ignored: the bot is switched to another provider");
    return Response.json({ ok: true, ignored: "not the active provider" });
  }
  // Without FONNTE_TOKEN only demo data can get here (see `authorized`): replies go to the demo outbox.
  const gateway = fonnte ?? createDemoGateway();
  after(async () => {
    await processGatewayIncoming(gateway, event.message);
    invalidateFromRoute();
  });
  return Response.json({ ok: true });
}
