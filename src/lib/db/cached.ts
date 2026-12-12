import "server-only";
import { cacheLife, cacheTag, revalidateTag, updateTag } from "next/cache";
import { readHistory, readSnapshot } from "./store";

export const DATA_TAG = "sheet-data";

/** Snapshot for website pages: cached ~60 s (spec §8), refreshed right after writes. */
export async function getSnapshotCached() {
  "use cache";
  cacheTag(DATA_TAG);
  cacheLife({ stale: 30, revalidate: 60, expire: 300 });
  return readSnapshot();
}

/** One renter's old-sheet history, cached like the snapshot. */
export async function getHistoryCached(renterId: string) {
  "use cache";
  cacheTag(DATA_TAG);
  cacheLife({ stale: 30, revalidate: 60, expire: 300 });
  return readHistory(renterId);
}

/** Every renter's old-sheet history (for the overview's week strips), cached like the snapshot. */
export async function getAllHistoryCached() {
  "use cache";
  cacheTag(DATA_TAG);
  cacheLife({ stale: 30, revalidate: 60, expire: 300 });
  return readHistory();
}

/** Call from Server Actions after a write (read-your-own-writes). */
export function invalidateFromAction() {
  updateTag(DATA_TAG);
}

/** Call from Route Handlers (webhook, cron) after a write. */
export function invalidateFromRoute() {
  try {
    revalidateTag(DATA_TAG, { expire: 0 });
  } catch (err) {
    console.error("revalidateTag failed", err);
  }
}
