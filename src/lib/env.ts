import "server-only";
import { normalizePhone } from "./phone";

/** Environment access (spec §10). Values are read lazily so builds don't need secrets. */
export const env = {
  get sheetId() {
    return process.env.GOOGLE_SHEET_ID?.trim() || "";
  },
  get serviceAccountJson() {
    return process.env.GOOGLE_SERVICE_ACCOUNT_JSON || "";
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
  /** Optional approved template names for messages sent outside the 24-hour window. */
  get waTemplates() {
    return {
      reminder: process.env.WA_TEMPLATE_PENGINGAT || "",
      notice: process.env.WA_TEMPLATE_PEMBERITAHUAN || "",
      language: process.env.WA_TEMPLATE_LANG || "id",
    };
  },
  get adminPhones(): string[] {
    return (process.env.ADMIN_PHONES || "")
      .split(",")
      .map((p) => normalizePhone(p))
      .filter(Boolean);
  },
  get adminPassword() {
    return process.env.ADMIN_PASSWORD || "";
  },
  get sessionSecret() {
    return process.env.SESSION_SECRET || "";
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
