import { after } from "next/server";
import { invalidateFromRoute } from "@/lib/db/cached";
import { addWaLog, waMessageSeen } from "@/lib/db/store";
import { env } from "@/lib/env";
import { describeIncoming, handleIncoming, type IncomingMessage } from "@/lib/whatsapp/handler";
import { verifySignature } from "@/lib/whatsapp/signature";

/** Screenshot → AI → Sheet work runs after the response; allow time for it. */
export const maxDuration = 60;

/** Meta webhook verification handshake. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const mode = url.searchParams.get("hub.mode");
  const token = url.searchParams.get("hub.verify_token");
  const challenge = url.searchParams.get("hub.challenge");
  if (mode === "subscribe" && env.waVerifyToken && token === env.waVerifyToken && challenge) {
    return new Response(challenge, { status: 200, headers: { "Content-Type": "text/plain" } });
  }
  return new Response("Forbidden", { status: 403 });
}

interface WebhookBody {
  object?: string;
  entry?: {
    changes?: {
      field?: string;
      value?: {
        messages?: IncomingMessage[];
        statuses?: unknown[];
      };
    }[];
  }[];
}

/** Incoming messages. Replies 200 immediately; processing continues in `after()`. */
export async function POST(request: Request) {
  const raw = await request.text();
  if (!verifySignature(raw, request.headers.get("x-hub-signature-256"))) {
    return new Response("Invalid signature", { status: 403 });
  }

  let body: WebhookBody;
  try {
    body = JSON.parse(raw) as WebhookBody;
  } catch {
    return new Response("Bad request", { status: 400 });
  }

  const messages: IncomingMessage[] = [];
  for (const entry of body.entry ?? []) {
    for (const change of entry.changes ?? []) {
      for (const m of change.value?.messages ?? []) if (m?.id && m?.from) messages.push(m);
    }
  }

  if (messages.length) {
    after(async () => {
      for (const msg of messages) {
        await processOne(msg);
      }
      invalidateFromRoute();
    });
  }

  return new Response("OK", { status: 200 });
}

async function processOne(msg: IncomingMessage) {
  try {
    // Meta retries deliveries; process each message id only once.
    if (await waMessageSeen(msg.id)) return;
    await addWaLog({
      wa_message_id: msg.id,
      arah: "masuk",
      no_wa: msg.from,
      jenis: msg.type,
      isi: describeIncoming(msg),
      status: "ok",
      catatan: "",
    });
  } catch (err) {
    console.error("WhatsApp: failed to check/log message", err);
  }

  try {
    await handleIncoming(msg);
  } catch (err) {
    console.error("WhatsApp: failed to process message", msg.id, err);
    try {
      await addWaLog({
        wa_message_id: `${msg.id}:error`,
        arah: "masuk",
        no_wa: msg.from,
        jenis: msg.type,
        isi: describeIncoming(msg),
        status: "error",
        catatan: err instanceof Error ? err.message : String(err),
      });
    } catch {
      // ignore logging failures
    }
  }
}
