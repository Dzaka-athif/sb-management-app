"use client";

import type { ReactNode } from "react";
import { buttonCls } from "@/components/ui";
import { useDemo } from "./DemoProvider";

/** On every demo page, in English: that this is a demo, what to try here, and a way to start over. */
export function DemoNote({ children }: { children: ReactNode }) {
  const { reset } = useDemo();
  return (
    <aside lang="en" aria-label="About this demo" className="mb-8 flex flex-col gap-3 rounded-[4px] bg-well px-4 py-3.5 text-[0.95rem] sm:flex-row sm:items-center sm:justify-between sm:gap-8">
      <div className="max-w-[70ch] text-pretty text-ink-2">
        <p>{children}</p>
        <p className="mt-1 text-muted">Demo with made-up people and payments. Nothing is saved or sent.</p>
      </div>
      <button type="button" onClick={reset} className={`${buttonCls("secondary")} shrink-0 self-start sm:self-auto`}>
        Start over
      </button>
    </aside>
  );
}
