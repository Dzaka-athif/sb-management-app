import { connection } from "next/server";
import { Suspense } from "react";
import { T } from "@/components/Lang";
import { PageTitle, Skeleton } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { todaySydney } from "@/lib/dates";
import { readSnapshot } from "@/lib/db/store";
import { pageTitle } from "@/lib/i18n/server";
import { recordPaymentAction } from "../actions";
import { RecordForm } from "./RecordForm";

export const generateMetadata = () => pageTitle("Catat pembayaran", "Record a payment");

export default function RecordPaymentPage({ searchParams }: PageProps<"/sb-management/admin/catat">) {
  return (
    <>
      <PageTitle
        sub={
          <T
            id="Sama dengan perintah WhatsApp “cash”. Pembayaran langsung disetujui."
            en="Same as the WhatsApp command “cash”. The payment is approved right away."
          />
        }
      >
        <T id="Catat pembayaran" en="Record a payment" />
      </PageTitle>
      <Suspense fallback={<Skeleton rows={2} />}>
        <Form searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Form({ searchParams }: { searchParams: PageProps<"/sb-management/admin/catat">["searchParams"] }) {
  await requireAdmin();
  await connection();
  const sp = await searchParams;
  const preselect = typeof sp.penyewa === "string" ? sp.penyewa : "";
  return <RecordForm snap={await readSnapshot()} today={todaySydney()} preselect={preselect} action={recordPaymentAction} />;
}
