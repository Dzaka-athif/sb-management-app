import "server-only";
import crypto from "node:crypto";
import { env } from "../env";

/**
 * Verify Meta's `X-Hub-Signature-256` header: "sha256=" + HMAC-SHA256(rawBody, WA_APP_SECRET).
 * Without an app secret (demo mode only) every request is accepted.
 */
export function verifySignature(rawBody: string, header: string | null): boolean {
  const secret = env.waAppSecret;
  if (!secret) return env.demoMode || !env.waEnabled;
  if (!header || !header.startsWith("sha256=")) return false;
  const expected = crypto.createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
  const given = header.slice("sha256=".length);
  const a = Buffer.from(expected, "hex");
  const b = Buffer.from(given, "hex");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
