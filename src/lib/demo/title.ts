import type { Metadata } from "next";
import { cookies } from "next/headers";
import { isLang, LANG_COOKIE, translator } from "../i18n/shared";

/**
 * A demo page's title in the visitor's language. Like `pageTitle` in
 * i18n/server.ts, which the demo can't use: that one also looks renters up in
 * the Sheet, and the demo loads no such code.
 */
export async function demoTitle(id: string, en: string): Promise<Metadata> {
  const chosen = (await cookies()).get(LANG_COOKIE)?.value;
  return { title: translator(isLang(chosen) ? chosen : "id")(id, en) };
}
