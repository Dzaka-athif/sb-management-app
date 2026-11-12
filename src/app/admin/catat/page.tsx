import { connection } from "next/server";
import { Suspense } from "react";
import { ActionForm, RowField } from "@/components/ActionForm";
import { checkboxCls, inputCls, selectCls } from "@/components/styles";
import { FormCard, PageTitle, Skeleton } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { readSnapshot } from "@/lib/db/store";
import { oldDebtStatus } from "@/lib/billing/engine";
import { todaySydney } from "@/lib/dates";
import { formatMoney } from "@/lib/format";
import { roomLabel } from "@/lib/view";
import { recordPaymentAction } from "../actions";

export const metadata = { title: "Catat pembayaran" };

export default function RecordPaymentPage({ searchParams }: PageProps<"/admin/catat">) {
  return (
    <>
      <PageTitle sub="Sama dengan perintah WhatsApp “cash”. Pembayaran langsung disetujui.">Catat pembayaran</PageTitle>
      <Suspense fallback={<Skeleton rows={2} />}>
        <RecordForm searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function RecordForm({ searchParams }: { searchParams: PageProps<"/admin/catat">["searchParams"] }) {
  await requireAdmin();
  await connection();
  const sp = await searchParams;
  const preselect = typeof sp.penyewa === "string" ? sp.penyewa : "";
  const snap = await readSnapshot();
  const withOldDebt = snap.renters
    .map((r) => ({ r, d: oldDebtStatus(r, snap.payments) }))
    .filter(({ d }) => d && d.remaining > 0)
    .map(({ r, d }) => `${r.nama.split(" ")[0]} ${formatMoney(d!.remaining)}`);
  const renters = [...snap.renters].sort(
    (a, b) => (a.status === b.status ? a.nama.localeCompare(b.nama) : a.status === "aktif" ? -1 : 1),
  );

  return (
    <FormCard className="max-w-3xl">
      <ActionForm action={recordPaymentAction} submitLabel="Simpan pembayaran" resetOnSuccess layout="footer">
        <div className="divide-y divide-line">
          <RowField label="Penyewa">
            <select name="penyewa_id" required defaultValue={preselect} className={selectCls}>
              <option value="">— Pilih penyewa —</option>
              {renters.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.nama} ({roomLabel(r, snap.rooms)}){r.status === "keluar" ? " — keluar" : ""}
                </option>
              ))}
            </select>
          </RowField>
          <RowField
            label="Untuk"
            hint={
              withOldDebt.length
                ? `Pilih “Tunggakan lama” untuk mencicil tunggakan lama (${withOldDebt.join(", ")}).`
                : "“Tunggakan lama” hanya untuk penyewa yang punya tunggakan lama di data penyewa."
            }
          >
            <select name="untuk" defaultValue="sewa" className={selectCls}>
              <option value="sewa">Sewa</option>
              <option value="utang_lama">Tunggakan lama</option>
            </select>
          </RowField>
          <RowField label="Jumlah ($)" hint="Untuk sewa: dipakai untuk minggu tertua yang belum lunas lebih dulu.">
            <input name="jumlah" required inputMode="decimal" placeholder="120" className={inputCls} />
          </RowField>
          <RowField label="Tanggal bayar">
            <input type="date" name="tanggal_bayar" required defaultValue={todaySydney()} className={inputCls} />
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
