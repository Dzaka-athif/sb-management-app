import type { Payment } from "./types";

/** Marker in a pending payment's `catatan` with the AI's suggested old-debt part, e.g. "utang:40". */
export const OLD_DEBT_MARKER = "utang:";

export function suggestedOldDebtPart(p: Payment): number | null {
  const m = p.catatan.match(/(?:^|\| )utang:(\d+(?:\.\d+)?)/);
  return m ? Number(m[1]) : null;
}
