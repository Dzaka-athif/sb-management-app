import { NextResponse, type NextRequest } from "next/server";
import { VIEWER_COOKIE, VIEWER_DAYS } from "@/lib/auth-token";
import { viewerByCode } from "@/lib/renter-link";

/**
 * A pengurus' personal view-only link (spec §7.1). Keeps their code in a
 * cookie and goes on to the renter list, so the address they then see, and
 * might copy, doesn't carry the code.
 */
export async function GET(request: NextRequest, { params }: RouteContext<"/sb-management/lihat/[code]">) {
  const { code } = await params;
  const known = !!viewerByCode(code);
  const res = NextResponse.redirect(new URL(known ? "/sb-management" : "/login", request.url));
  if (known) {
    res.cookies.set(VIEWER_COOKIE, code, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: VIEWER_DAYS * 86_400,
    });
  }
  res.headers.set("Cache-Control", "no-store");
  return res;
}
