import { connection } from "next/server";
import { Suspense } from "react";
import { ActionForm, Field } from "@/components/ActionForm";
import { checkboxCls, inputCls, selectCls } from "@/components/styles";
import { FormCard, PageTitle, Skeleton } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { readSnapshot } from "@/lib/db/store";
import { todaySydney } from "@/lib/dates";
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
  const renters = [...snap.renters].sort(
    (a, b) => (a.status === b.status ? a.nama.localeCompare(b.nama) : a.status === "aktif" ? -1 : 1),
  );

  return (
    <FormCard className="max-w-2xl">
      <ActionForm action={recordPaymentAction} submitLabel="Simpan pembayaran" resetOnSuccess layout="footer">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Penyewa" className="sm:col-span-2">
            <select name="penyewa_id" required defaultValue={preselect} className={selectCls}>
              <option value="">— Pilih penyewa —</option>
              {renters.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.nama} ({roomLabel(r, snap.rooms)}){r.status === "keluar" ? " — keluar" : ""}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Jumlah ($)">
            <input name="jumlah" required inputMode="decimal" placeholder="120" className={inputCls} />
          </Field>
          <Field label="Tanggal bayar">
            <input type="date" name="tanggal_bayar" required defaultValue={todaySydney()} className={inputCls} />
          </Field>
          <Field label="Metode">
            <select name="metode" defaultValue="tunai" className={selectCls}>
              <option value="tunai">Tunai</option>
              <option value="transfer">Transfer</option>
            </select>
          </Field>
          <Field label="Catatan" optional>
            <input name="catatan" className={inputCls} />
          </Field>
          <label className="flex items-start gap-3 rounded-lg border border-line bg-paper/60 p-3 sm:col-span-2">
            <input type="checkbox" name="kirim_kuitansi" defaultChecked className={`mt-0.5 ${checkboxCls}`} />
            <span>
              <span className="font-medium">Kirim kuitansi ke WhatsApp penyewa</span>
              <span className="block text-sm text-muted">Berisi jumlah, minggu yang ditutup, dan status terbaru.</span>
            </span>
          </label>
        </div>
      </ActionForm>
    </FormCard>
  );
}
