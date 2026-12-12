import { connection } from "next/server";
import { Suspense } from "react";
import { OverviewBoard } from "@/components/OverviewBoard";
import { DateLine, PageTitle, Skeleton } from "@/components/ui";
import { StripLegend } from "@/components/WeekStrip";
import { getSnapshotCached } from "@/lib/db/cached";
import { todaySydney } from "@/lib/dates";
import { monthName } from "@/lib/format";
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
  const { rows, summaries, monthPayments } = buildOverview(snap, today);
  const [all, ...houses] = summaries;
  // "Belum dibayar" counts everyone, including moved-out renters who still owe.
  const oldDebt = Math.round(rows.reduce((sum, r) => sum + r.oldDebt, 0) * 100) / 100;

  return (
    <>
      <PageTitle
        sub={<DateLine date={today}>Ketuk angka untuk rinciannya</DateLine>}
        action={<StripLegend states={["lunas", "sebagian", "belum", "berjalan"]} className="sm:justify-end" />}
      >
        Status sewa
      </PageTitle>
      <OverviewBoard
        rows={rows}
        monthPayments={monthPayments}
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
