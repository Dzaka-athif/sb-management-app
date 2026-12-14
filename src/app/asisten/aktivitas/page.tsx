import { connection } from "next/server";
import { Suspense } from "react";
import { PageTitle, Skeleton } from "@/components/ui";
import { isPrivateChatId } from "@/lib/asisten/schema";
import { readAsisten } from "@/lib/asisten/store";
import { requireAdmin } from "@/lib/auth";
import { ActivityList, SHOWN } from "./ActivityList";

export const metadata = { title: "Aktivitas" };

export default function ActivityPage() {
  return (
    <>
      <PageTitle sub={`Permintaan ke asisten dan jawabannya, terbaru di atas (${SHOWN} terakhir).`}>Aktivitas</PageTitle>
      <Suspense fallback={<Skeleton rows={6} />}>
        <Activity />
      </Suspense>
    </>
  );
}

async function Activity() {
  await requireAdmin();
  await connection();
  const data = await readAsisten();
  const name = (id: string) => (isPrivateChatId(id) ? "Chat pribadi" : data.groups.find((g) => g.id === id)?.nama || (id.endsWith("@g.us") ? id : "Grup percobaan"));
  return <ActivityList all={data.logs} name={name} />;
}
