import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { buttonCls, PageTitle, Skeleton } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { readSnapshot } from "@/lib/db/store";
import { todaySydney } from "@/lib/dates";
import { buildOverview } from "@/lib/view";
import { RenterList } from "./RenterList";

export const metadata = { title: "Penyewa" };

export default function RentersPage() {
  return (
    <>
      <PageTitle
        sub="Ketuk penyewa untuk mengubah data, mencatat pembayaran, atau mencatat keluar."
        action={
          <Link href="/sb-management/admin/penyewa/baru" className={buttonCls("primary")}>
            <span aria-hidden="true" className="text-xl leading-none">+</span> Tambah penyewa
          </Link>
        }
      >
        Penyewa
      </PageTitle>
      <Suspense fallback={<Skeleton rows={5} />}>
        <Renters />
      </Suspense>
    </>
  );
}

async function Renters() {
  await requireAdmin();
  await connection();
  const snap = await readSnapshot();
  const { rows } = buildOverview(snap, todaySydney());
  const phone = new Map(snap.renters.map((r) => [r.id, r.no_wa]));
  return <RenterList rows={rows.map((r) => ({ ...r, noWa: phone.get(r.id) ?? "" }))} />;
}
