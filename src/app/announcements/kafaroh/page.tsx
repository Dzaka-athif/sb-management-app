import { connection } from "next/server";
import { Suspense } from "react";
import { ActionForm } from "@/components/ActionForm";
import { PageTitle, Panel, Skeleton } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { addDays } from "@/lib/dates";
import { getPiketCached } from "@/lib/piket/cached";
import { weekendPanjang } from "@/lib/piket/messages";
import { displayName } from "@/lib/piket/people";
import type { Attendance } from "@/lib/piket/types";
import { kafarohPaidAction } from "../actions";

export const metadata = { title: "Kafaroh" };

export default function KafarohPage() {
  return (
    <>
      <PageTitle sub="Yang tidak melaksanakan piket bersih masjid. Mulai bulan berikutnya bot mengingatkan setiap Senin sampai mereka menjawab sudah bayar.">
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
  const data = await getPiketCached();
  const sort = (list: Attendance[]) => [...list].sort((a, b) => b.tanggal.localeCompare(a.tanggal));
  const open = sort(data.attendance.filter((a) => a.kafaroh === "perlu"));
  const paid = sort(data.attendance.filter((a) => a.kafaroh === "lunas")).slice(0, 30);
  const row = (a: Attendance, action: boolean) => (
    <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
      <div className="min-w-0">
        <div className="font-semibold">{displayName(data.people, a.nama)}</div>
        <div className="text-sm text-muted">
          Weekend {weekendPanjang(a.tanggal, addDays(a.tanggal, 1))}
          {a.catatan ? ` · ${a.catatan}` : ""}
          {a.kafaroh_lunas_pada ? ` · lunas ${a.kafaroh_lunas_pada}` : a.kafaroh_diingatkan ? ` · terakhir diingatkan ${a.kafaroh_diingatkan}` : ""}
        </div>
      </div>
      {action ? (
        <ActionForm action={kafarohPaidAction} submitLabel="Tandai lunas" pendingLabel="…" variant="secondary" layout="button">
          <input type="hidden" name="id" value={a.id} />
        </ActionForm>
      ) : null}
    </li>
  );
  return (
    <div className="space-y-8">
      <section>
        <h2 className="mb-3 display text-[1.45rem]">Belum dibayar (<span className="tabular">{open.length}</span>)</h2>
        <Panel className="overflow-hidden">
          {open.length ? <ul className="divide-y divide-line">{open.map((a) => row(a, true))}</ul> : <p className="px-4 py-4 text-muted sm:px-6">Tidak ada.</p>}
        </Panel>
      </section>
      <section>
        <h2 className="mb-3 display text-[1.45rem]">Sudah dibayar</h2>
        <Panel className="overflow-hidden">
          {paid.length ? <ul className="divide-y divide-line">{paid.map((a) => row(a, false))}</ul> : <p className="px-4 py-4 text-muted sm:px-6">Belum ada.</p>}
        </Panel>
      </section>
    </div>
  );
}
