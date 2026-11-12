import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import {
  buttonCls,
  PageTitle,
  Panel,
  Skeleton,
  StatusBadge,
  tableCls,
  tdCls,
  thCls,
  theadCls,
} from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { readSnapshot } from "@/lib/db/store";
import { todaySydney } from "@/lib/dates";
import { formatDate, formatMoney } from "@/lib/format";
import { FREQUENCY_LABEL } from "@/lib/types";
import { buildOverview } from "@/lib/view";

export const metadata = { title: "Penyewa" };

export default function RentersPage() {
  return (
    <>
      <PageTitle
        sub="Ketuk penyewa untuk mengubah data, mencatat pembayaran, atau mencatat keluar."
        action={
          <Link href="/admin/penyewa/baru" className={buttonCls("primary")}>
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
  const active = rows.filter((r) => r.status !== "keluar");
  const left = rows.filter((r) => r.status === "keluar");

  return (
    <div className="space-y-8">
      <RenterTable rows={active} phone={phone} />
      {left.length ? (
        <section>
          <h2 className="mb-3 text-lg font-semibold text-ink-2">Sudah keluar ({left.length})</h2>
          <RenterTable rows={left} phone={phone} />
        </section>
      ) : null}
    </div>
  );
}

type Row = ReturnType<typeof buildOverview>["rows"][number];

function Amount({ r }: { r: Row }) {
  const old = r.oldDebt > 0 ? <span className="block text-sm font-normal text-muted">tunggakan lama {formatMoney(r.oldDebt)}</span> : null;
  if (r.overdue > 0)
    return (
      <span className="tabular font-semibold text-late">
        {formatMoney(r.overdue)}
        <span className="block text-sm font-normal text-late-ink">{r.overdueWeeks} minggu</span>
        {old}
      </span>
    );
  if (r.credit > 0)
    return (
      <span className="tabular text-ok">
        kredit {formatMoney(r.credit)}
        {old}
      </span>
    );
  return old ? <span className="tabular">–{old}</span> : <span className="text-muted">–</span>;
}

function RenterTable({ rows, phone }: { rows: Row[]; phone: Map<string, string> }) {
  if (!rows.length) return <Panel className="px-5 py-10 text-center text-muted">Belum ada penyewa.</Panel>;
  return (
    <Panel className="overflow-hidden">
      {/* Phones: stacked rows */}
      <ul className="divide-y divide-line md:hidden">
        {rows.map((r) => (
          <li key={r.id}>
            <Link href={`/admin/penyewa/${r.id}`} className="block px-4 py-3.5 active:bg-paper">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-semibold">{r.nama}</div>
                  <div className="text-sm text-muted">
                    {r.rumah} · {r.kamar} · {formatMoney(r.tarif)}/mgg
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <Amount r={r} />
                </div>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted">
                <StatusBadge status={r.status} oldDebt={r.oldDebt > 0} />
                <span>{phone.get(r.id) ? `+${phone.get(r.id)}` : "tanpa nomor WA"}</span>
              </div>
            </Link>
          </li>
        ))}
      </ul>

      {/* Wider screens: table */}
      <table className={`${tableCls} hidden md:table`}>
        <thead className={theadCls}>
          <tr>
            <th className={thCls}>Penyewa</th>
            <th className={thCls}>Kamar</th>
            <th className={`${thCls} text-right`}>Tarif</th>
            <th className={thCls}>Frekuensi</th>
            <th className={thCls}>Lunas s/d</th>
            <th className={`${thCls} text-right`}>Tunggakan</th>
            <th className={thCls}>Status</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((r) => (
            <tr key={r.id} className="group relative hover:bg-paper/70">
              <td className={tdCls}>
                <Link href={`/admin/penyewa/${r.id}`} className="font-semibold after:absolute after:inset-0 group-hover:text-brand">
                  {r.nama}
                </Link>
                <div className="tabular text-sm text-muted">{phone.get(r.id) ? `+${phone.get(r.id)}` : "tanpa nomor WA"}</div>
              </td>
              <td className={`${tdCls} text-ink-2`}>
                {r.rumah} · {r.kamar}
              </td>
              <td className={`${tdCls} tabular text-right text-ink-2`}>{formatMoney(r.tarif)}</td>
              <td className={`${tdCls} text-ink-2`}>{FREQUENCY_LABEL[r.frekuensi]}</td>
              <td className={`${tdCls} text-ink-2`}>{r.paidUntil ? formatDate(r.paidUntil) : "–"}</td>
              <td className={`${tdCls} text-right`}>
                <Amount r={r} />
              </td>
              <td className={tdCls}>
                <StatusBadge status={r.status} oldDebt={r.oldDebt > 0} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  );
}
