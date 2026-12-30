"use client";

import { createContext, useContext, useEffect, type ReactNode } from "react";
import type { Lang } from "@/lib/format";
import { translator } from "@/lib/i18n/shared";

const LangContext = createContext<Lang>("id");

/** The visitor's language for everything inside; the root layout sets it. */
export function LangProvider({ lang, children }: { lang: Lang; children: ReactNode }) {
  // <html> is in the static shell, before the language is known. The wrapper below has it from the start.
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  return (
    <LangContext value={lang}>
      <div lang={lang} className="contents">
        {children}
      </div>
    </LangContext>
  );
}

export function useLang(): Lang {
  return useContext(LangContext);
}

/** `const t = useT(); t("Simpan", "Save")` */
export function useT() {
  return translator(useLang());
}

/** One text in both languages, for a component that is not async and not a client component (or shared by both). */
export function T({ id, en }: { id: ReactNode; en: ReactNode }) {
  return useLang() === "en" ? en : id;
}
