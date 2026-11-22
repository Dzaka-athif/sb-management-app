import { connection } from "next/server";
import { Suspense } from "react";
import { ActionForm } from "@/components/ActionForm";
import { SyncControls } from "@/components/AutoRefresh";
import { Card, PageTitle, Panel, Skeleton } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { env } from "@/lib/env";
import { formatNamedPhone } from "@/lib/phone";
import { APP_TEMPLATES, linkDiffersFromBot, listTemplates, templateButtons, templateText, textDiffersFromBot, type TemplateInfo } from "@/lib/whatsapp/templates";
import { createTemplatesAction, regenerateRekapAction, syncTemplatesAction, runRemindersAction, setupSchemaAction } from "../actions";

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

      <Suspense fallback={<Skeleton rows={3} />}>
        <Templates />
      </Suspense>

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

/** The templates the bot sends when someone's 24-hour window is closed, and the languages it needs. */
function usedTemplates() {
  const t = env.waTemplates;
  return [
    { name: t.reminder, languages: ["id", "en"], use: "Pengingat sewa ke penyewa" },
    { name: t.receipt, languages: ["id", "en"], use: "Kuitansi pembayaran ke penyewa" },
    { name: t.adminPayment, languages: ["id"], use: "Pembayaran baru ke admin (pengganti kartu dengan tombol)" },
    { name: t.paymentInfo, languages: ["id"], use: "Pembayaran diterima ke nomor pemberitahuan" },
    { name: t.adminDigest, languages: ["id"], use: "Ringkasan mingguan ke admin (Senin)" },
    { name: "piket_siap_admin", languages: ["id"], use: "Piket: pengumuman siap dicek (ke admin)" },
    { name: "piket_jumat_tugas", languages: ["id"], use: "Piket: giliran piket Jumatan" },
    { name: "khotbah_pengingat", languages: ["id"], use: "Piket: pengingat mingguan khotib dan muadzin" },
    { name: "khotbah_jadwal", languages: ["id"], use: "Piket: jadwal bulanan khotib dan muadzin" },
    { name: "piket_bersih_leader", languages: ["id"], use: "Piket: leader bersih masjid, minta membagi job" },
    { name: "piket_bersih_anggota", languages: ["id"], use: "Piket: giliran bersih masjid untuk anggota" },
    { name: "piket_cek", languages: ["id"], use: "Piket: tanya sudah/belum melaksanakan piket" },
    { name: "kafaroh_pengingat", languages: ["id"], use: "Piket: pengingat kafaroh bersih masjid" },
    { name: t.oldDebtReminder, languages: ["id", "en"], use: "Pengingat tunggakan lama ke penyewa (tanggal 1 tiap bulan, atau tombol di halaman penyewa)" },
  ].filter((u) => u.name);
}

const TEMPLATE_STATUS: Record<string, { label: string; cls: string }> = {
  APPROVED: { label: "Disetujui", cls: "bg-ok-soft text-ok-ink" },
  PENDING: { label: "Dalam review", cls: "bg-wait-soft text-wait-ink" },
  IN_APPEAL: { label: "Banding", cls: "bg-wait-soft text-wait-ink" },
  REJECTED: { label: "Ditolak", cls: "bg-late-soft text-late-ink" },
  PAUSED: { label: "Dijeda", cls: "bg-late-soft text-late-ink" },
  DISABLED: { label: "Nonaktif", cls: "bg-late-soft text-late-ink" },
};

function TemplateBadge({ t }: { t: TemplateInfo | undefined }) {
  const s = t ? (TEMPLATE_STATUS[t.status] ?? { label: t.status, cls: "bg-out-soft text-out-ink" }) : null;
  return (
    <span className={`inline-flex shrink-0 rounded-md px-2.5 py-1 text-sm ${s ? s.cls : "bg-out-soft text-out-ink"}`}>
      {s ? s.label : "Belum dibuat"}
    </span>
  );
}

async function Templates() {
  const header = (
    <div className="border-b border-line px-4 py-4 sm:px-6">
      <h2 className="text-lg font-semibold">Template WhatsApp</h2>
      <p className="mt-0.5 text-[0.95rem] text-muted">
        Dikirim bila penerima belum membalas bot dalam 24 jam. Status langsung dari Meta (terakhir diperiksa{" "}
        {new Date().toLocaleTimeString("id-ID", { timeZone: "Australia/Sydney", timeStyle: "medium" })}).
      </p>
      <div className="mt-3">
        <SyncControls seconds={60} storageKey="sb.templates.autoSync" />
      </div>
    </div>
  );
  if (!env.waEnabled) {
    return (
      <Panel className="overflow-hidden">
        {header}
        <p className="px-4 py-4 text-muted sm:px-6">WhatsApp belum diatur (mode demo).</p>
      </Panel>
    );
  }

  let templates: TemplateInfo[] = [];
  let error = "";
  try {
    templates = await listTemplates();
  } catch (err) {
    error = err instanceof Error ? err.message : String(err);
  }
  const find = (name: string, language: string) => templates.find((t) => t.name === name && t.language === language);
  const used = usedTemplates();
  const usedNames = new Set(used.map((u) => u.name));
  const others = templates.filter((t) => !usedNames.has(t.name));
  const missingAppTemplates = !error && APP_TEMPLATES.some((a) => !find(a.name, a.language));
  const differs = error ? [] : templates.filter((t) => textDiffersFromBot(t) || linkDiffersFromBot(t));

  return (
    <Panel className="overflow-hidden">
      {header}
      {error ? (
        <p className="px-4 py-4 text-late sm:px-6">Tidak bisa membaca template dari Meta: {error}</p>
      ) : (
        <ul className="divide-y divide-line">
          {used.map((u) => {
            // Text from Meta; an app-defined template not created yet shows the text it will be submitted with.
            const def = APP_TEMPLATES.find((a) => a.name === u.name);
            const texts = u.languages
              .map((lang) => {
                const t = find(u.name, lang);
                const text = t ? templateText(t) : def?.language === lang ? def.body : "";
                return { lang, text, buttons: t ? templateButtons(t) : [] };
              })
              .filter((x) => x.text);
            return (
              <li key={u.name} className="px-4 py-3.5 sm:px-6">
                <div className="font-semibold break-words">{u.name}</div>
                <div className="text-sm text-muted">{u.use}</div>
                <div className="mt-2 flex flex-wrap gap-2">
                  {u.languages.map((lang) => {
                    const t = find(u.name, lang);
                    return (
                      <span key={lang} className="inline-flex items-center gap-1.5 text-sm">
                        <span className="font-medium uppercase text-ink-2">{lang}</span>
                        <TemplateBadge t={t} />
                        {t?.status === "REJECTED" && t.rejected_reason && t.rejected_reason !== "NONE" ? (
                          <span className="text-late">({t.rejected_reason})</span>
                        ) : null}
                        {t && textDiffersFromBot(t) ? <span className="text-late">teks bot berbeda dari template</span> : null}
                        {t && linkDiffersFromBot(t) ? <span className="text-late">link tombol masih alamat lama</span> : null}
                      </span>
                    );
                  })}
                </div>
                {texts.length ? (
                  <details className="mt-2 text-sm">
                    <summary className="cursor-pointer text-muted">Lihat isi template</summary>
                    <div className="mt-1 space-y-2">
                      {texts.map(({ lang, text, buttons }) => (
                        <div key={lang}>
                          {texts.length > 1 ? <div className="text-xs font-medium uppercase text-muted">{lang}</div> : null}
                          <p className="rounded-md bg-paper px-3 py-2 whitespace-pre-line text-ink-2">{text}</p>
                          {buttons.map((b) => (
                            <p key={b} className="mt-1 break-words text-ink-2 [overflow-wrap:anywhere]">
                              {b.includes(" → ") ? "🔗" : "↩️"} {b}
                            </p>
                          ))}
                        </div>
                      ))}
                    </div>
                  </details>
                ) : null}
              </li>
            );
          })}
          {others.length ? (
            <li className="px-4 py-3.5 text-sm text-muted sm:px-6">
              Template lain di akun (tidak dipakai bot): {others.map((t) => `${t.name} (${t.language})`).join(", ")}
            </li>
          ) : null}
        </ul>
      )}
      {differs.length ? (
        <div className="border-t border-line px-4 py-4 sm:px-6">
          <p className="mb-3 text-[0.95rem] text-ink-2">
            Teks atau link bot sudah berubah untuk: {differs.map((t) => `${t.name} (${t.language})`).join(", ")}. Ajukan ke Meta supaya pesan template sama dengan
            pesan biasa (teks dan link tombol diajukan sekaligus). Meta mereview ulang dan hanya mengizinkan sekitar satu perubahan per template per hari.
          </p>
          <ActionForm
            action={syncTemplatesAction}
            submitLabel="Samakan template dengan teks bot"
            pendingLabel="Mengajukan…"
            variant="secondary"
            confirmText="Ajukan teks bot ke Meta untuk template yang berbeda?"
          />
        </div>
      ) : null}
      {missingAppTemplates ? (
        <div className="border-t border-line px-4 py-4 sm:px-6">
          <ActionForm
            action={createTemplatesAction}
            submitLabel="Ajukan template yang belum ada ke Meta"
            pendingLabel="Mengajukan…"
            variant="secondary"
            confirmText="Ajukan template yang belum dibuat ke Meta untuk direview?"
          />
        </div>
      ) : null}
    </Panel>
  );
}
