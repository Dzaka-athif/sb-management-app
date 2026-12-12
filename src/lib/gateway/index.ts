import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { clearBotSession, getBotSession, setBotSession } from "../db/store";
import { env } from "../env";
import { createDemoGateway } from "./demo";
import { createFonnteGateway } from "./fonnte";
import { createKirimiGateway } from "./kirimi";
import { isProviderName, PROVIDER_CHOICE_KEY, PROVIDER_CHOICE_TTL_MINUTES, PROVIDERS, resolveProvider, type ProviderChoice, type ProviderName } from "./provider";
import type { Gateway, GatewayChoice } from "./types";

export type { Gateway, GatewayChoice, GatewayIncoming } from "./types";
export type { ProviderName } from "./provider";

// ---------- Providers (Kirimi / Fonnte) and the admin's choice between them ----------

/** Providers with credentials in the environment, in preference order. */
export function configuredProviders(): ProviderName[] {
  return PROVIDERS.filter((p) => (p === "kirimi" ? env.kirimiEnabled : !!env.fonnteToken));
}

/** True when at least one live gateway is configured (no Sheet read). */
export function anyGatewayConfigured(): boolean {
  return configuredProviders().length > 0;
}

/** A gateway for this provider, or null when its credentials aren't set. */
export function providerGateway(p: ProviderName): Gateway | null {
  if (p === "kirimi") {
    return env.kirimiEnabled ? createKirimiGateway({ userCode: env.kirimiUserCode, secret: env.kirimiSecret, deviceId: env.kirimiDeviceId }) : null;
  }
  return env.fonnteToken ? createFonnteGateway(env.fonnteToken) : null;
}

/**
 * The saved choice is read from the Sheet, so each server instance keeps it a
 * little while; a switch reaches every instance within CHOICE_CACHE_MS.
 */
const CHOICE_CACHE_MS = 20_000;
let cachedChoice: { value: ProviderChoice | null; at: number } | null = null;

/** The provider the admin picked on the WhatsApp page, if any. */
export async function readProviderChoice(): Promise<ProviderChoice | null> {
  if (cachedChoice && Date.now() - cachedChoice.at < CHOICE_CACHE_MS) return cachedChoice.value;
  try {
    const raw = await getBotSession<ProviderChoice>(PROVIDER_CHOICE_KEY);
    const value = raw && isProviderName(raw.provider) ? raw : null;
    cachedChoice = { value, at: Date.now() };
    return value;
  } catch (err) {
    // A Sheet hiccup must not stop sending: keep the last known choice, or fall back to the default order.
    console.error("gateway: could not read the provider choice", err);
    return cachedChoice?.value ?? null;
  }
}

export async function saveProviderChoice(provider: ProviderName): Promise<void> {
  const value: ProviderChoice = { provider, at: new Date().toISOString() };
  await setBotSession(PROVIDER_CHOICE_KEY, value, PROVIDER_CHOICE_TTL_MINUTES);
  cachedChoice = { value, at: Date.now() };
}

/** The provider in use: the admin's choice when it's configured, else Kirimi, else Fonnte. */
export async function activeProvider(): Promise<ProviderName | null> {
  return resolveProvider((await readProviderChoice())?.provider, configuredProviders());
}

/** The live gateway in use, or null when none is set up. */
export async function liveGateway(): Promise<Gateway | null> {
  const p = await activeProvider();
  return p ? providerGateway(p) : null;
}

/** The live gateway in use, or the demo outbox when none is set up. */
export async function currentGateway(): Promise<Gateway> {
  return (await liveGateway()) ?? createDemoGateway();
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

const gatewayCache = new Map<string, Gateway | null>();
function providerGatewayCached(p: ProviderName): Gateway | null {
  const key = `${p}|${env.kirimiUserCode}|${env.kirimiDeviceId}|${env.fonnteToken}`;
  if (!gatewayCache.has(key)) gatewayCache.set(key, providerGateway(p));
  return gatewayCache.get(key) ?? null;
}

/**
 * The gateway a message to `to` should go through, or undefined for Meta:
 * 1. a gateway forced for this request;
 * 2. the sender of a gateway message, answered on the same line;
 * 3. numbers Meta can't reach (+62 by default) when a live gateway is configured
 *    (the provider the admin picked, see `activeProvider`).
 */
export async function gatewayFor(to: string): Promise<Gateway | undefined> {
  const scope = current.getStore();
  if (scope && !scope.onlyFor) return scope.gateway;
  if (scope?.onlyFor && sameRecipient(scope.onlyFor, to)) return scope.gateway;
  if (!routedThroughGateway(to)) return undefined;
  const p = await activeProvider();
  return (p && providerGatewayCached(p)) || undefined;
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
