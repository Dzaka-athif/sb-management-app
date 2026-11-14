import "server-only";
import { getBotSession, setBotSession } from "../db/store";
import { env } from "../env";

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
    .map((b) => `${b.text} → ${b.url ?? ""}`);
}

/**
 * The link button each template should carry. `path` is under PUBLIC_BASE_URL;
 * "{{1}}" is filled when sending (TemplateFallback.urlParam, the renter id).
 */
const TEMPLATE_LINKS: Record<string, { text: Record<string, string>; path: string; examplePath?: string }> = {
  pengingat_sewa: { text: { id: "Lihat status sewa", en: "View rent status" }, path: "/penyewa/{{1}}", examplePath: "/penyewa/P-MWCOGPP55ZI" },
  kuitansi_pembayaran: { text: { id: "Lihat status sewa", en: "View rent status" }, path: "/penyewa/{{1}}", examplePath: "/penyewa/P-MWCOGPP55ZI" },
  info_pembayaran: { text: { id: "Lihat status penyewa" }, path: "/penyewa/{{1}}", examplePath: "/penyewa/P-MWCOGPP55ZI" },
  notifikasi_admin: { text: { id: "Buka halaman admin" }, path: "/admin" },
  ringkasan_mingguan: { text: { id: "Lihat ringkasan" }, path: "/" },
};

/** Wording changes made together with the link edit (Meta allows one edit per day). */
const BODY_EDITS: Partial<Record<string, (text: string) => string>> = {
  // The bot's receipts already dropped the opening "Alhamdulillah, ".
  kuitansi_pembayaran: (t) => t.replace("Alhamdulillah, pembayaran sebesar", "Pembayaran sebesar").replace("Alhamdulillah, your payment", "Your payment"),
};

function linkButton(name: string, language: string) {
  const link = TEMPLATE_LINKS[name];
  const text = link?.text[language] ?? link?.text.id;
  if (!link || !text) return null;
  const base = env.publicBaseUrl;
  return {
    type: "BUTTONS",
    buttons: [
      {
        type: "URL",
        text,
        url: `${base}${link.path}`,
        ...(link.path.includes("{{1}}") ? { example: [`${base}${link.examplePath}`] } : {}),
      },
    ],
  };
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

/** A template this app defines in code (created with `createMissingTemplates`). */
interface TemplateDef {
  name: string;
  language: "id" | "en";
  category: "UTILITY";
  body: string;
  example: string[];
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
