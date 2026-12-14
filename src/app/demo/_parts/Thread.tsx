"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * A chat's messages (<Bubble>s) in their own scroll area, so the buttons under
 * it stay in view. Opens on the latest message; after the visitor writes, their
 * message goes to the top so a long answer is read from its start.
 */
export function Thread({ count, lang, label, children }: { /** How many messages there are. */ count: number; lang: string; label: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const seen = useRef<number | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el || seen.current === count) return;
    const mine = seen.current === null ? null : [...el.querySelectorAll<HTMLElement>("[data-mine]")].at(-1);
    el.scrollTop = mine ? mine.offsetTop - 16 : el.scrollHeight;
    // On a phone the button pressed can be a screen below the answer.
    if (seen.current !== null) el.scrollIntoView({ block: "nearest" });
    seen.current = count;
  }, [count]);
  return (
    <div ref={box} tabIndex={0} role="group" aria-label={label} className="relative max-h-[min(34rem,62vh)] overflow-y-auto overscroll-contain focus-visible:-outline-offset-2">
      <ul className="space-y-3 p-4 sm:p-6" lang={lang} aria-live="polite">
        {children}
      </ul>
    </div>
  );
}
