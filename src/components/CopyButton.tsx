"use client";

import { useState } from "react";
import { useT } from "./Lang";
import { buttonCls } from "./ui";

/** Copies `text` to the clipboard (e.g. an announcement to paste into a WhatsApp group). */
export function CopyButton({ text, label }: { text: string; label?: string }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className={buttonCls("secondary")}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        } catch {
          setCopied(false);
        }
      }}
    >
      {copied ? t("✓ Tersalin", "✓ Copied") : (label ?? t("Salin teks", "Copy text"))}
    </button>
  );
}
