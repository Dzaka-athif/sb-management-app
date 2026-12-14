import { Notice, Panel } from "@/components/ui";
import type { AsistenLogEntry, LogStatus } from "@/lib/asisten/schema";
import { formatInTimeZone } from "@/lib/asisten/time";

export const SHOWN = 100;

const STATUS: Record<LogStatus, { label: string; cls: string }> = {
  ok: { label: "Dijawab", cls: "bg-ok-soft text-ok-ink" },
  demo: { label: "Demo", cls: "bg-well text-muted" },
  ditolak: { label: "Bukan pengurus", cls: "bg-wait-soft text-wait-ink" },
  batas: { label: "Batas harian", cls: "bg-wait-soft text-wait-ink" },
  error: { label: "Gagal", cls: "bg-late-soft text-late-ink" },
};

/** Requests and answers, newest first, each with the tools used. `name` gives a group's name. */
export function ActivityList({ all, name }: { all: AsistenLogEntry[]; name: (groupId: string) => string }) {
  const logs = all.slice(0, SHOWN);
  if (!logs.length) return <Notice>Belum ada permintaan.</Notice>;
  const tokensIn = all.reduce((s, l) => s + l.token_masuk, 0);
  const tokensOut = all.reduce((s, l) => s + l.token_keluar, 0);

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">
        Total token: <span className="tabular">{tokensIn.toLocaleString("id-ID")}</span> masuk, <span className="tabular">{tokensOut.toLocaleString("id-ID")}</span> keluar.
      </p>
      <Panel className="overflow-hidden">
        <ul className="divide-y divide-line">
          {logs.map((l) => {
            const s = STATUS[l.status];
            return (
              <li key={l.id} className="px-4 py-4 sm:px-6">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
                  <span className={`rounded-[4px] px-2 py-0.5 text-[0.8rem] font-semibold ${s.cls}`}>{s.label}</span>
                  <span className="font-medium text-ink-2">{name(l.grup_id)}</span>
                  <span>{l.dari}</span>
                  <span className="tabular">{l.dibuat_pada ? formatInTimeZone(l.dibuat_pada) : ""}</span>
                </div>
                <p className="mt-2 whitespace-pre-line font-medium text-ink">{l.permintaan || "(tanpa teks)"}</p>
                <details className="mt-2 group">
                  <summary className="cursor-pointer text-sm font-medium text-muted hover:text-ink">
                    {l.status === "error" ? "Pesan galat" : "Jawaban"}
                    {l.alat ? ` · alat: ${l.alat}` : ""}
                    {l.token_masuk ? ` · ${l.token_masuk.toLocaleString("id-ID")}/${l.token_keluar.toLocaleString("id-ID")} token` : ""}
                  </summary>
                  <p className="mt-2 border-l-2 border-line-strong pl-3 whitespace-pre-line text-ink-2">{l.jawaban}</p>
                </details>
              </li>
            );
          })}
        </ul>
      </Panel>
    </div>
  );
}
