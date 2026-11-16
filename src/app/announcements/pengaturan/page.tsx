import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { ActionForm } from "@/components/ActionForm";
import { Card, PageTitle, Panel, Skeleton } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { env } from "@/lib/env";
import { getPiketCached } from "@/lib/piket/cached";
import { tanggalPanjang } from "@/lib/piket/messages";
import { piketSheetUrl } from "@/lib/piket/store";
import { setupPiketSheetAction } from "../actions";

export const metadata = { title: "Pengaturan" };

export default function PiketSettingsPage() {
  return (
    <>
      <PageTitle sub="Data piket disimpan di Google Sheet tersendiri. Ubah grup, nomor, jadwal khotbah dan yang berhalangan langsung di Sheet.">Pengaturan</PageTitle>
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
  const noPhone = data.people.filter((p) => !p.no_wa);

  return (
    <div className="space-y-8">
      <Panel className="overflow-hidden">
        <ul className="divide-y divide-line">
          <Item label="Google Sheet piket" value={env.piketDemoMode ? "Belum diatur: data demo lokal (PIKET_SHEET_ID kosong)" : "Terhubung"}>
            {url ? (
              <a href={url} target="_blank" rel="noreferrer" className="font-medium text-brand underline underline-offset-2">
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
            <Link href="/sb-management/admin/pengaturan" className="font-medium text-brand underline underline-offset-2">
              Buka
            </Link>
          </Item>
        </ul>
      </Panel>

      {data.warnings.length ? (
        <section>
          <h2 className="mb-3 text-lg font-semibold">Masalah di Sheet ({data.warnings.length})</h2>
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
          <h2 className="mb-3 text-lg font-semibold">Belum ada nomor WA ({noPhone.length})</h2>
          <Panel className="px-4 py-4 sm:px-6">
            <p className="text-ink-2">{noPhone.map((p) => p.panggilan || p.nama).join(", ")}</p>
            <p className="mt-2 text-sm text-muted">Isi kolom no_wa di tab Orang (contoh 61412345678). Yang belum ada nomor tetap tercantum di pengumuman, tapi tidak dikirimi pesan pribadi.</p>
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
              <strong>piket</strong>: tampilkan pengumuman yang menunggu dicek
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
