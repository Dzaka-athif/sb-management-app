import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { OverviewTable } from "@/components/OverviewTable";
import { Banner, PageTitle, Panel, Skeleton, Stat } from "@/components/ui";
import { getSnapshotCached } from "@/lib/db/cached";
import { todaySydney } from "@/lib/dates";
import { formatDateLong, formatMoney } from "@/lib/format";
import { buildOverview } from "@/lib/view";

export default function HomePage() {
  return (
    <>
      <PageTitle sub="Status pembayaran sewa semua penghuni. Ketuk nama untuk melihat detail.">Status sewa</PageTitle>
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

  const late = rows.filter((r) => r.status !== "keluar" && r.overdue > 0);

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        {all.lateCount > 0 ? (
          <Banner tone="late" title={`${all.lateCount} penyewa terlambat · ${formatMoney(all.totalOverdue)}`}>
            {late.map((r) => r.nama.split(" ")[0]).join(", ")}
          </Banner>
        ) : (
          <Banner tone="ok" title="Semua penyewa lunas">
            Alhamdulillah, tidak ada tunggakan per {formatDateLong(today)}.
          </Banner>
        )}
        {all.pendingCount > 0 ? (
          <Banner tone="wait" title={`${all.pendingCount} bukti transfer menunggu verifikasi`} />
        ) : null}
      </div>

      <section>
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-semibold">Semua rumah</h2>
          <p className="text-muted">Per {formatDateLong(today)}</p>
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Penyewa aktif" value={all.activeRenters} />
          <Stat label="Terlambat" value={all.lateCount} tone={all.lateCount ? "late" : "ok"} />
          <Stat label="Total tunggakan" value={formatMoney(all.totalOverdue)} tone={all.totalOverdue ? "late" : "ok"} />
          <Stat label="Terkumpul bulan ini" value={formatMoney(all.collectedThisMonth)} />
        </div>
      </section>

      <section>
        <h2 className="mb-3 text-lg font-semibold">Penyewa</h2>
        <OverviewTable rows={rows} />
      </section>

      <section className="grid gap-3 sm:grid-cols-2">
        {houses.map((h) => (
          <Panel key={h.key} className="p-4">
            <div className="mb-2 flex items-baseline justify-between gap-2">
              <h2 className="text-lg font-semibold">{h.key}</h2>
              <span className="text-[0.95rem] text-muted">{h.activeRenters} penyewa aktif</span>
            </div>
            <dl className="divide-y divide-line">
              <Row label="Terlambat" value={h.lateCount} late={h.lateCount > 0} />
              <Row label="Tunggakan" value={formatMoney(h.totalOverdue)} late={h.totalOverdue > 0} />
              <Row label="Terkumpul bulan ini" value={formatMoney(h.collectedThisMonth)} />
            </dl>
          </Panel>
        ))}
      </section>
    </div>
  );
}

function Row({ label, value, late = false }: { label: string; value: ReactNode; late?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-2.5">
      <dt className="text-muted">{label}</dt>
      <dd className={`tabular font-semibold ${late ? "text-late" : ""}`}>{value}</dd>
    </div>
  );
}
