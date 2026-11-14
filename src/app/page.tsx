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
  // Everyone counted in "Belum dibayar", including moved-out renters who still owe.
  const late = rows.filter((r) => r.overdue > 0);
  const withOldDebt = rows.filter((r) => r.oldDebt > 0);
  const oldDebtTotal = rows.reduce((sum, r) => sum + r.oldDebt, 0);
  const unpaidTotal = Math.round((all.totalOverdue + oldDebtTotal) * 100) / 100;
  const names = (list: typeof rows) =>
    list.length ? ` · ${list.map((r) => r.nama.split(" ")[0] + (r.status === "keluar" ? " (keluar)" : "")).join(", ")}` : "";

  return (
    <>
      <PageTitle sub={`Per ${formatDateLong(today)} · ketuk nama untuk melihat detail`}>Status sewa</PageTitle>
      <div className="space-y-8">
        {/* One summary card (after Mercury's account summary), cells split by hairlines. */}
        <Panel className="grid grid-cols-2 gap-px overflow-hidden !bg-line lg:grid-cols-4">
          <Summary
            label="Belum dibayar"
            value={formatMoney(unpaidTotal)}
            tone={unpaidTotal > 0 ? "late" : "ok"}
            note={
              unpaidTotal > 0 ? (
                <>
                  <div>
                    Tunggakan baru <span className="tabular font-medium text-ink-2">{formatMoney(all.totalOverdue)}</span>
                    {names(late)}
                  </div>
                  <div>
                    Tunggakan lama <span className="tabular font-medium text-ink-2">{formatMoney(oldDebtTotal)}</span>
                    {names(withOldDebt)}
                  </div>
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
          <h2 className="mb-3 text-lg font-semibold">Penyewa</h2>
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
  const color = tone === "late" ? "text-late" : tone === "ok" ? "text-ok" : tone === "wait" ? "text-wait" : "text-ink";
  return (
    <div className="min-w-0 bg-white p-4 sm:p-5">
      <div className="text-sm text-muted">{label}</div>
      <div className={`tabular mt-1 text-2xl font-semibold tracking-tight sm:text-[1.75rem] ${color}`}>{value}</div>
      {note ? <div className="mt-1 text-sm leading-snug text-muted">{note}</div> : null}
    </div>
  );
}
