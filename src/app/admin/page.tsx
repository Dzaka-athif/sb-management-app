import { connection } from "next/server";
import { Suspense } from "react";
import { ActionForm, Field } from "@/components/ActionForm";
import { inputCls } from "@/components/styles";
import { Card, Notice, PageTitle, Skeleton } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { computeStatus, oldDebtStatus } from "@/lib/billing/engine";
import { readSnapshot } from "@/lib/db/store";
import { todaySydney } from "@/lib/dates";
import { env } from "@/lib/env";
import { formatDate, formatMoney } from "@/lib/format";
import { suggestedOldDebtPart } from "@/lib/payments";
import { roomLabel } from "@/lib/view";
import { approveAction, rejectAction } from "./actions";

export const metadata = { title: "Antrian verifikasi" };

export default function AdminHome() {
  return (
    <>
      <PageTitle sub="Bukti transfer dari WhatsApp yang menunggu persetujuan.">Antrian verifikasi</PageTitle>
      <Suspense fallback={<Skeleton rows={3} />}>
        <Queue />
      </Suspense>
    </>
  );
}

async function Queue() {
  await requireAdmin();
  await connection();
  // Admin pages read fresh data (no cache) so the queue is always current.
  const snap = await readSnapshot();
  const today = todaySydney();
  const pending = snap.payments
    .filter((p) => p.status === "menunggu")
    .sort((a, b) => a.dibuat_pada.localeCompare(b.dibuat_pada));
  const oldDebt = new Map(
    snap.renters.map((r) => [r.id, oldDebtStatus(r, snap.payments)?.remaining ?? 0] as const).filter(([, v]) => v > 0),
  );

  return (
    <div className="space-y-10">
      {env.demoMode ? (
        <Notice>
          Mode demo: data disimpan di file lokal (.data/demo-db.json), pesan WhatsApp hanya dicatat di log server. Atur
          GOOGLE_SHEET_ID dan GOOGLE_SERVICE_ACCOUNT_JSON untuk memakai Google Sheet.
        </Notice>
      ) : null}

      {snap.warnings.length ? (
        <Card className="border-wait/40">
          <h2 className="mb-2 text-lg font-semibold text-wait">Peringatan data Sheet ({snap.warnings.length})</h2>
          <p className="mb-2 text-sm text-muted">Baris berikut dilewati atau perlu diperiksa. Perbaiki langsung di Google Sheet.</p>
          <ul className="list-disc space-y-1 pl-5">
            {snap.warnings.map((w, i) => (
              <li key={i}>
                <span className="font-semibold">{w.tab}</span>
                {w.row ? ` baris ${w.row}` : ""}: {w.message}
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {pending.length === 0 ? (
        <div className="rounded-xl border border-line bg-white px-4 py-12 text-center">
          <p className="text-lg font-medium">Tidak ada pembayaran yang menunggu verifikasi.</p>
          <p className="mt-1 text-muted">Alhamdulillah, semua sudah diperiksa.</p>
        </div>
      ) : (
        pending.map((p) => {
          const renter = snap.renters.find((r) => r.id === p.penyewa_id);
          const status = renter ? computeStatus(renter, snap.payments, today) : null;
          const lowConfidence = p.ai_keyakinan !== null && p.ai_keyakinan < 0.7;
          return (
            <Card key={p.id}>
              <div className="flex flex-col gap-4 md:flex-row">
                {p.bukti_url ? (
                  <a href={`/api/admin/bukti/${p.id}`} target="_blank" className="block shrink-0 md:w-64" rel="noreferrer">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={`/api/admin/bukti/${p.id}`}
                      alt={`Bukti transfer ${renter?.nama ?? ""}`}
                      className="max-h-96 w-full rounded-lg border border-line object-contain"
                    />
                  </a>
                ) : (
                  <div className="flex h-32 items-center justify-center rounded-lg bg-paper text-muted md:w-64">
                    Tanpa gambar
                  </div>
                )}
                <div className="flex-1">
                  <h2 className="text-xl font-semibold">{renter?.nama ?? `(penyewa ${p.penyewa_id} tidak ditemukan)`}</h2>
                  {renter ? <p className="text-muted">{roomLabel(renter, snap.rooms)}</p> : null}
                  <dl className="mt-4 grid grid-cols-2 gap-x-3 gap-y-2 border-y border-line py-3">
                    <dt className="text-muted">Jumlah (dibaca AI)</dt>
                    <dd className="tabular font-semibold">{formatMoney(p.ai_jumlah ?? p.jumlah)}</dd>
                    <dt className="text-muted">Tanggal transfer</dt>
                    <dd className="font-semibold">{formatDate(p.ai_tanggal ?? p.tanggal_bayar)}</dd>
                    <dt className="text-muted">Keyakinan AI</dt>
                    <dd className={`font-semibold ${lowConfidence ? "text-late" : ""}`}>
                      {p.ai_keyakinan === null ? "-" : `${Math.round(p.ai_keyakinan * 100)}%`}
                    </dd>
                    {status ? (
                      <>
                        <dt className="text-muted">Tunggakan saat ini</dt>
                        <dd className="tabular font-semibold">{formatMoney(status.overdue)}</dd>
                      </>
                    ) : null}
                  </dl>
                  {p.catatan ? <p className="mt-2 rounded-lg bg-wait-soft px-3 py-2 text-wait">{p.catatan}</p> : null}
                  <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-start">
                    <ActionForm action={approveAction} submitLabel="Setujui" className="flex-1">
                      <input type="hidden" name="id" value={p.id} />
                      <Field label="Ubah jumlah (opsional)" hint={`Kosongkan untuk ${formatMoney(p.jumlah)}`}>
                        <input name="jumlah" inputMode="decimal" placeholder={String(p.jumlah)} className={inputCls} />
                      </Field>
                      {oldDebt.get(p.penyewa_id) ? (
                        <Field
                          label="Bagian untuk tunggakan lama ($)"
                          hint={`Sisa tunggakan lama ${formatMoney(oldDebt.get(p.penyewa_id)!)}. ${
                            suggestedOldDebtPart(p) !== null ? "Diisi dari saran AI. " : ""
                          }0 = semua untuk sewa.`}
                        >
                          <input
                            name="utang"
                            inputMode="decimal"
                            defaultValue={String(suggestedOldDebtPart(p) ?? 0)}
                            className={inputCls}
                          />
                        </Field>
                      ) : null}
                    </ActionForm>
                    <ActionForm
                      action={rejectAction}
                      submitLabel="Tolak"
                      variant="danger"
                      confirmText="Tolak pembayaran ini? Penyewa akan diminta menghubungi pengurus."
                      className="sm:self-end"
                    >
                      <input type="hidden" name="id" value={p.id} />
                    </ActionForm>
                  </div>
                </div>
              </div>
            </Card>
          );
        })
      )}
    </div>
  );
}
