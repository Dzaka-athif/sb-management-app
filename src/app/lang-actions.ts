"use server";

import { cookies } from "next/headers";
import { isLang, LANG_COOKIE, LANG_DAYS } from "@/lib/i18n/shared";

/** The language switch in the header. Open to anyone: it only sets a cookie on their own device. */
export async function setLangAction(form: FormData): Promise<void> {
  const lang = form.get("lang");
  if (!isLang(lang)) return;
  (await cookies()).set(LANG_COOKIE, lang, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: LANG_DAYS * 86_400,
  });
}
