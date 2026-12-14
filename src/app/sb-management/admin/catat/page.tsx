import { connection } from "next/server";
import { Suspense } from "react";
import { PageTitle, Skeleton } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { todaySydney } from "@/lib/dates";
import { readSnapshot } from "@/lib/db/store";
import { recordPaymentAction } from "../actions";
import { RecordForm } from "./RecordForm";

export const metadata = { title: "Catat pembayaran" };

export default function RecordPaymentPage({ searchParams }: PageProps<"/sb-management/admin/catat">) {
  return (
    <>
      <PageTitle sub="Sama dengan perintah WhatsApp “cash”. Pembayaran langsung disetujui.">Catat pembayaran</PageTitle>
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
