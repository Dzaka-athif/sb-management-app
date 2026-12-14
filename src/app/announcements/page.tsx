import { connection } from "next/server";
import { Suspense } from "react";
import { PageTitle, Skeleton } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { todaySydney } from "@/lib/dates";
import { getPiketCached } from "@/lib/piket/cached";
import { approveAction, createDraftAction, createKhotbahAction, markAction, setAttendanceAction } from "./actions";
import { PiketWeek } from "./PiketWeek";

export const metadata = { title: { absolute: "Piket & Pengumuman" } };

export default function AnnouncementsPage() {
  return (
    <Suspense
      fallback={
        <>
          <PageTitle>Minggu ini</PageTitle>
          <Skeleton rows={5} />
        </>
      }
    >
      <Overview />
    </Suspense>
  );
}

async function Overview() {
  await requireAdmin();
  await connection();
  return (
    <PiketWeek
      data={await getPiketCached()}
      today={todaySydney()}
      base="/announcements"
      actions={{ approve: approveAction, mark: markAction, attendance: setAttendanceAction, draft: createDraftAction, khotbah: createKhotbahAction }}
    />
  );
}
