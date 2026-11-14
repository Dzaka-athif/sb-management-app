import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { ActionForm, Field } from "@/components/ActionForm";
import { inputCls } from "@/components/styles";
import { StatusBlock, WeekGrid } from "@/components/RenterDetail";
import { BackLink, buttonCls, FormCard, Panel, Skeleton } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { computeStatus } from "@/lib/billing/engine";
import { readSnapshot } from "@/lib/db/store";
import { todaySydney } from "@/lib/dates";
import { formatDate, formatMoney } from "@/lib/format";
import { roomLabel } from "@/lib/view";
import { env } from "@/lib/env";
import {
  cancelPaymentAction,
  moveOutAction,
  resendReceiptAction,
  sendPaymentInfoAction,
  sendReminderAction,
  setPaymentPurposeAction,
} from "../../actions";
import { RenterForm } from "../RenterForm";

export const metadata = { title: "Ubah penyewa" };

export default function AdminRenterPage({ params }: PageProps<"/admin/penyewa/[id]">) {
  return (
    <>
      <BackLink href="/admin/penyewa">Semua penyewa</BackLink>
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
    <div className="space-y-8">
      <StatusBlock renter={renter} status={status} room={roomLabel(renter, snap.rooms)} />
      <div className="flex flex-wrap items-center gap-2">
        <Link href={`/admin/catat?penyewa=${renter.id}`} className={buttonCls("primary")}>
          Catat pembayaran
        </Link>
        <Link href={`/penyewa/${renter.id}`} className={buttonCls("secondary")}>
          Lihat halaman publik
        </Link>
        {renter.no_wa && status.overdue > 0 && !status.movedOut ? (
          <ActionForm
            action={sendReminderAction}
            submitLabel="Kirim pengingat"
            pendingLabel="Mengirim…"
            variant="secondary"
            confirmText={`Kirim pengingat WhatsApp ke ${renter.nama} sekarang?`}
          >
            <input type="hidden" name="id" value={renter.id} />
          </ActionForm>
        ) : null}
        {renter.no_wa ? <span className="tabular px-2 text-muted">WA +{renter.no_wa}</span> : null}
      </div>

      <FormCard
        title="Data penyewa"
        description={
          renter.frekuensi_berlaku_mulai && renter.frekuensi_sebelumnya
            ? `Frekuensi ${renter.frekuensi_sebelumnya} → ${renter.frekuensi} berlaku mulai ${formatDate(renter.frekuensi_berlaku_mulai)}.`
            : undefined
        }
      >
        <RenterForm rooms={snap.rooms} renter={renter} />
      </FormCard>

      <Panel className="overflow-hidden">
        <div className="border-b border-line px-4 py-4 sm:px-6">
          <h2 className="text-lg font-semibold">Semua pembayaran</h2>
        </div>
        {payments.length === 0 ? (
          <p className="px-4 py-6 text-muted sm:px-6">Belum ada pembayaran.</p>
        ) : (
          <ul className="divide-y divide-line">
            {payments.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-baseline gap-x-3">
                    <span className="tabular text-lg font-semibold">{formatMoney(p.jumlah)}</span>
                    <span className="text-ink-2">{formatDate(p.tanggal_bayar)}</span>
                  </div>
                  <div className="text-sm text-muted">
                    {p.untuk === "utang_lama" ? <span className="font-medium text-ink-2">Tunggakan lama · </span> : null}
                    {p.metode === "tunai" ? "Tunai" : "Transfer"} · {PAYMENT_STATUS[p.status]} · via {p.sumber === "wa" ? "WhatsApp" : "website"}
                    {p.bukti_url ? (
                      <>
                        {" · "}
                        <a href={`/api/admin/bukti/${p.id}`} target="_blank" rel="noreferrer" className="font-medium text-brand underline underline-offset-2">
                          lihat bukti
                        </a>
                      </>
                    ) : null}
                  </div>
                </div>
                {p.status === "disetujui" ? (
                  <div className="flex flex-wrap items-start gap-2">
                  {renter.utang_lama > 0 || p.untuk === "utang_lama" ? (
                    <ActionForm
                      action={setPaymentPurposeAction}
                      submitLabel={p.untuk === "utang_lama" ? "Pindah ke sewa" : "Pindah ke tunggakan lama"}
                      variant="secondary"
                      confirmText={
                        p.untuk === "utang_lama"
                          ? "Hitung pembayaran ini untuk sewa?"
                          : "Hitung pembayaran ini untuk tunggakan lama (bukan sewa)?"
                      }
                    >
                      <input type="hidden" name="id" value={p.id} />
                      <input type="hidden" name="untuk" value={p.untuk === "utang_lama" ? "sewa" : "utang_lama"} />
                    </ActionForm>
                  ) : null}
                  {renter.no_wa && p.catatan.indexOf("bagian tunggakan lama dari ") !== 0 ? (
                    <ActionForm
                      action={resendReceiptAction}
                      submitLabel="Kirim ulang kuitansi"
                      pendingLabel="Mengirim…"
                      variant="secondary"
                      confirmText={`Kirim ulang kuitansi ${formatMoney(p.jumlah)} ke ${renter.nama} (dengan data terbaru), dan pemberitahuannya ke pengurus?`}
                    >
                      <input type="hidden" name="id" value={p.id} />
                    </ActionForm>
                  ) : null}
                  {env.paymentNotifyContacts.length && p.catatan.indexOf("bagian tunggakan lama dari ") !== 0 ? (
                    <ActionForm
                      action={sendPaymentInfoAction}
                      submitLabel="Kirim info ke pengurus"
                      pendingLabel="Mengirim…"
                      variant="secondary"
                      confirmText={`Kirim info pembayaran ${formatMoney(p.jumlah)} (${renter.nama}) ke nomor yang dicentang? Penyewa tidak dikirimi apa-apa.`}
                    >
                      <input type="hidden" name="id" value={p.id} />
                      <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                        {env.paymentNotifyContacts.map((c) => (
                          <label key={c.phone} className="inline-flex items-center gap-1.5">
                            <input type="checkbox" name="phone" value={c.phone} defaultChecked className="size-4 accent-brand" />
                            {c.name || `+${c.phone}`}
                          </label>
                        ))}
                      </span>
                    </ActionForm>
                  ) : null}
                  <ActionForm
                    action={cancelPaymentAction}
                    submitLabel="Batalkan"
                    variant="secondary"
                    confirmText="Batalkan pembayaran ini? (tetap tersimpan di Sheet dengan status ditolak)"
                  >
                    <input type="hidden" name="id" value={p.id} />
                  </ActionForm>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <WeekGrid renter={renter} status={status} />

      <FormCard
        className="border-late/30"
        title="Keluar / pindah kamar"
        description="Tagihan berhenti setelah minggu yang memuat tanggal keluar (minggu itu ditagih penuh). Untuk pindah kamar atau tarif: catat keluar di sini, lalu tambah data baru dengan nomor WA yang sama."
      >
        {renter.tanggal_keluar ? (
          <ActionForm action={moveOutAction} submitLabel="Batalkan status keluar" variant="secondary" layout="footer">
            <p className="text-lg">
              Tanggal keluar: <span className="font-semibold">{formatDate(renter.tanggal_keluar)}</span>
            </p>
            <input type="hidden" name="id" value={renter.id} />
            <input type="hidden" name="batal" value="1" />
          </ActionForm>
        ) : (
          <ActionForm
            action={moveOutAction}
            submitLabel="Catat keluar"
            variant="danger"
            confirmText={`Catat ${renter.nama} keluar?`}
            layout="footer"
          >
            <input type="hidden" name="id" value={renter.id} />
            <Field label="Tanggal keluar" className="max-w-xs">
              <input type="date" name="tanggal_keluar" required defaultValue={today} className={inputCls} />
            </Field>
          </ActionForm>
        )}
      </FormCard>
    </div>
  );
}

const PAYMENT_STATUS = { menunggu: "menunggu verifikasi", disetujui: "disetujui", ditolak: "dibatalkan" } as const;
