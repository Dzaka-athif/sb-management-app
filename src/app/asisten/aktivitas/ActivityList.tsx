import { Panel } from "@/components/ui";
import { TIMEZONE } from "@/lib/dates";
import type { AsistenLogEntry, LogStatus } from "@/lib/asisten/schema";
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

/** Asked on the website (Coba asisten), as if in the group. */
export const isTry = (l: AsistenLogEntry) => l.dari.endsWith("(simulasi)");

// Days and times in Sydney, where the groups are.
const dayKeyFmt = new Intl.DateTimeFormat("en-CA", { timeZone: TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit" });
const dayFmt = new Intl.DateTimeFormat("id-ID", { timeZone: TIMEZONE, weekday: "long", day: "numeric", month: "long" });
const dayYearFmt = new Intl.DateTimeFormat("id-ID", { timeZone: TIMEZONE, weekday: "long", day: "numeric", month: "long", year: "numeric" });
const clockFmt = new Intl.DateTimeFormat("en-GB", { timeZone: TIMEZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const dayKey = (d: Date) => dayKeyFmt.format(d);
const clock = (iso: string) => (iso ? clockFmt.format(new Date(iso)).replace(":", ".") : "");

/** "Hari ini", "Kemarin", "Senin, 14 Desember" (with the year when it isn't this year). */
function dayLabel(key: string, sample: string, now = new Date()): string {
  if (!key) return "Tanpa waktu";
  if (key === dayKey(now)) return "Hari ini";
  if (key === dayKey(new Date(now.getTime() - 86_400_000))) return "Kemarin";
  const d = new Date(sample);
  return (key.slice(0, 4) === dayKey(now).slice(0, 4) ? dayFmt : dayYearFmt).format(d);
}

/**
 * Requests and answers, newest first, under a heading per day: the request, where and who
 * asked, its outcome, and the answer folded under it. `name` gives a group's name ("" hides
 * it, e.g. on the group's own page). `totals`: the token count line under the list.
 */
export function ActivityList({ all, name, totals = true, empty = "Belum ada permintaan." }: { all: AsistenLogEntry[]; name: (groupId: string) => string; totals?: boolean; empty?: string }) {
  // Newest first whatever order the rows came in, so the day headings stay in order.
  const logs = [...all].sort((a, b) => b.dibuat_pada.localeCompare(a.dibuat_pada)).slice(0, SHOWN);
  if (!logs.length) return <Panel className="px-4 py-4 text-[0.95rem] text-muted sm:px-6">{empty}</Panel>;
  const tokensIn = all.reduce((s, l) => s + l.token_masuk, 0);
  const tokensOut = all.reduce((s, l) => s + l.token_keluar, 0);

  const days: { key: string; logs: AsistenLogEntry[] }[] = [];
  for (const l of logs) {
    const key = l.dibuat_pada ? dayKey(new Date(l.dibuat_pada)) : "";
    const last = days.at(-1);
    if (last?.key === key) last.logs.push(l);
    else days.push({ key, logs: [l] });
  }

  return (
    <div className="space-y-6">
      {days.map((d) => (
        <section key={d.key} aria-label={dayLabel(d.key, d.logs[0].dibuat_pada)}>
          <h3 className="mb-2 flex items-baseline gap-2 text-[0.92rem] font-semibold text-ink">
            {dayLabel(d.key, d.logs[0].dibuat_pada)}
            <span className="tabular font-normal text-muted">
              {d.logs.length} permintaan
            </span>
          </h3>
          <Panel className="overflow-hidden">
            <ul className="divide-y divide-line">
              {d.logs.map((l) => (
                <Entry key={l.id} log={l} name={name} />
              ))}
            </ul>
          </Panel>
        </section>
      ))}
      {totals ? (
        <p className="text-sm text-muted">
          {all.length > SHOWN ? `${SHOWN} terakhir dari ${n(all.length)}. ` : ""}
          Pemakaian AI: <span className="tabular">{n(tokensIn)}</span> masuk, <span className="tabular">{n(tokensOut)}</span> keluar (token).
        </p>
      ) : null}
    </div>
  );
}

/** One request: time in its own column on wide screens, the outcome on the right, the answer folded below. */
function Entry({ log: l, name }: { log: AsistenLogEntry; name: (groupId: string) => string }) {
  const s = STATUS[l.status];
  const tried = isTry(l);
  const where = tried ? (name(l.grup_id) ? `Coba asisten, sebagai ${name(l.grup_id)}` : "Coba asisten") : name(l.grup_id);
  const who = tried ? l.dari.replace(/\s*\(simulasi\)$/, "") : l.dari;
  return (
    <li>
      <details className="group">
        <summary className="grid cursor-pointer list-none grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 px-4 py-3.5 hover:bg-well/50 sm:grid-cols-[3.5rem_minmax(0,1fr)_auto] sm:px-6 [&::-webkit-details-marker]:hidden">
          <span className="tabular hidden pt-px text-sm text-muted sm:block">{clock(l.dibuat_pada)}</span>
          <span className="min-w-0">
            <span className="block font-medium whitespace-pre-line wrap-anywhere text-ink">{l.permintaan || "(tanpa teks)"}</span>
            <span className="mt-0.5 block text-sm text-muted">
              <span className="tabular sm:hidden">{clock(l.dibuat_pada)} · </span>
              {where ? <span className="font-semibold text-ink-2">{where}</span> : null}
              {where && who ? " · " : ""}
              {who}
            </span>
          </span>
          <span className="flex items-start gap-2 pt-px">
            <State tone={s.tone}>{s.label}</State>
            <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" className="mt-1 size-4 shrink-0 text-muted transition-transform group-open:rotate-90 motion-reduce:transition-none">
              <path fillRule="evenodd" d="M6.22 4.22a.75.75 0 0 1 1.06 0l3.25 3.25a.75.75 0 0 1 0 1.06l-3.25 3.25a.75.75 0 0 1-1.06-1.06L8.94 8 6.22 5.28a.75.75 0 0 1 0-1.06Z" clipRule="evenodd" />
            </svg>
            <span className="sr-only">{l.status === "error" ? "Lihat sebabnya" : "Lihat jawaban"}</span>
          </span>
        </summary>
        <div className="px-4 pb-4 sm:pr-6 sm:pl-[calc(3.5rem+2.5rem)]">
          <div className="rounded-md bg-well/70 px-3.5 py-3">
            <p className="whitespace-pre-line wrap-anywhere text-ink-2">{l.jawaban || "(tanpa jawaban)"}</p>
            {l.status === "error" ? <p className="mt-2 text-sm font-medium text-ink">Biasanya sementara: minta lagi. Bila terus terjadi, beri tahu Dzaka.</p> : null}
            {l.alat || l.token_masuk ? (
              <p className="mt-2 text-sm text-muted">
                {l.alat ? `Detail teknis: ${l.alat.split(/,\s*/).join(", ")}` : "Detail teknis:"}
                {l.token_masuk ? (
                  <span className="tabular">
                    {" "}
                    · {n(l.token_masuk)} token masuk, {n(l.token_keluar)} keluar
                  </span>
                ) : null}
              </p>
            ) : null}
          </div>
        </div>
      </details>
    </li>
  );
}
