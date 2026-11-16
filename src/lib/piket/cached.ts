import "server-only";
import { cacheLife, cacheTag, revalidateTag, updateTag } from "next/cache";
import { readPiket } from "./store";

export const PIKET_TAG = "piket-data";

/** Piket data for pages: cached briefly, refreshed right after writes. */
export async function getPiketCached() {
  "use cache";
  cacheTag(PIKET_TAG);
  cacheLife({ stale: 30, revalidate: 60, expire: 300 });
  return readPiket();
}

/** After a write from a Server Action (read-your-own-writes). */
export function invalidatePiketFromAction() {
  updateTag(PIKET_TAG);
}

/** After a write from a Route Handler (webhook, cron). */
export function invalidatePiketFromRoute() {
  try {
    revalidateTag(PIKET_TAG, { expire: 0 });
  } catch (err) {
    console.error("revalidateTag failed", err);
  }
}
