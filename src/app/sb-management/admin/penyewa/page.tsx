import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { T } from "@/components/Lang";
import { buttonCls, PageTitle, Skeleton } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { readSnapshot } from "@/lib/db/store";
import { todaySydney } from "@/lib/dates";
import { pageTitle } from "@/lib/i18n/server";
import { buildOverview } from "@/lib/view";
import { RenterList } from "./RenterList";

export const generateMetadata = () => pageTitle("Penyewa", "Renters");

export default function RentersPage() {
  return (
    <>
      <PageTitle
        sub={
          <T
            id="Ketuk penyewa untuk mengubah data, mencatat pembayaran, atau mencatat keluar."
            en="Tap a renter to edit their details, record a payment, or record a move-out."
          />
        }
        action={
          <Link href="/sb-management/admin/penyewa/baru" className={buttonCls("primary")}>
            <span aria-hidden="true" className="text-xl leading-none">+</span> <T id="Tambah penyewa" en="Add renter" />
          </Link>
        }
      >
        <T id="Penyewa" en="Renters" />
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
