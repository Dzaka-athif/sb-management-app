import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifyToken, VIEWER_COOKIE } from "./lib/auth-token";
import { RENTER_CODE_HEADER } from "./lib/i18n/shared";

const RENTER_PAGE = "/sb-management/penyewa/";

/**
 * Optimistic redirect for admin pages (the Rumah Sabilillah overview and admin, the whole piket section and the assistant).
 * A renter's own page (/sb-management/penyewa/<code>) stays open: its link is the key. Real authorization happens again in
 * every admin page and Server Action via `requireAdmin()`.
 * It only passes the link's code on, so the page can open in that renter's language (`getLang`).
 */
export async function proxy(request: NextRequest) {
  if (request.nextUrl.pathname.startsWith(RENTER_PAGE)) {
    const headers = new Headers(request.headers);
    headers.set(RENTER_CODE_HEADER, request.nextUrl.pathname.slice(RENTER_PAGE.length));
    return NextResponse.next({ request: { headers } });
  }
  const secret =
    process.env.SESSION_SECRET || (process.env.NODE_ENV !== "production" ? "dev-only-session-secret" : "");
  const ok = await verifyToken(secret, request.cookies.get(SESSION_COOKIE)?.value);
  // The renter list also opens for a view-only link; the page itself checks that cookie (`requireViewer`).
  const viewing = request.nextUrl.pathname === "/sb-management" && request.cookies.has(VIEWER_COOKIE);
  if (!ok && !viewing) {
    const url = new URL("/login", request.url);
    url.searchParams.set("next", request.nextUrl.pathname);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/sb-management", "/sb-management/penyewa/:code", "/sb-management/admin/:path*", "/announcements/:path*", "/announcements", "/asisten/:path*", "/asisten"],
};
