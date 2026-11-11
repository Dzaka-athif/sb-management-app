import { ActionForm, Field, FieldGroup } from "@/components/ActionForm";
import { checkboxCls, inputCls, selectCls } from "@/components/styles";
import { formatMoney } from "@/lib/format";
import { FREQUENCIES, FREQUENCY_LABEL, type Renter, type Room } from "@/lib/types";
import { saveRenterAction } from "../actions";

/** Add / edit renter, grouped into labelled sections. Render inside a <FormCard>. */
export function RenterForm({ rooms, renter }: { rooms: Room[]; renter?: Renter }) {
  const sortedRooms = [...rooms].sort((a, b) => `${a.rumah}${a.nama_kamar}`.localeCompare(`${b.rumah}${b.nama_kamar}`));
  return (
    <ActionForm
      action={saveRenterAction}
      submitLabel={renter ? "Simpan perubahan" : "Tambah penyewa"}
      resetOnSuccess={!renter}
      layout="footer"
    >
      {renter ? <input type="hidden" name="id" value={renter.id} /> : null}

      <FieldGroup title="Data diri" description="Nama dan sapaan dipakai di pesan WhatsApp.">
        <Field label="Nama lengkap" className="sm:col-span-2">
          <input name="nama" required defaultValue={renter?.nama} className={inputCls} />
        </Field>
        <Field label="Sapaan">
          <select name="sapaan" defaultValue={renter?.sapaan ?? "Bapak"} className={selectCls}>
            {["Bapak", "Ibu", "Mas", "Mbak", "Saudara", "Saudari"].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </Field>
        <Field label="Nomor WhatsApp" optional hint="Format internasional, mis. 61412345678">
          <input name="no_wa" inputMode="tel" defaultValue={renter?.no_wa} className={inputCls} />
        </Field>
      </FieldGroup>

      <FieldGroup title="Kamar & tarif" description="Tarif dihitung per orang per minggu.">
        <Field label="Kamar" className="sm:col-span-2">
          <select name="kamar_id" required defaultValue={renter?.kamar_id ?? ""} className={selectCls}>
            <option value="">— Pilih kamar —</option>
            {sortedRooms.map((r) => (
              <option key={r.id} value={r.id}>
                {r.rumah} – {r.nama_kamar} ({formatMoney(r.tarif_mingguan)})
              </option>
            ))}
          </select>
        </Field>
        <Field label="Tarif mingguan ($)" optional hint="Kosong = tarif kamar">
          <input name="tarif_mingguan" inputMode="decimal" defaultValue={renter?.tarif_mingguan} className={inputCls} />
        </Field>
        <Field label="Frekuensi bayar" hint={renter ? "Tanpa “berlaku segera”: mulai periode berikutnya" : undefined}>
          <select name="frekuensi" defaultValue={renter?.frekuensi ?? "mingguan"} className={selectCls}>
            {FREQUENCIES.map((f) => (
              <option key={f} value={f}>
                {FREQUENCY_LABEL[f]}
              </option>
            ))}
          </select>
        </Field>
        {renter ? (
          <label className="flex items-start gap-3 rounded-lg border border-line bg-paper/60 p-3 sm:col-span-2">
            <input type="checkbox" name="frekuensi_segera" value="1" className={`mt-0.5 ${checkboxCls}`} />
            <span>
              <span className="font-medium">Berlaku segera</span>
              <span className="block text-sm text-muted">
                Periode yang sedang berjalan dihitung ulang dengan frekuensi baru. Minggu yang sudah lewat tetap jatuh tempo.
              </span>
            </span>
          </label>
        ) : null}
      </FieldGroup>

      <FieldGroup
        title="Tagihan"
        description="Untuk penyewa lama: mulai ditagih = Senin setelah minggu terakhir yang sudah lunas."
      >
        <Field label="Tanggal masuk">
          <input type="date" name="tanggal_masuk" required defaultValue={renter?.tanggal_masuk} className={inputCls} />
        </Field>
        <Field label="Mulai ditagih" optional hint="Kosong = Senin pertama setelah tanggal masuk">
          <input type="date" name="mulai_tagih" defaultValue={renter?.mulai_tagih} className={inputCls} />
        </Field>
        <Field label="Saldo awal ($)" optional hint="Negatif = utang (mis. -160), positif = kredit">
          <input name="saldo_awal" inputMode="decimal" defaultValue={renter?.saldo_awal || ""} className={inputCls} />
        </Field>
      </FieldGroup>

      <FieldGroup title="Lainnya" description="Catatan hanya terlihat di halaman admin.">
        <Field label="Catatan" optional className="sm:col-span-2">
          <textarea
            name="catatan"
            rows={2}
            defaultValue={renter?.catatan}
            className={`${inputCls} h-auto min-h-11 py-2.5`}
          />
        </Field>
      </FieldGroup>
    </ActionForm>
  );
}
