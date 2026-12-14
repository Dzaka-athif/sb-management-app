import { connection } from "next/server";
import { Suspense } from "react";
import { PageTitle, Panel, Skeleton } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { getPiketCached } from "@/lib/piket/cached";
import { approveAction, markAction, setAttendanceAction } from "../actions";
import { WeekCard } from "../WeekCard";

export const metadata = { title: "Riwayat" };

export default function HistoryPage() {
  return (
    <>
      <PageTitle sub="Jadwal yang sudah dibuat, terbaru di atas, dengan jawaban sudah/belum dari petugas.">Riwayat</PageTitle>
      <Suspense fallback={<Skeleton rows={5} />}>
        <History />
      </Suspense>
    </>
  );
}

async function History() {
  await requireAdmin();
  await connection();
  const data = await getPiketCached();
  const records = [...data.records].sort((a, b) => b.tanggal.localeCompare(a.tanggal) || b.dibuat_pada.localeCompare(a.dibuat_pada)).slice(0, 30);
  if (!records.length) return <Panel className="px-4 py-6 text-muted sm:px-6">Belum ada jadwal.</Panel>;
  return (
    <div className="space-y-4">
      {records.map((r) => (
        <WeekCard key={r.id} data={data} rec={r} actions={{ approve: approveAction, mark: markAction, attendance: setAttendanceAction }} />
      ))}
    </div>
  );
}
