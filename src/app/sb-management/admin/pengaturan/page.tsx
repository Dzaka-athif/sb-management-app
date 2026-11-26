import { connection } from "next/server";
import { Suspense } from "react";
import { ActionForm } from "@/components/ActionForm";
import { Card, PageTitle, Panel, Skeleton } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { env } from "@/lib/env";
import { formatNamedPhone } from "@/lib/phone";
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
    <li className="flex items-start justify-between gap-3 px-4 py-3.5 sm:px-6">
      <div className="min-w-0">
        <div className="font-semibold">{label}</div>
        {detail ? <div className="text-sm break-words text-muted [overflow-wrap:anywhere]">{detail}</div> : null}
      </div>
      <span
        className={`inline-flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1 text-sm ${ok ? "bg-ok-soft text-ok-ink" : "bg-out-soft text-out-ink"}`}
      >
        <span className={`size-2 rounded-full ${ok ? "bg-ok-block" : "bg-out-block"}`} aria-hidden="true" />
        {ok ? "Siap" : "Belum"}
      </span>
    </li>
  );
}

function ToolCard({ title, text, children }: { title: string; text: string; children: React.ReactNode }) {
  return (
    <Card className="flex flex-col">
      <h3 className="font-semibold">{title}</h3>
      <p className="mt-1 flex-1 text-[0.95rem] text-muted">{text}</p>
      <div className="mt-2">{children}</div>
    </Card>
  );
}

async function Settings() {
  await requireAdmin();
  await connection();
  // Same conditions as the rows below; the list folds away when everything is ready.
  const checks = [
    !env.demoMode,
    env.waEnabled,
    !!env.waVerifyToken && !!env.waAppSecret,
    env.adminPhones.length > 0,
    env.paymentNotifyPhones.length > 0,
    !!env.anthropicApiKey,
    !!env.blobToken,
    !!env.cronSecret,
    !env.publicBaseUrl.includes("localhost"),
  ];
  const allReady = checks.every(Boolean);
  return (
    <div className="space-y-10">
      <Panel className="overflow-hidden">
        <details open={!allReady} className="group">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-4 sm:px-6 [&::-webkit-details-marker]:hidden">
            <span>
              <h2 className="text-lg font-semibold">Integrasi</h2>
              <p className="mt-0.5 text-[0.95rem] text-muted">
                {allReady ? `Semua ${checks.length} siap. Diatur lewat environment variable di Vercel.` : "Diatur lewat environment variable di Vercel."}
              </p>
            </span>
            <span className="flex shrink-0 items-center gap-2 text-sm text-muted">
              {allReady ? null : <span className="rounded-md bg-out-soft px-2.5 py-1 text-out-ink">{checks.filter((c) => !c).length} belum</span>}
              <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" className="size-4 transition-transform group-open:rotate-180">
                <path fillRule="evenodd" d="M4.22 6.22a.75.75 0 0 1 1.06 0L8 8.94l2.72-2.72a.75.75 0 1 1 1.06 1.06l-3.25 3.25a.75.75 0 0 1-1.06 0L4.22 7.28a.75.75 0 0 1 0-1.06Z" clipRule="evenodd" />
              </svg>
            </span>
          </summary>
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
            detail={env.adminContacts.length ? env.adminContacts.map(formatNamedPhone).join(", ") : "ADMIN_PHONES"}
          />
          <Row
            label="Info pembayaran (tanpa persetujuan)"
            ok={env.paymentNotifyPhones.length > 0}
            detail={
              env.paymentNotifyPhones.length
                ? env.paymentNotifyContacts.map(formatNamedPhone).join(", ")
                : "PAYMENT_NOTIFY_PHONES (opsional)"
            }
          />
          <Row label="Pembaca bukti (Claude)" ok={!!env.anthropicApiKey} detail="ANTHROPIC_API_KEY" />
          <Row label="Penyimpanan bukti (Vercel Blob)" ok={!!env.blobToken} detail="BLOB_READ_WRITE_TOKEN (tanpa ini: file lokal)" />
          <Row label="Jadwal pengingat" ok={!!env.cronSecret} detail="CRON_SECRET" />
          <Row label="Alamat website" ok={!env.publicBaseUrl.includes("localhost")} detail={env.publicBaseUrl} />
        </ul>
        </details>
      </Panel>

      <section>
        <h2 className="mb-3 text-lg font-semibold">Perawatan</h2>
        <div className="grid gap-4 md:grid-cols-3">
          <ToolCard title="Siapkan Google Sheet" text="Membuat tab yang belum ada dan menulis judul kolom. Aman dijalankan berulang kali.">
            <ActionForm action={setupSchemaAction} submitLabel="Siapkan tab Sheet" pendingLabel="Menyiapkan…" variant="secondary" />
          </ToolCard>
          <ToolCard title="Rekap Mingguan" text="Dibuat ulang otomatis setiap ada perubahan. Tombol ini memaksa pembaruan.">
            <ActionForm action={regenerateRekapAction} submitLabel="Perbarui Rekap" pendingLabel="Memperbarui…" variant="secondary" />
          </ToolCard>
          <ToolCard
            title="Kirim pengingat sekarang"
            text="Biasanya otomatis pukul 09:00. Pengingat tidak terkirim dua kali di hari yang sama."
          >
            <ActionForm
              action={runRemindersAction}
              submitLabel="Jalankan pengingat"
              pendingLabel="Mengirim…"
              variant="secondary"
              confirmText="Kirim pengingat ke penyewa yang terlambat sesuai jadwal hari ini?"
            />
          </ToolCard>
        </div>
      </section>
    </div>
  );
}
