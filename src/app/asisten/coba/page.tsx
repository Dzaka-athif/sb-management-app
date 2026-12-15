import { connection } from "next/server";
import { Suspense } from "react";
import { PageTitle, Skeleton } from "@/components/ui";
import { readAsisten } from "@/lib/asisten/store";
import { requireAdmin } from "@/lib/auth";
import { AskForm } from "./AskForm";

export const metadata = { title: "Coba asisten" };

export default function TryPage() {
  return (
    <>
      <PageTitle sub="Tanya asisten dari sini, mis. untuk menyusun pengumuman atau kalender sebelum dikirim. Jawabannya tidak dikirim ke WhatsApp; permintaannya tercatat di Aktivitas dan ikut dihitung dalam batas harian grup.">Coba asisten</PageTitle>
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
