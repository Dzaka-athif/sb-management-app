import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { ActionForm, Field, inputCls } from "@/components/ActionForm";
import { StatusBlock, WeekGrid } from "@/components/RenterDetail";
import { Card, Skeleton } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { computeStatus } from "@/lib/billing/engine";
import { readSnapshot } from "@/lib/db/store";
import { todaySydney } from "@/lib/dates";
import { formatDate, formatMoney } from "@/lib/format";
import { roomLabel } from "@/lib/view";
import { cancelPaymentAction, moveOutAction } from "../../actions";
import { RenterForm } from "../RenterForm";

export const metadata = { title: "Ubah penyewa" };

export default function AdminRenterPage({ params }: PageProps<"/admin/penyewa/[id]">) {
  return (
    <>
      <Link href="/admin/penyewa" className="mb-3 inline-block text-brand underline-offset-2 hover:underline">
        ← Semua penyewa
      </Link>
      <Suspense fallback={<Skeleton rows={4} />}>
        <Detail params={params} />
      </Suspense>
    </>
  );
}

async function Detail({ params }: { params: PageProps<"/admin/penyewa/[id]">["params"] }) {
  await requireAdmin();
  await connection();
  const { id } = await params;
  const snap = await readSnapshot();
  const renter = snap.renters.find((r) => r.id === decodeURIComponent(id));
  if (!renter) notFound();
  const today = todaySydney();
  const status = computeStatus(renter, snap.payments, today, 2);
  const payments = snap.payments
    .filter((p) => p.penyewa_id === renter.id)
    .sort((a, b) => b.tanggal_bayar.localeCompare(a.tanggal_bayar));

  return (
    <div className="space-y-4">
      <StatusBlock renter={renter} status={status} room={roomLabel(renter, snap.rooms)} />
      <div className="flex flex-wrap gap-2">
        <Link href={`/admin/catat?penyewa=${renter.id}`} className="rounded-xl bg-brand px-4 py-3 font-semibold text-white">
          Catat pembayaran
        </Link>
        <Link href={`/penyewa/${renter.id}`} className="rounded-xl border border-line bg-white px-4 py-3 font-semibold">
          Lihat halaman publik
        </Link>
        {renter.no_wa ? (
          <span className="rounded-xl bg-paper px-4 py-3 text-muted">WA: +{renter.no_wa}</span>
        ) : null}
      </div>

      <Card>
        <h2 className="mb-3 text-lg font-bold">Data penyewa</h2>
        {renter.frekuensi_berlaku_mulai && renter.frekuensi_sebelumnya ? (
          <p className="mb-3 text-sm text-muted">
            Frekuensi {renter.frekuensi_sebelumnya} → {renter.frekuensi} berlaku mulai {formatDate(renter.frekuensi_berlaku_mulai)}.
          </p>
        ) : null}
        <RenterForm rooms={snap.rooms} renter={renter} />
      </Card>

      <Card>
        <h2 className="mb-1 text-lg font-bold">Keluar / pindah kamar</h2>
        <p className="mb-3 text-sm text-muted">
          Tagihan berhenti setelah minggu yang memuat tanggal keluar (minggu itu ditagih penuh). Untuk pindah kamar/tarif:
          catat keluar di sini, lalu tambah data baru mulai Senin berikutnya dengan nomor WA yang sama.
        </p>
        {renter.tanggal_keluar ? (
          <ActionForm action={moveOutAction} submitLabel="Batalkan status keluar" variant="secondary">
            <p>Tanggal keluar: {formatDate(renter.tanggal_keluar)}</p>
            <input type="hidden" name="id" value={renter.id} />
            <input type="hidden" name="batal" value="1" />
          </ActionForm>
        ) : (
          <ActionForm
            action={moveOutAction}
            submitLabel="Simpan tanggal keluar"
            variant="danger"
            confirmText={`Catat ${renter.nama} keluar?`}
          >
            <input type="hidden" name="id" value={renter.id} />
            <Field label="Tanggal keluar">
              <input type="date" name="tanggal_keluar" required defaultValue={today} className={`${inputCls} max-w-xs`} />
            </Field>
          </ActionForm>
        )}
      </Card>

      <Card>
        <h2 className="mb-3 text-lg font-bold">Semua pembayaran</h2>
        {payments.length === 0 ? (
          <p className="text-muted">Belum ada pembayaran.</p>
        ) : (
          <ul className="divide-y divide-line">
            {payments.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <div className="font-semibold">
                    {formatDate(p.tanggal_bayar)} · {formatMoney(p.jumlah)} · {p.metode}
                  </div>
                  <div className="text-sm text-muted">
                    {p.status} · via {p.sumber} · {p.id}
                    {p.bukti_url ? (
                      <>
                        {" · "}
                        <a href={`/api/admin/bukti/${p.id}`} target="_blank" rel="noreferrer" className="text-brand underline">
                          bukti
                        </a>
                      </>
                    ) : null}
                  </div>
                </div>
                {p.status === "disetujui" ? (
                  <ActionForm
                    action={cancelPaymentAction}
                    submitLabel="Batalkan"
                    variant="secondary"
                    confirmText="Batalkan pembayaran ini? (tetap tersimpan di Sheet dengan status ditolak)"
                  >
                    <input type="hidden" name="id" value={p.id} />
                  </ActionForm>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <WeekGrid renter={renter} status={status} />
    </div>
  );
}
