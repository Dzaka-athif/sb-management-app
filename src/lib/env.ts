import "server-only";
import { normalizePhone, parsePhoneList, type NamedPhone } from "./phone";

/** Environment access (spec §10). Values are read lazily so builds don't need secrets. */
export const env = {
  get sheetId() {
    return process.env.GOOGLE_SHEET_ID?.trim() || "";
  },
  get serviceAccountJson() {
    return process.env.GOOGLE_SERVICE_ACCOUNT_JSON || "";
  },
  /** Separate Google Sheet for the piket (Jumatan / bersih masjid) module. Same service account. */
  get piketSheetId() {
    return process.env.PIKET_SHEET_ID?.trim() || "";
  },
  /**
   * Google Sheet for the WhatsApp group assistant (spec §17): group settings,
   * notes, calendars and every group's full chat history. Same service account.
   * Falls back to the piket sheet when not set.
   */
  get asistenSheetId() {
    return process.env.ASISTEN_SHEET_ID?.trim() || this.piketSheetId;
  },
  /** True when the assistant has its own sheet (not the piket sheet). */
  get asistenOwnSheet() {
    return !!process.env.ASISTEN_SHEET_ID?.trim();
  },
  /** No sheet for the assistant → local JSON file store (`.data/asisten-demo.json`). */
  get asistenDemoMode() {
    return !this.asistenSheetId || !this.serviceAccountJson;
  },
  /** No piket sheet configured → local JSON file store (`.data/piket-demo.json`). */
  get piketDemoMode() {
    return !this.piketSheetId || !this.serviceAccountJson;
  },
  /** Demo mode: no Google Sheet configured → local JSON file store, WhatsApp messages logged only. */
  get demoMode() {
    return !this.sheetId || !this.serviceAccountJson;
  },
  get waAccessToken() {
    return process.env.WA_ACCESS_TOKEN || "";
  },
  get waPhoneNumberId() {
    return process.env.WA_PHONE_NUMBER_ID || "";
  },
  get waVerifyToken() {
    return process.env.WA_VERIFY_TOKEN || "";
  },
  get waAppSecret() {
    return process.env.WA_APP_SECRET || "";
  },
  get waEnabled() {
    return !!(this.waAccessToken && this.waPhoneNumberId);
  },
  /** v2 (spec §16): Fonnte device token. Empty → the gateway runs in demo mode (outbox only). */
  get fonnteToken() {
    return process.env.FONNTE_TOKEN?.trim() || "";
  },
  /** v2: Kirimi (kirimi.id) API credentials, from dash.kirimi.id → Pengaturan → API. All three set → Kirimi is the gateway. */
  get kirimiUserCode() {
    return process.env.KIRIMI_USER_CODE?.trim() || "";
  },
  get kirimiSecret() {
    return process.env.KIRIMI_SECRET?.trim() || "";
  },
  /** The linked number's device id, e.g. "D-M8GVH" (Akun WhatsApp → Salin ID). */
  get kirimiDeviceId() {
    return process.env.KIRIMI_DEVICE_ID?.trim() || "";
  },
  /** The device's webhook signing key ("Kunci tanda tangan" on its Webhook tab). Set → signatures are checked. */
  get kirimiWebhookKey() {
    return process.env.KIRIMI_WEBHOOK_KEY?.trim() || "";
  },
  get kirimiEnabled() {
    return !!(this.kirimiUserCode && this.kirimiSecret && this.kirimiDeviceId);
  },
  /**
   * Which numbers go through the gateway instead of Meta once a live gateway
   * (Kirimi / Fonnte) is configured. Default "*" = everyone (Kirimi is the
   * main bot number since 2026-11-26); country codes ("62") = only those
   * numbers; "-" = nobody (back to Meta). People who write to the gateway
   * number are always answered through it.
   */
  get gatewayRoutePrefixes(): string[] {
    const raw = process.env.GATEWAY_ROUTE_PREFIXES?.trim() || "*";
    if (raw === "-") return [];
    return raw.split(",").map((p) => p.replace(/[^\d*]/g, "")).filter(Boolean);
  },
  /** Secret in the gateway webhook URL (`/api/gateway/<name>?secret=…`); Fonnte signs nothing. */
  get gatewayWebhookSecret() {
    return process.env.GATEWAY_WEBHOOK_SECRET?.trim() || "";
  },
  /** WhatsApp group (…@g.us) the gateway posts piket announcements to once approved. Empty → off. */
  get piketGroupId() {
    return process.env.PIKET_GROUP_ID?.trim() || "";
  },
  /**
   * Approved WhatsApp templates used when the 24-hour window is closed (§3.2).
   * Defaults match the templates created in WhatsApp Manager; set a variable to
   * "-" to turn one off. Each exists in Indonesian ("id") and, for renters,
   * English ("en").
   */
  get waTemplates() {
    const pick = (v: string | undefined, d: string) => (v === "-" ? "" : v || d);
    return {
      reminder: pick(process.env.WA_TEMPLATE_PENGINGAT, "pengingat_sewa"),
      receipt: pick(process.env.WA_TEMPLATE_KUITANSI, "kuitansi_pembayaran"),
      adminPayment: pick(process.env.WA_TEMPLATE_ADMIN, "notifikasi_admin"),
      paymentInfo: pick(process.env.WA_TEMPLATE_INFO_BAYAR, "info_pembayaran"),
      adminDigest: pick(process.env.WA_TEMPLATE_RINGKASAN, "ringkasan_mingguan"),
      oldDebtReminder: pick(process.env.WA_TEMPLATE_TUNGGAKAN_LAMA, "pengingat_tunggakan_lama"),
    };
  },
  /** Who renters hand cash to (shown in the bot's help text). */
  get cashRecipient() {
    return process.env.CASH_RECIPIENT || "Bendahara SB";
  },
  /** ADMIN_PHONES with optional names, e.g. "Athif:61400000023". */
  get adminContacts(): NamedPhone[] {
    return parsePhoneList(process.env.ADMIN_PHONES || "");
  },
  get adminPhones(): string[] {
    return this.adminContacts.map((c) => c.phone);
  },
  /**
   * Numbers that only get a short "payment received" message once a payment is
   * confirmed. No approval buttons, no admin commands (those are ADMIN_PHONES).
   * Names allowed, e.g. "Pak Harun:61400000021,Om Darto:61400000022".
   */
  get paymentNotifyContacts(): NamedPhone[] {
    return parsePhoneList(process.env.PAYMENT_NOTIFY_PHONES || "");
  },
  get paymentNotifyPhones(): string[] {
    return this.paymentNotifyContacts.map((c) => c.phone);
  },
  /** Names for the configured staff numbers (admins win over notify-only). */
  get contactNames(): Map<string, string> {
    const m = new Map<string, string>();
    for (const c of [...this.paymentNotifyContacts, ...this.adminContacts]) if (c.name) m.set(c.phone, c.name);
    return m;
  },
  get adminPassword() {
    return process.env.ADMIN_PASSWORD || "";
  },
  /** Signs admin sessions and renters' private links. Dev-only value outside production; "" (nothing works) when production has none. */
  get sessionSecret() {
    return process.env.SESSION_SECRET || (process.env.NODE_ENV !== "production" ? "dev-only-session-secret" : "");
  },
  get anthropicApiKey() {
    return process.env.ANTHROPIC_API_KEY || "";
  },
  get blobToken() {
    return process.env.BLOB_READ_WRITE_TOKEN || "";
  },
  get cronSecret() {
    return process.env.CRON_SECRET || "";
  },
  get publicBaseUrl() {
    return (process.env.PUBLIC_BASE_URL || "http://localhost:3000").replace(/\/$/, "");
  },
};

export function isAdminPhone(phone: string): boolean {
  const n = normalizePhone(phone);
  return env.adminPhones.includes(n);
}
