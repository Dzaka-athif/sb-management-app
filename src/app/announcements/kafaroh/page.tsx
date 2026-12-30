import { connection } from "next/server";
import { Suspense } from "react";
import { T } from "@/components/Lang";
import { PageTitle, Skeleton } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { getLang, pageTitle } from "@/lib/i18n/server";
import { getPiketCached } from "@/lib/piket/cached";
import { kafarohPaidAction } from "../actions";
import { KafarohLists } from "./KafarohLists";

export const generateMetadata = () => pageTitle("Kafaroh", "Kafaroh");

export default function KafarohPage() {
  return (
    <>
      <PageTitle sub={
          <T
            id="Yang tidak melaksanakan piket bersih masjid. Mulai bulan berikutnya bot mengingatkan setiap Senin sampai mereka menjawab sudah bayar."
            en="Those who missed a masjid cleaning duty. From the next month the bot reminds them every Monday until they answer that they have paid."
          />
        }>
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
  return <KafarohLists data={await getPiketCached()} paid={kafarohPaidAction} lang={await getLang()} />;
}
