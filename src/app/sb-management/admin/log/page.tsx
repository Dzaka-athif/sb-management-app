import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { T } from "@/components/Lang";
import { inputCls } from "@/components/styles";
import { buttonCls, Card, PageTitle, Skeleton } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { readReminderLogs, readSnapshot, readWaLogs } from "@/lib/db/store";
import { env } from "@/lib/env";
import { formatDate, formatMoney, type Lang } from "@/lib/format";
import { getLang } from "@/lib/i18n/server";
import { translator, type Pair } from "@/lib/i18n/shared";
import { normalizePhone } from "@/lib/phone";
import type { WaLog } from "@/lib/types";
import { deliveryOf, displayText, groupWaLogs, type WaThread } from "@/lib/wa-log-view";

export const metadata = { title: "Log" };

const LIMIT = 100;
/** Messages shown per person in the WhatsApp log. */
const PER_THREAD = 50;

function formatTs(iso: string, lang: Lang): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(lang === "en" ? "en-AU" : "id-ID", { timeZone: "Australia/Sydney", dateStyle: "medium", timeStyle: "short" });
}

export default function LogPage({ searchParams }: PageProps<"/sb-management/admin/log">) {
  return (
    <>
      <PageTitle
        sub={
          <T
            id={`${PER_THREAD} pesan terakhir per orang dan ${LIMIT} pengingat terbaru. Data lengkap ada di tab LogWA dan LogPengingat.`}
            en={`The last ${PER_THREAD} messages per person and the latest ${LIMIT} reminders. The full data is in the LogWA and LogPengingat tabs.`}
          />
        }
      >
        Log
      </PageTitle>
      <Suspense fallback={<Skeleton rows={4} />}>
        <Logs searchParams={searchParams} />
      </Suspense>
    </>
  );
}

function param(v: string | string[] | undefined): string {
  return (Array.isArray(v) ? v[0] : v) ?? "";
}

async function Logs({ searchParams }: { searchParams: PageProps<"/sb-management/admin/log">["searchParams"] }) {
  await requireAdmin();
  await connection();
  const lang = await getLang();
  const t = translator(lang);
  const sp = await searchParams;
  const q = param(sp.q).trim();
  const failedOnly = param(sp.gagal) === "1";
  const only = normalizePhone(param(sp.no));
  const [reminders, wa, snap] = await Promise.all([readReminderLogs(), readWaLogs(), readSnapshot()]);
  const name = new Map(snap.renters.map((r) => [r.id, r.nama]));
  const recentReminders = [...reminders].reverse().slice(0, LIMIT);
  const threads = groupWaLogs(wa, snap.renters, env.adminPhones, PER_THREAD, env.contactNames);
  const ql = q.toLowerCase();
  const qDigits = q.replace(/\D/g, "");
  const shown = threads.filter(
    (t) =>
      (!only || t.phone === only) &&
      (!failedOnly || t.errors > 0) &&
      (!ql || t.names.some((n) => n.toLowerCase().includes(ql)) || (qDigits.length >= 3 && t.phone.includes(qDigits))),
  );
  const filtered = !!(q || failedOnly || only);
  const failedTotal = threads.reduce((n, t) => n + t.errors, 0);

  return (
    <div className="space-y-10">
      <section>
        <div className="mb-3 flex items-baseline justify-between gap-3">
          <h2 className="display text-[1.45rem]">{t("Pesan WhatsApp", "WhatsApp messages")}</h2>
          {threads.length ? (
            <span className="text-sm text-muted">
              {filtered
                ? t(`${shown.length} dari ${threads.length} orang`, `${shown.length} of ${threads.length} people`)
                : t(`${threads.length} orang`, threads.length === 1 ? "1 person" : `${threads.length} people`)}
            </span>
          ) : null}
        </div>
        <form method="get" className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center">
          <input
            type="search"
            name="q"
            defaultValue={q}
            placeholder={t("Cari nama atau nomor…", "Search name or number…")}
            aria-label={t("Cari pesan", "Search messages")}
            className={`${inputCls} sm:max-w-xs`}
          />
          <label className="inline-flex items-center gap-2 text-ink-2">
            <input type="checkbox" name="gagal" value="1" defaultChecked={failedOnly} className="size-4 accent-ink" />
            {t("Hanya yang gagal", "Failed only")}{failedTotal ? ` (${failedTotal})` : ""}
          </label>
          <span className="flex items-center gap-3">
            <button type="submit" className={`${buttonCls("secondary")} !h-9 !px-3 text-sm`}>
              {t("Terapkan", "Apply")}
            </button>
            {filtered ? (
              <Link href="/sb-management/admin/log" className="text-sm font-medium text-ink underline underline-offset-2">
                {t("Tampilkan semua", "Show all")}
              </Link>
            ) : null}
          </span>
        </form>
        {shown.length === 0 ? (
          <Card>
            <p className="text-muted">{filtered ? t("Tidak ada pesan yang cocok.", "No matching messages.") : t("Belum ada pesan.", "No messages yet.")}</p>
          </Card>
        ) : (
          <ul className="sheet divide-y divide-line overflow-hidden">
            {shown.map((thread) => (
              <li key={thread.phone}>
                <Thread thread={thread} open={!!only} lang={lang} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <Card>
        <details>
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
            <h2 className="display text-[1.45rem]">{t("Pengingat terkirim", "Reminders sent")}</h2>
            <span className="text-sm text-muted">{recentReminders.length ? t(`${recentReminders.length} terbaru · lihat`, `latest ${recentReminders.length} · view`) : t("belum ada", "none yet")}</span>
          </summary>
          {recentReminders.length === 0 ? (
            <p className="mt-3 text-muted">{t("Belum ada pengingat.", "No reminders yet.")}</p>
          ) : (
            <ul className="mt-3 divide-y divide-line">
              {recentReminders.map((l) => (
                <li key={l.id} className="py-3">
                  <div className="flex flex-wrap justify-between gap-2">
                    <span className="font-semibold">
                      {l.jenis === "ringkasan_admin" ? t("Ringkasan admin", "Admin summary") : (name.get(l.penyewa_id) ?? l.penyewa_id)}
                      {l.jenis === "pengingat_utang_lama" ? <span className="font-normal text-muted">{t(" · tunggakan lama", " · old arrears")}</span> : null}
                    </span>
                    <span className={`rounded-md px-2 py-0.5 text-sm ${l.status === "gagal" ? "bg-late-soft text-late-ink" : "bg-ok-soft text-ok-ink"}`}>{l.status === "gagal" ? t("gagal", "failed") : t("terkirim", "sent")}</span>
                  </div>
                  <div className="text-sm text-muted">
                    {formatDate(l.tanggal, lang)}
                    {l.jumlah ? ` · ${formatMoney(l.jumlah)}` : ""}
                    {l.periode ? <span lang="id"> · {l.periode}</span> : null}
                    {l.catatan ? <span lang="id"> · {l.catatan}</span> : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </details>
      </Card>
    </div>
  );
}

/** One person's chat, collapsed until tapped. */
function Thread({ thread: t, open = false, lang }: { thread: WaThread; open?: boolean; lang: Lang }) {
  const title = t.names.length ? t.names.join(" / ") : <T id="Nomor tidak dikenal" en="Unknown number" />;
  const last = t.messages[t.messages.length - 1];
  return (
    <details className="group" open={open}>
      <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3.5 hover:bg-well/60 sm:px-5">
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-semibold">{title}</span>
            {t.isAdmin ? <span className="rounded-[4px] bg-well px-2 py-0.5 text-xs font-medium text-ink-2 ring-1 ring-line">Admin</span> : null}
            {t.errors ? (
              <span className="rounded-[4px] bg-late-soft px-2 py-0.5 text-xs font-medium text-late-ink">
                <T id={`${t.errors} gagal`} en={`${t.errors} failed`} />
              </span>
            ) : null}
          </span>
          <span className="block truncate text-sm text-muted">
            +{t.phone} · {last && last.arah === "keluar" ? <Ticks m={last} compact lang={lang} /> : null}
            {last ? `${last.arah === "masuk" ? "" : "Bot: "}${displayText(last).replace(/\s+/g, " ")}` : ""}
          </span>
        </span>
        <span className="shrink-0 text-right text-sm text-muted">
          <span className="block">{formatTs(t.lastAt, lang)}</span>
          <span className="block"><T id={`${t.total} pesan`} en={`${t.total} message${t.total === 1 ? "" : "s"}`} /></span>
        </span>
        <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" className="size-4 shrink-0 text-muted transition-transform group-open:rotate-180">
          <path fillRule="evenodd" d="M4.22 6.22a.75.75 0 0 1 1.06 0L8 8.94l2.72-2.72a.75.75 0 1 1 1.06 1.06l-3.25 3.25a.75.75 0 0 1-1.06 0L4.22 7.28a.75.75 0 0 1 0-1.06Z" clipRule="evenodd" />
        </svg>
      </summary>
      <div className="space-y-2 border-t border-line bg-well/50 px-3 py-4 sm:px-5">
        {t.total > t.messages.length ? (
          <p className="text-center text-sm text-muted">
            <T
              id={`${t.total - t.messages.length} pesan lebih lama ada di tab LogWA`}
              en={`${t.total - t.messages.length} older message${t.total - t.messages.length === 1 ? " is" : "s are"} in the LogWA tab`}
            />
          </p>
        ) : null}
        {t.messages.map((m) => (
          <Bubble key={m.id} m={m} lang={lang} />
        ))}
      </div>
    </details>
  );
}

function Bubble({ m, lang }: { m: WaLog; lang: Lang }) {
  const incoming = m.arah === "masuk";
  return (
    <div className={`flex ${incoming ? "justify-start" : "justify-end"}`}>
      <div
        className={`max-w-[85%] rounded-md px-3 py-2 ring-1 ring-inset ${
          m.status === "error" ? "bg-late-soft ring-late/30" : incoming ? "bg-surface ring-line" : "bg-well ring-ink/15"
        }`}
      >
        <div className="text-[0.95rem] whitespace-pre-line [overflow-wrap:anywhere]">{displayText(m)}</div>
        <div className="mt-1 flex flex-wrap items-center gap-x-1 text-xs text-muted">
          <span>
            {incoming ? <T id="Masuk" en="Received" /> : "Bot"}
            {m.jenis !== "text" ? ` · ${m.jenis}` : ""} · {formatTs(m.dibuat_pada, lang)}
          </span>
          {!incoming ? <Ticks m={m} lang={lang} /> : null}
        </div>
        {m.status === "error" ? <div className="mt-1 text-sm text-late-ink"><T id="Gagal:" en="Failed:" /> {m.catatan}</div> : null}
      </div>
    </div>
  );
}

const TICK_LABEL: Record<"sent" | "delivered" | "read", Pair> = { sent: ["Terkirim", "Sent"], delivered: ["Diterima", "Delivered"], read: ["Dibaca", "Read"] };

/**
 * WhatsApp-style ticks for a bot message: ✓ sent, ✓✓ delivered, blue ✓✓ read.
 * Meta only reports "read" when the person has read receipts on, like in
 * WhatsApp itself. Messages logged before ticks were tracked show nothing.
 */
function Ticks({ m, compact = false, lang }: { m: WaLog; compact?: boolean; lang: Lang }) {
  const t = translator(lang);
  const d = deliveryOf(m);
  if (!d || d.state === "failed") return null;
  const label = t(...TICK_LABEL[d.state]);
  const when = d.at ? ` ${formatTs(d.at, lang)}` : "";
  const double = d.state !== "sent";
  return (
    <span
      title={`${label}${when}`}
      className={`inline-flex items-center gap-1 align-[-2px] ${d.state === "read" ? "text-[#2a9fd8]" : "text-muted"}`}
    >
      <svg viewBox="0 0 18 12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="h-3 w-[1.1rem] shrink-0">
        <path d={double ? "M1 6.5 4 9.5 10.5 2.5" : "M4 6.5 7 9.5 13.5 2.5"} />
        {double ? <path d="M7.5 9.5 14 2.5" /> : null}
      </svg>
      {compact ? null : <span>{label.toLowerCase()}{d.state === "sent" ? "" : when}</span>}
      {compact ? <span className="sr-only">{label}</span> : null}
    </span>
  );
}
