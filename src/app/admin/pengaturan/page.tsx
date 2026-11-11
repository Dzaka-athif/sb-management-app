import { connection } from "next/server";
import { Suspense } from "react";
import { ActionForm } from "@/components/ActionForm";
import { Card, PageTitle, Skeleton } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { env } from "@/lib/env";
import { regenerateRekapAction, runRemindersAction, setupSchemaAction } from "../actions";

export const metadata = { title: "Pengaturan" };

export default function SettingsPage() {
  return (
    <>
      <PageTitle sub="Status integrasi dan tindakan perawatan.">Pengaturan</PageTitle>
      <Suspense fallback={<Skeleton rows={3} />}>
        <Settings />
      </Suspense>
    </>
  );
}

function Row({ label, ok, detail }: { label: string; ok: boolean; detail?: string }) {
  return (
    <li className="flex items-start justify-between gap-3 py-3">
      <div>
        <div className="font-semibold">{label}</div>
        {detail ? <div className="text-sm text-muted">{detail}</div> : null}
      </div>
      <span
        className={`shrink-0 rounded-md px-2 py-0.5 text-sm font-medium ${ok ? "bg-ok-soft text-ok" : "bg-late-soft text-late"}`}
      >
        {ok ? "Siap" : "Belum"}
      </span>
    </li>
  );
}

async function Settings() {
  await requireAdmin();
  await connection();
  return (
    <div className="space-y-10">
      <Card>
        <h2 className="mb-3 text-lg font-semibold">Integrasi</h2>
        <ul className="divide-y divide-line border-t border-line">
          <Row
            label="Google Sheet"
            ok={!env.demoMode}
            detail={env.demoMode ? "Mode demo (file lokal). Isi GOOGLE_SHEET_ID dan GOOGLE_SERVICE_ACCOUNT_JSON." : `Sheet ${env.sheetId}`}
          />
          <Row label="WhatsApp Cloud API" ok={env.waEnabled} detail="WA_ACCESS_TOKEN, WA_PHONE_NUMBER_ID" />
          <Row label="Verifikasi webhook" ok={!!env.waVerifyToken && !!env.waAppSecret} detail="WA_VERIFY_TOKEN, WA_APP_SECRET" />
          <Row
            label="Nomor admin"
            ok={env.adminPhones.length > 0}
            detail={env.adminPhones.length ? env.adminPhones.map((p) => `+${p}`).join(", ") : "ADMIN_PHONES"}
          />
          <Row label="Pembaca bukti (Claude)" ok={!!env.anthropicApiKey} detail="ANTHROPIC_API_KEY" />
          <Row label="Penyimpanan bukti (Vercel Blob)" ok={!!env.blobToken} detail="BLOB_READ_WRITE_TOKEN (tanpa ini: file lokal)" />
          <Row label="Jadwal pengingat" ok={!!env.cronSecret} detail="CRON_SECRET" />
          <Row
            label="Template pesan di luar 24 jam"
            ok={!!env.waTemplates.reminder && !!env.waTemplates.notice}
            detail="WA_TEMPLATE_PENGINGAT, WA_TEMPLATE_PEMBERITAHUAN (diperlukan untuk produksi)"
          />
          <Row label="Alamat website" ok={!env.publicBaseUrl.includes("localhost")} detail={env.publicBaseUrl} />
        </ul>
      </Card>

      <Card>
        <h2 className="mb-1 text-lg font-semibold">Siapkan Google Sheet</h2>
        <p className="text-muted">Membuat tab yang belum ada dan menulis judul kolom. Aman dijalankan berulang kali.</p>
        <ActionForm action={setupSchemaAction} submitLabel="Siapkan tab Sheet" pendingLabel="Menyiapkan…" />
      </Card>

      <Card>
        <h2 className="mb-1 text-lg font-semibold">Rekap Mingguan</h2>
        <p className="text-muted">Tab ini dibuat ulang otomatis setiap ada perubahan. Tombol ini memaksa pembaruan.</p>
        <ActionForm action={regenerateRekapAction} submitLabel="Perbarui Rekap" pendingLabel="Memperbarui…" variant="secondary" />
      </Card>

      <Card>
        <h2 className="mb-1 text-lg font-semibold">Kirim pengingat sekarang</h2>
        <p className="text-muted">
          Menjalankan pengingat harian sekarang (biasanya otomatis pukul 09:00). Pengingat tidak akan terkirim dua kali di
          hari yang sama.
        </p>
        <ActionForm
          action={runRemindersAction}
          submitLabel="Jalankan pengingat"
          pendingLabel="Mengirim…"
          variant="secondary"
          confirmText="Kirim pengingat ke penyewa yang terlambat sesuai jadwal hari ini?"
        />
      </Card>
    </div>
  );
}
