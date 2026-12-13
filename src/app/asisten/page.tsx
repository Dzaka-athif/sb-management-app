import { connection } from "next/server";
import { Suspense } from "react";
import { ActionForm, Field } from "@/components/ActionForm";
import { checkboxCls, inputCls, selectCls } from "@/components/styles";
import { CollapsibleSheet, Notice, PageTitle, Panel, Skeleton } from "@/components/ui";
import { formatInTimeZone } from "@/lib/asisten/time";
import { MAX_RIWAYAT, type AsistenGroup } from "@/lib/asisten/schema";
import { answersToday, readAsisten, type GroupHistory } from "@/lib/asisten/store";
import { requireAdmin } from "@/lib/auth";
import { env } from "@/lib/env";
import { liveGateway } from "@/lib/gateway";
import { addGroupAction, clearHistoryAction, forgetGroupAction, saveGroupAction, simulateAction } from "./actions";

export const metadata = { title: "Grup" };

export default function AsistenPage() {
  return (
    <>
      <PageTitle sub="Asisten di nomor WhatsApp Sabilillah. Masukkan nomornya ke grup, lalu tag di sana untuk minta bantuan: membuat pengumuman bulanan, merangkum, menjawab jadwal. Pesan di grup yang aktif diingat sebagai konteks.">
        Asisten WhatsApp
      </PageTitle>
      <Suspense fallback={<Skeleton rows={5} />}>
        <Groups />
      </Suspense>
    </>
  );
}

async function Groups() {
  await requireAdmin();
  await connection();
  const data = await readAsisten();
  const gateway = await liveGateway();
  const active = data.groups.filter((g) => g.aktif);

  return (
    <div className="space-y-8">
      <Panel className="overflow-hidden">
        <ul className="divide-y divide-line">
          <Item
            label="Nomor WhatsApp"
            value={
              gateway?.name === "kirimi"
                ? "Lewat Kirimi: grup bisa dibaca dan dibalas."
                : gateway
                  ? "Lewat Fonnte (cadangan): panggil dengan kata panggil; tag dan balasan ke pesan asisten belum tentu dikenali."
                  : "Mode demo: belum ada gateway, pesan grup tidak masuk. Pakai Coba asisten di bawah."
            }
          />
          <Item label="AI" value={env.anthropicApiKey ? "Claude aktif" : "ANTHROPIC_API_KEY belum diisi: asisten hanya menjawab dengan teks demo."} />
          <Item
            label="Cara memanggil"
            value={
              data.settings.identitas.length
                ? `Tag nomor asisten, atau awali pesan dengan "${data.settings.kataPanggil[0] ?? "asisten"}".`
                : `Awali pesan dengan "${data.settings.kataPanggil[0] ?? "asisten"}" (mis. "${data.settings.kataPanggil[0] ?? "asisten"}, buatkan pengumuman…"). Supaya tag juga bekerja, isi nomor asisten di Pengaturan.`
            }
          />
          <Item label="Grup" value={`${data.groups.length} grup dikenal, ${active.length} aktif`} />
        </ul>
      </Panel>

      <div className="grid items-start gap-5 lg:grid-cols-2">
        <CollapsibleSheet title="Coba asisten" sub="Tanya asisten dari sini. Jawabannya tampil di bawah, tidak dikirim ke WhatsApp, dan tidak masuk ingatan grup.">
          <ActionForm action={simulateAction} submitLabel="Tanya" pendingLabel="Asisten berpikir…" layout="footer">
            <div className="grid gap-4">
              <Field label="Sebagai grup">
                <select name="grup_id" className={selectCls} defaultValue={active[0]?.id ?? data.groups[0]?.id ?? ""}>
                  <option value="">Grup percobaan (tanpa konteks)</option>
                  {data.groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.nama || g.id}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Nama penanya">
                <input name="nama" defaultValue="Admin" className={inputCls} />
              </Field>
              <Field label="Permintaan">
                <textarea name="teks" rows={3} className={inputCls} placeholder="Buatkan pengumuman jadwal khotbah bulan depan" />
              </Field>
              <Field label="Gambar (boleh kosong)" hint="Mis. kalender desa, seperti foto yang dikirim bersama permintaan di grup. JPG, PNG atau WebP, maks. 3,5 MB.">
                <input name="gambar" type="file" accept="image/jpeg,image/png,image/webp,image/gif" className={inputCls} />
              </Field>
            </div>
          </ActionForm>
        </CollapsibleSheet>

        <CollapsibleSheet title="Tambah grup" sub='Biasanya tidak perlu: grup muncul sendiri. Id grup ada di dasbor Kirimi (tab Grup), berakhiran "@g.us".'>
          <ActionForm action={addGroupAction} submitLabel="Tambah" layout="footer" resetOnSuccess>
            <div className="grid gap-4">
              <Field label="Id grup">
                <input name="id" required className={inputCls} placeholder="120363012345678901@g.us" />
              </Field>
              <Field label="Nama" optional>
                <input name="nama" className={inputCls} placeholder="Pengurus Sabilillah" />
              </Field>
            </div>
          </ActionForm>
        </CollapsibleSheet>
      </div>

      {data.groups.length ? (
        <section className="space-y-5">
          {data.groups.map((g) => (
            <GroupCard key={g.id} group={g} history={data.history.get(g.id)} today={answersToday(data.logs, g.id)} limit={data.settings.batasHarian} />
          ))}
        </section>
      ) : (
        <Notice>
          Belum ada grup. Masukkan nomor asisten ke grup WhatsApp, lalu kirim pesan apa saja di grup itu: grupnya akan muncul di sini (belum aktif). Atau tambahkan id grupnya di atas.
        </Notice>
      )}
    </div>
  );
}

function GroupCard({ group: g, history, today, limit }: { group: AsistenGroup; history?: GroupHistory; today: number; limit: number }) {
  const remembered = history?.messages.length ?? 0;
  const last = history?.diperbarui_pada;
  return (
    <CollapsibleSheet
      title={
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {g.nama || "Grup tanpa nama"}
          <span className={`rounded-[4px] px-2 py-0.5 font-sans text-[0.8rem] font-semibold ${g.aktif ? "bg-ok-soft text-ok-ink" : "bg-well text-muted"}`}>
            {g.aktif ? "Aktif" : "Tidak aktif"}
          </span>
        </span>
      }
      sub={
        g.aktif
          ? `${remembered} pesan terbaru dibaca${last ? `, terakhir ${formatInTimeZone(last)}` : ""} · ${today}/${limit} jawaban hari ini`
          : `Ditemukan ${g.ditemukan_pada ? formatInTimeZone(g.ditemukan_pada) : "-"}. Asisten diam dan tidak mengingat apa pun di grup ini sampai dinyalakan.`
      }
    >
      <div className="border-b border-line px-4 py-3 text-[0.92rem] text-muted sm:px-6">
        <p>
          Id grup: <span className="tabular break-all">{g.id}</span>
        </p>
        {g.tab_chat ? (
          <p>
            Riwayat lengkap: tab{" "}
            {env.asistenSheetId ? (
              <a href={`https://docs.google.com/spreadsheets/d/${env.asistenSheetId}`} target="_blank" rel="noreferrer" className="font-medium text-ink underline underline-offset-2">
                {g.tab_chat}
              </a>
            ) : (
              <span className="font-medium text-ink">{g.tab_chat}</span>
            )}
          </p>
        ) : null}
      </div>
      <ActionForm action={saveGroupAction} submitLabel="Simpan" layout="footer">
        <input type="hidden" name="id" value={g.id} />
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="flex items-start gap-3 sm:col-span-2">
            <input type="checkbox" name="aktif" defaultChecked={g.aktif} className={`mt-0.5 ${checkboxCls}`} />
            <span>
              <span className="block font-medium text-ink">Aktif di grup ini</span>
              <span className="block text-sm text-muted">Mengingat pesan grup dan menjawab bila dipanggil. Di Fonnte, grup baru didaftarkan otomatis saat disimpan.</span>
            </span>
          </label>
          <label className="flex items-start gap-3 sm:col-span-2">
            <input type="checkbox" name="pribadi" defaultChecked={g.pribadi} className={`mt-0.5 ${checkboxCls}`} />
            <span>
              <span className="block font-medium text-ink">Anggota boleh memakai asisten di chat pribadi</span>
              <span className="block text-sm text-muted">
                Semua yang pernah menulis di grup ini masuk daftar Chat pribadi, dan bisa membaca grup ini lewat asisten. Mengirim pesan ke grup hanya untuk pengurus.
              </span>
            </span>
          </label>
          <label className="flex items-start gap-3 sm:col-span-2">
            <input type="checkbox" name="baca_semua" defaultChecked={g.baca_semua} className={`mt-0.5 ${checkboxCls}`} />
            <span>
              <span className="block font-medium text-ink">Boleh membaca semua grup</span>
              <span className="block text-sm text-muted">
                Bila pengurus yang bertanya di sini, asisten juga membaca grup lain dan chat yang diimpor. Semua anggota grup ini melihat jawabannya, jadi nyalakan hanya di grup yang boleh tahu isi semua grup.
              </span>
            </span>
          </label>
          <Field label="Nama grup" hint="Kosongkan untuk memakai nama grup di WhatsApp (lewat Fonnte). Nama yang sama dengan AsistenInfoGrup menghubungkan keterangan dan chat yang diimpor.">
            <input name="nama" defaultValue={g.nama} className={inputCls} />
          </Field>
          <Field label="Siapa yang boleh meminta">
            <select name="siapa" defaultValue={g.siapa} className={selectCls}>
              <option value="admin">Hanya pengurus (ADMIN_PHONES)</option>
              <option value="semua">Semua anggota grup</option>
            </select>
          </Field>
          <Field
            label="Pesan terbaru yang dibaca"
            hint={`0 sampai ${MAX_RIWAYAT}. Dibaca bersama setiap permintaan. Semua pesan tetap tersimpan di tab Chat grup ini dan hanya dicari bila diminta ("asisten, cek chat lama …"). 0 = pesan grup ini tidak disimpan sama sekali.`}
          >
            <input type="number" name="riwayat" min={0} max={MAX_RIWAYAT} defaultValue={g.riwayat} className={inputCls} />
          </Field>
          <Field label="Petunjuk untuk grup ini" optional className="sm:col-span-2" hint="Mis. untuk apa grup ini, gaya bahasa, format pengumuman yang biasa dipakai.">
            <textarea name="instruksi" rows={3} defaultValue={g.instruksi} className={inputCls} />
          </Field>
        </div>
      </ActionForm>
      <div className="flex flex-wrap gap-2 border-t border-line px-4 py-3 sm:px-6">
        {remembered ? (
          <ActionForm
            action={clearHistoryAction}
            submitLabel="Kosongkan pesan terbaru"
            pendingLabel="Menghapus…"
            variant="secondary"
            layout="button"
            confirmText="Asisten tidak lagi membaca pesan-pesan terbaru ini sebagai konteks. Riwayat lengkap di tab Chat tetap ada (hapus di Google Sheet bila perlu). Lanjutkan?"
          >
            <input type="hidden" name="id" value={g.id} />
          </ActionForm>
        ) : null}
        <ActionForm action={forgetGroupAction} submitLabel="Hapus dari daftar" pendingLabel="Menghapus…" variant="danger" layout="button" confirmText="Hapus grup ini dari daftar? Bila asisten masih di grup itu, grupnya muncul lagi (tidak aktif) saat ada pesan baru.">
          <input type="hidden" name="id" value={g.id} />
        </ActionForm>
      </div>
    </CollapsibleSheet>
  );
}

function Item({ label, value }: { label: string; value: string }) {
  return (
    <li className="px-4 py-3.5 sm:px-6">
      <div className="font-semibold">{label}</div>
      <div className="text-sm break-words text-muted">{value}</div>
    </li>
  );
}
