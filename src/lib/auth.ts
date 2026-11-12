import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createToken, SESSION_COOKIE, SESSION_DAYS, verifyToken } from "./auth-token";
import { env } from "./env";

/** Secret used to sign sessions. Falls back to a dev-only value in demo mode. */
export function sessionSecret(): string {
  if (env.sessionSecret) return env.sessionSecret;
  if (process.env.NODE_ENV !== "production") return "dev-only-session-secret";
  return "";
}

/** Admin password; in local demo mode without ADMIN_PASSWORD it is "admin". */
export function adminPassword(): string {
  if (env.adminPassword) return env.adminPassword;
  if (env.demoMode && process.env.NODE_ENV !== "production") return "admin";
  return "";
}

export async function isAdmin(): Promise<boolean> {
  // The token check reads the clock (Date.now), so it must run at request time,
  // never in a prerendered shell (Next.js "blocking-prerender-current-time").
  await connection();
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return verifyToken(sessionSecret(), token);
}

/** Call at the top of every admin page component and Server Action. */
export async function requireAdmin(): Promise<void> {
  if (!(await isAdmin())) redirect("/login");
}

export async function startSession() {
  const token = await createToken(sessionSecret());
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_DAYS * 86_400,
  });
}

export async function endSession() {
  (await cookies()).delete(SESSION_COOKIE);
}
