import type { ReactNode } from "react";

/** One chat message: the visitor's own on the right, everyone else's on the left. */
export function Bubble({ mine, name, children, label }: { mine: boolean; name?: string; children: ReactNode; label: string }) {
  return (
    <li data-mine={mine || undefined} className={`slip-in flex ${mine ? "justify-end" : "justify-start"}`}>
      <div className={`max-w-[min(34rem,88%)] min-w-0 rounded-[4px] px-3.5 py-2.5 text-[0.95rem] ${mine ? "bg-well text-ink" : "border border-line text-ink-2"}`}>
        <span className={name ? "mb-0.5 block text-[0.85rem] font-semibold text-ink" : "sr-only"}>{name ?? label}</span>
        {children}
      </div>
    </li>
  );
}
