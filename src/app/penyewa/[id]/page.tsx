import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { PaymentHistory, StatusBlock, WeekGrid } from "@/components/RenterDetail";
import { Skeleton } from "@/components/ui";
import { computeStatus } from "@/lib/billing/engine";
import { getSnapshotCached } from "@/lib/db/cached";
import { todaySydney } from "@/lib/dates";
import { roomLabel } from "@/lib/view";

export const metadata = { title: "Detail penyewa" };

export default function RenterPage({ params }: PageProps<"/penyewa/[id]">) {
  return (
    <>
      <Link href="/" className="mb-3 inline-block text-brand underline-offset-2 hover:underline">
        ← Kembali ke ringkasan
      </Link>
      <Suspense fallback={<Skeleton rows={4} />}>
        <RenterDetail params={params} />
      </Suspense>
    </>
  );
}

async function RenterDetail({ params }: { params: PageProps<"/penyewa/[id]">["params"] }) {
  const { id } = await params;
  await connection();
  const snap = await getSnapshotCached();
  const renter = snap.renters.find((r) => r.id === decodeURIComponent(id));
  if (!renter) notFound();
  const today = todaySydney();
  const status = computeStatus(renter, snap.payments, today, 2);
  const payments = snap.payments.filter((p) => p.penyewa_id === renter.id);

  return (
    <div className="space-y-4">
      <StatusBlock renter={renter} status={status} room={roomLabel(renter, snap.rooms)} />
      <WeekGrid renter={renter} status={status} />
      <PaymentHistory payments={payments} />
    </div>
  );
}
