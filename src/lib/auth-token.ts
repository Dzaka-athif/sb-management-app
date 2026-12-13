/**
 * Signed admin session token (spec §7.2): "<expiryMs>.<hmac>".
 * Uses Web Crypto so it works in both Proxy and Node server code.
 */
export const SESSION_COOKIE = "sb_admin";
export const SESSION_DAYS = 30;

/** Holds the code of a view-only link once it has been opened; checked again on every request. */
export const VIEWER_COOKIE = "sb_lihat";
export const VIEWER_DAYS = 180;

const enc = new TextEncoder();

async function hmac(secret: string, data: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
  ]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(data));
  return Buffer.from(sig).toString("base64url");
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function createToken(secret: string, now = Date.now()): Promise<string> {
  const exp = String(now + SESSION_DAYS * 86_400_000);
  return `${exp}.${await hmac(secret, `admin:${exp}`)}`;
}

export async function verifyToken(secret: string, token: string | undefined, now = Date.now()): Promise<boolean> {
  if (!secret || !token) return false;
  const [exp, sig] = token.split(".");
  if (!exp || !sig || !/^\d+$/.test(exp) || Number(exp) < now) return false;
  return safeEqual(sig, await hmac(secret, `admin:${exp}`));
}

export function passwordMatches(input: string, expected: string): boolean {
  if (!expected) return false;
  // Constant-time-ish comparison on equal-length padded strings
  const a = input.padEnd(256, "\0").slice(0, 256);
  const b = expected.padEnd(256, "\0").slice(0, 256);
  return safeEqual(a, b) && input.length === expected.length;
}
