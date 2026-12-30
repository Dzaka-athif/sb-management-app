import type { Lang } from "../format";

/**
 * The website in two languages (spec §7.4). Every text on a page is written
 * where it is used, in both: `t("Simpan", "Save")`. `t` comes from `getT()` in
 * server code (server.ts) and `useT()` in client components (components/Lang.tsx);
 * `<T id="…" en="…" />` works in either. WhatsApp messages are separate: they
 * follow the renter's own `bahasa` (messages.ts).
 */
export type Translate = (id: string, en: string) => string;

/** One text in both languages, for a constant used with `t(...pair)`. */
export type Pair = readonly [id: string, en: string];

const T: Record<Lang, Translate> = { id: (id) => id, en: (_, en) => en };

export function translator(lang: Lang): Translate {
  return T[lang];
}

/** What the switch in the header saves, on the visitor's own device. */
export const LANG_COOKIE = "sb_bahasa";
export const LANG_DAYS = 365;

/** Set by proxy.ts on a renter's own page: the code in the link, so the whole page can open in their language. */
export const RENTER_CODE_HEADER = "x-sb-renter-code";

export function isLang(value: unknown): value is Lang {
  return value === "id" || value === "en";
}
