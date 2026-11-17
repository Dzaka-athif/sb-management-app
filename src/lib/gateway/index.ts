import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { clearBotSession, getBotSession, setBotSession } from "../db/store";
import { env } from "../env";
import { createDemoGateway } from "./demo";
import { createFonnteGateway } from "./fonnte";
import type { Gateway, GatewayChoice } from "./types";

export type { Gateway, GatewayChoice, GatewayIncoming } from "./types";

/** The configured gateway: Fonnte when FONNTE_TOKEN is set, otherwise the demo outbox. */
export function gatewayFromEnv(): Gateway {
  return env.fonnteToken ? createFonnteGateway(env.fonnteToken) : createDemoGateway();
}

/**
 * Which transport the current request uses. v1 code paths never set it, so
 * `whatsapp/client.ts` keeps talking to Meta; the v2 webhook, cron runs with
 * `?via=gateway` and the v2 console wrap their work in `runWithGateway`, and
 * every send inside goes through the gateway instead.
 */
const current = new AsyncLocalStorage<Gateway>();

export function runWithGateway<T>(gateway: Gateway, fn: () => Promise<T>): Promise<T> {
  return current.run(gateway, fn);
}

export function activeGateway(): Gateway | undefined {
  return current.getStore();
}

// ---------- Numbered choices (stand-ins for buttons and lists) ----------

/** How long a "reply with a number" menu stays valid. */
const CHOICES_TTL_MINUTES = 6 * 60;
const choicesKey = (phone: string) => `${phone}#gw-choices`;

export async function rememberChoices(phone: string, choices: GatewayChoice[]): Promise<void> {
  if (!choices.length) return;
  try {
    await setBotSession(choicesKey(phone), choices, CHOICES_TTL_MINUTES);
  } catch (err) {
    console.error("gateway: could not remember choices", phone, err);
  }
}

/** The menu last offered to this number, if still valid. */
export async function pendingChoices(phone: string): Promise<GatewayChoice[] | null> {
  try {
    return await getBotSession<GatewayChoice[]>(choicesKey(phone));
  } catch {
    return null;
  }
}

export async function forgetChoices(phone: string): Promise<void> {
  await clearBotSession(choicesKey(phone)).catch(() => {});
}
