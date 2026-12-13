import { after } from "next/server";
import { invalidateFromRoute } from "@/lib/db/cached";
import { addWaLog, updateWaDelivery, waMessageSeen } from "@/lib/db/store";
import { env } from "@/lib/env";
import { alertFailedSend, describeIncoming, handleIncoming, type IncomingMessage } from "@/lib/whatsapp/handler";
import { verifySignature } from "@/lib/whatsapp/signature";
import { rememberBusinessAccountId } from "@/lib/whatsapp/templates";

/** Screenshot → AI → Sheet work, and the assistant's answers (up to 200 s), run after the response; allow time for it. */
export const maxDuration = 300;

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
    /** The WhatsApp Business Account id. */
    id?: string;
    changes?: {
      field?: string;
      value?: {
        messages?: IncomingMessage[];
        statuses?: StatusUpdate[];
      };
    }[];
  }[];
}

/** Meta's delivery update for a message the bot sent. */
interface StatusUpdate {
  id?: string;
  status?: string;
  /** The number the message was sent to. */
  recipient_id?: string;
  /** Unix seconds, as a string. */
  timestamp?: string;
  errors?: { code?: number; title?: string; message?: string; error_data?: { details?: string } }[];
}

/** Incoming messages and delivery updates. Replies 200 immediately; processing continues in `after()`. */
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
  const statuses: StatusUpdate[] = [];
  for (const entry of body.entry ?? []) {
    for (const change of entry.changes ?? []) {
      for (const m of change.value?.messages ?? []) if (m?.id && m?.from) messages.push(m);
      for (const s of change.value?.statuses ?? []) if (s?.id && s?.status) statuses.push(s);
    }
  }

  const wabaId = body.entry?.[0]?.id;
  if (wabaId) {
    after(() => rememberBusinessAccountId(wabaId).catch((err) => console.error("WhatsApp: could not keep account id", err)));
  }

  if (statuses.length) {
    after(async () => {
      let changed = false;
      for (const s of statuses) {
        changed = (await recordStatus(s)) || changed;
        if (s.status === "failed" && s.recipient_id) {
          await alertFailedSend(s.recipient_id, s.id!, errorText(s)).catch((err) =>
            console.error("WhatsApp: failed-send alert failed", s.id, err),
          );
        }
      }
      if (changed) invalidateFromRoute();
    });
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

/**
 * Store a delivery tick on the outgoing message's log row. The "sent" update
 * can beat the bot's own log write, so a missing row is retried once.
 */
function errorText(s: StatusUpdate): string {
  const e = s.errors?.[0];
  return e ? [e.code, e.title, e.error_data?.details].filter(Boolean).join(" ") : "";
}

async function recordStatus(s: StatusUpdate): Promise<boolean> {
  const seconds = Number(s.timestamp);
  const at = Number.isFinite(seconds) && seconds > 0 ? new Date(seconds * 1000).toISOString() : new Date().toISOString();
  const error = errorText(s) || undefined;
  try {
    if (await updateWaDelivery(s.id!, s.status!, at, error)) return true;
    await new Promise((r) => setTimeout(r, 4000));
    return await updateWaDelivery(s.id!, s.status!, at, error);
  } catch (err) {
    console.error("WhatsApp: failed to record status", s.id, s.status, err);
    return false;
  }
}
