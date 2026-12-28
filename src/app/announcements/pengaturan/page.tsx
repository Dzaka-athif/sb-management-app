import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { ActionForm } from "@/components/ActionForm";
import { Card, PageTitle, Panel, Skeleton } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { env } from "@/lib/env";
import { getPiketCached } from "@/lib/piket/cached";
import { describePengingat } from "@/lib/piket/changes";
import { tanggalPanjang } from "@/lib/piket/messages";
import { groupNameOf, KIND_NAME, LANGKAH_LABEL, LANGKAH_OF } from "@/lib/piket/steps";
import { BUILTIN_KINDS } from "@/lib/piket/types";
import { piketSheetUrl } from "@/lib/piket/store";
import { setupPiketSheetAction } from "../actions";

export const metadata = { title: "Pengaturan" };

/** Made-up names: these are shown as examples. */
const EXAMPLES = [
  "Buat pengingat setiap Jumat jam 9 pagi, ke aku dan Ahmad, tentang laporan mingguan",
  "Ganti nomor Ahmad jadi 0412 345 678",
  "Piket Jumatan tidak usah kirim pesan pribadi ke petugasnya",
  "Tolong isi jadwal khotbah dari foto ini",
  "Buat piket dapur tiap Sabtu, bergiliran dua tim, umumkan ke grup saja",
  "Ahmad pergi 3 sampai 10 Januari",
];

export default function PiketSettingsPage() {
  return (
    <>
      <PageTitle sub="Semuanya bisa diubah lewat chat dengan asisten di WhatsApp. Datanya ada di Google Sheet tersendiri.">Pengaturan</PageTitle>
      <Suspense fallback={<Skeleton rows={4} />}>
        <Settings />
      </Suspense>
    </>
  );
}

async function Settings() {
  await requireAdmin();
  await connection();
  const data = await getPiketCached();
  const url = piketSheetUrl();
  const s = data.settings;
  const others = data.pengingat.filter((p) => p.aktif !== "hapus");
  const noPhone = data.people.filter((p) => !p.no_wa);

  return (
    <div className="space-y-8">
      <Panel className="overflow-hidden">
        <ul className="divide-y divide-line">
          <Item label="Google Sheet" value={env.piketDemoMode ? "Belum diatur: data demo lokal (PIKET_SHEET_ID kosong)" : "Terhubung"}>
            {url ? (
              <a href={url} target="_blank" rel="noreferrer" className="font-semibold text-ink underline">
                Buka Sheet
              </a>
            ) : null}
          </Item>
          <Item label="Mode uji" value={s.modeUji ? "Aktif: pesan pribadi ke nomor admin" : "Tidak aktif: pesan ke petugas"} />
          <Item label="Mulai Jumat" value={`${tanggalPanjang(s.jumatMulai.tanggal)}, grup ${s.jumatMulai.grup} anggota ke-${s.jumatMulai.urutan}`} />
          <Item label="Mulai bersih masjid" value={`${tanggalPanjang(s.bersihMulai.tanggal)}, grup ${s.bersihMulai.grup}`} />
          <Item label="Orang" value={`${data.people.length} orang, ${noPhone.length} belum ada nomor WA`} />
          <Item label="Grup" value={`${data.jumatGroups.length} grup Jumat, ${data.bersihGroups.length} grup bersih masjid`} />
          <Item label="Template WhatsApp" value="Status dan pengajuan ke Meta ada di Pengaturan Rumah Sabilillah.">
            <Link href="/sb-management/admin/pengaturan" className="font-semibold text-ink underline">
              Buka
            </Link>
          </Item>
        </ul>
      </Panel>

      <section>
        <h2 className="mb-3 display text-[1.45rem]">Ubah lewat asisten</h2>
        <Panel className="px-4 py-4 sm:px-6">
          <p className="text-ink-2">Hanya dari nomor admin, yang juga menerima drafnya. Tulis ke nomor bot seperti menulis ke orang. Asisten menampilkan apa yang akan berubah, dan baru menyimpannya setelah Anda membalas “ya”.</p>
          <ul className="mt-3 list-disc space-y-1 pl-5 text-ink-2">
            {EXAMPLES.map((e) => (
              <li key={e}>“{e}”</li>
            ))}
          </ul>
        </Panel>
      </section>

      <section>
        <h2 className="mb-3 display text-[1.45rem]">Alur tiap pengingat</h2>
        <Panel className="overflow-hidden">
          <ul className="divide-y divide-line">
            {BUILTIN_KINDS.map((k) => (
              <li key={k} className="px-4 py-3.5 sm:px-6">
                <div className="font-semibold">{KIND_NAME[k]}</div>
                <Steps list={LANGKAH_OF[k].map((l) => ({ text: LANGKAH_LABEL[l], on: !s.tanpa[k].includes(l) }))} />
                {s.keGrup[k] ? <p className="mt-1 text-sm text-muted">Pengumuman ke grup: {groupNameOf(s.keGrup[k])}</p> : null}
              </li>
            ))}
            {others.map((p) => (
              <li key={p.id} className="px-4 py-3.5 sm:px-6">
                <div className="font-semibold">{p.nama}</div>
                <dl className="mt-1 space-y-0.5 text-sm text-muted">
                  {describePengingat(data, p)
                    .filter(([k, v]) => v !== "-" && (k !== "Mode uji" || (p.sungguhan && s.modeUji)) && !["Nama", "Langkah"].includes(k) && !k.startsWith("Teks"))
                    .map(([k, v]) => (
                      <div key={k}>
                        <dt className="inline font-medium text-ink-2">{k}: </dt>
                        <dd className="inline whitespace-pre-line">{v}</dd>
                      </div>
                    ))}
                </dl>
                <Steps list={LANGKAH_OF.lain.map((l) => ({ text: LANGKAH_LABEL[l], on: p.langkah.includes(l) }))} />
              </li>
            ))}
          </ul>
        </Panel>
      </section>

      {data.warnings.length ? (
        <section>
          <h2 className="mb-3 display text-[1.45rem]">Masalah di Sheet ({data.warnings.length})</h2>
          <Panel className="overflow-hidden">
            <ul className="divide-y divide-line">
              {data.warnings.map((w, i) => (
                <li key={i} className="px-4 py-3 sm:px-6">
                  <span className="font-medium">{w.tab}</span>
                  {w.row ? ` baris ${w.row}` : ""}: {w.message}
                </li>
              ))}
            </ul>
          </Panel>
        </section>
      ) : null}

      {noPhone.length ? (
        <section>
          <h2 className="mb-3 display text-[1.45rem]">Belum ada nomor WA ({noPhone.length})</h2>
          <Panel className="px-4 py-4 sm:px-6">
            <p className="text-ink-2">{noPhone.map((p) => p.panggilan || p.nama).join(", ")}</p>
            <p className="mt-2 text-sm text-muted">Sebutkan nomornya ke asisten, atau isi kolom no_wa di tab Orang (contoh 61412345678). Yang belum ada nomor tetap tercantum di pengumuman, tapi tidak dikirimi pesan pribadi.</p>
          </Panel>
        </section>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <Card className="flex flex-col">
          <h3 className="font-semibold">Siapkan Sheet</h3>
          <p className="mt-1 flex-1 text-[0.95rem] text-muted">
            Membuat tab yang belum ada dan mengisi tab yang masih kosong dengan data awal (grup, jadwal tema khotbah, pengaturan). Tab yang sudah berisi tidak diubah.
          </p>
          <div className="mt-2">
            <ActionForm action={setupPiketSheetAction} submitLabel="Siapkan Sheet" pendingLabel="Menyiapkan…" variant="secondary" />
          </div>
        </Card>
        <Card className="flex flex-col">
          <h3 className="font-semibold">Perintah WhatsApp (admin)</h3>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-[0.95rem] text-muted">
            <li>
              <strong>pengingat</strong> (atau <strong>piket</strong>): tampilkan pengumuman yang menunggu dicek
            </li>
            <li>
              <strong>khotbah</strong>: status jadwal khotbah, dan buat pengumumannya bila sebulan sudah lengkap
            </li>
          </ul>
        </Card>
      </div>
    </div>
  );
}

/** Each step with a word for its state, so it doesn't rest on the colour or the mark. */
function Steps({ list }: { list: { text: string; on: boolean }[] }) {
  return (
    <ul className="mt-1.5 grid gap-x-6 gap-y-1 text-[0.95rem] sm:grid-cols-2">
      {list.map((l) => (
        <li key={l.text} className={l.on ? "text-ink-2" : "text-muted"}>
          <span aria-hidden="true">{l.on ? "✓" : "–"}</span> <span className="first-letter:uppercase">{l.text}</span>
          {l.on ? "" : " (mati)"}
        </li>
      ))}
    </ul>
  );
}

function Item({ label, value, children }: { label: string; value: string; children?: React.ReactNode }) {
  return (
    <li className="flex flex-wrap items-start justify-between gap-3 px-4 py-3.5 sm:px-6">
      <div className="min-w-0">
        <div className="font-semibold">{label}</div>
        <div className="text-sm break-words text-muted">{value}</div>
      </div>
      {children}
    </li>
  );
}
