import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { ActionForm, Field } from "@/components/ActionForm";
import { inputCls } from "@/components/styles";
import { DateTile } from "@/components/RenterDetail";
import { buttonCls, Card, Notice, PageTitle, Skeleton } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { computeStatus, oldDebtStatus } from "@/lib/billing/engine";
import { readSnapshot, readWaLogs } from "@/lib/db/store";
import { addDays, todaySydney } from "@/lib/dates";
import { env } from "@/lib/env";
import { formatDate, formatMoney, formatRange } from "@/lib/format";
import { suggestedOldDebtPart } from "@/lib/payments";
import { roomLabel } from "@/lib/view";
import { listTemplates } from "@/lib/whatsapp/templates";
import { approveAction, rejectAction, sendReminderAction } from "./actions";

export const metadata = { title: "Beranda" };

export default function AdminHome() {
  return (
    <>
      <PageTitle
        sub="Yang perlu ditindaklanjuti, bukti transfer yang menunggu, dan pembayaran terbaru."
        action={
          <Link href="/sb-management/admin/catat" className={buttonCls("primary")}>
            Catat bayar
          </Link>
        }
      >
        Beranda
      </PageTitle>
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
  const wa = await readWaLogs().catch(() => []);
  // dibuat_pada is an ISO timestamp, so comparing with a date string works.
  const weekAgo = addDays(today, -7);
  const failedSends = wa.filter((l) => l.arah === "keluar" && l.status === "error" && l.dibuat_pada >= weekAgo).length;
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
      {env.demoMode ? (
        <Notice>
          Mode demo: data disimpan di file lokal (.data/demo-db.json), pesan WhatsApp hanya dicatat di log server. Atur
          GOOGLE_SHEET_ID dan GOOGLE_SERVICE_ACCOUNT_JSON untuk memakai Google Sheet.
        </Notice>
      ) : null}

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
                  action={sendReminderAction}
                  submitLabel="Kirim pengingat"
                  pendingLabel="Mengirim…"
                  variant="secondary"
                  layout="button"
                  confirmText={`Kirim pengingat WhatsApp ke ${r.nama} sekarang?`}
                >
                  <input type="hidden" name="id" value={r.id} />
                </ActionForm>
              ) : null}
              <Link href={`/sb-management/admin/penyewa/${r.id}`} className={buttonCls("secondary")}>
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
          <Suspense fallback={null}>
            <TemplateAttention />
          </Suspense>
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
                {p.bukti_url ? (
                  <a href={`/api/admin/bukti/${p.id}`} target="_blank" className="block shrink-0 md:w-64" rel="noreferrer">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={`/api/admin/bukti/${p.id}`}
                      alt={`Bukti transfer ${renter?.nama ?? ""}`}
                      className="max-h-96 w-full rounded-md border border-line object-contain"
                    />
                  </a>
                ) : (
                  <div className="flex h-32 items-center justify-center rounded-[4px] border border-dashed border-line-strong text-[0.9rem] text-muted md:w-64">
                    Tanpa gambar
                  </div>
                )}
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
                  <Link href={`/sb-management/admin/penyewa/${p.penyewa_id}`} className="-mx-2 flex items-center gap-4 rounded-[4px] px-2 py-3 hover:bg-well/70">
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

function AttentionRow({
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
  children?: React.ReactNode;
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

/** Templates Meta hasn't approved (yet): the bot can't use them outside the 24-hour window. */
async function TemplateAttention() {
  if (!env.waEnabled) return null;
  const templates = await listTemplates().catch(() => null);
  if (!templates) return null;
  const notApproved = templates.filter((t) => t.status !== "APPROVED");
  if (!notApproved.length) return null;
  const rejected = notApproved.some((t) => t.status === "REJECTED");
  return (
    <AttentionRow
      tone={rejected ? "late" : "wait"}
      title={`${notApproved.length} template WhatsApp belum disetujui Meta`}
      text={notApproved.map((t) => `${t.name} (${t.language}): ${t.status === "PENDING" ? "dalam review" : t.status.toLowerCase()}`).join(", ")}
    >
      <Link href="/sb-management/admin/pengaturan" className={buttonCls("secondary")}>
        Lihat
      </Link>
    </AttentionRow>
  );
}
