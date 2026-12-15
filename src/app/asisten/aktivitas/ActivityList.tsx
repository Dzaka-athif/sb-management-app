import { Panel } from "@/components/ui";
import type { AsistenLogEntry, LogStatus } from "@/lib/asisten/schema";
import { formatInTimeZone } from "@/lib/asisten/time";
import { State, type Tone } from "../_parts/ui";

export const SHOWN = 100;

export const STATUS: Record<LogStatus, { label: string; tone: Tone }> = {
  ok: { label: "Dijawab", tone: "ok" },
  demo: { label: "Demo", tone: "off" },
  ditolak: { label: "Bukan pengurus", tone: "wait" },
  batas: { label: "Batas harian", tone: "wait" },
  error: { label: "Gagal", tone: "late" },
};

const n = (x: number) => x.toLocaleString("id-ID");

/**
 * Requests and answers, newest first: who asked where, the request, and the answer folded under it.
 * `name` gives a group's name. `totals`: the token count line under the list.
 */
export function ActivityList({ all, name, totals = true, empty = "Belum ada permintaan." }: { all: AsistenLogEntry[]; name: (groupId: string) => string; totals?: boolean; empty?: string }) {
  const logs = all.slice(0, SHOWN);
  if (!logs.length) return <Panel className="px-4 py-4 text-[0.95rem] text-muted sm:px-6">{empty}</Panel>;
  const tokensIn = all.reduce((s, l) => s + l.token_masuk, 0);
  const tokensOut = all.reduce((s, l) => s + l.token_keluar, 0);

  return (
    <div className="space-y-3">
      <Panel className="overflow-hidden">
        <ul className="divide-y divide-line">
          {logs.map((l) => {
            const s = STATUS[l.status];
            // Asked on the website (Coba asisten), as if in this group.
            const tried = l.dari.endsWith("(simulasi)");
            const where = tried ? (name(l.grup_id) ? `Coba asisten, sebagai ${name(l.grup_id)}` : "Coba asisten") : name(l.grup_id);
            const who = tried ? l.dari.replace(/\s*\(simulasi\)$/, "") : l.dari;
            return (
              <li key={l.id} className="px-4 py-4 sm:px-6">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <p className="min-w-0 text-sm text-muted">
                    {[where, who].filter(Boolean).map((x, i) => (
                      <span key={i} className={i === 0 && where ? "font-semibold text-ink-2" : ""}>
                        {i ? " · " : ""}
                        {x}
                      </span>
                    ))}
                  </p>
                  <p className="tabular shrink-0 text-sm text-muted">{l.dibuat_pada ? formatInTimeZone(l.dibuat_pada) : ""}</p>
                </div>
                <p className="mt-1.5 font-medium whitespace-pre-line wrap-anywhere text-ink">{l.permintaan || "(tanpa teks)"}</p>
                <details className="group mt-2">
                  <summary className="flex min-h-11 cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 [&::-webkit-details-marker]:hidden">
                    <State tone={s.tone}>{s.label}</State>
                    <span className="inline-flex items-center gap-1 text-sm font-medium text-muted group-hover:text-ink">
                      <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" className="size-3.5 transition-transform group-open:rotate-90 motion-reduce:transition-none">
                        <path fillRule="evenodd" d="M6.22 4.22a.75.75 0 0 1 1.06 0l3.25 3.25a.75.75 0 0 1 0 1.06l-3.25 3.25a.75.75 0 0 1-1.06-1.06L8.94 8 6.22 5.28a.75.75 0 0 1 0-1.06Z" clipRule="evenodd" />
                      </svg>
                      <span className="group-open:hidden">{l.status === "error" ? "Lihat sebabnya" : "Lihat jawaban"}</span>
                      <span className="hidden group-open:inline">Tutup</span>
                    </span>
                  </summary>
                  <div className="mt-2 rounded-md bg-well/70 px-3.5 py-3">
                    <p className="whitespace-pre-line wrap-anywhere text-ink-2">{l.jawaban || "(tanpa jawaban)"}</p>
                    {l.status === "error" ? <p className="mt-2 text-sm font-medium text-ink">Biasanya sementara: minta lagi. Bila terus terjadi, beri tahu Dzaka.</p> : null}
                    {l.alat || l.token_masuk ? (
                      <p className="mt-2 text-sm text-muted">
                        {l.alat ? `Detail teknis: ${l.alat.split(/,\s*/).join(", ")}` : "Detail teknis:"}
                        {l.token_masuk ? " · " : ""}
                        {l.token_masuk ? (
                          <span className="tabular">
                            {n(l.token_masuk)} token masuk, {n(l.token_keluar)} keluar
                          </span>
                        ) : null}
                      </p>
                    ) : null}
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
      </Panel>
      {totals ? (
        <p className="text-sm text-muted">
          {all.length > SHOWN ? `${SHOWN} terakhir dari ${n(all.length)}. ` : ""}
          Pemakaian AI: <span className="tabular">{n(tokensIn)}</span> masuk, <span className="tabular">{n(tokensOut)}</span> keluar (token).
        </p>
      ) : null}
    </div>
  );
}
