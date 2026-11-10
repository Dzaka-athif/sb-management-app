import { connection } from "next/server";
import { Suspense } from "react";
import { OverviewTable } from "@/components/OverviewTable";
import { Card, PageTitle, Skeleton, Stat } from "@/components/ui";
import { getSnapshotCached } from "@/lib/db/cached";
import { todaySydney } from "@/lib/dates";
import { formatDateLong, formatMoney } from "@/lib/format";
import { buildOverview } from "@/lib/view";

export default function HomePage() {
  return (
    <>
      <PageTitle sub="Status pembayaran sewa semua penghuni. Ketuk nama untuk melihat detail.">Ringkasan</PageTitle>
      <Suspense fallback={<Skeleton rows={6} />}>
        <Overview />
      </Suspense>
    </>
  );
}

async function Overview() {
  await connection();
  const snap = await getSnapshotCached();
  const today = todaySydney();
  const { rows, summaries } = buildOverview(snap, today);
  const [all, ...houses] = summaries;

  return (
    <div className="space-y-5">
      <p className="text-muted">Per {formatDateLong(today)}</p>
      <Card>
        <h2 className="mb-3 text-lg font-bold">Semua rumah</h2>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Stat label="Penyewa aktif" value={all.activeRenters} />
          <Stat label="Terlambat" value={all.lateCount} tone={all.lateCount ? "late" : "ok"} />
          <Stat label="Total tunggakan" value={formatMoney(all.totalOverdue)} tone={all.totalOverdue ? "late" : "ok"} />
          <Stat label="Terkumpul bulan ini" value={formatMoney(all.collectedThisMonth)} />
        </div>
      </Card>
      <div className="grid gap-3 sm:grid-cols-2">
        {houses.map((h) => (
          <Card key={h.key}>
            <h2 className="mb-2 text-lg font-bold">{h.key}</h2>
            <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-base">
              <dt className="text-muted">Penyewa aktif</dt>
              <dd className="tabular text-right font-semibold">{h.activeRenters}</dd>
              <dt className="text-muted">Terlambat</dt>
              <dd className={`tabular text-right font-semibold ${h.lateCount ? "text-late" : ""}`}>{h.lateCount}</dd>
              <dt className="text-muted">Tunggakan</dt>
              <dd className={`tabular text-right font-semibold ${h.totalOverdue ? "text-late" : ""}`}>
                {formatMoney(h.totalOverdue)}
              </dd>
              <dt className="text-muted">Terkumpul bulan ini</dt>
              <dd className="tabular text-right font-semibold">{formatMoney(h.collectedThisMonth)}</dd>
            </dl>
          </Card>
        ))}
      </div>
      <div>
        <h2 className="mb-3 text-xl font-bold">Daftar penyewa</h2>
        <OverviewTable rows={rows} />
      </div>
    </div>
  );
}
