import { ActionForm, Field, inputCls } from "@/components/ActionForm";
import { formatMoney } from "@/lib/format";
import { FREQUENCIES, FREQUENCY_LABEL, type Renter, type Room } from "@/lib/types";
import { saveRenterAction } from "../actions";

export function RenterForm({ rooms, renter }: { rooms: Room[]; renter?: Renter }) {
  const sortedRooms = [...rooms].sort((a, b) => `${a.rumah}${a.nama_kamar}`.localeCompare(`${b.rumah}${b.nama_kamar}`));
  return (
    <ActionForm action={saveRenterAction} submitLabel={renter ? "Simpan perubahan" : "Tambah penyewa"} resetOnSuccess={!renter}>
      {renter ? <input type="hidden" name="id" value={renter.id} /> : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nama lengkap">
          <input name="nama" required defaultValue={renter?.nama} className={inputCls} />
        </Field>
        <Field label="Sapaan" hint="Dipakai di pesan WhatsApp">
          <select name="sapaan" defaultValue={renter?.sapaan ?? "Bapak"} className={inputCls}>
            {["Bapak", "Ibu", "Mas", "Mbak", "Saudara", "Saudari"].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </Field>
        <Field label="Nomor WhatsApp" hint="Format internasional, contoh 61412345678 atau 6281234567890">
          <input name="no_wa" inputMode="tel" defaultValue={renter?.no_wa} className={inputCls} />
        </Field>
        <Field label="Kamar">
          <select name="kamar_id" required defaultValue={renter?.kamar_id ?? ""} className={inputCls}>
            <option value="">— Pilih kamar —</option>
            {sortedRooms.map((r) => (
              <option key={r.id} value={r.id}>
                {r.rumah} – {r.nama_kamar} ({formatMoney(r.tarif_mingguan)})
              </option>
            ))}
          </select>
        </Field>
        <Field label="Tarif mingguan ($)" hint="Kosongkan untuk memakai tarif kamar">
          <input name="tarif_mingguan" inputMode="decimal" defaultValue={renter?.tarif_mingguan} className={inputCls} />
        </Field>
        <Field
          label="Frekuensi bayar"
          hint={renter ? "Perubahan berlaku mulai periode berikutnya" : undefined}
        >
          <select name="frekuensi" defaultValue={renter?.frekuensi ?? "mingguan"} className={inputCls}>
            {FREQUENCIES.map((f) => (
              <option key={f} value={f}>
                {FREQUENCY_LABEL[f]}
              </option>
            ))}
          </select>
          {renter ? (
            <label className="mt-2 flex items-start gap-2 text-sm">
              <input type="checkbox" name="frekuensi_segera" value="1" className="mt-1" />
              <span>
                Berlaku segera — periode yang sedang berjalan dihitung ulang dengan frekuensi baru. Minggu yang sudah
                lewat tetap jatuh tempo.
              </span>
            </label>
          ) : null}
        </Field>
        <Field label="Tanggal masuk">
          <input type="date" name="tanggal_masuk" required defaultValue={renter?.tanggal_masuk} className={inputCls} />
        </Field>
        <Field label="Mulai ditagih" hint="Kosongkan = Senin pertama setelah tanggal masuk. Untuk go-live: Senin go-live.">
          <input type="date" name="mulai_tagih" defaultValue={renter?.mulai_tagih} className={inputCls} />
        </Field>
        <Field label="Saldo awal ($)" hint="Negatif = masih berutang (mis. -160), positif = kredit">
          <input name="saldo_awal" inputMode="decimal" defaultValue={renter?.saldo_awal || ""} className={inputCls} />
        </Field>
        <Field label="Catatan">
          <input name="catatan" defaultValue={renter?.catatan} className={inputCls} />
        </Field>
      </div>
    </ActionForm>
  );
}
