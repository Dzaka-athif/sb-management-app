import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { PaymentHistory, StatusBlock, WeekGrid } from "@/components/RenterDetail";
import { Skeleton } from "@/components/ui";
import { applyOldDebtPayments } from "@/lib/history";
import { computeStatus } from "@/lib/billing/engine";
import { getHistoryCached, getSnapshotCached } from "@/lib/db/cached";
import { todaySydney } from "@/lib/dates";
import { roomLabel } from "@/lib/view";

export const metadata = { title: "Detail penyewa" };

export default function RenterPage({ params }: PageProps<"/sb-management/penyewa/[id]">) {
  return (
    <>
      <Suspense fallback={<Skeleton rows={4} />}>
        <RenterDetail params={params} />
      </Suspense>
    </>
  );
}

async function RenterDetail({ params }: { params: PageProps<"/sb-management/penyewa/[id]">["params"] }) {
  const { id } = await params;
  await connection();
  const snap = await getSnapshotCached();
  const renter = snap.renters.find((r) => r.id === decodeURIComponent(id));
  if (!renter) notFound();
  const today = todaySydney();
  const status = computeStatus(renter, snap.payments, today, 2);
  const payments = snap.payments.filter((p) => p.penyewa_id === renter.id);
  const history = applyOldDebtPayments(await getHistoryCached(renter.id), payments);

  return (
    <div className="space-y-12">
      <StatusBlock renter={renter} status={status} room={roomLabel(renter, snap.rooms)} back={{ href: "/sb-management", label: "Ringkasan" }} bleed="page" />
      <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <WeekGrid renter={renter} status={status} history={history} />
        <PaymentHistory payments={payments} />
      </div>
    </div>
  );
}
