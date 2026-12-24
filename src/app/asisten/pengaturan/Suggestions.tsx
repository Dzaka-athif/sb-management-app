"use client";

import { useState } from "react";

export interface Suggestion {
  value: string;
  label: string;
  /** Small text after the label, e.g. how often it was seen. */
  meta?: string;
}

/**
 * Values seen in the groups, under the field they belong in: a tap adds one to the
 * field (comma-separated). Ones already in the field show as added.
 */
export function Suggestions({ field, items, title }: { field: string; items: Suggestion[]; title: string }) {
  const [added, setAdded] = useState<string[]>([]);
  if (!items.length) return null;
  return (
    <div className="mt-2.5">
      <p className="mb-1.5 text-sm text-muted">{title}</p>
      <ul className="flex flex-wrap gap-1.5">
        {items.map((it) => (
          <li key={it.value}>
            <button
              type="button"
              onClick={(e) => {
                const input = e.currentTarget.form?.elements.namedItem(field);
                if (!(input instanceof HTMLInputElement)) return;
                const now = input.value.split(/[,\n;]/).map((x) => x.trim()).filter(Boolean);
                if (!now.includes(it.value)) input.value = [...now, it.value].join(", ");
                setAdded((a) => [...a, it.value]);
              }}
              aria-pressed={added.includes(it.value)}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 text-sm text-ink-2 transition-colors hover:border-line-strong hover:text-ink aria-pressed:border-ok/40 aria-pressed:bg-ok-soft aria-pressed:text-ok-ink"
            >
              <span aria-hidden="true" className="text-muted">{added.includes(it.value) ? "✓" : "+"}</span>
              <span className="font-medium">{it.label}</span>
              {it.meta ? <span className="tabular text-muted">{it.meta}</span> : null}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
