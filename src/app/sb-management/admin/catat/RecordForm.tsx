import { ActionForm, RowField, type FormActionFn } from "@/components/ActionForm";
import { checkboxCls, inputCls, selectCls } from "@/components/styles";
import { FormCard } from "@/components/ui";
import { computeStatus, oldDebtStatus } from "@/lib/billing/engine";
import type { DateStr } from "@/lib/dates";
import { formatMoney, formatRange } from "@/lib/format";
import type { Snapshot } from "@/lib/types";
import { roomLabel } from "@/lib/view";
import { RecordFields, type RenterOption } from "./RecordFields";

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
      ...(st.openingOutstanding > 0 ? [{ label: "Tunggakan sebelumnya", remaining: st.openingOutstanding }] : []),
      ...st.weeks
        .filter((w) => w.paid < w.amount)
        .slice(0, 12)
        .map((w) => ({ label: formatRange(w.start, w.end), remaining: Math.round((w.amount - w.paid) * 100) / 100 })),
    ];
    return {
      id: r.id,
      label: `${r.nama} (${roomLabel(r, snap.rooms)})${r.status === "keluar" ? " — keluar" : ""}`,
      tarif: r.tarif_mingguan,
      overdue: st.overdue,
      overdueWeeks: st.overdueWeeks,
      credit: st.credit,
      paidUntil: st.paidUntil,
      oldDebt: st.oldDebt?.remaining ?? 0,
      queue,
    };
  });
  const oldDebtHint = withOldDebt.length
    ? `Pilih “Tunggakan lama” untuk mencicil tunggakan lama (${withOldDebt.join(", ")}).`
    : "“Tunggakan lama” hanya untuk penyewa yang punya tunggakan lama di data penyewa.";

  return (
    <FormCard className="max-w-3xl">
      <ActionForm action={action} submitLabel="Simpan pembayaran" resetOnSuccess layout="footer">
        <div className="divide-y divide-line">
          <RecordFields renters={options} preselect={preselect} oldDebtHint={oldDebtHint} />
          <RowField label="Tanggal bayar">
            <input type="date" name="tanggal_bayar" required defaultValue={today} className={inputCls} />
          </RowField>
          <RowField label="Metode">
            <select name="metode" defaultValue="tunai" className={selectCls}>
              <option value="tunai">Tunai</option>
              <option value="transfer">Transfer</option>
            </select>
          </RowField>
          <RowField label="Catatan" optional>
            <input name="catatan" className={inputCls} />
          </RowField>
          <div className="pt-5 sm:grid sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:gap-8">
            <span className="hidden sm:block" />
            <label className="flex items-start gap-3">
              <input type="checkbox" name="kirim_kuitansi" defaultChecked className={`mt-0.5 ${checkboxCls}`} />
              <span>
                <span className="font-medium">Kirim kuitansi ke WhatsApp penyewa</span>
                <span className="block text-sm text-muted">Berisi jumlah, minggu yang ditutup, dan status terbaru.</span>
              </span>
            </label>
          </div>
        </div>
      </ActionForm>
    </FormCard>
  );
}
