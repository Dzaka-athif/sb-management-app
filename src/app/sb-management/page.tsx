import { Suspense } from "react";
import { OverviewBoard } from "@/components/OverviewBoard";
import { DateLine, PageTitle, Skeleton } from "@/components/ui";
import { requireViewer } from "@/lib/auth";
import { getAllHistoryCached, getSnapshotCached } from "@/lib/db/cached";
import { todaySydney } from "@/lib/dates";
import { monthName } from "@/lib/format";
import { renterPath } from "@/lib/renter-link";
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
  await requireViewer();
  const [snap, history] = await Promise.all([getSnapshotCached(), getAllHistoryCached()]);
  const today = todaySydney();
  const { rows, summaries, monthPayments } = buildOverview(snap, today, history);
  const [all, ...houses] = summaries;
  // "Belum dibayar" counts everyone, including moved-out renters who still owe.
  const oldDebt = Math.round(rows.reduce((sum, r) => sum + r.oldDebt, 0) * 100) / 100;

  return (
    <>
      <PageTitle
        sub={<DateLine date={today}>Ketuk angka untuk rinciannya</DateLine>}
      >
        Status sewa
      </PageTitle>
      <OverviewBoard
        rows={rows.map((r) => ({ ...r, href: renterPath(r) }))}
        monthPayments={monthPayments.map((p) => ({ ...p, href: renterPath({ id: p.penyewaId }) }))}
        monthLabel={`${monthName(Number(today.slice(5, 7)) - 1)} ${today.slice(0, 4)}`}
        totals={{
          overdue: all.totalOverdue,
          oldDebt,
          collected: all.collectedThisMonth,
          active: all.activeRenters,
          pending: all.pendingCount,
          houses: houses.map((h) => ({ key: h.key as "SB3" | "SB7", active: h.activeRenters, collected: h.collectedThisMonth })),
        }}
      />
    </>
  );
}
