import { connection } from "next/server";
import { Suspense } from "react";
import { T } from "@/components/Lang";
import { PageTitle, Skeleton } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { todaySydney } from "@/lib/dates";
import { getLang, getT } from "@/lib/i18n/server";
import { getPiketCached } from "@/lib/piket/cached";
import { approveAction, createDraftAction, createKhotbahAction, markAction, setAttendanceAction } from "./actions";
import { PiketWeek } from "./PiketWeek";

export const generateMetadata = async () => ({ title: { absolute: (await getT())("Pengingat", "Reminders") } });

export default function AnnouncementsPage() {
  return (
    <Suspense
      fallback={
        <>
          <PageTitle>
            <T id="Minggu ini" en="This week" />
          </PageTitle>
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
      lang={await getLang()}
    />
  );
}
