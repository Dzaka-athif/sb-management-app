import "server-only";
import { buildRekapGrid } from "./rekap-grid";
import { todaySydney } from "./dates";
import { getBackend, readSnapshot } from "./db/store";
import { TABS } from "./db/schema";

export { buildRekapGrid } from "./rekap-grid";

/**
 * Regenerate the human-friendly `Rekap Mingguan` tab (spec §8).
 * The tab is app-only: manual edits are overwritten on every change.
 */
export async function regenerateRekap(): Promise<void> {
  const snapshot = await readSnapshot();
  const grid = buildRekapGrid(snapshot, todaySydney());
  const backend = await getBackend();
  // Freeze the header row and the name/room/rate columns.
  await backend.writeGrid(TABS.rekap, grid, 1, 3);
}
