import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { ActionForm, Field, FieldGroup } from "@/components/ActionForm";
import { inputCls } from "@/components/styles";
import { buttonCls, FormCard, PageTitle, Panel, Skeleton } from "@/components/ui";
import { BlockTitle, State } from "../_parts/ui";
import { mentionTokens } from "@/lib/asisten/address";
import { serviceAccountEmail } from "@/lib/asisten/pengajar-sheet";
import { readAsisten } from "@/lib/asisten/store";
import { requireAdmin } from "@/lib/auth";
import { env } from "@/lib/env";
import { saveSettingsAction, setupTabsAction } from "../actions";

export const metadata = { title: "Pengaturan" };

export default function AsistenSettingsPage() {
  return (
    <>
      <PageTitle sub="Berlaku untuk semua grup. Pengaturan per grup ada di halaman grupnya.">Pengaturan</PageTitle>
      <Suspense fallback={<Skeleton rows={5} />}>
        <Settings />
      </Suspense>
    </>
  );
}

async function Settings() {
  await requireAdmin();
  await connection();
  const data = await readAsisten({ withLogs: false });
  const s = data.settings;

  // Help for the two id fields: the "@digits" tags and the senders seen in the remembered group messages.
  const tags = new Map<string, number>();
  const senders = new Map<string, string>();
  for (const h of data.history.values()) {
    for (const m of h.messages) {
      for (const t of mentionTokens(m.text)) tags.set(t, (tags.get(t) ?? 0) + 1);
      if (m.from && m.from !== "bot") senders.set(m.from, m.name || senders.get(m.from) || "");
    }
  }
  const url = env.asistenSheetId ? `https://docs.google.com/spreadsheets/d/${env.asistenSheetId}` : null;

  return (
    <div className="space-y-10">
      <FormCard>
        <ActionForm action={saveSettingsAction} submitLabel="Simpan pengaturan" layout="footer">
          <FieldGroup title="Memanggil asisten" description="Selain dengan men-tag nomor asisten di grup.">
            <Field label="Kata panggil" className="sm:col-span-2" hint="Pesan yang diawali kata ini memanggil asisten, mis. “asisten, rangkum diskusi tadi”. Pisahkan dengan koma.">
              <input name="kata_panggil" defaultValue={s.kataPanggil.join(", ")} className={inputCls} />
            </Field>
          </FieldGroup>

          <FieldGroup title="Batas" description="Pengaman biaya dan supaya grup tidak dibanjiri jawaban.">
            <Field label="Jawaban per grup per hari" className="sm:col-span-2">
              <input type="number" name="batas_harian" min={1} max={500} defaultValue={s.batasHarian} className={`${inputCls} tabular max-w-32`} />
            </Field>
          </FieldGroup>

          <FieldGroup title="Jadwal pengajar" description="Supaya asisten bisa menjawab siapa yang mengajar dan mengisi “Kelas belakang” di pengumuman. Hanya dibaca.">
            <Field label="Link Google Sheet" optional className="wrap-anywhere sm:col-span-2" hint="Boleh lebih dari satu (mis. tahun ini dan tahun depan), pisahkan dengan koma.">
              <textarea name="jadwal_pengajar" rows={2} defaultValue={s.jadwalPengajar.join(",\n")} className={`${inputCls} h-auto py-2.5 break-all`} placeholder="https://docs.google.com/spreadsheets/d/…" />
            </Field>
          </FieldGroup>

          {/* Fields only Dzaka needs: folded, but still sent with the form. */}
          <details className="group/teknis mt-6 border-t border-line pt-4">
            <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 font-semibold text-ink [&::-webkit-details-marker]:hidden">
              <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" className="size-4 text-muted transition-transform group-open/teknis:rotate-90 motion-reduce:transition-none">
                <path fillRule="evenodd" d="M6.22 4.22a.75.75 0 0 1 1.06 0l3.25 3.25a.75.75 0 0 1 0 1.06l-3.25 3.25a.75.75 0 0 1-1.06-1.06L8.94 8 6.22 5.28a.75.75 0 0 1 0-1.06Z" clipRule="evenodd" />
              </svg>
              Pengaturan teknis
              <span className="font-normal text-muted">(biasanya diatur Dzaka)</span>
            </summary>
            <div className="mt-4">
              <FieldGroup title="Nomor asisten" description="Supaya tag di grup sampai ke asisten.">
                <Field
                  label="Nomor dan id WhatsApp asisten"
                  className="sm:col-span-2"
                  hint="Pisahkan dengan koma. Di grup, tag sering tertulis “@” + angka id, bukan nomor telepon: tag asisten sekali di grup aktif, lalu salin angkanya dari “Tag yang terlihat” di bawah."
                >
                  <input name="identitas" defaultValue={s.identitas.join(", ")} className={`${inputCls} tabular`} placeholder="61400000000, 123456789012345" />
                </Field>
              </FieldGroup>
              <FieldGroup
                title="Pengurus tambahan"
                description={`Pengurus utama: ${env.adminContacts.map((c) => c.name || c.phone).join(", ") || "belum ada"}. Tambahkan di sini pengurus yang di grup hanya terlihat sebagai angka id.`}
              >
                <Field label="Id WhatsApp" optional className="sm:col-span-2" hint="Salin dari “Pengirim yang terlihat” di bawah. Pisahkan dengan koma.">
                  <input name="pengirim_tambahan" defaultValue={s.pengirimTambahan.join(", ")} className={`${inputCls} tabular`} />
                </Field>
              </FieldGroup>
              <FieldGroup title="Foto grup" description="Foto di grup aktif disimpan sementara; teks pesannya tetap.">
                <Field label="Disimpan selama (hari)" className="sm:col-span-2">
                  <input type="number" name="simpan_foto_hari" min={1} max={3650} defaultValue={s.simpanFotoHari} className={`${inputCls} tabular max-w-32`} />
                </Field>
              </FieldGroup>
              <p className="mt-4 text-sm text-muted">
                Jadwal pengajar harus dibagikan ke {serviceAccountEmail() || "akun layanan Google situs ini"} (Viewer) supaya bisa dibaca.
              </p>
            </div>
          </details>
        </ActionForm>
      </FormCard>

      <section aria-labelledby="terlihat">
        <BlockTitle id="terlihat" sub="Dari pesan grup yang diingat, untuk mengisi pengaturan teknis di atas.">
          Tag dan pengirim yang terlihat
        </BlockTitle>
        <div className="grid items-start gap-5 lg:grid-cols-2">
          <Panel className="overflow-hidden">
            <div className="border-b border-line px-4 py-3 sm:px-6">
              <p className="font-semibold text-ink">Tag</p>
              <p className="text-sm text-muted">Yang sering muncul setelah Anda men-tag asisten kemungkinan id asisten.</p>
            </div>
            {tags.size ? (
              <ul className="divide-y divide-line">
                {[...tags.entries()]
                  .sort((a, b) => b[1] - a[1])
                  .slice(0, 15)
                  .map(([t, n]) => (
                    <li key={t} className="flex items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
                      <span className="tabular break-all">@{t}</span>
                      <span className="flex shrink-0 items-center gap-3 text-sm text-muted">
                        {s.identitas.includes(t) ? <State tone="ok">asisten</State> : null}
                        <span className="tabular">{n}×</span>
                      </span>
                    </li>
                  ))}
              </ul>
            ) : (
              <p className="px-4 py-4 text-[0.95rem] text-muted sm:px-6">Belum ada tag di pesan yang diingat.</p>
            )}
          </Panel>
          <Panel className="overflow-hidden">
            <div className="border-b border-line px-4 py-3 sm:px-6">
              <p className="font-semibold text-ink">Pengirim</p>
              <p className="text-sm text-muted">Dengan id yang dipakai WhatsApp untuk mereka.</p>
            </div>
            {senders.size ? (
              <ul className="divide-y divide-line">
                {[...senders.entries()].slice(0, 30).map(([id, name]) => (
                  <li key={id} className="flex flex-wrap justify-between gap-x-3 px-4 py-2.5 sm:px-6">
                    <span>{name || "Tanpa nama"}</span>
                    <span className="tabular text-sm break-all text-muted">{id}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-4 py-4 text-[0.95rem] text-muted sm:px-6">Belum ada.</p>
            )}
          </Panel>
        </div>
      </section>

      <section aria-labelledby="lainnya">
        <BlockTitle id="lainnya">Lainnya</BlockTitle>
        <Panel className="overflow-hidden">
          <ul className="divide-y divide-line">
            <li className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <div className="min-w-0">
                <p className="font-semibold text-ink">Google Sheet</p>
                <p className="text-sm text-muted">
                  {env.asistenDemoMode
                    ? "Data contoh di komputer ini: Google Sheet asisten belum disambungkan."
                    : `Semua data asisten dan satu tab chat per grup ada di Google Sheet ${env.asistenOwnSheet ? "asisten." : "piket. (Dzaka: Sheet terpisah untuk asisten bisa diatur dengan ASISTEN_SHEET_ID.)"}`}
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap gap-2">
                {url ? (
                  <a href={url} target="_blank" rel="noreferrer" className={buttonCls("secondary")}>
                    Buka Sheet
                  </a>
                ) : null}
                <ActionForm action={setupTabsAction} submitLabel="Siapkan tab" pendingLabel="Menyiapkan…" variant="secondary" layout="button" />
              </div>
            </li>
            <li className="relative flex items-center justify-between gap-3 px-4 py-4 hover:bg-well/70 sm:px-6">
              <div className="min-w-0">
                <Link href="/asisten/pengaturan/whatsapp-mac" className="font-semibold text-ink after:absolute after:inset-0">
                  WhatsApp Mac <span className="font-normal text-muted">(khusus Dzaka)</span>
                </Link>
                <p className="text-sm text-muted">Pemakaian pribadi Dzaka: menyalin pesan grup yang tidak bisa dimasuki asisten. Pengurus lain tidak perlu membukanya.</p>
              </div>
              <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" className="size-4 shrink-0 text-muted">
                <path fillRule="evenodd" d="M6.22 4.22a.75.75 0 0 1 1.06 0l3.25 3.25a.75.75 0 0 1 0 1.06l-3.25 3.25a.75.75 0 0 1-1.06-1.06L8.94 8 6.22 5.28a.75.75 0 0 1 0-1.06Z" clipRule="evenodd" />
              </svg>
            </li>
          </ul>
        </Panel>
      </section>
    </div>
  );
}
