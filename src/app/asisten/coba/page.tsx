import { connection } from "next/server";
import { Suspense } from "react";
import { T } from "@/components/Lang";
import { PageTitle, Skeleton } from "@/components/ui";
import { readAsisten } from "@/lib/asisten/store";
import { requireAdmin } from "@/lib/auth";
import { pageTitle } from "@/lib/i18n/server";
import { AskForm } from "./AskForm";

export const generateMetadata = () => pageTitle("Coba asisten", "Try the assistant");

export default function TryPage() {
  return (
    <>
      <PageTitle
        sub={
          <T
            id="Tanya asisten dari sini, mis. untuk menyusun pengumuman atau kalender sebelum dikirim. Jawabannya tidak dikirim ke WhatsApp; permintaannya tercatat di Aktivitas dan ikut dihitung dalam batas harian grup."
            en="Ask the assistant from here, e.g. to draft an announcement or calendar before sending it. The answer isn't sent to WhatsApp; the request is listed in Activity and counts towards the group's daily limit."
          />
        }
      >
        <T id="Coba asisten" en="Try the assistant" />
      </PageTitle>
      <Suspense fallback={<Skeleton rows={4} />}>
        <Try />
      </Suspense>
    </>
  );
}

async function Try() {
  await requireAdmin();
  await connection();
  const data = await readAsisten({ withLogs: false });
  const groups = [...data.groups].sort((a, b) => Number(b.aktif) - Number(a.aktif)).map((g) => ({ id: g.id, nama: g.nama }));
  return <AskForm groups={groups} defaultGroup={data.groups.find((g) => g.aktif)?.id ?? ""} />;
}
