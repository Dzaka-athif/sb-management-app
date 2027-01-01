import { connection } from "next/server";
import { Suspense } from "react";
import { ActionForm } from "@/components/ActionForm";
import { T } from "@/components/Lang";
import { Card, PageTitle, Panel, Skeleton } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { env } from "@/lib/env";
import { getT, pageTitle } from "@/lib/i18n/server";
import { formatNamedPhone } from "@/lib/phone";
import { checkKeysAction, regenerateRekapAction, runRemindersAction, setupSchemaAction } from "../actions";

export const generateMetadata = () => pageTitle("Pengaturan", "Settings");

export default function SettingsPage() {
  return (
    <>
      <PageTitle sub={<T id="Status integrasi dan tindakan perawatan." en="Integration status and maintenance." />}>
        <T id="Pengaturan" en="Settings" />
      </PageTitle>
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
        {ok ? <T id="Siap" en="Ready" /> : <T id="Belum" en="Not set" />}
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
  const t = await getT();
  // Same conditions as the rows below; the list folds away when everything is ready.
  const checks = [
    !env.demoMode,
    env.kirimiEnabled,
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
              <h2 className="display text-[1.45rem]">{t("Integrasi", "Integrations")}</h2>
              <p className="mt-0.5 text-[0.95rem] text-muted">
                {allReady
                  ? t(
                      `Semua ${checks.length} siap. Diatur lewat environment variable di Vercel.`,
                      `All ${checks.length} ready. Set with environment variables in Vercel.`,
                    )
                  : t("Diatur lewat environment variable di Vercel.", "Set with environment variables in Vercel.")}
              </p>
            </span>
            <span className="flex shrink-0 items-center gap-2 text-sm text-muted">
              {allReady ? null : <span className="rounded-md bg-out-soft px-2.5 py-1 text-out-ink">{t(`${checks.filter((c) => !c).length} belum`, `${checks.filter((c) => !c).length} not set`)}</span>}
              <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" className="size-4 transition-transform group-open:rotate-180">
                <path fillRule="evenodd" d="M4.22 6.22a.75.75 0 0 1 1.06 0L8 8.94l2.72-2.72a.75.75 0 1 1 1.06 1.06l-3.25 3.25a.75.75 0 0 1-1.06 0L4.22 7.28a.75.75 0 0 1 0-1.06Z" clipRule="evenodd" />
              </svg>
            </span>
          </summary>
          <ul className="divide-y divide-line border-t border-line">
          <Row
            label="Google Sheet"
            ok={!env.demoMode}
            detail={env.demoMode ? t("Mode demo (file lokal). Isi GOOGLE_SHEET_ID dan GOOGLE_SERVICE_ACCOUNT_JSON.", "Demo mode (local file). Set GOOGLE_SHEET_ID and GOOGLE_SERVICE_ACCOUNT_JSON.") : `Sheet ${env.sheetId}`}
          />
          <Row
            label={t("Bot WhatsApp (Kirimi)", "WhatsApp bot (Kirimi)")}
            ok={env.kirimiEnabled}
            detail={env.kirimiEnabled ? t(`Perangkat ${env.kirimiDeviceId}. Status dan pesan di halaman WhatsApp.`, `Device ${env.kirimiDeviceId}. Status and messages are on the WhatsApp page.`) : "KIRIMI_USER_CODE, KIRIMI_SECRET, KIRIMI_DEVICE_ID"}
          />
          <Row
            label={t("Nomor admin", "Admin numbers")}
            ok={env.adminPhones.length > 0}
            detail={env.adminContacts.length ? env.adminContacts.map(formatNamedPhone).join(", ") : "ADMIN_PHONES"}
          />
          <Row
            label={t("Info pembayaran (tanpa persetujuan)", "Payment notices (no approval)")}
            ok={env.paymentNotifyPhones.length > 0}
            detail={
              env.paymentNotifyPhones.length
                ? env.paymentNotifyContacts.map(formatNamedPhone).join(", ")
                : t("PAYMENT_NOTIFY_PHONES (opsional)", "PAYMENT_NOTIFY_PHONES (optional)")
            }
          />
          <Row label={t("Pembaca bukti (Claude)", "Transfer proof reader (Claude)")} ok={!!env.anthropicApiKey} detail="ANTHROPIC_API_KEY" />
          <Row label={t("Penyimpanan bukti (Vercel Blob)", "Transfer proof storage (Vercel Blob)")} ok={!!env.blobToken} detail={t("BLOB_READ_WRITE_TOKEN (tanpa ini: file lokal)", "BLOB_READ_WRITE_TOKEN (without it: local files)")} />
          <Row label={t("Jadwal pengingat", "Reminder schedule")} ok={!!env.cronSecret} detail="CRON_SECRET" />
          <Row label={t("Alamat website", "Website address")} ok={!env.publicBaseUrl.includes("localhost")} detail={env.publicBaseUrl} />
        </ul>
        </details>
        <div className="border-t border-line px-4 py-4 sm:px-6">
          <p className="mb-3 text-[0.95rem] text-muted">
            {t(
              "\"Siap\" berarti sudah diisi. Tes ini mencoba setiap kunci ke layanannya, untuk tahu apakah masih diterima.",
              "\"Ready\" means it is filled in. This test tries each key with its service, to see if it is still accepted.",
            )}
          </p>
          <ActionForm action={checkKeysAction} submitLabel={t("Tes semua kunci", "Test all keys")} pendingLabel={t("Mengetes…", "Testing…")} variant="secondary" />
        </div>
      </Panel>

      <section>
        <h2 className="mb-3 display text-[1.45rem]">{t("Perawatan", "Maintenance")}</h2>
        <div className="grid gap-4 md:grid-cols-3">
          <ToolCard
            title={t("Siapkan Google Sheet", "Set up the Google Sheet")}
            text={t(
              "Membuat tab yang belum ada dan menulis judul kolom. Aman dijalankan berulang kali.",
              "Creates missing tabs and writes the column headings. Safe to run again.",
            )}
          >
            <ActionForm action={setupSchemaAction} submitLabel={t("Siapkan tab Sheet", "Set up Sheet tabs")} pendingLabel={t("Menyiapkan…", "Setting up…")} variant="secondary" />
          </ToolCard>
          <ToolCard
            title={t("Rekap Mingguan", "Weekly summary")}
            text={t(
              "Dibuat ulang otomatis setiap ada perubahan. Tombol ini memaksa pembaruan.",
              "The Rekap Mingguan tab is rebuilt after every change. This button forces an update.",
            )}
          >
            <ActionForm action={regenerateRekapAction} submitLabel={t("Perbarui Rekap", "Update summary")} pendingLabel={t("Memperbarui…", "Updating…")} variant="secondary" />
          </ToolCard>
          <ToolCard
            title={t("Kirim pengingat sekarang", "Send reminders now")}
            text={t(
              "Biasanya otomatis pukul 09:00. Pengingat tidak terkirim dua kali di hari yang sama.",
              "Normally automatic at 9:00 am. No reminder is sent twice on the same day.",
            )}
          >
            <ActionForm
              action={runRemindersAction}
              submitLabel={t("Jalankan pengingat", "Run reminders")}
              pendingLabel={t("Mengirim…", "Sending…")}
              variant="secondary"
              confirmText={t(
                "Kirim pengingat ke penyewa yang terlambat sesuai jadwal hari ini?",
                "Send reminders to overdue renters on today's schedule?",
              )}
            />
          </ToolCard>
        </div>
      </section>
    </div>
  );
}
