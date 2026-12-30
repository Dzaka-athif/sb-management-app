import { connection } from "next/server";
import { Suspense } from "react";
import { ActionForm, Field } from "@/components/ActionForm";
import { T } from "@/components/Lang";
import { inputCls, selectCls } from "@/components/styles";
import { CollapsibleSheet, Notice, PageTitle, Panel, Skeleton } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { cashHeld, sumMoney } from "@/lib/cash";
import { todaySydney } from "@/lib/dates";
import { TABS } from "@/lib/db/schema";
import { readCash, readSnapshot } from "@/lib/db/store";
import { formatDate, formatMoney } from "@/lib/format";
import { getLang, getT, pageTitle } from "@/lib/i18n/server";
import { sheetWarningEn } from "@/lib/view";
import { addOtherCashAction, cancelCashHandoverAction, recordCashHandoverAction, removeOtherCashAction } from "../actions";
import { HeldFields, type HeldGroup } from "./HeldFields";

export const generateMetadata = () => pageTitle("Tunai", "Cash");

/** Who the cash goes to, until a transfer names someone else. */
const DEFAULT_RECIPIENT = "Keuangan Staff";

export default function CashPage() {
  return (
    <>
      <PageTitle
        sub={
          <T
            id="Uang tunai dari penyewa yang masih dipegang pengurus, dan riwayat transfernya."
            en="Cash from renters that you still hold, and the history of passing it on."
          />
        }
      >
        <T id="Tunai" en="Cash" />
      </PageTitle>
      <Suspense fallback={<Skeleton rows={4} />}>
        <Cash />
      </Suspense>
    </>
  );
}

async function Cash() {
  await requireAdmin();
  await connection();
  const [t, lang, snap, cash] = await Promise.all([getT(), getLang(), readSnapshot(), readCash()]);
  const today = todaySydney();
  // An unreadable payment row may be cash too (row 0 = a readable row with another problem, shown on Beranda).
  const unreadable = [...cash.warnings, ...snap.warnings.filter((w) => w.tab === TABS.pembayaran && w.row)];
  const held = cashHeld(snap.payments, cash.other, cash.handovers);
  const nameOf = (id: string) => snap.renters.find((r) => r.id === id)?.nama ?? t("Penyewa tidak dikenal", "Unknown renter");

  // Only a correction left to settle: nothing to send, so no form.
  const canTransfer = held.total > 0;
  const groups: HeldGroup[] = [];
  for (const x of held.items) {
    const g = groups.find((y) => y.renterId === x.renterId);
    if (g) g.items.push(x);
    else groups.push({ renterId: x.renterId, name: nameOf(x.renterId), items: [x] });
  }

  const history = [...cash.handovers].sort((a, b) => b.tanggal.localeCompare(a.tanggal) || b.dibuat_pada.localeCompare(a.dibuat_pada));
  const last = history.find((h) => !h.dibatalkan_pada);
  const renterOf = new Map([...snap.payments, ...cash.other].map((x) => [x.id, x.penyewa_id]));
  const dateOf = new Map([...snap.payments.map((p) => [p.id, p.tanggal_bayar] as const), ...cash.other.map((o) => [o.id, o.tanggal] as const)]);
  const otherOf = new Map(cash.other.map((o) => [o.id, o.catatan] as const));
  const otherHeld = held.items.filter((x) => x.other && x.transferred === 0);
  const renters = [...snap.renters].sort((a, b) => Number(a.status !== "aktif") - Number(b.status !== "aktif") || a.nama.localeCompare(b.nama));

  return (
    <div className="space-y-10">
      {unreadable.length ? (
        <Notice tone="late">
          <p className="font-semibold">{t("Baris Sheet ini tidak terbaca, jadi jumlah di bawah bisa salah:", "These Sheet rows can't be read, so the totals below may be wrong:")}</p>
          <ul className="mt-1">
            {unreadable.map((w) => (
              <li key={`${w.tab}-${w.row}`}>
                {w.tab} {t("baris", "row")} {w.row}: {t(w.message, sheetWarningEn(w.message))}
              </li>
            ))}
          </ul>
          <p className="mt-1">{t("Perbaiki di Google Sheet sebelum menandai transfer.", "Fix them in the Google Sheet before marking a transfer.")}</p>
        </Notice>
      ) : null}

      <Panel>
        <div className="px-4 py-4 sm:px-6 sm:py-5">
          <h2 className="display text-[1.3rem] text-ink">{t("Belum ditransfer", "Not transferred yet")}</h2>
          <p className={`numeral mt-3 text-[3.1rem] ${held.total > 0 ? "text-wait" : "text-ink"}`}>{formatMoney(held.total)}</p>
          <p className="mt-2 text-[0.92rem] text-muted">
            {held.total < 0
              ? t(`Kelebihan transfer ${formatMoney(-held.total)}, mengurangi transfer berikutnya`, `${formatMoney(-held.total)} too much was transferred; it comes off the next transfer`)
              : canTransfer
                ? t(`${held.items.length} pembayaran tunai`, `${held.items.length} cash payment${held.items.length === 1 ? "" : "s"}`)
                : t("Semua tunai sudah ditransfer", "All cash has been transferred")}
            {last ? (
              <>
                {" · "}
                {t("transfer terakhir", "last transfer")} {formatMoney(last.jumlah)}, <span className="whitespace-nowrap">{formatDate(last.tanggal, lang)}</span>
              </>
            ) : null}
          </p>
        </div>
        {/* Always mounted, so "Tercatat: …" stays on screen when the last of the cash is transferred.
            The key starts it afresh after an undo, when that message is no longer true. */}
        <div className={canTransfer ? "border-t border-line" : "px-4 pb-4 empty:hidden sm:px-6 sm:pb-5"}>
          <ActionForm
            key={history.filter((h) => h.dibatalkan_pada).length}
            action={recordCashHandoverAction}
            submitLabel={t("Tandai sudah ditransfer", "Mark as transferred")}
            resetOnSuccess
            keepOnError
            resultOnly={!canTransfer}
            layout="footer"
          >
            <p className="mb-5 text-[0.95rem] text-ink-2">
              {t(
                "Kalau uangnya sudah ditransfer, hapus centang yang tidak termasuk, lalu tandai sudah ditransfer.",
                "Once you've sent the money, untick anything it doesn't cover, then mark it as transferred.",
              )}
            </p>
            <HeldFields key={held.items.map((x) => `${x.id}=${x.remaining}`).join()} groups={groups} />
            <div className="grid gap-4 border-t border-line pt-5 sm:grid-cols-2">
              <Field label={t("Tanggal transfer", "Transfer date")}>
                <input type="date" name="tanggal" required max={today} defaultValue={today} className={inputCls} />
              </Field>
              <Field label={t("Ditransfer ke", "Transferred to")}>
                <input name="penerima" required defaultValue={last?.penerima || DEFAULT_RECIPIENT} className={inputCls} />
              </Field>
              <Field label={t("Catatan", "Notes")} optional className="sm:col-span-2">
                <input name="catatan" className={inputCls} />
              </Field>
            </div>
          </ActionForm>
        </div>
      </Panel>

      <Panel className="overflow-hidden">
        <div className="border-b-[1.5px] border-ink px-4 pt-5 pb-3 sm:px-6">
          <h2 className="display text-[1.45rem] text-ink">{t("Riwayat transfer", "Transfer history")}</h2>
        </div>
        {history.length === 0 ? (
          <p className="px-4 py-6 text-muted sm:px-6">{t("Belum ada transfer yang tercatat.", "No transfers recorded yet.")}</p>
        ) : (
          <ul className="divide-y divide-line">
            {history.map((h) => (
              <li key={h.id}>
                <details className="group">
                  <summary className="flex min-h-11 cursor-pointer list-none items-center gap-4 px-4 py-3.5 hover:bg-well/70 sm:px-6 [&::-webkit-details-marker]:hidden">
                    <span className="min-w-0 flex-1">
                      <span className="tabular block font-semibold">{formatDate(h.tanggal, lang)}</span>
                      <span className="block text-sm wrap-anywhere text-muted">
                        {h.penerima}
                        {h.dibatalkan_pada ? ` · ${t("dibatalkan", "undone")}` : ""}
                      </span>
                    </span>
                    <span className={`numeral shrink-0 text-[1.3rem] ${h.dibatalkan_pada ? "text-muted line-through" : ""}`}>{formatMoney(h.jumlah)}</span>
                    <span className="shrink-0 rounded-md border border-line-strong px-3 py-1 text-sm font-medium group-open:bg-well">
                      <span className="group-open:hidden">{t("Rincian", "Details")}</span>
                      <span className="hidden group-open:inline">{t("Tutup", "Close")}</span>
                    </span>
                  </summary>
                  <div className="border-t border-line bg-well/40 px-4 py-4 sm:px-6">
                    <ul className="space-y-1.5">
                      {h.rincian.map((part) => (
                        <li key={part.id} className="flex justify-between gap-4">
                          <span className="min-w-0 wrap-anywhere">
                            {nameOf(renterOf.get(part.id) ?? "")}
                            {dateOf.has(part.id) ? <span className="tabular text-muted"> · {formatDate(dateOf.get(part.id), lang)}</span> : null}
                            {otherOf.has(part.id) ? (
                              <span className="block text-sm text-muted">
                                {t("Di luar aplikasi", "From outside the app")}
                                {otherOf.get(part.id) ? <span lang="id"> · {otherOf.get(part.id)}</span> : null}
                              </span>
                            ) : null}
                          </span>
                          <span className="tabular shrink-0">{formatMoney(part.jumlah)}</span>
                        </li>
                      ))}
                    </ul>
                    {h.catatan ? <p lang="id" className="mt-3 text-sm wrap-anywhere text-muted">{h.catatan}</p> : null}
                    {h.dibatalkan_pada ? (
                      <p className="mt-3 text-sm text-muted">
                        {t("Dibatalkan. Pembayarannya kembali ke daftar belum ditransfer.", "Undone. Its payments went back to the not transferred list.")}
                      </p>
                    ) : (
                      <div className="mt-4">
                        <ActionForm
                          action={cancelCashHandoverAction}
                          submitLabel={
                            <>
                              {t("Batalkan tanda transfer", "Undo this transfer")}
                              <span className="sr-only">
                                : {formatMoney(h.jumlah)}, {formatDate(h.tanggal, lang)}
                              </span>
                            </>
                          }
                          variant="danger"
                          layout="button"
                          confirmText={t(
                            `Batalkan transfer ${formatMoney(h.jumlah)}? Uangnya akan dihitung belum ditransfer lagi.`,
                            `Undo the ${formatMoney(h.jumlah)} transfer? Its cash will count as not transferred again.`,
                          )}
                        >
                          <input type="hidden" name="id" value={h.id} />
                        </ActionForm>
                      </div>
                    )}
                  </div>
                </details>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <CollapsibleSheet
        title={t("Tunai di luar aplikasi", "Cash from outside the app")}
        sub={t(
          "Misalnya tunai yang diterima sebelum aplikasi ini dipakai. Tidak dihitung sebagai pembayaran sewa.",
          "For example, cash received before the app was in use. It doesn't count as a rent payment.",
        )}
        aside={otherHeld.length ? formatMoney(sumMoney(otherHeld.map((x) => x.remaining))) : undefined}
      >
        {otherHeld.length ? (
          <ul className="divide-y divide-line border-b border-line">
            {otherHeld.map((x) => (
              <li key={x.id} className="flex items-center justify-between gap-4 px-4 py-3 sm:px-6">
                <span className="min-w-0 flex-1 wrap-anywhere">
                  <span className="font-semibold">{nameOf(x.renterId)}</span>
                  <span className="block text-sm text-muted">
                    <span className="tabular">{formatDate(x.date, lang)}</span>
                    {x.note ? <span lang="id"> · {x.note}</span> : null}
                  </span>
                </span>
                <span className="tabular shrink-0">{formatMoney(x.remaining)}</span>
                <ActionForm
                  action={removeOtherCashAction}
                  submitLabel={
                    <>
                      {t("Hapus", "Remove")}
                      <span className="sr-only">
                        : {nameOf(x.renterId)}, {formatMoney(x.remaining)}, {formatDate(x.date, lang)}
                      </span>
                    </>
                  }
                  variant="secondary"
                  layout="button"
                  confirmText={t(
                    `Hapus ${formatMoney(x.remaining)} dari ${nameOf(x.renterId)}, ${formatDate(x.date, lang)}?`,
                    `Remove ${formatMoney(x.remaining)} from ${nameOf(x.renterId)}, ${formatDate(x.date, lang)}?`,
                  )}
                >
                  <input type="hidden" name="id" value={x.id} />
                </ActionForm>
              </li>
            ))}
          </ul>
        ) : null}
        {/* The key starts it afresh after a removal, when "Ditambahkan: …" may no longer be true. */}
        <ActionForm
          key={cash.other.filter((o) => o.dibatalkan_pada).length}
          action={addOtherCashAction}
          submitLabel={t("Tambah tunai", "Add cash")}
          resetOnSuccess
          keepOnError
          layout="footer"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("Penyewa", "Renter")}>
              <select name="penyewa_id" required defaultValue="" className={selectCls}>
                <option value="">{t("— Pilih penyewa —", "Choose a renter")}</option>
                {renters.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.nama}
                    {r.status === "aktif" ? "" : ` (${t("keluar", "moved out")})`}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t("Jumlah ($)", "Amount ($)")}>
              <input name="jumlah" required inputMode="decimal" className={inputCls} />
            </Field>
            <Field label={t("Tanggal diterima", "Date received")}>
              <input type="date" name="tanggal" required max={today} className={inputCls} />
            </Field>
            <Field label={t("Catatan", "Notes")} optional>
              <input name="catatan" className={inputCls} />
            </Field>
          </div>
        </ActionForm>
      </CollapsibleSheet>
    </div>
  );
}
