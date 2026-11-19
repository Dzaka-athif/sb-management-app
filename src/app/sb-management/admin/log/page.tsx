import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { inputCls } from "@/components/styles";
import { buttonCls, Card, PageTitle, Skeleton } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { readReminderLogs, readSnapshot, readWaLogs } from "@/lib/db/store";
import { env } from "@/lib/env";
import { formatDate, formatMoney } from "@/lib/format";
import { normalizePhone } from "@/lib/phone";
import type { WaLog } from "@/lib/types";
import { deliveryOf, displayText, groupWaLogs, type WaThread } from "@/lib/wa-log-view";

export const metadata = { title: "Log" };

const LIMIT = 100;
/** Messages shown per person in the WhatsApp log. */
const PER_THREAD = 50;

function formatTs(iso: string): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("id-ID", { timeZone: "Australia/Sydney", dateStyle: "medium", timeStyle: "short" });
}

export default function LogPage({ searchParams }: PageProps<"/sb-management/admin/log">) {
  return (
    <>
      <PageTitle sub={`${PER_THREAD} pesan terakhir per orang dan ${LIMIT} pengingat terbaru. Data lengkap ada di tab LogWA dan LogPengingat.`}>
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
          <h2 className="text-lg font-semibold">Pesan WhatsApp</h2>
          {threads.length ? <span className="text-sm text-muted">{filtered ? `${shown.length} dari ${threads.length}` : threads.length} orang</span> : null}
        </div>
        <form method="get" className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center">
          <input
            type="search"
            name="q"
            defaultValue={q}
            placeholder="Cari nama atau nomor…"
            aria-label="Cari pesan"
            className={`${inputCls} sm:max-w-xs`}
          />
          <label className="inline-flex items-center gap-2 text-ink-2">
            <input type="checkbox" name="gagal" value="1" defaultChecked={failedOnly} className="size-4 accent-brand" />
            Hanya yang gagal{failedTotal ? ` (${failedTotal})` : ""}
          </label>
          <span className="flex items-center gap-3">
            <button type="submit" className={`${buttonCls("secondary")} !h-9 !px-3 text-sm`}>
              Terapkan
            </button>
            {filtered ? (
              <Link href="/sb-management/admin/log" className="text-sm font-medium text-brand underline underline-offset-2">
                Tampilkan semua
              </Link>
            ) : null}
          </span>
        </form>
        {shown.length === 0 ? (
          <Card>
            <p className="text-muted">{filtered ? "Tidak ada pesan yang cocok." : "Belum ada pesan."}</p>
          </Card>
        ) : (
          <ul className="sheet divide-y divide-line overflow-hidden">
            {shown.map((t) => (
              <li key={t.phone}>
                <Thread thread={t} open={!!only} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <Card>
        <details>
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
            <h2 className="text-lg font-semibold">Pengingat terkirim</h2>
            <span className="text-sm text-muted">{recentReminders.length ? `${recentReminders.length} terbaru · lihat` : "belum ada"}</span>
          </summary>
          {recentReminders.length === 0 ? (
            <p className="mt-3 text-muted">Belum ada pengingat.</p>
          ) : (
            <ul className="mt-3 divide-y divide-line">
              {recentReminders.map((l) => (
                <li key={l.id} className="py-3">
                  <div className="flex flex-wrap justify-between gap-2">
                    <span className="font-semibold">
                      {l.jenis === "ringkasan_admin" ? "Ringkasan admin" : (name.get(l.penyewa_id) ?? l.penyewa_id)}
                      {l.jenis === "pengingat_utang_lama" ? <span className="font-normal text-muted"> · tunggakan lama</span> : null}
                    </span>
                    <span className={`rounded-md px-2 py-0.5 text-sm ${l.status === "gagal" ? "bg-late-soft text-late-ink" : "bg-ok-soft text-ok-ink"}`}>{l.status}</span>
                  </div>
                  <div className="text-sm text-muted">
                    {formatDate(l.tanggal)}
                    {l.jumlah ? ` · ${formatMoney(l.jumlah)}` : ""}
                    {l.periode ? ` · ${l.periode}` : ""}
                    {l.catatan ? ` · ${l.catatan}` : ""}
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
function Thread({ thread: t, open = false }: { thread: WaThread; open?: boolean }) {
  const title = t.names.length ? t.names.join(" / ") : "Nomor tidak dikenal";
  const last = t.messages[t.messages.length - 1];
  return (
    <details className="group" open={open}>
      <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3.5 hover:bg-paper/60 sm:px-5">
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-semibold">{title}</span>
            {t.isAdmin ? <span className="rounded-[4px] bg-paper px-2 py-0.5 text-xs font-medium text-ink-2 ring-1 ring-line">Admin</span> : null}
            {t.errors ? (
              <span className="rounded-[4px] bg-late-soft px-2 py-0.5 text-xs font-medium text-late-ink">{t.errors} gagal</span>
            ) : null}
          </span>
          <span className="block truncate text-sm text-muted">
            +{t.phone} · {last && last.arah === "keluar" ? <Ticks m={last} compact /> : null}
            {last ? `${last.arah === "masuk" ? "" : "Bot: "}${displayText(last).replace(/\s+/g, " ")}` : ""}
          </span>
        </span>
        <span className="shrink-0 text-right text-sm text-muted">
          <span className="block">{formatTs(t.lastAt)}</span>
          <span className="block">{t.total} pesan</span>
        </span>
        <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" className="size-4 shrink-0 text-muted transition-transform group-open:rotate-180">
          <path fillRule="evenodd" d="M4.22 6.22a.75.75 0 0 1 1.06 0L8 8.94l2.72-2.72a.75.75 0 1 1 1.06 1.06l-3.25 3.25a.75.75 0 0 1-1.06 0L4.22 7.28a.75.75 0 0 1 0-1.06Z" clipRule="evenodd" />
        </svg>
      </summary>
      <div className="space-y-2 border-t border-line bg-paper/50 px-3 py-4 sm:px-5">
        {t.total > t.messages.length ? (
          <p className="text-center text-sm text-muted">{t.total - t.messages.length} pesan lebih lama ada di tab LogWA</p>
        ) : null}
        {t.messages.map((m) => (
          <Bubble key={m.id} m={m} />
        ))}
      </div>
    </details>
  );
}

function Bubble({ m }: { m: WaLog }) {
  const incoming = m.arah === "masuk";
  return (
    <div className={`flex ${incoming ? "justify-start" : "justify-end"}`}>
      <div
        className={`max-w-[85%] rounded-md px-3 py-2 ring-1 ring-inset ${
          m.status === "error" ? "bg-late-soft ring-late/30" : incoming ? "bg-white ring-line" : "bg-brand-soft ring-brand/15"
        }`}
      >
        <div className="text-[0.95rem] whitespace-pre-line [overflow-wrap:anywhere]">{displayText(m)}</div>
        <div className="mt-1 flex flex-wrap items-center gap-x-1 text-xs text-muted">
          <span>
            {incoming ? "Masuk" : "Bot"}
            {m.jenis !== "text" ? ` · ${m.jenis}` : ""} · {formatTs(m.dibuat_pada)}
          </span>
          {!incoming ? <Ticks m={m} /> : null}
        </div>
        {m.status === "error" ? <div className="mt-1 text-sm text-late-ink">Gagal: {m.catatan}</div> : null}
      </div>
    </div>
  );
}

const TICK_LABEL = { sent: "Terkirim", delivered: "Diterima", read: "Dibaca" } as const;

/**
 * WhatsApp-style ticks for a bot message: ✓ sent, ✓✓ delivered, blue ✓✓ read.
 * Meta only reports "read" when the person has read receipts on, like in
 * WhatsApp itself. Messages logged before ticks were tracked show nothing.
 */
function Ticks({ m, compact = false }: { m: WaLog; compact?: boolean }) {
  const d = deliveryOf(m);
  if (!d || d.state === "failed") return null;
  const label = TICK_LABEL[d.state];
  const when = d.at ? ` ${formatTs(d.at)}` : "";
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
