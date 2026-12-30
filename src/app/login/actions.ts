"use server";

import { redirect } from "next/navigation";
import { passwordMatches } from "@/lib/auth-token";
import { getT } from "@/lib/i18n/server";
import { adminPassword, endSession, sessionSecret, startSession } from "@/lib/auth";

export async function login(_prev: { message: string }, formData: FormData): Promise<{ message: string }> {
  const t = await getT();
  const password = String(formData.get("password") ?? "");
  const expected = adminPassword();
  if (!expected || !sessionSecret()) {
    return { message: t("Login belum dikonfigurasi (ADMIN_PASSWORD / SESSION_SECRET).", "Log in isn't set up yet (ADMIN_PASSWORD / SESSION_SECRET).") };
  }
  if (!passwordMatches(password, expected)) {
    await new Promise((r) => setTimeout(r, 600));
    return { message: t("Kata sandi salah.", "Wrong password.") };
  }
  await startSession();
  redirect(safeNext(String(formData.get("next") ?? "")));
}

/** Only same-site paths (no "//host" or "https://…"), defaulting to the landing page. */
function safeNext(next: string): string {
  return /^\/(?![\/\\])/.test(next) ? next : "/";
}

export async function logout() {
  await endSession();
  redirect("/");
}
