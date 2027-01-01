"use client";

import { useActionState } from "react";
import { useT } from "@/components/Lang";
import { buttonCls } from "@/components/ui";
import type { Pair } from "@/lib/i18n/shared";
import type { KeyResult } from "@/lib/key-check";
import { checkKeysAction } from "../actions";

const LOOK: Record<KeyResult["state"], { label: Pair; row: string; pill: string; dot: string }> = {
  ok: { label: ["Berfungsi", "Working"], row: "", pill: "bg-ok-soft text-ok-ink", dot: "bg-ok-block" },
  bad: { label: ["Tidak berfungsi", "Not working"], row: "bg-late-soft", pill: "bg-late-block text-white", dot: "bg-white" },
  unsure: { label: ["Belum pasti", "Not sure"], row: "bg-wait-soft", pill: "bg-wait-soft text-wait-ink ring-1 ring-inset ring-wait/35", dot: "bg-wait-block" },
  off: { label: ["Belum diisi", "Not set"], row: "", pill: "bg-out-soft text-out-ink", dot: "bg-out-block" },
};

/** "Tes semua kunci": one row per service, so the one that failed stands out (spec §7.2). */
export function KeyCheck() {
  const t = useT();
  const [results, run, pending] = useActionState<KeyResult[] | null>(checkKeysAction, null);
  const bad = results?.filter((r) => r.state === "bad").length ?? 0;
  const unsure = results?.filter((r) => r.state === "unsure").length ?? 0;
  const summary = [
    bad ? t(`${bad} tidak berfungsi`, `${bad} not working`) : "",
    unsure ? t(`${unsure} belum bisa dipastikan`, `${unsure} couldn't be checked`) : "",
  ].filter(Boolean);

  return (
    <div className="border-t border-line">
      <form action={run} className="px-4 py-4 sm:px-6">
        <p className="mb-3 text-[0.95rem] text-muted">
          {t(
            "\"Siap\" berarti sudah diisi. Tes ini mencoba setiap kunci ke layanannya, untuk tahu apakah masih diterima.",
            "\"Ready\" means it is filled in. This test tries each key with its service, to see if it is still accepted.",
          )}
        </p>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <button type="submit" disabled={pending} className={buttonCls("secondary")}>
            {pending ? t("Mengetes…", "Testing…") : t("Tes semua kunci", "Test all keys")}
          </button>
          <p role="status" className="text-[0.95rem] font-semibold">
            {results && !pending ? (summary.length ? summary.join(", ") : t("Semua yang diisi berfungsi", "Everything that is set works")) : null}
          </p>
        </div>
      </form>
      {results ? (
        <ul className={`divide-y divide-line border-t border-line transition-opacity ${pending ? "opacity-50" : ""}`}>
          {results.map((r) => {
            const look = LOOK[r.state];
            return (
              <li key={r.name} className={`flex items-start justify-between gap-3 px-4 py-3.5 sm:px-6 ${look.row}`}>
                <div className="min-w-0">
                  <div className="font-semibold">{r.name}</div>
                  {r.note ? (
                    <div className={`text-sm [overflow-wrap:anywhere] ${r.state === "bad" ? "text-late-ink" : r.state === "unsure" ? "text-wait-ink" : "text-muted"}`}>{t(...r.note)}</div>
                  ) : null}
                </div>
                <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1 text-sm ${look.pill}`}>
                  <span className={`size-2 rounded-full ${look.dot}`} aria-hidden="true" />
                  {t(...look.label)}
                </span>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
