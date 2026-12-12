import type { WeekState } from "@/lib/billing/engine";

/** Week states as calendar date tiles. A plain module so Server Components can read the classes too. */
export type StripState = WeekState | "gratis" | "dibebaskan" | "tidak_tinggal";

export const STRIP_STYLE: Record<StripState, { block: string; num: string; label: string }> = {
  lunas: { block: "bg-ink", num: "text-on-ink", label: "Lunas" },
  sebagian: {
    block: "bg-[linear-gradient(to_top,var(--color-wait-soft)_50%,var(--color-surface)_50%)] ring-[1.5px] ring-inset ring-wait-block",
    num: "text-wait-ink",
    label: "Sebagian",
  },
  belum: { block: "bg-surface ring-[1.5px] ring-inset ring-late", num: "text-late", label: "Belum dibayar" },
  berjalan: { block: "bg-surface ring-[1.5px] ring-inset ring-ink", num: "text-ink", label: "Periode berjalan" },
  mendatang: { block: "bg-surface ring-1 ring-inset ring-line-strong", num: "text-faint", label: "Mendatang" },
  gratis: { block: "bg-well", num: "text-muted", label: "Gratis" },
  dibebaskan: {
    block: "bg-[repeating-linear-gradient(135deg,var(--color-ok-soft)_0_4px,var(--color-surface)_4px_8px)] ring-1 ring-inset ring-ok/50",
    num: "text-ok-ink",
    label: "Dibebaskan",
  },
  tidak_tinggal: { block: "border border-dashed border-line-strong bg-surface", num: "text-faint line-through", label: "Tidak di SB" },
};

