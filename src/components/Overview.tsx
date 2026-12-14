import type { DateStr } from "@/lib/dates";
import { monthName } from "@/lib/format";
import type { HistoryWeek, Snapshot } from "@/lib/types";
import { buildOverview } from "@/lib/view";
import { OverviewBoard } from "./OverviewBoard";
import { DateLine, PageTitle } from "./ui";

/** The renter list with its totals. Shown by the site and by the public demo; `hrefOf` gives each renter's page. */
export function Overview({ snap, history, today, hrefOf }: { snap: Snapshot; history: HistoryWeek[]; today: DateStr; hrefOf: (renterId: string) => string }) {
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
        rows={rows.map((r) => ({ ...r, href: hrefOf(r.id) }))}
        monthPayments={monthPayments.map((p) => ({ ...p, href: hrefOf(p.penyewaId) }))}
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
