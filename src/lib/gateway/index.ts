import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { clearBotSession, getBotSession, setBotSession } from "../db/store";
import { env } from "../env";
import { createDemoGateway } from "./demo";
import { createFonnteGateway } from "./fonnte";
import { createKirimiGateway } from "./kirimi";
import type { Gateway, GatewayChoice } from "./types";

export type { Gateway, GatewayChoice, GatewayIncoming } from "./types";

/** The configured live gateway (Kirimi first, then Fonnte), or null when none is set up. */
export function liveGatewayFromEnv(): Gateway | null {
  if (env.kirimiEnabled) {
    return createKirimiGateway({ userCode: env.kirimiUserCode, secret: env.kirimiSecret, deviceId: env.kirimiDeviceId });
  }
  if (env.fonnteToken) return createFonnteGateway(env.fonnteToken);
  return null;
}

/** The configured gateway, or the demo outbox when none is set up. */
export function gatewayFromEnv(): Gateway {
  return liveGatewayFromEnv() ?? createDemoGateway();
}

/**
 * Which transport the current request uses. The v2 console and cron runs with
 * `?via=gateway` send everything through the gateway (`runWithGateway`).
 * A message that arrived through the gateway is answered through it
 * (`onlyFor` = the sender), while messages it triggers for other people (an
 * admin, say) follow the normal routing below.
 */
interface GatewayScope {
  gateway: Gateway;
  /** Set → only messages to this number use `gateway`. */
  onlyFor?: string;
}

const current = new AsyncLocalStorage<GatewayScope>();

export function runWithGateway<T>(gateway: Gateway, fn: () => Promise<T>, opts: { onlyFor?: string } = {}): Promise<T> {
  return current.run({ gateway, onlyFor: opts.onlyFor }, fn);
}

/** The gateway forced for every message in this request (console, `?via=gateway` crons), if any. */
export function activeGateway(): Gateway | undefined {
  const scope = current.getStore();
  return scope && !scope.onlyFor ? scope.gateway : undefined;
}

/** True when `to` belongs to a country routed through the gateway (GATEWAY_ROUTE_PREFIXES, default 62). */
export function routedThroughGateway(to: string): boolean {
  const prefixes = env.gatewayRoutePrefixes;
  if (prefixes.includes("*")) return true;
  if (to.endsWith("@g.us")) return true; // Meta can't post into groups at all
  if (to.endsWith("@lid")) return true; // a hidden number only the gateway knows
  const digits = to.replace(/\D/g, "");
  return prefixes.some((p) => p && digits.startsWith(p));
}

let cachedLive: { key: string; gw: Gateway | null } | null = null;
function liveGatewayCached(): Gateway | null {
  const key = `${env.kirimiUserCode}|${env.kirimiDeviceId}|${env.fonnteToken}`;
  if (!cachedLive || cachedLive.key !== key) cachedLive = { key, gw: liveGatewayFromEnv() };
  return cachedLive.gw;
}

/**
 * The gateway a message to `to` should go through, or undefined for Meta:
 * 1. a gateway forced for this request;
 * 2. the sender of a gateway message, answered on the same line;
 * 3. numbers Meta can't reach (+62 by default) when a live gateway is configured.
 */
export function gatewayFor(to: string): Gateway | undefined {
  const scope = current.getStore();
  if (scope && !scope.onlyFor) return scope.gateway;
  if (scope?.onlyFor && sameRecipient(scope.onlyFor, to)) return scope.gateway;
  if (!routedThroughGateway(to)) return undefined;
  return liveGatewayCached() ?? undefined;
}

function sameRecipient(a: string, b: string): boolean {
  const norm = (s: string) => (s.includes("@") ? s : s.replace(/\D/g, ""));
  return norm(a) === norm(b);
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
