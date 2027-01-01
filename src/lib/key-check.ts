import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { BlobAccessError, BlobStoreNotFoundError, BlobStoreSuspendedError, list } from "@vercel/blob";
import { ASISTEN_MODEL, RECEIPT_MODEL } from "./ai/models";
import { serviceAccountEmail, sheetsApi } from "./asisten/pengajar-sheet";
import { env } from "./env";
import { providerGateway } from "./gateway";
import { PROVIDER_LABEL, PROVIDERS, type ProviderName } from "./gateway/provider";
import type { Pair } from "./i18n/shared";

/**
 * "Tes semua kunci" on the Pengaturan page: one small real request per service,
 * because a filled-in key can still be expired. Only reads, except the Claude
 * check, which asks for a few words (far below a cent): listing models also
 * works on an account without credit.
 */
export interface KeyResult {
  name: string;
  /** bad = the service refused it; unsure = the service didn't answer properly, so the key may be fine. */
  state: "ok" | "bad" | "unsure" | "off";
  note?: Pair;
}

const TIMEOUT_MS = 15_000;

const same = (text: string): Pair => [text, text];
const textOf = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** Never throws and never hangs the page on a dead service. */
async function guarded(name: string, check: () => Promise<Omit<KeyResult, "name">>): Promise<KeyResult> {
  let timer: NodeJS.Timeout | undefined;
  const silent = new Promise<Omit<KeyResult, "name">>((resolve) => {
    timer = setTimeout(() => resolve({ state: "unsure", note: ["Tidak menjawab, coba lagi nanti", "No answer, try again later"] }), TIMEOUT_MS + 5_000);
  });
  try {
    return { name, ...(await Promise.race([check(), silent])) };
  } catch (err) {
    return { name, state: "unsure", note: same(textOf(err)) };
  } finally {
    clearTimeout(timer);
  }
}

async function checkClaude(): Promise<Omit<KeyResult, "name">> {
  if (!env.anthropicApiKey) return { state: "off" };
  const client = new Anthropic({ apiKey: env.anthropicApiKey, maxRetries: 0, timeout: TIMEOUT_MS });
  try {
    await client.models.retrieve(ASISTEN_MODEL);
    await client.messages.create({ model: RECEIPT_MODEL, max_tokens: 16, messages: [{ role: "user", content: "Balas: ok" }] });
    return { state: "ok" };
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) {
      return { state: "bad", note: ["Kunci ditolak: salah, kedaluwarsa atau sudah dihapus", "Key refused: wrong, expired or deleted"] };
    }
    if (!(err instanceof Anthropic.APIError)) throw err;
    const note = same(err.apiMessage ?? err.message);
    // 429 and 5xx pass by themselves; the other 4xx (no credit, no access to the model) need fixing.
    const needsFixing = err.status !== undefined && err.status >= 400 && err.status < 500 && err.status !== 408 && err.status !== 429;
    return { state: needsFixing ? "bad" : "unsure", note };
  }
}

async function checkGoogle(): Promise<Omit<KeyResult, "name">> {
  if (!env.serviceAccountJson) return { state: "off" };
  if (!serviceAccountEmail()) return { state: "bad", note: ["GOOGLE_SERVICE_ACCOUNT_JSON bukan JSON yang benar", "GOOGLE_SERVICE_ACCOUNT_JSON isn't valid JSON"] };
  const ids = new Map<string, string>();
  for (const [label, id] of [["sewa", env.sheetId], ["piket", env.piketSheetId], ["asisten", env.asistenSheetId]]) {
    if (id && !ids.has(id)) ids.set(id, label);
  }
  if (!ids.size) return { state: "off" };
  const api = sheetsApi("read");
  const failed = (
    await Promise.all(
      [...ids].map(async ([spreadsheetId, label]) => {
        try {
          await api.spreadsheets.get({ spreadsheetId, fields: "spreadsheetId" });
          return null;
        } catch (err) {
          const e = err as { status?: number; code?: number | string; response?: { status?: number } };
          const status = Number(e.response?.status ?? e.status ?? e.code);
          return { label, text: textOf(err), refused: status >= 400 && status < 500 && status !== 408 && status !== 429 };
        }
      }),
    )
  ).filter((f) => f !== null);
  if (!failed.length) return { state: "ok", note: [`${ids.size} Sheet bisa dibuka`, `${ids.size} ${ids.size === 1 ? "Sheet" : "Sheets"} opened`] };
  return { state: failed.some((f) => f.refused) ? "bad" : "unsure", note: same(failed.map((f) => `Sheet ${f.label}: ${f.text}`).join("; ")) };
}

async function checkGateway(provider: ProviderName): Promise<Omit<KeyResult, "name">> {
  const gateway = providerGateway(provider);
  if (!gateway) return { state: "off" };
  const s = await gateway.status();
  const short = (text: string) => text.replace(`${PROVIDER_LABEL[provider]}: `, "");
  return { state: s.connected ? "ok" : s.reachable === false ? "unsure" : "bad", note: [short(s.detail), short(s.detailEn ?? s.detail)] };
}

async function checkMeta(): Promise<Omit<KeyResult, "name">> {
  if (!env.waEnabled) return { state: "off" };
  const res = await fetch(`https://graph.facebook.com/v23.0/${env.waPhoneNumberId}?fields=id`, {
    headers: { Authorization: `Bearer ${env.waAccessToken}` },
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: "no-store",
  });
  if (res.ok) return { state: "ok" };
  const data = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
  return { state: res.status < 500 && res.status !== 429 ? "bad" : "unsure", note: same(data.error?.message ?? `HTTP ${res.status}`) };
}

async function checkBlob(): Promise<Omit<KeyResult, "name">> {
  if (!env.blobToken) return { state: "off" };
  try {
    await list({ limit: 1, token: env.blobToken, abortSignal: AbortSignal.timeout(TIMEOUT_MS) });
    return { state: "ok" };
  } catch (err) {
    const refused = err instanceof BlobAccessError || err instanceof BlobStoreNotFoundError || err instanceof BlobStoreSuspendedError;
    return { state: refused ? "bad" : "unsure", note: same(textOf(err)) };
  }
}

export function checkKeys(): Promise<KeyResult[]> {
  return Promise.all([
    guarded("Claude", checkClaude),
    guarded("Google Sheet", checkGoogle),
    ...PROVIDERS.map((p) => guarded(`WhatsApp (${PROVIDER_LABEL[p]})`, () => checkGateway(p))),
    guarded("WhatsApp (Meta)", checkMeta),
    guarded("Vercel Blob", checkBlob),
  ]);
}
