import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifyToken } from "./lib/auth-token";

/**
 * Optimistic redirect for admin pages. Real authorization happens again in
 * every admin page and Server Action via `requireAdmin()`.
 */
export async function proxy(request: NextRequest) {
  const secret =
    process.env.SESSION_SECRET || (process.env.NODE_ENV !== "production" ? "dev-only-session-secret" : "");
  const ok = await verifyToken(secret, request.cookies.get(SESSION_COOKIE)?.value);
  if (!ok) {
    const url = new URL("/login", request.url);
    url.searchParams.set("next", request.nextUrl.pathname);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/admin/:path*"],
};
