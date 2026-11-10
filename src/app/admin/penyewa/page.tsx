import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Card, PageTitle, Skeleton, StatusBadge } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { readSnapshot } from "@/lib/db/store";
import { todaySydney } from "@/lib/dates";
import { formatMoney } from "@/lib/format";
import { buildOverview } from "@/lib/view";
import { RenterForm } from "./RenterForm";

export const metadata = { title: "Penyewa" };

export default function RentersPage() {
  return (
    <>
      <PageTitle sub="Tambah, ubah, atau catat keluar. Nomor WA hanya terlihat di halaman admin.">Penyewa</PageTitle>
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

  return (
    <div className="space-y-5">
      <Card>
        <ul className="divide-y divide-line">
          {rows.map((r) => (
            <li key={r.id}>
              <Link href={`/admin/penyewa/${r.id}`} className="flex items-center justify-between gap-3 py-3 hover:bg-paper">
                <div>
                  <div className="font-semibold">{r.nama}</div>
                  <div className="text-sm text-muted">
                    {r.rumah} – {r.kamar} · {formatMoney(r.tarif)}/mgg · {phone.get(r.id) ? `+${phone.get(r.id)}` : "tanpa nomor WA"}
                  </div>
                </div>
                <StatusBadge status={r.status} detail={r.overdue > 0 ? formatMoney(r.overdue) : undefined} />
              </Link>
            </li>
          ))}
        </ul>
      </Card>
      <Card>
        <h2 className="mb-3 text-lg font-bold">Tambah penyewa</h2>
        <RenterForm rooms={snap.rooms} />
      </Card>
    </div>
  );
}
