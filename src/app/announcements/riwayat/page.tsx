import { connection } from "next/server";
import { Suspense } from "react";
import { T } from "@/components/Lang";
import { PageTitle, Panel, Skeleton } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { getLang, pageTitle } from "@/lib/i18n/server";
import { translator } from "@/lib/i18n/shared";
import { getPiketCached } from "@/lib/piket/cached";
import { approveAction, markAction, setAttendanceAction } from "../actions";
import { WeekCard } from "../WeekCard";

export const generateMetadata = () => pageTitle("Riwayat", "History");

export default function HistoryPage() {
  return (
    <>
      <PageTitle sub={
          <T
            id="Jadwal yang sudah dibuat, terbaru di atas, dengan jawaban sudah/belum dari petugas."
            en="Schedules already made, newest first, with the done / not done answers from the people on duty."
          />
        }><T id="Riwayat" en="History" /></PageTitle>
      <Suspense fallback={<Skeleton rows={5} />}>
        <History />
      </Suspense>
    </>
  );
}

async function History() {
  await requireAdmin();
  await connection();
  const lang = await getLang();
  const data = await getPiketCached();
  const records = [...data.records].sort((a, b) => b.tanggal.localeCompare(a.tanggal) || b.dibuat_pada.localeCompare(a.dibuat_pada)).slice(0, 30);
  if (!records.length) return <Panel className="px-4 py-6 text-muted sm:px-6">{translator(lang)("Belum ada jadwal.", "No schedules yet.")}</Panel>;
  return (
    <div className="space-y-4">
      {records.map((r) => (
        <WeekCard key={r.id} data={data} rec={r} actions={{ approve: approveAction, mark: markAction, attendance: setAttendanceAction }} lang={lang} />
      ))}
    </div>
  );
}
