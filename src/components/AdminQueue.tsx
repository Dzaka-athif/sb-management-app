import Link from "next/link";
import type { ReactNode } from "react";
import { computeStatus, oldDebtStatus } from "@/lib/billing/engine";
import type { DateStr } from "@/lib/dates";
import { formatDate, formatMoney, formatRange } from "@/lib/format";
import { suggestedOldDebtPart } from "@/lib/old-debt-part";
import type { Payment, Renter, Snapshot } from "@/lib/types";
import { roomLabel, sheetWarningEn } from "@/lib/view";
import { ActionForm, Field, type FormActionFn } from "./ActionForm";
import { ConfirmForm } from "./ConfirmForm";
import { T } from "./Lang";
import { DateTile } from "./RenterDetail";
import { inputCls } from "./styles";
import { buttonCls, Card } from "./ui";

/**
 * The rent admin's home: what needs doing, the transfer proofs to check, and
 * the latest payments. Shown by the site and by the public demo, each with its
 * own data and actions.
 */
export function AdminQueue({
  snap,
  today,
  failedSends = 0,
  cash,
  renterHref,
  proof,
  attention,
  actions,
}: {
  snap: Snapshot;
  today: DateStr;
  /** WhatsApp messages that failed in the last 7 days. */
  failedSends?: number;
  /** Cash still held (spec §7.5); left out when there is none. */
  cash?: { total: number; count: number; oldest: DateStr };
  renterHref: (id: string) => string;
  /** The picture of a waiting payment's transfer proof. */
  proof: (p: Payment, renter: Renter | undefined) => ReactNode;
  /** More rows for "Perlu tindakan" (<AttentionRow>). */
  attention?: ReactNode;
  actions: { approve: FormActionFn; reject: FormActionFn; remind: FormActionFn };
}) {
  const pending = snap.payments
    .filter((p) => p.status === "menunggu")
    .sort((a, b) => a.dibuat_pada.localeCompare(b.dibuat_pada));
  const oldDebt = new Map(
    snap.renters.map((r) => [r.id, oldDebtStatus(r, snap.payments)?.remaining ?? 0] as const).filter(([, v]) => v > 0),
  );
  const late = snap.renters
    .map((r) => ({ r, s: computeStatus(r, snap.payments, today) }))
    .filter(({ s }) => s.overdue > 0 && !s.movedOut)
    .sort((a, b) => b.s.overdue - a.s.overdue);
  const recent = snap.payments
    .filter((p) => p.status === "disetujui" && p.catatan.indexOf("bagian tunggakan lama dari ") !== 0)
    .sort((a, b) => b.tanggal_bayar.localeCompare(a.tanggal_bayar) || b.dibuat_pada.localeCompare(a.dibuat_pada))
    .slice(0, 8);
  const renterName = new Map(snap.renters.map((r) => [r.id, r]));
  const todo = late.length + (pending.length ? 1 : 0) + (failedSends ? 1 : 0) + (cash ? 1 : 0);

  return (
    <div className="space-y-10">
      {snap.warnings.length ? (
        <Card className="border-wait/40">
          <h2 className="mb-2 display text-[1.45rem] text-wait">
            <T id={`Peringatan data Sheet (${snap.warnings.length})`} en={`Sheet data warnings (${snap.warnings.length})`} />
          </h2>
          <p className="mb-2 text-sm text-muted">
            <T
              id="Baris berikut dilewati atau perlu diperiksa. Perbaiki langsung di Google Sheet."
              en="These rows were skipped or need checking. Fix them in the Google Sheet."
            />
          </p>
          <ul className="list-disc space-y-1 pl-5">
            {snap.warnings.map((w, i) => (
              <li key={i}>
                <span className="font-semibold">{w.tab}</span>
                {w.row ? <T id={` baris ${w.row}`} en={` row ${w.row}`} /> : null}: <T id={w.message} en={sheetWarningEn(w.message)} />
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <section>
        <SheetHead title={<T id="Perlu tindakan" en="Needs action" />} aside={todo ? <T id={`${todo} hal`} en={`${todo} item${todo === 1 ? "" : "s"}`} /> : undefined} />
        <ul className="divide-y divide-line">
          {pending.length ? (
            <AttentionRow
              tone="wait"
              title={<T id="Bukti transfer menunggu verifikasi" en="Transfer proofs awaiting verification" />}
              figure={String(pending.length)}
              text={<T id="Periksa jumlahnya, lalu Setujui atau Tolak." en="Check the amount, then Approve or Reject." />}
            >
              <a href="#antrian" className={buttonCls("secondary")}>
                <T id="Lihat" en="View" />
              </a>
            </AttentionRow>
          ) : null}
          {/* Above the late renters, so a long list never hides it. */}
          {cash ? (
            <AttentionRow
              tone="wait"
              title={<T id="Tunai belum ditransfer" en="Cash not transferred yet" />}
              figure={formatMoney(cash.total)}
              text={
                <T
                  id={`${cash.count} pembayaran · sejak ${formatDate(cash.oldest)}`}
                  en={`${cash.count} payment${cash.count === 1 ? "" : "s"} · since ${formatDate(cash.oldest, "en")}`}
                />
              }
            >
              <Link href="/sb-management/admin/tunai" className={buttonCls("secondary")}>
                <T id="Lihat" en="View" />
              </Link>
            </AttentionRow>
          ) : null}
          {late.map(({ r, s }) => (
            <AttentionRow
              key={r.id}
              tone="late"
              title={r.nama}
              figure={formatMoney(s.overdue)}
              text={
                <T
                  id={`Terlambat · ${roomLabel(r, snap.rooms)} · ${s.overdueWeeks} minggu${s.overdueRange ? ` · ${formatRange(s.overdueRange.start, s.overdueRange.end)}` : ""}`}
                  en={`Overdue · ${roomLabel(r, snap.rooms)} · ${s.overdueWeeks} week${s.overdueWeeks === 1 ? "" : "s"}${s.overdueRange ? ` · ${formatRange(s.overdueRange.start, s.overdueRange.end, false, "en")}` : ""}`}
                />
              }
            >
              {r.no_wa ? (
                <ConfirmForm
                  action={actions.remind}
                  submitLabel={<T id="Kirim pengingat" en="Send reminder" />}
                  pendingLabel={<T id="Mengirim…" en="Sending…" />}
                  variant="secondary"
                  layout="button"
                  confirm={{ id: `Kirim pengingat WhatsApp ke ${r.nama} sekarang?`, en: `Send ${r.nama} a WhatsApp reminder now?` }}
                >
                  <input type="hidden" name="id" value={r.id} />
                </ConfirmForm>
              ) : null}
              <Link href={renterHref(r.id)} className={buttonCls("secondary")}>
                <T id="Buka" en="Open" />
              </Link>
            </AttentionRow>
          ))}
          {failedSends ? (
            <AttentionRow
              tone="late"
              title={
                <T
                  id={`${failedSends} pesan WhatsApp gagal terkirim (7 hari terakhir)`}
                  en={`${failedSends} WhatsApp message${failedSends === 1 ? "" : "s"} failed to send (last 7 days)`}
                />
              }
              text={<T id="Lihat siapa dan alasannya di Log." en="See who and why in the Log." />}
            >
              <Link href="/sb-management/admin/log?gagal=1" className={buttonCls("secondary")}>
                <T id="Lihat" en="View" />
              </Link>
            </AttentionRow>
          ) : null}
          {attention}
          {!todo ? (
            <li className="py-5 text-ink-2">
              <T id="Alhamdulillah, tidak ada yang perlu ditindaklanjuti." en="Alhamdulillah, nothing needs doing." />
            </li>
          ) : null}
          {oldDebt.size ? (
            <li className="py-3 text-[0.85rem] text-muted">
              <T
                id={
                  <>
                    <span className="font-medium text-wait">Tunggakan lama</span> (dicicil terpisah):
                  </>
                }
                en={
                  <>
                    <span className="font-medium text-wait">Old arrears</span> (paid off separately):
                  </>
                }
              />{" "}
              {[...oldDebt].map(([id, v]) => `${renterName.get(id)?.nama.split(" ")[0] ?? id} ${formatMoney(v)}`).join(", ")}
            </li>
          ) : null}
        </ul>
      </section>

      {pending.length === 0 ? null : (
        <section id="antrian" className="scroll-mt-6">
          <SheetHead
            title={<T id="Menunggu verifikasi" en="Awaiting verification" />}
            aside={<T id={`${pending.length} bukti`} en={`${pending.length} proof${pending.length === 1 ? "" : "s"}`} />}
          />
          <div className="mt-4 space-y-4">
          {pending.map((p) => {
          const renter = snap.renters.find((r) => r.id === p.penyewa_id);
          const status = renter ? computeStatus(renter, snap.payments, today) : null;
          const lowConfidence = p.ai_keyakinan !== null && p.ai_keyakinan < 0.7;
          return (
            <Card key={p.id}>
              <div className="flex flex-col gap-4 md:flex-row">
                {proof(p, renter)}
                <div className="flex-1">
                  <h3 className="display text-[1.6rem]">{renter?.nama ?? <T id={`(penyewa ${p.penyewa_id} tidak ditemukan)`} en={`(renter ${p.penyewa_id} not found)`} />}</h3>
                  {renter ? <p className="text-muted">{roomLabel(renter, snap.rooms)}</p> : null}
                  <dl className="mt-4 grid grid-cols-2 gap-x-3 gap-y-2 border-y border-line py-3">
                    <dt className="text-muted"><T id="Jumlah (dibaca AI)" en="Amount (read by AI)" /></dt>
                    <dd className="numeral text-[1.6rem] text-wait">{formatMoney(p.ai_jumlah ?? p.jumlah)}</dd>
                    <dt className="text-muted"><T id="Tanggal transfer" en="Transfer date" /></dt>
                    <dd className="font-semibold"><T id={formatDate(p.ai_tanggal ?? p.tanggal_bayar)} en={formatDate(p.ai_tanggal ?? p.tanggal_bayar, "en")} /></dd>
                    <dt className="text-muted"><T id="Keyakinan AI" en="AI confidence" /></dt>
                    <dd className={`font-semibold ${lowConfidence ? "text-late" : ""}`}>
                      {p.ai_keyakinan === null ? "-" : `${Math.round(p.ai_keyakinan * 100)}%`}
                    </dd>
                    {status ? (
                      <>
                        <dt className="text-muted"><T id="Tunggakan saat ini" en="Overdue now" /></dt>
                        <dd className="tabular font-semibold">{formatMoney(status.overdue)}</dd>
                      </>
                    ) : null}
                  </dl>
                  {p.catatan ? <p lang="id" className="mt-2 rounded-md bg-wait-soft px-3 py-2 text-wait">{p.catatan}</p> : null}
                  <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-start">
                    <ActionForm action={actions.approve} submitLabel={<T id="Setujui" en="Approve" />} className="flex-1">
                      <input type="hidden" name="id" value={p.id} />
                      <Field
                        label={<T id="Ubah jumlah (opsional)" en="Change the amount (optional)" />}
                        hint={<T id={`Kosongkan untuk ${formatMoney(p.jumlah)}`} en={`Leave blank for ${formatMoney(p.jumlah)}`} />}
                      >
                        <input name="jumlah" inputMode="decimal" placeholder={String(p.jumlah)} className={inputCls} />
                      </Field>
                      {oldDebt.get(p.penyewa_id) ? (
                        <Field
                          label={<T id="Bagian untuk tunggakan lama ($)" en="Part for old arrears ($)" />}
                          hint={
                            <T
                              id={`Sisa tunggakan lama ${formatMoney(oldDebt.get(p.penyewa_id)!)}. ${
                                suggestedOldDebtPart(p) !== null ? "Diisi dari saran AI. " : ""
                              }0 = semua untuk sewa.`}
                              en={`${formatMoney(oldDebt.get(p.penyewa_id)!)} of old arrears left. ${
                                suggestedOldDebtPart(p) !== null ? "Filled in from the AI's suggestion. " : ""
                              }0 = all for rent.`}
                            />
                          }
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
                    <ConfirmForm
                      action={actions.reject}
                      submitLabel={<T id="Tolak" en="Reject" />}
                      variant="danger"
                      confirm={{
                        id: "Tolak pembayaran ini? Penyewa akan diminta menghubungi pengurus.",
                        en: "Reject this payment? The renter will be asked to contact the committee.",
                      }}
                      className="sm:self-end"
                    >
                      <input type="hidden" name="id" value={p.id} />
                    </ConfirmForm>
                  </div>
                </div>
              </div>
            </Card>
          );
          })}
          </div>
        </section>
      )}

      <section>
        <SheetHead
          title={<T id="Pembayaran terbaru" en="Latest payments" />}
          aside={<T id="Kelola di halaman penyewa" en="Manage on the renter's page" />}
        />
        {recent.length === 0 ? (
          <p className="py-6 text-muted"><T id="Belum ada pembayaran." en="No payments yet." /></p>
        ) : (
          <ul className="divide-y divide-line">
            {recent.map((p) => {
              const r = renterName.get(p.penyewa_id);
              return (
                <li key={p.id}>
                  <Link href={renterHref(p.penyewa_id)} className="-mx-2 flex items-center gap-4 rounded-[4px] px-2 py-3 hover:bg-well/70">
                    <T id={<DateTile date={p.tanggal_bayar} lang="id" />} en={<DateTile date={p.tanggal_bayar} lang="en" />} />
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">{r?.nama ?? p.penyewa_id}</span>
                      <span className="block text-[0.85rem] text-muted">
                        {p.metode === "tunai" ? <T id="Tunai" en="Cash" /> : "Transfer"}
                        {p.untuk === "utang_lama" ? <T id=" · tunggakan lama" en=" · old arrears" /> : null} · via {p.sumber === "wa" ? "WhatsApp" : "website"}
                      </span>
                    </span>
                    <span className="numeral shrink-0 text-[1.45rem] text-ok">{formatMoney(p.jumlah)}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

/** A section heading on the calendar sheet: condensed title over the ink rule, a quiet note at right. */
function SheetHead({ title, aside }: { title: ReactNode; aside?: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b-[1.5px] border-ink pb-2.5">
      <h2 className="display text-[1.6rem]">{title}</h2>
      {aside ? <span className="text-[0.85rem] text-muted">{aside}</span> : null}
    </div>
  );
}

export function AttentionRow({
  tone,
  title,
  text,
  figure,
  children,
}: {
  tone: "late" | "wait";
  title: ReactNode;
  text: ReactNode;
  /** The amount or count, printed as a calendar numeral in the row's state ink. */
  figure?: string;
  children?: ReactNode;
}) {
  return (
    <li className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between">
      <span className="flex min-w-0 flex-1 items-start gap-3">
        <span
          className={`mt-[0.45rem] size-2.5 shrink-0 rounded-full ${tone === "late" ? "border-2 border-late" : "border-[1.5px] border-dashed border-wait"}`}
          aria-hidden="true"
        />
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">{title}</span>
          <span className="block text-[0.85rem] text-muted">{text}</span>
        </span>
        {figure ? <span className={`numeral shrink-0 pt-0.5 text-[1.5rem] ${tone === "late" ? "text-late" : "text-wait"}`}>{figure}</span> : null}
      </span>
      <span className="flex shrink-0 flex-wrap items-center gap-2 pl-5 sm:pl-3">{children}</span>
    </li>
  );
}
