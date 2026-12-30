"use client";

import { setLangAction } from "@/app/lang-actions";
import type { Lang } from "@/lib/format";
import { useLang } from "./Lang";

const OPTIONS: { lang: Lang; short: string; label: string }[] = [
  { lang: "id", short: "ID", label: "Indonesia" },
  { lang: "en", short: "EN", label: "English" },
];

/** ID | EN in the header, in the look of the overview's house filter. A plain form, so it works before (or without) JavaScript. */
export function LangSwitch() {
  const current = useLang();
  return (
    <form action={setLangAction} className="flex shrink-0 rounded-md bg-well p-0.5" role="group" aria-label="Bahasa / Language">
      {OPTIONS.map((o) => (
        <button
          key={o.lang}
          type="submit"
          name="lang"
          value={o.lang}
          lang={o.lang}
          aria-label={o.label}
          aria-pressed={o.lang === current}
          className={`min-h-10 min-w-9 rounded-[4px] px-2 text-[0.88rem] font-medium transition-colors sm:px-3 ${
            o.lang === current ? "bg-surface text-ink ring-1 ring-line-strong ring-inset" : "text-muted hover:text-ink"
          }`}
        >
          <span className="sm:hidden">{o.short}</span>
          <span className="max-sm:hidden">{o.label}</span>
        </button>
      ))}
    </form>
  );
}
