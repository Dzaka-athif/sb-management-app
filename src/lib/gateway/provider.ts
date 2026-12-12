/**
 * Which live gateway the bot uses (spec §16, "Ganti penyedia"). Kirimi and
 * Fonnte can both be configured; the admin picks one on the WhatsApp page and
 * the choice is kept in the Sheet's session tab. Pure helpers, for tests.
 */

export type ProviderName = "kirimi" | "fonnte";

export const PROVIDERS: readonly ProviderName[] = ["kirimi", "fonnte"];

export const PROVIDER_LABEL: Record<ProviderName, string> = { kirimi: "Kirimi", fonnte: "Fonnte" };

/** Key of the saved choice in the session tab (it never expires in practice). */
export const PROVIDER_CHOICE_KEY = "gateway#penyedia";
/** Ten years: the session tab needs an expiry. */
export const PROVIDER_CHOICE_TTL_MINUTES = 10 * 365 * 24 * 60;

export interface ProviderChoice {
  provider: ProviderName;
  /** ISO time of the switch. */
  at: string;
}

export function isProviderName(v: unknown): v is ProviderName {
  return v === "kirimi" || v === "fonnte";
}

/**
 * The provider to use: the saved choice when it's configured, otherwise the
 * first configured one (Kirimi before Fonnte), or null when neither is set up.
 */
export function resolveProvider(choice: ProviderName | null | undefined, configured: readonly ProviderName[]): ProviderName | null {
  if (choice && configured.includes(choice)) return choice;
  return PROVIDERS.find((p) => configured.includes(p)) ?? null;
}
