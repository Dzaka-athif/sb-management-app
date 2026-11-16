import { connection } from "next/server";
import { Suspense } from "react";
import { BackLink, FormCard, PageTitle, Skeleton } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { readSnapshot } from "@/lib/db/store";
import { RenterForm } from "../RenterForm";

export const metadata = { title: "Tambah penyewa" };

export default function NewRenterPage() {
  return (
    <>
      <BackLink href="/sb-management/admin/penyewa">Semua penyewa</BackLink>
      <PageTitle sub="Penyewa baru langsung muncul di halaman ringkasan.">Tambah penyewa</PageTitle>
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
