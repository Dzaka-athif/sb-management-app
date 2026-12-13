import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { ActionForm, Field } from "@/components/ActionForm";
import { inputCls } from "@/components/styles";
import { StatusBlock, WeekGrid } from "@/components/RenterDetail";
import { buttonCls, FormCard, Panel, Skeleton } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { applyOldDebtPayments } from "@/lib/history";
import { computeStatus } from "@/lib/billing/engine";
import { readHistory, readSnapshot } from "@/lib/db/store";
import { todaySydney } from "@/lib/dates";
import { formatDate, formatMoney } from "@/lib/format";
import { renterPath } from "@/lib/renter-link";
import { roomLabel } from "@/lib/view";
import { env } from "@/lib/env";
import {
  cancelPaymentAction,
  moveOutAction,
  resendReceiptAction,
  sendPaymentInfoAction,
  sendOldDebtReminderAction,
  sendReminderAction,
  setPaymentPurposeAction,
} from "../../actions";
import { RenterForm } from "../RenterForm";

export const metadata = { title: "Ubah penyewa" };

export default function AdminRenterPage({ params }: PageProps<"/sb-management/admin/penyewa/[id]">) {
  return (
    <>
      <Suspense fallback={<Skeleton rows={4} />}>
        <Detail params={params} />
      </Suspense>
    </>
  );
}

async function Detail({ params }: { params: PageProps<"/sb-management/admin/penyewa/[id]">["params"] }) {
  await requireAdmin();
  await connection();
  const { id } = await params;
  const snap = await readSnapshot();
  const renter = snap.renters.find((r) => r.id === decodeURIComponent(id));
  if (!renter) notFound();
  const today = todaySydney();
  const status = computeStatus(renter, snap.payments, today, 2);
  const history = applyOldDebtPayments(await readHistory(renter.id), snap.payments.filter((p) => p.penyewa_id === renter.id));
  const payments = snap.payments
    .filter((p) => p.penyewa_id === renter.id)
    .sort((a, b) => b.tanggal_bayar.localeCompare(a.tanggal_bayar));

  return (
    <div className="space-y-8">
      <StatusBlock
        renter={renter}
        status={status}
        room={roomLabel(renter, snap.rooms)}
        back={{ href: "/sb-management/admin/penyewa", label: "Semua penyewa" }}
        actions={
          <>
            <div className="flex flex-wrap items-center gap-2">
              <Link href={`/sb-management/admin/catat?penyewa=${renter.id}`} className={`${buttonCls("primary")} w-full sm:w-auto`}>
                Catat pembayaran
              </Link>
              <Link href={renterPath(renter)} className={buttonCls("secondary")}>
                Lihat halaman penyewa
              </Link>
              {renter.no_wa && status.overdue > 0 && !status.movedOut ? (
                <ActionForm
                  action={sendReminderAction}
                  submitLabel="Kirim pengingat"
                  pendingLabel="Mengirim…"
                  variant="secondary"
                  confirmText={`Kirim pengingat WhatsApp ke ${renter.nama} sekarang?`}
                  layout="button"
                >
                  <input type="hidden" name="id" value={renter.id} />
                </ActionForm>
              ) : null}
              {renter.no_wa && (status.oldDebt?.remaining ?? 0) > 0 ? (
                <ActionForm
                  action={sendOldDebtReminderAction}
                  submitLabel="Kirim pengingat tunggakan lama"
                  pendingLabel="Mengirim…"
                  variant="secondary"
                  confirmText={`Kirim pengingat tunggakan lama (${formatMoney(status.oldDebt?.remaining ?? 0)}) ke ${renter.nama} sekarang?`}
                  layout="button"
                >
                  <input type="hidden" name="id" value={renter.id} />
                </ActionForm>
              ) : null}
            </div>
            {renter.no_wa ? (
              <p className="text-[0.95rem] text-ink-2">
                WhatsApp <span className="tabular">+{renter.no_wa}</span> ·{" "}
                <Link href={`/sb-management/admin/log?no=${renter.no_wa}`} className="font-semibold text-ink underline">
                  Lihat chat WhatsApp
                </Link>
              </p>
            ) : null}
          </>
        }
      />

      <Panel className="overflow-hidden">
        <div className="border-b-[1.5px] border-ink px-4 pt-5 pb-3 sm:px-6">
          <h2 className="display text-[1.45rem] text-ink">Semua pembayaran</h2>
        </div>
        {payments.length === 0 ? (
          <p className="px-4 py-6 text-muted sm:px-6">Belum ada pembayaran.</p>
        ) : (
          <ul className="divide-y divide-line">
            {payments.map((p) => {
              // One passbook line: printed date, what it was, amount (as on the public page).
              // Phones: date + amount, then keterangan + Kelola. Wider: one row.
              const line = (trailing: ReactNode) => (
                <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 sm:grid-cols-[4.75rem_minmax(0,1fr)_auto_auto]">
                  <span className="tabular order-1 text-[0.95rem] text-ink">
                    {formatDate(p.tanggal_bayar).replace(/ \d{4}$/, "")}
                    <span className="text-muted sm:block sm:text-[0.8rem]"> {p.tanggal_bayar.slice(0, 4)}</span>
                  </span>
                  <span className={`numeral order-2 text-right text-[1.35rem] sm:order-3 ${p.status === "ditolak" ? "text-muted line-through" : p.status === "menunggu" ? "text-wait" : "text-ok"}`}>
                    {formatMoney(p.jumlah)}
                  </span>
                  <span className="order-3 min-w-0 sm:order-2">
                    <span className="block font-medium">
                      {p.untuk === "utang_lama" ? "Cicilan tunggakan lama" : "Sewa"}
                      <span className="font-normal text-ink-2"> · {p.metode === "tunai" ? "tunai" : "transfer"}</span>
                    </span>
                    <span className="block text-sm text-muted">
                      {PAYMENT_STATUS[p.status]} · via {p.sumber === "wa" ? "WhatsApp" : "website"}
                    </span>
                  </span>
                  <span className="order-4 justify-self-end">{trailing}</span>
                </div>
              );
              if (p.status !== "disetujui") {
                return (
                  <li key={p.id} className="px-4 py-3 sm:px-6">
                    {line(p.bukti_url ? <ProofLink id={p.id} /> : null)}
                  </li>
                );
              }
              const splitPart = p.catatan.indexOf("bagian tunggakan lama dari ") === 0;
              return (
                <li key={p.id}>
                  <details className="group">
                    <summary className="cursor-pointer list-none px-4 py-3 hover:bg-well/60 sm:px-6 [&::-webkit-details-marker]:hidden">
                      {line(
                        <span className="flex items-center gap-3">
                          {p.bukti_url ? <ProofLink id={p.id} /> : null}
                          <span className={`${buttonCls("secondary")} !min-h-9 !px-3 text-sm`}>
                            Kelola
                            <svg viewBox="0 0 20 20" fill="currentColor" className="size-4 transition-transform group-open:rotate-180" aria-hidden="true">
                              <path fillRule="evenodd" d="M5.2 7.2a.75.75 0 0 1 1.06 0L10 10.94l3.74-3.74a.75.75 0 1 1 1.06 1.06l-4.27 4.27a.75.75 0 0 1-1.06 0L5.2 8.26a.75.75 0 0 1 0-1.06Z" clipRule="evenodd" />
                            </svg>
                          </span>
                        </span>,
                      )}
                    </summary>
                    <div className="grid gap-3 bg-well/70 px-4 py-4 sm:grid-cols-2 sm:px-6">
                      {renter.no_wa && !splitPart ? (
                        <ActionCard title="Kirim ulang kuitansi" text="Kuitansi baru dengan data terbaru ke penyewa. Pengurus dan admin juga menerima pemberitahuan “diperbarui”.">
                          <ActionForm
                            action={resendReceiptAction}
                            submitLabel="Kirim ulang kuitansi"
                            pendingLabel="Mengirim…"
                            variant="secondary"
                            confirmText={`Kirim ulang kuitansi ${formatMoney(p.jumlah)} ke ${renter.nama} (dengan data terbaru), dan pemberitahuannya ke pengurus dan admin?`}
                          >
                            <input type="hidden" name="id" value={p.id} />
                          </ActionForm>
                        </ActionCard>
                      ) : null}
                      {env.paymentNotifyContacts.length && !splitPart ? (
                        <ActionCard title="Info ke pengurus" text="Hanya pemberitahuan “Pembayaran diterima” ke nomor yang dicentang. Penyewa tidak dikirimi apa-apa.">
                          <ActionForm
                            action={sendPaymentInfoAction}
                            submitLabel="Kirim info"
                            pendingLabel="Mengirim…"
                            variant="secondary"
                            confirmText={`Kirim info pembayaran ${formatMoney(p.jumlah)} (${renter.nama}) ke nomor yang dicentang? Penyewa tidak dikirimi apa-apa.`}
                          >
                            <input type="hidden" name="id" value={p.id} />
                            <div className="flex flex-wrap gap-x-4 gap-y-2">
                              {env.paymentNotifyContacts.map((c) => (
                                <label key={c.phone} className="inline-flex items-center gap-2">
                                  <input type="checkbox" name="phone" value={c.phone} defaultChecked className="size-4 accent-ink" />
                                  {c.name || `+${c.phone}`}
                                </label>
                              ))}
                            </div>
                          </ActionForm>
                        </ActionCard>
                      ) : null}
                      {renter.utang_lama > 0 || p.untuk === "utang_lama" ? (
                        <ActionCard
                          title={p.untuk === "utang_lama" ? "Dihitung untuk tunggakan lama" : "Dihitung untuk sewa"}
                          text={p.untuk === "utang_lama" ? "Pindahkan bila pembayaran ini sebenarnya untuk sewa." : "Pindahkan bila pembayaran ini sebenarnya untuk tunggakan lama."}
                        >
                          <ActionForm
                            action={setPaymentPurposeAction}
                            submitLabel={p.untuk === "utang_lama" ? "Pindah ke sewa" : "Pindah ke tunggakan lama"}
                            variant="secondary"
                            confirmText={p.untuk === "utang_lama" ? "Hitung pembayaran ini untuk sewa?" : "Hitung pembayaran ini untuk tunggakan lama (bukan sewa)?"}
                          >
                            <input type="hidden" name="id" value={p.id} />
                            <input type="hidden" name="untuk" value={p.untuk === "utang_lama" ? "sewa" : "utang_lama"} />
                          </ActionForm>
                        </ActionCard>
                      ) : null}
                      <ActionCard title="Batalkan pembayaran" text="Untuk pembayaran yang salah catat. Tetap tersimpan di Sheet dengan status ditolak.">
                        <ActionForm
                          action={cancelPaymentAction}
                          submitLabel="Batalkan"
                          variant="danger"
                          confirmText="Batalkan pembayaran ini? (tetap tersimpan di Sheet dengan status ditolak)"
                        >
                          <input type="hidden" name="id" value={p.id} />
                        </ActionForm>
                      </ActionCard>
                    </div>
                  </details>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>

      <WeekGrid renter={renter} status={status} history={history} showNotes />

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

function ProofLink({ id }: { id: string }) {
  return (
    <a href={`/api/admin/bukti/${id}`} target="_blank" rel="noreferrer" className="pt-2 text-sm font-medium text-ink underline underline-offset-2">
      Lihat bukti
    </a>
  );
}

/** One action in a payment's "Kelola" panel: title, what it does, then its button. */
function ActionCard({ title, text, children }: { title: string; text: string; children: React.ReactNode }) {
  return (
    <div className="sheet flex flex-col p-4">
      <h3 className="font-semibold">{title}</h3>
      <p className="mt-1 flex-1 text-sm leading-snug text-muted">{text}</p>
      <div className="mt-3">{children}</div>
    </div>
  );
}
