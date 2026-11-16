import { ActionForm, RowField, RowSection } from "@/components/ActionForm";
import { checkboxCls, inputCls, selectCls } from "@/components/styles";
import { formatMoney } from "@/lib/format";
import { FREQUENCIES, FREQUENCY_LABEL, type Renter, type Room } from "@/lib/types";
import { saveRenterAction } from "../actions";

/** Add / edit renter as Catalyst-style rows (label and hint left, input right). Render inside a <FormCard>. */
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

      <RowSection title="Data diri">
        <RowField label="Nama lengkap">
          <input name="nama" required defaultValue={renter?.nama} className={inputCls} />
        </RowField>
        <RowField label="Sapaan" hint="Dipakai di pesan WhatsApp, mis. “Assalamualaikum wr wb, Bu Rina”.">
          <select name="sapaan" defaultValue={renter?.sapaan ?? "Bapak"} className={selectCls}>
            {["Bapak", "Ibu", "Mas", "Mbak", "Saudara", "Saudari"].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </RowField>
        <RowField label="Nomor WhatsApp" optional hint="Format internasional, mis. 61412345678.">
          <input name="no_wa" inputMode="tel" defaultValue={renter?.no_wa} className={inputCls} />
        </RowField>
        <RowField label="Bahasa pesan" hint="Bahasa pesan WhatsApp untuk penyewa ini (pengingat, kuitansi, status).">
          <select name="bahasa" defaultValue={renter?.bahasa ?? "id"} className={selectCls}>
            <option value="id">Bahasa Indonesia</option>
            <option value="en">English</option>
          </select>
        </RowField>
      </RowSection>

      <RowSection title="Kamar & tarif">
        <RowField label="Kamar">
          <select name="kamar_id" required defaultValue={renter?.kamar_id ?? ""} className={selectCls}>
            <option value="">— Pilih kamar —</option>
            {sortedRooms.map((r) => (
              <option key={r.id} value={r.id}>
                {r.rumah} – {r.nama_kamar} ({formatMoney(r.tarif_mingguan)})
              </option>
            ))}
          </select>
        </RowField>
        <RowField label="Tarif mingguan ($)" optional hint="Per orang per minggu. Kosongkan untuk memakai tarif kamar.">
          <input name="tarif_mingguan" inputMode="decimal" defaultValue={renter?.tarif_mingguan} className={inputCls} />
        </RowField>
        <RowField
          label="Frekuensi bayar"
          hint={renter ? "Tanpa “berlaku segera”, perubahan mulai periode berikutnya." : "Mingguan, 2 mingguan, atau bulanan."}
        >
          <select name="frekuensi" defaultValue={renter?.frekuensi ?? "mingguan"} className={selectCls}>
            {FREQUENCIES.map((f) => (
              <option key={f} value={f}>
                {FREQUENCY_LABEL[f]}
              </option>
            ))}
          </select>
        </RowField>
        {renter ? (
          <div className="py-5 sm:grid sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:gap-8">
            <span className="hidden sm:block" />
            <label className="flex items-start gap-3">
              <input type="checkbox" name="frekuensi_segera" value="1" className={`mt-0.5 ${checkboxCls}`} />
              <span>
                <span className="font-medium">Berlaku segera</span>
                <span className="block text-sm text-muted">
                  Periode yang sedang berjalan dihitung ulang. Minggu yang sudah lewat tetap jatuh tempo.
                </span>
              </span>
            </label>
          </div>
        ) : null}
      </RowSection>

      <RowSection title="Tagihan">
        <RowField label="Tanggal masuk">
          <input type="date" name="tanggal_masuk" required defaultValue={renter?.tanggal_masuk} className={inputCls} />
        </RowField>
        <RowField
          label="Mulai ditagih"
          optional
          hint="Kosong = Senin pertama setelah tanggal masuk. Penyewa lama: Senin setelah minggu terakhir yang lunas."
        >
          <input type="date" name="mulai_tagih" defaultValue={renter?.mulai_tagih} className={inputCls} />
        </RowField>
        <RowField label="Saldo awal ($)" optional hint="Negatif = masih berutang (mis. -160), positif = kredit.">
          <input name="saldo_awal" inputMode="decimal" defaultValue={renter?.saldo_awal || ""} className={inputCls} />
        </RowField>
        <RowField
          label="Tunggakan lama ($)"
          optional
          hint="Tunggakan lama yang dicatat terpisah dari sewa (mis. 200). Tidak membuat status terlambat dan tidak diingatkan otomatis. Pembayarannya dicatat dengan pilihan “Tunggakan lama”."
        >
          <input name="utang_lama" inputMode="decimal" defaultValue={renter?.utang_lama || ""} className={inputCls} />
        </RowField>
      </RowSection>

      <RowSection title="Lainnya">
        <RowField label="Catatan" optional hint="Hanya terlihat di halaman admin.">
          <textarea name="catatan" rows={3} defaultValue={renter?.catatan} className={`${inputCls} h-auto min-h-10 py-2`} />
        </RowField>
      </RowSection>
    </ActionForm>
  );
}
