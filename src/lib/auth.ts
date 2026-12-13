import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createToken, SESSION_COOKIE, SESSION_DAYS, verifyToken, VIEWER_COOKIE } from "./auth-token";
import { env } from "./env";
import { viewerByCode } from "./renter-link";

/** Secret used to sign sessions. */
export function sessionSecret(): string {
  return env.sessionSecret;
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

/** May see every renter's status: an admin, or a pengurus who opened their view-only link. Never enough to change anything. */
export async function canViewRenters(): Promise<boolean> {
  if (await isAdmin()) return true;
  return !!viewerByCode((await cookies()).get(VIEWER_COOKIE)?.value ?? "");
}

/** For the renter list only. Admin pages and every Server Action use `requireAdmin`. */
export async function requireViewer(): Promise<void> {
  if (!(await canViewRenters())) redirect("/login?next=/sb-management");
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
