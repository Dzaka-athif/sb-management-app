import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Card, PageTitle, SectionTitle, Skeleton, StatusBadge } from "@/components/ui";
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
    <div className="space-y-10">
      <section>
        <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-white">
          {rows.map((r) => (
            <li key={r.id}>
              <Link
                href={`/admin/penyewa/${r.id}`}
                className="flex flex-col gap-2 px-4 py-3.5 hover:bg-paper sm:flex-row sm:items-center sm:justify-between sm:gap-3"
              >
                <div className="min-w-0">
                  <div className="font-semibold">{r.nama}</div>
                  <div className="text-sm text-muted">
                    {r.rumah} – {r.kamar} · {formatMoney(r.tarif)}/mgg · {phone.get(r.id) ? `+${phone.get(r.id)}` : "tanpa nomor WA"}
                  </div>
                </div>
                <div className="shrink-0">
                  <StatusBadge status={r.status} detail={r.overdue > 0 ? formatMoney(r.overdue) : undefined} />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </section>
      <Card>
        <SectionTitle>Tambah penyewa</SectionTitle>
        <RenterForm rooms={snap.rooms} />
      </Card>
    </div>
  );
}
