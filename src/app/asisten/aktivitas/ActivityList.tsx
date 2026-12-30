import type { ReactNode } from "react";
import { T } from "@/components/Lang";
import { Panel } from "@/components/ui";
import { TIMEZONE } from "@/lib/dates";
import type { AsistenLogEntry, LogStatus } from "@/lib/asisten/schema";
import type { Lang } from "@/lib/format";
import type { Pair } from "@/lib/i18n/shared";
import { State, type Tone } from "../_parts/ui";

export const SHOWN = 100;

export const STATUS: Record<LogStatus, { label: Pair; tone: Tone }> = {
  ok: { label: ["Dijawab", "Answered"], tone: "ok" },
  demo: { label: ["Demo", "Demo"], tone: "off" },
  ditolak: { label: ["Bukan pengurus", "Not committee"], tone: "wait" },
  batas: { label: ["Batas harian", "Daily limit"], tone: "wait" },
  error: { label: ["Gagal", "Failed"], tone: "late" },
};

const n = (x: number, lang: Lang = "id") => x.toLocaleString(lang === "en" ? "en-AU" : "id-ID");

/** Asked on the website (Coba asisten), as if in the group. */
export const isTry = (l: AsistenLogEntry) => l.dari.endsWith("(simulasi)");

// Days and times in Sydney, where the groups are.
const dayKeyFmt = new Intl.DateTimeFormat("en-CA", { timeZone: TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit" });
const LOCALE: Record<Lang, string> = { id: "id-ID", en: "en-AU" };
const dayFmt = (lang: Lang, withYear: boolean) =>
  new Intl.DateTimeFormat(LOCALE[lang], { timeZone: TIMEZONE, weekday: "long", day: "numeric", month: "long", ...(withYear ? { year: "numeric" } : {}) });
const clockFmt = new Intl.DateTimeFormat("en-GB", { timeZone: TIMEZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const dayKey = (d: Date) => dayKeyFmt.format(d);
/** "14.03", in English "14:03". */
function clock(iso: string): ReactNode {
  if (!iso) return "";
  const time = clockFmt.format(new Date(iso));
  return <T id={time.replace(":", ".")} en={time} />;
}

/** "Hari ini", "Kemarin", "Senin, 14 Desember" (with the year when it isn't this year). */
function dayLabel(key: string, sample: string, now = new Date()): ReactNode {
  if (!key) return <T id="Tanpa waktu" en="No time" />;
  if (key === dayKey(now)) return <T id="Hari ini" en="Today" />;
  if (key === dayKey(new Date(now.getTime() - 86_400_000))) return <T id="Kemarin" en="Yesterday" />;
  const d = new Date(sample);
  const withYear = key.slice(0, 4) !== dayKey(now).slice(0, 4);
  return <T id={dayFmt("id", withYear).format(d)} en={dayFmt("en", withYear).format(d)} />;
}

/**
 * Requests and answers, newest first, under a heading per day: the request, where and who
 * asked, its outcome, and the answer folded under it. `name` gives a group's name ("" hides
 * it, e.g. on the group's own page). `totals`: the token count line under the list.
 */
export function ActivityList({ all, name, totals = true, empty = <T id="Belum ada permintaan." en="No requests yet." /> }: { all: AsistenLogEntry[]; name: (groupId: string) => string; totals?: boolean; empty?: ReactNode }) {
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
        <section key={d.key} aria-labelledby={`hari-${d.key}`}>
          <h3 className="mb-2 flex items-baseline gap-2 text-[0.92rem] font-semibold text-ink">
            <span id={`hari-${d.key}`}>{dayLabel(d.key, d.logs[0].dibuat_pada)}</span>
            <span className="tabular font-normal text-muted">
              <T id={`${d.logs.length} permintaan`} en={`${d.logs.length} request${d.logs.length === 1 ? "" : "s"}`} />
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
          {all.length > SHOWN ? <T id={`${SHOWN} terakhir dari ${n(all.length)}. `} en={`Last ${SHOWN} of ${n(all.length, "en")}. `} /> : ""}
          <T
            id={
              <>
                Pemakaian AI: <span className="tabular">{n(tokensIn)}</span> masuk, <span className="tabular">{n(tokensOut)}</span> keluar (token).
              </>
            }
            en={
              <>
                AI usage: <span className="tabular">{n(tokensIn, "en")}</span> in, <span className="tabular">{n(tokensOut, "en")}</span> out (tokens).
              </>
            }
          />
        </p>
      ) : null}
    </div>
  );
}

/** One request: time in its own column on wide screens, the outcome on the right, the answer folded below. */
function Entry({ log: l, name }: { log: AsistenLogEntry; name: (groupId: string) => string }) {
  const s = STATUS[l.status];
  const tried = isTry(l);
  const place = name(l.grup_id);
  const where = !tried ? (
    place
  ) : place ? (
    <T id={`Coba asisten, sebagai ${place}`} en={`Try the assistant, as ${place}`} />
  ) : (
    <T id="Coba asisten" en="Try the assistant" />
  );
  const who = tried ? l.dari.replace(/\s*\(simulasi\)$/, "") : l.dari;
  return (
    <li>
      <details className="group">
        <summary className="grid cursor-pointer list-none grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 px-4 py-3.5 hover:bg-well/50 sm:grid-cols-[3.5rem_minmax(0,1fr)_auto] sm:px-6 [&::-webkit-details-marker]:hidden">
          <span className="tabular hidden pt-px text-sm text-muted sm:block">{clock(l.dibuat_pada)}</span>
          <span className="min-w-0">
            <span className="block font-medium whitespace-pre-line wrap-anywhere text-ink">{l.permintaan || <T id="(tanpa teks)" en="(no text)" />}</span>
            <span className="mt-0.5 block text-sm text-muted">
              <span className="tabular sm:hidden">{clock(l.dibuat_pada)} · </span>
              {where ? <span className="font-semibold text-ink-2">{where}</span> : null}
              {where && who ? " · " : ""}
              {who}
            </span>
          </span>
          <span className="flex items-start gap-2 pt-px">
            <State tone={s.tone}>
              <T id={s.label[0]} en={s.label[1]} />
            </State>
            <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" className="mt-1 size-4 shrink-0 text-muted transition-transform group-open:rotate-90 motion-reduce:transition-none">
              <path fillRule="evenodd" d="M6.22 4.22a.75.75 0 0 1 1.06 0l3.25 3.25a.75.75 0 0 1 0 1.06l-3.25 3.25a.75.75 0 0 1-1.06-1.06L8.94 8 6.22 5.28a.75.75 0 0 1 0-1.06Z" clipRule="evenodd" />
            </svg>
            <span className="sr-only">{l.status === "error" ? <T id="Lihat sebabnya" en="See why" /> : <T id="Lihat jawaban" en="See the answer" />}</span>
          </span>
        </summary>
        <div className="px-4 pb-4 sm:pr-6 sm:pl-[calc(3.5rem+2.5rem)]">
          <div className="rounded-md bg-well/70 px-3.5 py-3">
            <p className="whitespace-pre-line wrap-anywhere text-ink-2">{l.jawaban || <T id="(tanpa jawaban)" en="(no answer)" />}</p>
            {l.status === "error" ? (
              <p className="mt-2 text-sm font-medium text-ink">
                <T id="Biasanya sementara: minta lagi. Bila terus terjadi, beri tahu Dzaka." en="Usually temporary: ask again. If it keeps happening, tell Dzaka." />
              </p>
            ) : null}
            {l.alat || l.token_masuk ? (
              <p className="mt-2 text-sm text-muted">
                <T id="Detail teknis:" en="Technical details:" />
                {l.alat ? ` ${l.alat.split(/,\s*/).join(", ")}` : ""}
                {l.token_masuk ? (
                  <span className="tabular">
                    {" "}
                    ·{" "}
                    <T
                      id={`${n(l.token_masuk)} token masuk, ${n(l.token_keluar)} keluar`}
                      en={`${n(l.token_masuk, "en")} tokens in, ${n(l.token_keluar, "en")} out`}
                    />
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
