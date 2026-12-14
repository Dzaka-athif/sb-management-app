import { connection } from "next/server";
import { Suspense } from "react";
import { PageTitle, Skeleton } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { getPiketCached } from "@/lib/piket/cached";
import { kafarohPaidAction } from "../actions";
import { KafarohLists } from "./KafarohLists";

export const metadata = { title: "Kafaroh" };

export default function KafarohPage() {
  return (
    <>
      <PageTitle sub="Yang tidak melaksanakan piket bersih masjid. Mulai bulan berikutnya bot mengingatkan setiap Senin sampai mereka menjawab sudah bayar.">
        Kafaroh
      </PageTitle>
      <Suspense fallback={<Skeleton rows={4} />}>
        <Kafaroh />
      </Suspense>
    </>
  );
}

async function Kafaroh() {
  await requireAdmin();
  await connection();
  return <KafarohLists data={await getPiketCached()} paid={kafarohPaidAction} />;
}
