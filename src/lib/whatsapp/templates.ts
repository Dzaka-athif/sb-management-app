import "server-only";
import { getBotSession, setBotSession } from "../db/store";
import { env } from "../env";
import type { Lang } from "../format";
import { TEMPLATE_LINKS, TEMPLATE_TEXT, type TemplateName } from "../messages";
import { PIKET_TEMPLATES, type PiketTemplateName } from "../piket/templates";

/** The bot's own copy of a template's body (rent templates and piket templates). */
function botBody(name: string, language: string): string | undefined {
  if (name in PIKET_TEMPLATES) return language === "id" ? PIKET_TEMPLATES[name as PiketTemplateName].body : undefined;
  return name in TEMPLATE_TEXT ? TEMPLATE_TEXT[name as TemplateName][language as Lang] : undefined;
}

/**
 * Managing message templates through Meta's API (instead of WhatsApp
 * Manager). Uses the same access token the bot sends with.
 */

const GRAPH = "https://graph.facebook.com/v23.0";

interface GraphError {
  error?: { message?: string; error_user_title?: string; error_user_msg?: string };
}

async function graph<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const res = await fetch(`${GRAPH}${path}`, {
    method: init?.method ?? "GET",
    headers: { Authorization: `Bearer ${env.waAccessToken}`, "Content-Type": "application/json" },
    body: init?.body === undefined ? undefined : JSON.stringify(init.body),
  });
  const data = (await res.json().catch(() => ({}))) as T & GraphError;
  if (!res.ok) {
    const e = data.error;
    throw new Error([e?.error_user_title, e?.error_user_msg ?? e?.message].filter(Boolean).join(": ") || `HTTP ${res.status}`);
  }
  return data;
}

/** Where the account id seen in Meta's webhooks is kept (SesiBot tab). */
const WABA_KEY = "meta#waba";
const TEN_YEARS_MINUTES = 10 * 365 * 24 * 60;
let rememberedWaba = "";

/**
 * Every Meta webhook carries the WhatsApp Business Account id as `entry.id`.
 * Keep it, since the token alone doesn't reveal it.
 */
export async function rememberBusinessAccountId(id: string): Promise<void> {
  if (!/^\d+$/.test(id) || id === rememberedWaba) return;
  const saved = await getBotSession<{ id: string }>(WABA_KEY);
  if (saved?.id !== id) await setBotSession(WABA_KEY, { id }, TEN_YEARS_MINUTES);
  rememberedWaba = id;
}

/**
 * The WhatsApp Business Account id: WA_BUSINESS_ACCOUNT_ID, else the one seen
 * in Meta's webhooks, else read from the token's grants or businesses.
 */
export async function businessAccountId(): Promise<string> {
  if (process.env.WA_BUSINESS_ACCOUNT_ID) return process.env.WA_BUSINESS_ACCOUNT_ID;
  const saved = await getBotSession<{ id: string }>(WABA_KEY);
  if (saved?.id) return saved.id;
  const tried: string[] = ["no webhook seen yet"];

  try {
    const d = await graph<{ data?: { app_id?: string; scopes?: string[]; granular_scopes?: { scope: string; target_ids?: string[] }[] } }>(
      `/debug_token?input_token=${encodeURIComponent(env.waAccessToken)}`,
    );
    let granular = d.data?.granular_scopes ?? [];
    // Meta only lists the granted accounts when asked with the app's own token (app id|app secret).
    if (!granular.some((g) => g.target_ids?.length) && d.data?.app_id && env.waAppSecret) {
      const res = await fetch(
        `${GRAPH}/debug_token?input_token=${encodeURIComponent(env.waAccessToken)}&access_token=${encodeURIComponent(`${d.data.app_id}|${env.waAppSecret}`)}`,
      );
      const asApp = (await res.json().catch(() => ({}))) as typeof d;
      granular = asApp.data?.granular_scopes ?? granular;
    }
    const id =
      granular.find((s) => s.scope === "whatsapp_business_management")?.target_ids?.[0] ??
      granular.find((s) => s.scope === "whatsapp_business_messaging")?.target_ids?.[0];
    if (id) return id;
    tried.push(`token scopes: ${(d.data?.scopes ?? []).join(", ") || "-"}; granular: ${granular.map((g) => g.scope).join(", ") || "-"}`);
  } catch (err) {
    tried.push(`debug_token: ${err instanceof Error ? err.message : String(err)}`);
  }

  try {
    const biz = await graph<{ data: { id: string }[] }>(`/me/businesses?fields=id`);
    for (const b of biz.data) {
      for (const edge of ["owned_whatsapp_business_accounts", "client_whatsapp_business_accounts"]) {
        const w = await graph<{ data: { id: string }[] }>(`/${b.id}/${edge}?fields=id`).catch(() => ({ data: [] }));
        if (w.data[0]) return w.data[0].id;
      }
    }
    tried.push(`businesses: ${biz.data.length}`);
  } catch (err) {
    tried.push(`businesses: ${err instanceof Error ? err.message : String(err)}`);
  }

  throw new Error(`WhatsApp Business Account id not found (${tried.join("; ")}); set WA_BUSINESS_ACCOUNT_ID`);
}

export interface TemplateInfo {
  name: string;
  language: string;
  status: string;
  category: string;
  rejected_reason?: string;
  id?: string;
  components?: TemplateComponent[];
}

interface TemplateComponent {
  type: string;
  text?: string;
  format?: string;
  example?: unknown;
  buttons?: { type: string; text: string; url?: string; example?: string[] }[];
}

/** The template's text as Meta has it (header, body and footer). */
export function templateText(t: TemplateInfo): string {
  return (t.components ?? [])
    .filter((c) => c.text && ["HEADER", "BODY", "FOOTER"].includes(c.type))
    .map((c) => c.text)
    .join("\n\n");
}

/** The template's link buttons as "text → url". */
export function templateButtons(t: TemplateInfo): string[] {
  return (t.components ?? [])
    .flatMap((c) => (c.type === "BUTTONS" ? (c.buttons ?? []) : []))
    .map((b) => (b.url ? `${b.text} → ${b.url}` : b.text));
}

/** Wording changes made together with the link edit (Meta allows one edit per day). */
const BODY_EDITS: Partial<Record<string, (text: string) => string>> = {
  // The bot's receipts already dropped the opening "Alhamdulillah, ".
  kuitansi_pembayaran: (t) => t.replace("Alhamdulillah, pembayaran sebesar", "Pembayaran sebesar").replace("Alhamdulillah, your payment", "Your payment"),
};

/** A made-up link code, for the example Meta asks for. */
const EXAMPLE_CODE = "3f9a1c7e5b2d8046af13c9e7";

function linkButton(name: string, language: string) {
  const link = name in TEMPLATE_LINKS ? TEMPLATE_LINKS[name as TemplateName] : null;
  const text = link?.text[language as Lang] ?? link?.text.id;
  if (!link || !text) return null;
  const base = env.publicBaseUrl;
  return {
    type: "BUTTONS",
    buttons: [
      {
        type: "URL",
        text,
        url: `${base}${link.path}`,
        ...(link.path.includes("{{1}}") ? { example: [`${base}${link.path.replace("{{1}}", EXAMPLE_CODE)}`] } : {}),
      },
    ],
  };
}

/** Example values Meta needs for {{n}} that a template didn't have before. */
const NEW_EXAMPLES: Record<string, Record<number, string>> = {
  info_pembayaran: { 4: "lunas s/d 15 Nov 2026" },
  notifikasi_admin: { 4: "lunas s/d 15 Nov 2026, tunggakan $80" },
};

/**
 * Submit the bot's text (TEMPLATE_TEXT) for every template whose body on Meta
 * differs, and the bot's link (TEMPLATE_LINKS) for every template whose link
 * button points elsewhere (e.g. the old /penyewa/{{1}}), in one edit per
 * template. Meta re-reviews each edit and allows about one edit per template
 * per day.
 */
export async function syncTemplateTexts(): Promise<{ name: string; language: string; result: string }[]> {
  const out: { name: string; language: string; result: string }[] = [];
  for (const t of await listTemplates()) {
    const textDiffers = textDiffersFromBot(t);
    const linkDiffers = linkDiffersFromBot(t);
    if (!textDiffers && !linkDiffers) continue;
    let components = t.components ?? [];
    if (textDiffers) {
      const ours = botBody(t.name, t.language)!;
      const count = Math.max(0, ...[...ours.matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1])));
      const body = components.find((c) => c.type === "BODY");
      const old = ((body?.example as { body_text?: string[][] } | undefined)?.body_text?.[0] ?? []).slice(0, count);
      const example = Array.from({ length: count }, (_, i) => old[i] ?? NEW_EXAMPLES[t.name]?.[i + 1] ?? "contoh");
      components = components.map((c) =>
        c.type === "BODY" ? { type: "BODY", text: ours, ...(count ? { example: { body_text: [example] } } : {}) } : c,
      );
    }
    if (linkDiffers) {
      const url = botLinkUrl(t.name)!;
      components = components.map((c) =>
        c.type === "BUTTONS"
          ? {
              ...c,
              buttons: (c.buttons ?? []).map((b) =>
                b.type === "URL"
                  ? { type: "URL", text: b.text, url, ...(url.includes("{{1}}") ? { example: [url.replace("{{1}}", EXAMPLE_CODE)] } : {}) }
                  : b,
              ),
            }
          : c,
      );
    }
    try {
      await graph(`/${t.id}`, { method: "POST", body: { components } });
      out.push({ name: t.name, language: t.language, result: "diubah, menunggu review Meta" });
    } catch (err) {
      out.push({ name: t.name, language: t.language, result: `gagal: ${err instanceof Error ? err.message : String(err)}` });
    }
  }
  shapeCache = null;
  return out;
}

/** True if the bot's copy of this template's text (TEMPLATE_TEXT) differs from Meta's. */
export function textDiffersFromBot(t: TemplateInfo): boolean {
  const ours = botBody(t.name, t.language);
  const theirs = (t.components ?? []).find((c) => c.type === "BODY")?.text;
  return ours !== undefined && theirs !== undefined && ours !== theirs;
}

/** The bot's link-button URL for a template (PUBLIC_BASE_URL + TEMPLATE_LINKS path), or null if it has none. */
function botLinkUrl(name: string): string | null {
  const link = name in TEMPLATE_LINKS ? TEMPLATE_LINKS[name as TemplateName] : null;
  return link ? `${env.publicBaseUrl}${link.path}` : null;
}

/** True if the template's link button on Meta opens a different URL than the bot's (TEMPLATE_LINKS). */
export function linkDiffersFromBot(t: TemplateInfo): boolean {
  const ours = botLinkUrl(t.name);
  const theirs = (t.components ?? []).flatMap((c) => (c.type === "BUTTONS" ? (c.buttons ?? []) : [])).find((b) => b.type === "URL")?.url;
  return ours !== null && theirs !== undefined && ours !== theirs;
}

/**
 * Add the link button (and BODY_EDITS) to every template on the account that
 * doesn't have one yet. Meta re-reviews an edited template.
 */
export async function addLinkButtons(): Promise<{ name: string; language: string; result: string }[]> {
  const out: { name: string; language: string; result: string }[] = [];
  for (const t of await listTemplates()) {
    const button = linkButton(t.name, t.language);
    if (!button) continue;
    if ((t.components ?? []).some((c) => c.type === "BUTTONS")) {
      out.push({ name: t.name, language: t.language, result: "sudah ada tombol" });
      continue;
    }
    const edit = BODY_EDITS[t.name];
    const components = (t.components ?? []).map((c) => (c.type === "BODY" && edit && c.text ? { ...c, text: edit(c.text) } : c));
    try {
      await graph(`/${t.id}`, { method: "POST", body: { components: [...components, button] } });
      out.push({ name: t.name, language: t.language, result: "diubah, menunggu review Meta" });
    } catch (err) {
      out.push({ name: t.name, language: t.language, result: `gagal: ${err instanceof Error ? err.message : String(err)}` });
    }
  }
  return out;
}

export async function listTemplates(): Promise<TemplateInfo[]> {
  const waba = await businessAccountId();
  const d = await graph<{ data: TemplateInfo[] }>(
    `/${waba}/message_templates?fields=name,language,status,category,rejected_reason,components&limit=200`,
  );
  return d.data;
}

let shapeCache: { at: number; list: TemplateInfo[] } | null = null;

/**
 * How Meta's approved version of a template is shaped: how many {{n}} values
 * its body takes and whether it has a URL button with a value. Cached for 5 minutes.
 */
export async function metaTemplateShape(
  name: string,
  language: string,
  fresh = false,
): Promise<{ params: number; urlButton: boolean } | null> {
  if (fresh || !shapeCache || Date.now() - shapeCache.at > 5 * 60_000) shapeCache = { at: Date.now(), list: await listTemplates() };
  const t = shapeCache.list.find((x) => x.name === name && x.language === language);
  if (!t) return null;
  const body = (t.components ?? []).find((c) => c.type === "BODY")?.text ?? "";
  const params = Math.max(0, ...[...body.matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1])));
  const urlButton = (t.components ?? []).some((c) => c.type === "BUTTONS" && (c.buttons ?? []).some((b) => b.type === "URL" && (b.url ?? "").includes("{{1}}")));
  return { params, urlButton };
}

/** A template this app defines in code (created with `createMissingTemplates`). */
interface TemplateDef {
  name: string;
  language: "id" | "en";
  category: "UTILITY";
  body: string;
  example: string[];
  /** Quick-reply button titles. */
  quickReplies?: string[];
}

/**
 * Templates defined here can be created from the app. The older ones
 * (pengingat_sewa, kuitansi_pembayaran, notifikasi_admin, info_pembayaran)
 * were made in WhatsApp Manager. Keep {{n}} in sync with the code that fills them.
 */
export const APP_TEMPLATES: TemplateDef[] = [
  {
    // Filled by adminDigestTemplateParams (src/lib/reminders-plan.ts).
    name: "ringkasan_mingguan",
    language: "id",
    category: "UTILITY",
    body: [
      "Assalamualaikum wr wb. Ringkasan mingguan sewa Rumah Sabilillah, {{1}}.",
      "",
      "Penyewa dengan tunggakan: {{2}}",
      "Total tunggakan: {{3}}",
      "Menunggu verifikasi: {{4}}",
      "",
      "Balas *status* untuk melihat rincian lengkap.",
    ].join("\n"),
    example: ["Senin, 16 Nov 2026", "Yoga (SB7) $80, 1 mgg; Ratna (SB3) $100, 1 mgg", "$180", "tidak ada"],
  },
  // Monthly old-debt reminder, filled by oldDebtReminderParams (src/lib/messages.ts).
  {
    name: "pengingat_tunggakan_lama",
    language: "id",
    category: "UTILITY",
    body: TEMPLATE_TEXT.pengingat_tunggakan_lama.id!,
    example: ["Mas Bima", "$1,660", "$1,660"],
  },
  {
    name: "pengingat_tunggakan_lama",
    language: "en",
    category: "UTILITY",
    body: TEMPLATE_TEXT.pengingat_tunggakan_lama.en!,
    example: ["Brother Omar", "$400", "$400"],
  },
  // Piket (Jumatan / bersih masjid), see src/lib/piket/templates.ts.
  ...Object.values(PIKET_TEMPLATES).map(
    (t): TemplateDef => ({ name: t.name, language: "id", category: "UTILITY", body: t.body, example: t.example, quickReplies: t.quickReplies }),
  ),
];

/** Submit every app-defined template that doesn't exist yet. Returns what happened per template. */
export async function createMissingTemplates(): Promise<{ name: string; language: string; result: string }[]> {
  const waba = await businessAccountId();
  const existing = await listTemplates();
  const out: { name: string; language: string; result: string }[] = [];
  for (const t of APP_TEMPLATES) {
    const found = existing.find((e) => e.name === t.name && e.language === t.language);
    if (found) {
      out.push({ name: t.name, language: t.language, result: `sudah ada (${found.status})` });
      continue;
    }
    try {
      const r = await graph<{ id: string; status: string; category: string }>(`/${waba}/message_templates`, {
        method: "POST",
        body: {
          name: t.name,
          language: t.language,
          category: t.category,
          components: [
            { type: "BODY", text: t.body, example: { body_text: [t.example] } },
            ...[linkButton(t.name, t.language)].filter((b) => b !== null),
            ...(t.quickReplies?.length ? [{ type: "BUTTONS", buttons: t.quickReplies.map((text) => ({ type: "QUICK_REPLY", text })) }] : []),
          ],
        },
      });
      out.push({ name: t.name, language: t.language, result: `dikirim (${r.status}, ${r.category})` });
    } catch (err) {
      out.push({ name: t.name, language: t.language, result: `gagal: ${err instanceof Error ? err.message : String(err)}` });
    }
  }
  return out;
}
