import Link from "next/link";
import type { ReactNode } from "react";
import { computeStatus, oldDebtStatus } from "@/lib/billing/engine";
import type { DateStr } from "@/lib/dates";
import { formatDate, formatMoney, formatRange } from "@/lib/format";
import { suggestedOldDebtPart } from "@/lib/old-debt-part";
import type { Payment, Renter, Snapshot } from "@/lib/types";
import { roomLabel } from "@/lib/view";
import { ActionForm, Field, type FormActionFn } from "./ActionForm";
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
  renterHref,
  proof,
  attention,
  actions,
}: {
  snap: Snapshot;
  today: DateStr;
  /** WhatsApp messages that failed in the last 7 days. */
  failedSends?: number;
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

  return (
    <div className="space-y-10">
      {snap.warnings.length ? (
        <Card className="border-wait/40">
          <h2 className="mb-2 display text-[1.45rem] text-wait">Peringatan data Sheet ({snap.warnings.length})</h2>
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

      <section>
        <SheetHead title="Perlu tindakan" aside={late.length || pending.length ? `${late.length + (pending.length ? 1 : 0) + (failedSends ? 1 : 0)} hal` : undefined} />
        <ul className="divide-y divide-line">
          {pending.length ? (
            <AttentionRow tone="wait" title="Bukti transfer menunggu verifikasi" figure={String(pending.length)} text="Periksa jumlahnya, lalu Setujui atau Tolak.">
              <a href="#antrian" className={buttonCls("secondary")}>
                Lihat
              </a>
            </AttentionRow>
          ) : null}
          {late.map(({ r, s }) => (
            <AttentionRow
              key={r.id}
              tone="late"
              title={r.nama}
              figure={formatMoney(s.overdue)}
              text={`Terlambat · ${roomLabel(r, snap.rooms)} · ${s.overdueWeeks} minggu${s.overdueRange ? ` · ${formatRange(s.overdueRange.start, s.overdueRange.end)}` : ""}`}
            >
              {r.no_wa ? (
                <ActionForm
                  action={actions.remind}
                  submitLabel="Kirim pengingat"
                  pendingLabel="Mengirim…"
                  variant="secondary"
                  layout="button"
                  confirmText={`Kirim pengingat WhatsApp ke ${r.nama} sekarang?`}
                >
                  <input type="hidden" name="id" value={r.id} />
                </ActionForm>
              ) : null}
              <Link href={renterHref(r.id)} className={buttonCls("secondary")}>
                Buka
              </Link>
            </AttentionRow>
          ))}
          {failedSends ? (
            <AttentionRow tone="late" title={`${failedSends} pesan WhatsApp gagal terkirim (7 hari terakhir)`} text="Lihat siapa dan alasannya di Log.">
              <Link href="/sb-management/admin/log?gagal=1" className={buttonCls("secondary")}>
                Lihat
              </Link>
            </AttentionRow>
          ) : null}
          {attention}
          {!pending.length && !late.length && !failedSends ? (
            <li className="py-5 text-ink-2">Alhamdulillah, tidak ada yang perlu ditindaklanjuti.</li>
          ) : null}
          {oldDebt.size ? (
            <li className="py-3 text-[0.85rem] text-muted">
              <span className="font-medium text-wait">Tunggakan lama</span> (dicicil terpisah):{" "}
              {[...oldDebt].map(([id, v]) => `${renterName.get(id)?.nama.split(" ")[0] ?? id} ${formatMoney(v)}`).join(", ")}
            </li>
          ) : null}
        </ul>
      </section>

      {pending.length === 0 ? null : (
        <section id="antrian" className="scroll-mt-6">
          <SheetHead title="Menunggu verifikasi" aside={`${pending.length} bukti`} />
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
                  <h3 className="display text-[1.6rem]">{renter?.nama ?? `(penyewa ${p.penyewa_id} tidak ditemukan)`}</h3>
                  {renter ? <p className="text-muted">{roomLabel(renter, snap.rooms)}</p> : null}
                  <dl className="mt-4 grid grid-cols-2 gap-x-3 gap-y-2 border-y border-line py-3">
                    <dt className="text-muted">Jumlah (dibaca AI)</dt>
                    <dd className="numeral text-[1.6rem] text-wait">{formatMoney(p.ai_jumlah ?? p.jumlah)}</dd>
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
                  {p.catatan ? <p className="mt-2 rounded-md bg-wait-soft px-3 py-2 text-wait">{p.catatan}</p> : null}
                  <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-start">
                    <ActionForm action={actions.approve} submitLabel="Setujui" className="flex-1">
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
                      action={actions.reject}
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
          })}
          </div>
        </section>
      )}

      <section>
        <SheetHead title="Pembayaran terbaru" aside="Kelola di halaman penyewa" />
        {recent.length === 0 ? (
          <p className="py-6 text-muted">Belum ada pembayaran.</p>
        ) : (
          <ul className="divide-y divide-line">
            {recent.map((p) => {
              const r = renterName.get(p.penyewa_id);
              return (
                <li key={p.id}>
                  <Link href={renterHref(p.penyewa_id)} className="-mx-2 flex items-center gap-4 rounded-[4px] px-2 py-3 hover:bg-well/70">
                    <DateTile date={p.tanggal_bayar} />
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">{r?.nama ?? p.penyewa_id}</span>
                      <span className="block text-[0.85rem] text-muted">
                        {p.metode === "tunai" ? "Tunai" : "Transfer"}
                        {p.untuk === "utang_lama" ? " · tunggakan lama" : ""} · via {p.sumber === "wa" ? "WhatsApp" : "website"}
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
function SheetHead({ title, aside }: { title: string; aside?: string }) {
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
  title: string;
  text: string;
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
