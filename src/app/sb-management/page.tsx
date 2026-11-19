import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { OverviewTable } from "@/components/OverviewTable";
import { PageTitle, Panel, Skeleton } from "@/components/ui";
import { getSnapshotCached } from "@/lib/db/cached";
import { todaySydney } from "@/lib/dates";
import { formatDateLong, formatMoney } from "@/lib/format";
import { buildOverview } from "@/lib/view";

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <>
          <PageTitle>Status sewa</PageTitle>
          <Skeleton rows={6} />
        </>
      }
    >
      <Overview />
    </Suspense>
  );
}

async function Overview() {
  await connection();
  const snap = await getSnapshotCached();
  const today = todaySydney();
  const { rows, summaries } = buildOverview(snap, today);
  const [all, ...houses] = summaries;
  // "Belum dibayar" counts everyone, including moved-out renters who still owe.
  const oldDebtTotal = rows.reduce((sum, r) => sum + r.oldDebt, 0);
  const unpaidTotal = Math.round((all.totalOverdue + oldDebtTotal) * 100) / 100;

  return (
    <>
      <PageTitle sub={`Per ${formatDateLong(today)} · ketuk nama untuk melihat detail`}>Status sewa</PageTitle>
      <div className="space-y-8">
        {/* One ruled summary, like the totals line of a passbook: label, then the printed figure. */}
        <Panel className="grid divide-y divide-line lg:grid-cols-2 lg:divide-y-0 lg:[&>*]:border-line lg:[&>*:nth-child(-n+2)]:border-b lg:[&>*:nth-child(odd)]:border-r">
          <Summary
            label="Belum dibayar"
            value={formatMoney(unpaidTotal)}
            tone={unpaidTotal > 0 ? "late" : "ok"}
            note={
              unpaidTotal > 0 ? (
                <>
                  <span className="whitespace-nowrap">Baru <span className="tabular">{formatMoney(all.totalOverdue)}</span></span> ·{" "}
                  <span className="whitespace-nowrap">Lama <span className="tabular">{formatMoney(oldDebtTotal)}</span></span>
                </>
              ) : (
                "Alhamdulillah, semua lunas"
              )
            }
          />
          <Summary label="Terkumpul bulan ini" value={formatMoney(all.collectedThisMonth)} note="Pembayaran yang sudah disetujui" />
          <Summary
            label="Penyewa aktif"
            value={all.activeRenters}
            note={houses.map((h) => `${h.key}: ${h.activeRenters}`).join(" · ")}
          />
          <Summary
            label="Menunggu verifikasi"
            value={all.pendingCount}
            tone={all.pendingCount > 0 ? "wait" : undefined}
            note={all.pendingCount > 0 ? "Bukti transfer belum dicek" : "Tidak ada"}
          />
        </Panel>

        <section>
          <h2 className="mb-3 text-lg font-bold text-sampul">Penyewa</h2>
          <OverviewTable rows={rows} />
        </section>
      </div>
    </>
  );
}

function Summary({
  label,
  value,
  note,
  tone,
}: {
  label: string;
  value: ReactNode;
  note?: ReactNode;
  tone?: "late" | "ok" | "wait";
}) {
  const color = tone === "late" ? "text-late" : tone === "ok" ? "text-ok" : tone === "wait" ? "text-wait" : "text-figure";
  return (
    <div className="flex min-w-0 items-baseline justify-between gap-4 px-4 py-3.5 sm:px-5">
      <div className="min-w-0">
        <div className="font-semibold text-ink-2">{label}</div>
        {note ? <div className="text-[0.95rem] leading-snug text-muted">{note}</div> : null}
      </div>
      <div className={`tabular shrink-0 text-[1.6rem] leading-tight font-bold sm:text-[1.8rem] ${color}`}>{value}</div>
    </div>
  );
}
