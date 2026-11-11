import { connection } from "next/server";
import { Suspense } from "react";
import { Card, PageTitle, Skeleton } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { readReminderLogs, readSnapshot, readWaLogs } from "@/lib/db/store";
import { formatDate, formatMoney } from "@/lib/format";

export const metadata = { title: "Log" };

const LIMIT = 100;

function formatTs(iso: string): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("id-ID", { timeZone: "Australia/Sydney", dateStyle: "medium", timeStyle: "short" });
}

export default function LogPage() {
  return (
    <>
      <PageTitle sub={`${LIMIT} entri terbaru. Data lengkap ada di tab LogPengingat dan LogWA.`}>Log</PageTitle>
      <Suspense fallback={<Skeleton rows={4} />}>
        <Logs />
      </Suspense>
    </>
  );
}

async function Logs() {
  await requireAdmin();
  await connection();
  const [reminders, wa, snap] = await Promise.all([readReminderLogs(), readWaLogs(), readSnapshot()]);
  const name = new Map(snap.renters.map((r) => [r.id, r.nama]));
  const recentReminders = [...reminders].reverse().slice(0, LIMIT);
  const recentWa = [...wa].reverse().slice(0, LIMIT);

  return (
    <div className="space-y-10">
      <Card>
        <h2 className="mb-3 text-lg font-semibold">Pengingat terkirim</h2>
        {recentReminders.length === 0 ? (
          <p className="text-muted">Belum ada pengingat.</p>
        ) : (
          <ul className="divide-y divide-line">
            {recentReminders.map((l) => (
              <li key={l.id} className="py-3">
                <div className="flex flex-wrap justify-between gap-2">
                  <span className="font-semibold">
                    {l.jenis === "ringkasan_admin" ? "Ringkasan admin" : (name.get(l.penyewa_id) ?? l.penyewa_id)}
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
      </Card>
      <Card>
        <h2 className="mb-3 text-lg font-semibold">Pesan WhatsApp</h2>
        {recentWa.length === 0 ? (
          <p className="text-muted">Belum ada pesan.</p>
        ) : (
          <ul className="divide-y divide-line">
            {recentWa.map((l) => (
              <li key={l.id} className="py-3">
                <div className="flex flex-wrap justify-between gap-2 text-sm">
                  <span className="font-semibold">
                    {l.arah === "masuk" ? "← dari" : "→ ke"} +{l.no_wa} · {l.jenis}
                  </span>
                  <span className="text-muted">{formatTs(l.dibuat_pada)}</span>
                </div>
                <div className="whitespace-pre-line break-words">{l.isi}</div>
                {l.status === "error" ? <div className="text-sm text-late">Error: {l.catatan}</div> : null}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
