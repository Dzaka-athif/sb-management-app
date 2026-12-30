import type { WeekTileState } from "@/lib/renter-page-text";

/** Week states as calendar date tiles (their words are in renter-page-text.ts). A plain module so Server Components can read the classes too. */
export type StripState = WeekTileState;

export const STRIP_STYLE: Record<StripState, { block: string; num: string }> = {
  lunas: { block: "bg-ink", num: "text-on-ink" },
  sebagian: {
    block: "bg-[linear-gradient(to_top,var(--color-wait-soft)_50%,var(--color-surface)_50%)] ring-[1.5px] ring-inset ring-wait-block",
    num: "text-wait-ink",
  },
  belum: { block: "bg-surface ring-[1.5px] ring-inset ring-late", num: "text-late" },
  berjalan: { block: "bg-surface ring-[1.5px] ring-inset ring-ink", num: "text-ink" },
  mendatang: { block: "bg-surface ring-1 ring-inset ring-line-strong", num: "text-faint" },
  gratis: { block: "bg-well", num: "text-muted" },
  dibebaskan: {
    block: "bg-[repeating-linear-gradient(135deg,var(--color-ok-soft)_0_4px,var(--color-surface)_4px_8px)] ring-1 ring-inset ring-ok/50",
    num: "text-ok-ink",
  },
  tidak_tinggal: { block: "border border-dashed border-line-strong bg-surface", num: "text-faint line-through" },
};

