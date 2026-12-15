import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { ActionForm, Field } from "@/components/ActionForm";
import { inputCls } from "@/components/styles";
import { Card, FormCard, PageTitle, Panel, SectionTitle, Skeleton } from "@/components/ui";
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
      <PageTitle sub="Bagaimana asisten dikenali di grup dan siapa yang boleh memberi perintah. Berlaku untuk semua grup.">Pengaturan</PageTitle>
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
    <div className="space-y-8">
      <FormCard title="Mengenali asisten" className="max-w-3xl">
        <ActionForm action={saveSettingsAction} submitLabel="Simpan" layout="footer">
          <div className="grid gap-5">
            <Field
              label="Nomor dan LID asisten"
              hint='Pisahkan dengan koma. Di grup, tag sering tertulis sebagai "@" + angka LID (bukan nomor telepon). Tag asisten sekali di grup aktif, lalu salin angkanya dari daftar di bawah.'
            >
              <input name="identitas" defaultValue={s.identitas.join(", ")} className={inputCls} placeholder="61400000000, 123456789012345" />
            </Field>
            <Field label="Kata panggil" hint='Pesan yang diawali kata ini juga memanggil asisten, mis. "asisten, rangkum diskusi tadi". Pisahkan dengan koma.'>
              <input name="kata_panggil" defaultValue={s.kataPanggil.join(", ")} className={inputCls} />
            </Field>
            <Field
              label="Pengurus tambahan"
              hint={`Selain ADMIN_PHONES (${env.adminContacts.map((c) => c.name || c.phone).join(", ") || "belum diisi"}). Untuk pengurus yang di grup muncul sebagai LID. Pisahkan dengan koma.`}
            >
              <input name="pengirim_tambahan" defaultValue={s.pengirimTambahan.join(", ")} className={inputCls} />
            </Field>
            <Field
              label="Jadwal pengajar"
              optional
              className="wrap-anywhere"
              hint={`Link Google Sheet jadwal pengajar, untuk menjawab siapa yang mengajar dan mengisi "Kelas belakang" di pengumuman. Hanya dibaca. Bagikan sheetnya ke ${serviceAccountEmail() || "service account"} sebagai Viewer. Boleh lebih dari satu (mis. tahun ini dan tahun depan), pisahkan dengan koma.`}
            >
              <textarea name="jadwal_pengajar" rows={2} defaultValue={s.jadwalPengajar.join(",\n")} className={`${inputCls} break-all`} placeholder="https://docs.google.com/spreadsheets/d/…" />
            </Field>
            <Field label="Batas jawaban per grup per hari" hint="Pengaman biaya dan spam.">
              <input type="number" name="batas_harian" min={1} max={500} defaultValue={s.batasHarian} className={`${inputCls} max-w-40`} />
            </Field>
            <Field label="Simpan foto grup (hari)" hint="Foto di grup aktif disalin ke penyimpanan Vercel Blob (gratis sampai 1 GB, dipakai bersama foto bukti transfer), lalu dihapus setelah sekian hari. Teks pesannya tetap di tab Chat.">
              <input type="number" name="simpan_foto_hari" min={1} max={3650} defaultValue={s.simpanFotoHari} className={`${inputCls} max-w-40`} />
            </Field>
          </div>
        </ActionForm>
      </FormCard>

      <div className="grid gap-5 lg:grid-cols-2">
        <section>
          <SectionTitle sub="Dari pesan grup yang diingat. Yang sering muncul setelah Anda men-tag asisten kemungkinan LID asisten.">Tag yang terlihat</SectionTitle>
          <Panel className="overflow-hidden">
            {tags.size ? (
              <ul className="divide-y divide-line">
                {[...tags.entries()]
                  .sort((a, b) => b[1] - a[1])
                  .slice(0, 15)
                  .map(([t, n]) => (
                    <li key={t} className="flex justify-between gap-3 px-4 py-2.5 sm:px-6">
                      <span className="tabular break-all">@{t}</span>
                      <span className="text-sm text-muted">
                        {n}× {s.identitas.includes(t) ? "· asisten" : ""}
                      </span>
                    </li>
                  ))}
              </ul>
            ) : (
              <p className="px-4 py-3.5 text-sm text-muted sm:px-6">Belum ada tag di pesan yang diingat.</p>
            )}
          </Panel>
        </section>
        <section>
          <SectionTitle sub="Pengirim di pesan grup yang diingat, dengan id yang dipakai WhatsApp.">Pengirim yang terlihat</SectionTitle>
          <Panel className="overflow-hidden">
            {senders.size ? (
              <ul className="divide-y divide-line">
                {[...senders.entries()].slice(0, 30).map(([id, name]) => (
                  <li key={id} className="flex flex-wrap justify-between gap-x-3 px-4 py-2.5 sm:px-6">
                    <span>{name || "-"}</span>
                    <span className="tabular text-sm break-all text-muted">{id}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-4 py-3.5 text-sm text-muted sm:px-6">Belum ada.</p>
            )}
          </Panel>
        </section>
      </div>

      <Card className="max-w-3xl">
        <h3 className="font-semibold">Penyimpanan</h3>
        <p className="mt-1 text-[0.95rem] text-muted">
          {env.asistenDemoMode
            ? "Data demo lokal (.data/asisten-demo.json), karena Google Sheet asisten belum diatur (ASISTEN_SHEET_ID)."
            : `Tab Asisten… dan satu tab "Chat · …" per grup, di Google Sheet ${env.asistenOwnSheet ? "asisten (ASISTEN_SHEET_ID)" : "piket. Untuk memisahkan riwayat chat dari data piket, buat Sheet baru, bagikan ke akun layanan Google (Editor), lalu isi ASISTEN_SHEET_ID."}`}{" "}
          {url ? (
            <a href={url} target="_blank" rel="noreferrer" className="font-semibold text-ink underline">
              Buka Sheet
            </a>
          ) : null}
        </p>
        <div className="mt-3">
          <ActionForm action={setupTabsAction} submitLabel="Siapkan tab" pendingLabel="Menyiapkan…" variant="secondary" />
        </div>
      </Card>

      <Card className="max-w-3xl">
        <h3 className="font-semibold">Khusus Dzaka: WhatsApp Mac</h3>
        <p className="mt-1 text-[0.95rem] text-muted">
          Pemakaian pribadi Dzaka: skrip di laptopnya menyalin pesan grup yang tidak bisa dimasuki asisten ke tab Chat. Pengurus lain tidak perlu membukanya.{" "}
          <Link href="/asisten/pengaturan/whatsapp-mac" className="font-semibold text-ink underline">
            Buka
          </Link>
        </p>
      </Card>
    </div>
  );
}
