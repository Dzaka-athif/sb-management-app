import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { ActionForm, Field } from "@/components/ActionForm";
import { T } from "@/components/Lang";
import { inputCls } from "@/components/styles";
import { StatusBlock, WeekGrid } from "@/components/RenterDetail";
import { buttonCls, FormCard, Panel, Skeleton } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { applyOldDebtPayments } from "@/lib/history";
import { computeStatus } from "@/lib/billing/engine";
import { readHistory, readSnapshot } from "@/lib/db/store";
import { todaySydney } from "@/lib/dates";
import { formatDate, formatMoney } from "@/lib/format";
import { getLang, pageTitle } from "@/lib/i18n/server";
import { translator, type Pair } from "@/lib/i18n/shared";
import { renterPath } from "@/lib/renter-link";
import { frequencyLabel, type PaymentStatus } from "@/lib/types";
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

export const generateMetadata = () => pageTitle("Ubah penyewa", "Edit renter");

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
  const lang = await getLang();
  const t = translator(lang);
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
        lang={lang}
        renter={renter}
        status={status}
        room={roomLabel(renter, snap.rooms)}
        back={{ href: "/sb-management/admin/penyewa", label: t("Semua penyewa", "All renters") }}
        actions={
          <>
            <div className="flex flex-wrap items-center gap-2">
              <Link href={`/sb-management/admin/catat?penyewa=${renter.id}`} className={`${buttonCls("primary")} w-full sm:w-auto`}>
                {t("Catat pembayaran", "Record a payment")}
              </Link>
              <Link href={renterPath(renter)} className={buttonCls("secondary")}>
                {t("Lihat halaman penyewa", "View renter's page")}
              </Link>
              {renter.no_wa && status.overdue > 0 && !status.movedOut ? (
                <ActionForm
                  action={sendReminderAction}
                  submitLabel={t("Kirim pengingat", "Send reminder")}
                  pendingLabel={t("Mengirim…", "Sending…")}
                  variant="secondary"
                  confirmText={t(`Kirim pengingat WhatsApp ke ${renter.nama} sekarang?`, `Send ${renter.nama} a WhatsApp reminder now?`)}
                  layout="button"
                >
                  <input type="hidden" name="id" value={renter.id} />
                </ActionForm>
              ) : null}
              {renter.no_wa && (status.oldDebt?.remaining ?? 0) > 0 ? (
                <ActionForm
                  action={sendOldDebtReminderAction}
                  submitLabel={t("Kirim pengingat tunggakan lama", "Send old arrears reminder")}
                  pendingLabel={t("Mengirim…", "Sending…")}
                  variant="secondary"
                  confirmText={t(
                    `Kirim pengingat tunggakan lama (${formatMoney(status.oldDebt?.remaining ?? 0)}) ke ${renter.nama} sekarang?`,
                    `Send ${renter.nama} an old arrears reminder (${formatMoney(status.oldDebt?.remaining ?? 0)}) now?`,
                  )}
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
                  {t("Lihat chat WhatsApp", "View WhatsApp chat")}
                </Link>
              </p>
            ) : null}
          </>
        }
      />

      <Panel className="overflow-hidden">
        <div className="border-b-[1.5px] border-ink px-4 pt-5 pb-3 sm:px-6">
          <h2 className="display text-[1.45rem] text-ink">{t("Semua pembayaran", "All payments")}</h2>
        </div>
        {payments.length === 0 ? (
          <p className="px-4 py-6 text-muted sm:px-6">{t("Belum ada pembayaran.", "No payments yet.")}</p>
        ) : (
          <ul className="divide-y divide-line">
            {payments.map((p) => {
              // One passbook line: printed date, what it was, amount (as on the public page).
              // Phones: date + amount, then keterangan + Kelola. Wider: one row.
              const line = (trailing: ReactNode) => (
                <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 sm:grid-cols-[4.75rem_minmax(0,1fr)_auto_auto]">
                  <span className="tabular order-1 text-[0.95rem] text-ink">
                    {formatDate(p.tanggal_bayar, lang).replace(/ \d{4}$/, "")}
                    <span className="text-muted sm:block sm:text-[0.8rem]"> {p.tanggal_bayar.slice(0, 4)}</span>
                  </span>
                  <span className={`numeral order-2 text-right text-[1.35rem] sm:order-3 ${p.status === "ditolak" ? "text-muted line-through" : p.status === "menunggu" ? "text-wait" : "text-ok"}`}>
                    {formatMoney(p.jumlah)}
                  </span>
                  <span className="order-3 min-w-0 sm:order-2">
                    <span className="block font-medium">
                      {p.untuk === "utang_lama" ? t("Cicilan tunggakan lama", "Old arrears instalment") : t("Sewa", "Rent")}
                      <span className="font-normal text-ink-2"> · {p.metode === "tunai" ? t("tunai", "cash") : "transfer"}</span>
                    </span>
                    <span className="block text-sm text-muted">
                      {t(...PAYMENT_STATUS[p.status])} · via {p.sumber === "wa" ? "WhatsApp" : "website"}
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
                            {t("Kelola", "Manage")}
                            <svg viewBox="0 0 20 20" fill="currentColor" className="size-4 transition-transform group-open:rotate-180" aria-hidden="true">
                              <path fillRule="evenodd" d="M5.2 7.2a.75.75 0 0 1 1.06 0L10 10.94l3.74-3.74a.75.75 0 1 1 1.06 1.06l-4.27 4.27a.75.75 0 0 1-1.06 0L5.2 8.26a.75.75 0 0 1 0-1.06Z" clipRule="evenodd" />
                            </svg>
                          </span>
                        </span>,
                      )}
                    </summary>
                    <div className="grid gap-3 bg-well/70 px-4 py-4 sm:grid-cols-2 sm:px-6">
                      {renter.no_wa && !splitPart ? (
                        <ActionCard
                          title={t("Kirim ulang kuitansi", "Resend receipt")}
                          text={t(
                            "Kuitansi baru dengan data terbaru ke penyewa. Pengurus dan admin juga menerima pemberitahuan “diperbarui”.",
                            "A new receipt with the latest details for the renter. The committee and admins also get an “updated” notice.",
                          )}
                        >
                          <ActionForm
                            action={resendReceiptAction}
                            submitLabel={t("Kirim ulang kuitansi", "Resend receipt")}
                            pendingLabel={t("Mengirim…", "Sending…")}
                            variant="secondary"
                            confirmText={t(
                              `Kirim ulang kuitansi ${formatMoney(p.jumlah)} ke ${renter.nama} (dengan data terbaru), dan pemberitahuannya ke pengurus dan admin?`,
                              `Resend the ${formatMoney(p.jumlah)} receipt to ${renter.nama} (with the latest details), and the notice to the committee and admins?`,
                            )}
                          >
                            <input type="hidden" name="id" value={p.id} />
                          </ActionForm>
                        </ActionCard>
                      ) : null}
                      {env.paymentNotifyContacts.length && !splitPart ? (
                        <ActionCard
                          title={t("Info ke pengurus", "Notify the committee")}
                          text={t(
                            "Hanya pemberitahuan “Pembayaran diterima” ke nomor yang dicentang. Penyewa tidak dikirimi apa-apa.",
                            "Only the “Pembayaran diterima” (payment received) notice, to the ticked numbers. Nothing goes to the renter.",
                          )}
                        >
                          <ActionForm
                            action={sendPaymentInfoAction}
                            submitLabel={t("Kirim info", "Send notice")}
                            pendingLabel={t("Mengirim…", "Sending…")}
                            variant="secondary"
                            confirmText={t(
                              `Kirim info pembayaran ${formatMoney(p.jumlah)} (${renter.nama}) ke nomor yang dicentang? Penyewa tidak dikirimi apa-apa.`,
                              `Send the ${formatMoney(p.jumlah)} payment notice (${renter.nama}) to the ticked numbers? Nothing goes to the renter.`,
                            )}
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
                          title={p.untuk === "utang_lama" ? t("Dihitung untuk tunggakan lama", "Counts towards old arrears") : t("Dihitung untuk sewa", "Counts towards rent")}
                          text={
                            p.untuk === "utang_lama"
                              ? t("Pindahkan bila pembayaran ini sebenarnya untuk sewa.", "Move it if this payment was really for rent.")
                              : t("Pindahkan bila pembayaran ini sebenarnya untuk tunggakan lama.", "Move it if this payment was really for old arrears.")
                          }
                        >
                          <ActionForm
                            action={setPaymentPurposeAction}
                            submitLabel={p.untuk === "utang_lama" ? t("Pindah ke sewa", "Move to rent") : t("Pindah ke tunggakan lama", "Move to old arrears")}
                            variant="secondary"
                            confirmText={
                              p.untuk === "utang_lama"
                                ? t("Hitung pembayaran ini untuk sewa?", "Count this payment towards rent?")
                                : t("Hitung pembayaran ini untuk tunggakan lama (bukan sewa)?", "Count this payment towards old arrears (not rent)?")
                            }
                          >
                            <input type="hidden" name="id" value={p.id} />
                            <input type="hidden" name="untuk" value={p.untuk === "utang_lama" ? "sewa" : "utang_lama"} />
                          </ActionForm>
                        </ActionCard>
                      ) : null}
                      <ActionCard
                        title={t("Batalkan pembayaran", "Cancel payment")}
                        text={t(
                          "Untuk pembayaran yang salah catat. Tetap tersimpan di Sheet dengan status ditolak.",
                          "For a payment recorded by mistake. It stays in the Sheet with the status “ditolak” (rejected).",
                        )}
                      >
                        <ActionForm
                          action={cancelPaymentAction}
                          submitLabel={t("Batalkan", "Cancel payment")}
                          variant="danger"
                          confirmText={t(
                            "Batalkan pembayaran ini? (tetap tersimpan di Sheet dengan status ditolak)",
                            "Cancel this payment? (it stays in the Sheet with the status “ditolak”)",
                          )}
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

      <WeekGrid lang={lang} renter={renter} status={status} history={history} showNotes />

      <FormCard
        title={t("Data penyewa", "Renter's details")}
        description={
          renter.frekuensi_berlaku_mulai && renter.frekuensi_sebelumnya
            ? t(
                `Frekuensi ${renter.frekuensi_sebelumnya} → ${renter.frekuensi} berlaku mulai ${formatDate(renter.frekuensi_berlaku_mulai)}.`,
                `Payment frequency: ${frequencyLabel(renter.frekuensi_sebelumnya, "en").toLowerCase()} → ${frequencyLabel(renter.frekuensi, "en").toLowerCase()} from ${formatDate(renter.frekuensi_berlaku_mulai, "en")}.`,
              )
            : undefined
        }
      >
        <RenterForm rooms={snap.rooms} renter={renter} />
      </FormCard>

      <FormCard
        className="border-late/30"
        title={t("Keluar / pindah kamar", "Moving out / changing rooms")}
        description={t(
          "Tagihan berhenti setelah minggu yang memuat tanggal keluar (minggu itu ditagih penuh). Untuk pindah kamar atau tarif: catat keluar di sini, lalu tambah data baru dengan nomor WA yang sama.",
          "Billing stops after the week of the move-out date (that week is billed in full). To change room or rate: record the move-out here, then add a new renter with the same WhatsApp number.",
        )}
      >
        {renter.tanggal_keluar ? (
          <ActionForm action={moveOutAction} submitLabel={t("Batalkan status keluar", "Undo move-out")} variant="secondary" layout="footer">
            <p className="text-lg">
              {t("Tanggal keluar:", "Move-out date:")} <span className="font-semibold">{formatDate(renter.tanggal_keluar, lang)}</span>
            </p>
            <input type="hidden" name="id" value={renter.id} />
            <input type="hidden" name="batal" value="1" />
          </ActionForm>
        ) : (
          <ActionForm
            action={moveOutAction}
            submitLabel={t("Catat keluar", "Record move-out")}
            variant="danger"
            confirmText={t(`Catat ${renter.nama} keluar?`, `Record that ${renter.nama} has moved out?`)}
            layout="footer"
          >
            <input type="hidden" name="id" value={renter.id} />
            <Field label={t("Tanggal keluar", "Move-out date")} className="max-w-xs">
              <input type="date" name="tanggal_keluar" required defaultValue={today} className={inputCls} />
            </Field>
          </ActionForm>
        )}
      </FormCard>
    </div>
  );
}

const PAYMENT_STATUS: Record<PaymentStatus, Pair> = {
  menunggu: ["menunggu verifikasi", "awaiting verification"],
  disetujui: ["disetujui", "approved"],
  ditolak: ["dibatalkan", "cancelled"],
};

function ProofLink({ id }: { id: string }) {
  return (
    <a href={`/api/admin/bukti/${id}`} target="_blank" rel="noreferrer" className="pt-2 text-sm font-medium text-ink underline underline-offset-2">
      <T id="Lihat bukti" en="View proof" />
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
