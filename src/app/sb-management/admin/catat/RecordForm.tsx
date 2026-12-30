import { ActionForm, RowField, type FormActionFn } from "@/components/ActionForm";
import { T } from "@/components/Lang";
import { checkboxCls, inputCls } from "@/components/styles";
import { FormCard } from "@/components/ui";
import { computeStatus, oldDebtStatus } from "@/lib/billing/engine";
import type { DateStr } from "@/lib/dates";
import { formatMoney, formatRange } from "@/lib/format";
import type { Snapshot } from "@/lib/types";
import { roomLabel } from "@/lib/view";
import { MethodSelect, RecordFields, type RenterOption } from "./RecordFields";

/** Record a payment by hand. Shown by the site and by the public demo, each with its own data and action. */
export function RecordForm({ snap, today, preselect = "", action }: { snap: Snapshot; today: DateStr; preselect?: string; action: FormActionFn }) {
  const withOldDebt = snap.renters
    .map((r) => ({ r, d: oldDebtStatus(r, snap.payments) }))
    .filter(({ d }) => d && d.remaining > 0)
    .map(({ r, d }) => `${r.nama.split(" ")[0]} ${formatMoney(d!.remaining)}`);
  const renters = [...snap.renters].sort(
    (a, b) => (a.status === b.status ? a.nama.localeCompare(b.nama) : a.status === "aktif" ? -1 : 1),
  );
  const options: RenterOption[] = renters.map((r) => {
    const st = computeStatus(r, snap.payments, today, 8);
    const queue = [
      ...(st.openingOutstanding > 0 ? [{ label: ["Tunggakan sebelumnya", "Earlier arrears"] as const, remaining: st.openingOutstanding }] : []),
      ...st.weeks
        .filter((w) => w.paid < w.amount)
        .slice(0, 12)
        .map((w) => ({
          label: [formatRange(w.start, w.end), formatRange(w.start, w.end, false, "en")] as const,
          remaining: Math.round((w.amount - w.paid) * 100) / 100,
        })),
    ];
    return {
      id: r.id,
      label: `${r.nama} (${roomLabel(r, snap.rooms)})`,
      movedOut: r.status === "keluar",
      tarif: r.tarif_mingguan,
      overdue: st.overdue,
      overdueWeeks: st.overdueWeeks,
      credit: st.credit,
      paidUntil: st.paidUntil,
      oldDebt: st.oldDebt?.remaining ?? 0,
      queue,
    };
  });
  const oldDebtHint = withOldDebt.length ? (
    <T
      id={`Pilih “Tunggakan lama” untuk mencicil tunggakan lama (${withOldDebt.join(", ")}).`}
      en={`Choose “Old arrears” for an instalment on old arrears (${withOldDebt.join(", ")}).`}
    />
  ) : (
    <T
      id="“Tunggakan lama” hanya untuk penyewa yang punya tunggakan lama di data penyewa."
      en="“Old arrears” is only for renters with old arrears in their details."
    />
  );

  return (
    <FormCard className="max-w-3xl">
      <ActionForm action={action} submitLabel={<T id="Simpan pembayaran" en="Save payment" />} resetOnSuccess layout="footer">
        <div className="divide-y divide-line">
          <RecordFields renters={options} preselect={preselect} oldDebtHint={oldDebtHint} />
          <RowField label={<T id="Tanggal bayar" en="Payment date" />}>
            <input type="date" name="tanggal_bayar" required defaultValue={today} className={inputCls} />
          </RowField>
          <RowField label={<T id="Metode" en="Method" />}>
            <MethodSelect />
          </RowField>
          <RowField label={<T id="Catatan" en="Notes" />} optional>
            <input name="catatan" className={inputCls} />
          </RowField>
          <div className="pt-5 sm:grid sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:gap-8">
            <span className="hidden sm:block" />
            <label className="flex items-start gap-3">
              <input type="checkbox" name="kirim_kuitansi" defaultChecked className={`mt-0.5 ${checkboxCls}`} />
              <span>
                <span className="font-medium"><T id="Kirim kuitansi ke WhatsApp penyewa" en="Send the renter a WhatsApp receipt" /></span>
                <span className="block text-sm text-muted">
                  <T id="Berisi jumlah, minggu yang ditutup, dan status terbaru." en="Shows the amount, the weeks covered and the latest status." />
                </span>
              </span>
            </label>
          </div>
        </div>
      </ActionForm>
    </FormCard>
  );
}
