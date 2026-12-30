"use client";

import { useRouter } from "next/navigation";
import { useEffect, useSyncExternalStore, useTransition } from "react";
import { useT } from "./Lang";
import { buttonCls } from "./ui";

function readSaved(key: string): boolean | null {
  try {
    const v = localStorage.getItem(key);
    return v === null ? null : v === "1";
  } catch {
    return null;
  }
}

const listeners = new Set<() => void>();

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  window.addEventListener("storage", onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}

function save(key: string, on: boolean) {
  try {
    localStorage.setItem(key, on ? "1" : "0");
  } catch {
    // private window etc.: the choice just isn't remembered
  }
  listeners.forEach((l) => l());
}

/**
 * Re-fetches the page's server data every `seconds` while the tab is visible,
 * with a switch to pause it (remembered per browser) and a "sync now" button.
 */
export function SyncControls({ seconds = 60, storageKey }: { seconds?: number; storageKey: string }) {
  const router = useRouter();
  const t = useT();
  // On by default; the server render always shows "on".
  const auto = useSyncExternalStore(subscribe, () => readSaved(storageKey) ?? true, () => true);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (!auto) return;
    const id = setInterval(() => {
      if (document.visibilityState === "visible") startTransition(() => router.refresh());
    }, seconds * 1000);
    return () => clearInterval(id);
  }, [auto, router, seconds]);

  return (
    <div className="flex flex-wrap items-center gap-3">
      <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-ink-2">
        <input
          type="checkbox"
          checked={auto}
          onChange={(e) => save(storageKey, e.target.checked)}
          className="size-4 accent-ink"
        />
        {t("Perbarui otomatis tiap menit", "Update automatically every minute")}
      </label>
      <button
        type="button"
        onClick={() => startTransition(() => router.refresh())}
        disabled={pending}
        className={`${buttonCls("secondary")} !h-9 !px-3 text-sm`}
      >
        {pending ? t("Memperbarui…", "Updating…") : t("Perbarui sekarang", "Update now")}
      </button>
    </div>
  );
}
