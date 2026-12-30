import { connection } from "next/server";
import { Suspense } from "react";
import { T } from "@/components/Lang";
import { BackLink, FormCard, PageTitle, Skeleton } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { readSnapshot } from "@/lib/db/store";
import { pageTitle } from "@/lib/i18n/server";
import { RenterForm } from "../RenterForm";

export const generateMetadata = () => pageTitle("Tambah penyewa", "Add renter");

export default function NewRenterPage() {
  return (
    <>
      <BackLink href="/sb-management/admin/penyewa"><T id="Semua penyewa" en="All renters" /></BackLink>
      <PageTitle sub={<T id="Penyewa baru langsung muncul di halaman ringkasan." en="New renters show up on the overview right away." />}>
        <T id="Tambah penyewa" en="Add renter" />
      </PageTitle>
      <Suspense fallback={<Skeleton rows={4} />}>
        <NewRenter />
      </Suspense>
    </>
  );
}

async function NewRenter() {
  await requireAdmin();
  await connection();
  const snap = await readSnapshot();
  return (
    <FormCard>
      <RenterForm rooms={snap.rooms} />
    </FormCard>
  );
}
