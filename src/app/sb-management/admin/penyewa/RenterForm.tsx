import { ActionForm, RowField, RowSection } from "@/components/ActionForm";
import { checkboxCls, inputCls, selectCls } from "@/components/styles";
import { formatMoney } from "@/lib/format";
import { getLang } from "@/lib/i18n/server";
import { translator } from "@/lib/i18n/shared";
import { FREQUENCIES, frequencyLabel, type Renter, type Room } from "@/lib/types";
import { saveRenterAction } from "../actions";

/** Add / edit renter as Catalyst-style rows (label and hint left, input right). Render inside a <FormCard>. */
export async function RenterForm({ rooms, renter }: { rooms: Room[]; renter?: Renter }) {
  const lang = await getLang();
  const t = translator(lang);
  const sortedRooms = [...rooms].sort((a, b) => `${a.rumah}${a.nama_kamar}`.localeCompare(`${b.rumah}${b.nama_kamar}`));
  return (
    <ActionForm
      action={saveRenterAction}
      submitLabel={renter ? t("Simpan perubahan", "Save changes") : t("Tambah penyewa", "Add renter")}
      resetOnSuccess={!renter}
      layout="footer"
    >
      {renter ? <input type="hidden" name="id" value={renter.id} /> : null}

      <RowSection title={t("Data diri", "Personal details")}>
        <RowField label={t("Nama lengkap", "Full name")}>
          <input name="nama" required defaultValue={renter?.nama} className={inputCls} />
        </RowField>
        <RowField
          label={t("Sapaan", "Title")}
          hint={t(
            "Dipakai di pesan WhatsApp, mis. “Assalamualaikum wr wb, Bu Rina”.",
            "Used in WhatsApp messages, e.g. “Assalamualaikum wr wb, Bu Rina”.",
          )}
        >
          <select name="sapaan" defaultValue={renter?.sapaan ?? "Bapak"} className={selectCls}>
            {["Bapak", "Ibu", "Mas", "Mbak", "Saudara", "Saudari"].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </RowField>
        <RowField label={t("Nomor WhatsApp", "WhatsApp number")} optional hint={t("Format internasional, mis. 61412345678.", "International format, e.g. 61412345678.")}>
          <input name="no_wa" inputMode="tel" defaultValue={renter?.no_wa} className={inputCls} />
        </RowField>
        <RowField
          label={t("Bahasa pesan", "Message language")}
          hint={t(
            "Bahasa pesan WhatsApp untuk penyewa ini (pengingat, kuitansi, status).",
            "The language of this renter's WhatsApp messages (reminders, receipts, status).",
          )}
        >
          <select name="bahasa" defaultValue={renter?.bahasa ?? "id"} className={selectCls}>
            <option value="id">Bahasa Indonesia</option>
            <option value="en">English</option>
          </select>
        </RowField>
      </RowSection>

      <RowSection title={t("Kamar & tarif", "Room & rate")}>
        <RowField label={t("Kamar", "Room")}>
          <select name="kamar_id" required defaultValue={renter?.kamar_id ?? ""} className={selectCls}>
            <option value="">{t("— Pilih kamar —", "Choose a room")}</option>
            {sortedRooms.map((r) => (
              <option key={r.id} value={r.id}>
                {r.rumah} – {r.nama_kamar} ({formatMoney(r.tarif_mingguan)})
              </option>
            ))}
          </select>
        </RowField>
        <RowField label={t("Tarif mingguan ($)", "Weekly rate ($)")} optional hint={t("Per orang per minggu. Kosongkan untuk memakai tarif kamar.", "Per person per week. Leave blank to use the room's rate.")}>
          <input name="tarif_mingguan" inputMode="decimal" defaultValue={renter?.tarif_mingguan} className={inputCls} />
        </RowField>
        <RowField
          label={t("Frekuensi bayar", "Payment frequency")}
          hint={
            renter
              ? t(
                  "Tanpa “berlaku segera”, perubahan mulai periode berikutnya.",
                  "Unless you tick “Apply right away”, the change starts from the next period.",
                )
              : t("Mingguan, 2 mingguan, atau bulanan.", "Weekly, fortnightly or monthly.")
          }
        >
          <select name="frekuensi" defaultValue={renter?.frekuensi ?? "mingguan"} className={selectCls}>
            {FREQUENCIES.map((f) => (
              <option key={f} value={f}>
                {frequencyLabel(f, lang)}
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
                <span className="font-medium">{t("Berlaku segera", "Apply right away")}</span>
                <span className="block text-sm text-muted">
                  {t(
                    "Periode yang sedang berjalan dihitung ulang. Minggu yang sudah lewat tetap jatuh tempo.",
                    "The current period is worked out again. Weeks already past stay due.",
                  )}
                </span>
              </span>
            </label>
          </div>
        ) : null}
      </RowSection>

      <RowSection title={t("Tagihan", "Billing")}>
        <RowField label={t("Tanggal masuk", "Move-in date")}>
          <input type="date" name="tanggal_masuk" required defaultValue={renter?.tanggal_masuk} className={inputCls} />
        </RowField>
        <RowField
          label={t("Mulai ditagih", "Billing starts")}
          optional
          hint={t(
            "Kosong = Senin pertama setelah tanggal masuk. Penyewa lama: Senin setelah minggu terakhir yang lunas.",
            "Blank = the first Monday after the move-in date. For an existing renter: the Monday after their last paid week.",
          )}
        >
          <input type="date" name="mulai_tagih" defaultValue={renter?.mulai_tagih} className={inputCls} />
        </RowField>
        <RowField label={t("Saldo awal ($)", "Opening balance ($)")} optional hint={t("Negatif = masih berutang (mis. -160), positif = kredit.", "Negative = still owes (e.g. -160), positive = credit.")}>
          <input name="saldo_awal" inputMode="decimal" defaultValue={renter?.saldo_awal || ""} className={inputCls} />
        </RowField>
        <RowField
          label={t("Tunggakan lama ($)", "Old arrears ($)")}
          optional
          hint={t(
            "Tunggakan lama yang dicatat terpisah dari sewa (mis. 200). Tidak membuat status terlambat dan tidak diingatkan otomatis. Pembayarannya dicatat dengan pilihan “Tunggakan lama”.",
            "Old arrears tracked apart from rent (e.g. 200). They don't make the renter overdue and get no automatic reminders. Record payments for them with the “Old arrears” option.",
          )}
        >
          <input name="utang_lama" inputMode="decimal" defaultValue={renter?.utang_lama || ""} className={inputCls} />
        </RowField>
      </RowSection>

      <RowSection title={t("Lainnya", "Other")}>
        <RowField label={t("Catatan", "Notes")} optional hint={t("Hanya terlihat di halaman admin.", "Only shown on the admin pages.")}>
          <textarea name="catatan" rows={3} defaultValue={renter?.catatan} className={`${inputCls} h-auto min-h-10 py-2`} />
        </RowField>
      </RowSection>
    </ActionForm>
  );
}
