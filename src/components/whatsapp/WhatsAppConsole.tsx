import Link from "next/link";
import { connection } from "next/server";
import type { ReactNode } from "react";
import { Suspense } from "react";
import { ActionForm } from "@/components/ActionForm";
import { inputCls } from "@/components/styles";
import { CollapsibleSheet, FormCard, Panel, Skeleton } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { BOT_NUMBER_DISPLAY, NEW_NUMBER_SENT_KEY, NEW_NUMBER_TEXT, newNumberRecipients } from "@/lib/broadcast";
import { getBotSession, readSnapshot } from "@/lib/db/store";
import { env } from "@/lib/env";
import { gatewayFromEnv } from "@/lib/gateway";
import { readOutbox } from "@/lib/gateway/demo";
import type { CatalogSection } from "@/lib/whatsapp/catalog";
import { MessageList } from "./MessageList";
import { MetaTemplateStatus } from "./MetaTemplates";
import { clearOutboxAction, listGroupsAction, runRemindersViaGatewayAction, sendNewNumberBroadcastAction, simulateIncomingAction, testSendAction } from "./actions";

/**
 * The WhatsApp page of one section (Rumah Sabilillah or Piket). Both show the
 * same bot (one Kirimi number, one set of settings), but only their own
 * messages and tools, so each section reads like its own app.
 */

/** Connected / disconnected tag: state ink with its word and a drawn mark (never colour alone). */
function ConnectionTag({ connected }: { connected: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-[4px] px-2 py-0.5 text-sm font-semibold ring-1 ring-inset ${
        connected ? "bg-ok-soft text-ok-ink ring-ok/35" : "bg-late-soft text-late-ink ring-late/35"
      }`}
    >
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-3.5" aria-hidden="true">
        {connected ? <path d="m3.5 8.5 3 3 6-7" /> : <path d="M8 4.5v4M8 11.5h.01" />}
      </svg>
      {connected ? "Terhubung" : "Terputus"}
    </span>
  );
}

function TextLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="inline-flex min-h-11 items-center gap-1 font-semibold text-ink underline-offset-4 hover:underline">
      {children}
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="size-3.5" aria-hidden="true">
        <path d="M6 3l5 5-5 5" />
      </svg>
    </Link>
  );
}

/** One ruled row of the status sheet: label left, value beside it from sm. */
function Row({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <div className="grid gap-1 px-4 py-3.5 sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-6 sm:px-6">
      <dt className="font-semibold text-ink-2">{label}</dt>
      <dd className="min-w-0">
        <div className="break-words [overflow-wrap:anywhere]">{children}</div>
        {hint ? <p className="mt-0.5 text-[0.95rem] text-muted">{hint}</p> : null}
      </dd>
    </div>
  );
}

function formatSentAt(iso: string) {
  return new Date(iso).toLocaleString("id-ID", { timeZone: "Australia/Sydney", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

export async function WhatsAppConsole({ section }: { section: CatalogSection }) {
  await connection();
  await requireAdmin();
  const sewa = section === "sewa";
  const gw = gatewayFromEnv();
  const [status, outbox, snap, sent] = await Promise.all([
    gw.status(),
    sewa && env.demoMode ? readOutbox() : Promise.resolve([]),
    sewa ? readSnapshot() : Promise.resolve(null),
    sewa ? getBotSession<{ at: string }>(NEW_NUMBER_SENT_KEY).catch(() => null) : Promise.resolve(null),
  ]);
  const recipients = snap ? newNumberRecipients(snap.renters, snap.payments, env.adminContacts, env.paymentNotifyContacts) : [];
  const groupLabel = { id: "Penyewa, bahasa Indonesia", en: "Penyewa, English", admin: "Pengurus" } as const;
  const gwLabel = gw.name === "kirimi" ? "Kirimi" : gw.name === "fonnte" ? "Fonnte" : "Demo";
  const webhook = `${env.publicBaseUrl}/api/gateway/${gw.name === "fonnte" ? "fonnte" : "kirimi"}${env.gatewayWebhookSecret ? "?secret=…" : ""}`;
  const prefixes = env.gatewayRoutePrefixes;
  const allThroughGateway = gw.live && prefixes.includes("*");
  const routing = !gw.live
    ? "Semua lewat Meta (belum ada gateway)"
    : allThroughGateway
      ? `Semua nomor lewat ${gwLabel}`
      : prefixes.length
        ? `Nomor +${prefixes.join(", +")} lewat ${gwLabel}, lainnya lewat Meta`
        : `Semua lewat Meta; ${gwLabel} hanya membalas yang menulis ke nomornya`;
  // Fonnte can list groups through its API (for PIKET_GROUP_ID); Kirimi shows them only in its dashboard.
  const showGroups = !sewa && gw.name === "fonnte";
  // With everything on the gateway, Pengaturan's "Kirim pengingat sekarang" already sends through it.
  const showReminders = sewa && gw.live && !allThroughGateway;

  return (
    <div className="space-y-8">
      <Panel className="overflow-hidden">
        <div className="flex flex-col gap-4 px-4 py-5 sm:flex-row sm:items-end sm:justify-between sm:px-6 sm:py-6">
          <div className="min-w-0">
            <p className="text-[0.95rem] font-semibold text-ink-2">{gw.live ? `Lewat ${gwLabel}` : "Mode demo"}</p>
            <p className={`numeral mt-1.5 text-[2.3rem] text-ink sm:text-[2.8rem] ${gw.name === "kirimi" ? "[word-spacing:-0.15em]" : ""}`}>
              {gw.name === "kirimi" ? BOT_NUMBER_DISPLAY : gw.live ? gwLabel : "Belum ada nomor"}
            </p>
            <p className="mt-2 text-[0.95rem] text-muted">
              {gw.live ? (status.connected ? "Siap mengirim dan menerima pesan." : status.detail) : "Pesan hanya dicatat, tidak dikirim."}
            </p>
          </div>
          {gw.live ? (
            <div className="shrink-0">
              <ConnectionTag connected={status.connected} />
            </div>
          ) : null}
        </div>
        {gw.live && !status.connected ? (
          <p className="border-t border-line bg-late-soft px-4 py-3 text-[0.95rem] text-late-ink sm:px-6">
            Scan ulang QR di dashboard {gwLabel}. Pesan yang dikirim selama terputus tidak sampai.
          </p>
        ) : null}
        <dl className="divide-y divide-line border-t border-line">
          <Row label="Pesan keluar">{routing}</Row>
          <Row
            label="Webhook"
            hint={gw.live && !env.gatewayWebhookSecret ? "Isi GATEWAY_WEBHOOK_SECRET di Vercel dulu." : `Terpasang di ${gwLabel} untuk pesan masuk dan status kirim.`}
          >
            <span className="tabular text-[0.95rem] text-ink">{webhook}</span>
          </Row>
          {!sewa ? (
            <Row label="Grup piket" hint={env.piketGroupId ? "Pengumuman yang disetujui langsung dikirim ke grup ini." : "Pengumuman piket tetap diteruskan manual ke grup."}>
              {env.piketGroupId ? <span className="tabular text-ink">{env.piketGroupId}</span> : "Belum diatur (PIKET_GROUP_ID)"}
            </Row>
          ) : null}
        </dl>
        <p className="border-t border-line bg-well px-4 py-3 text-[0.95rem] text-ink-2 sm:px-6">
          Nomor dan pengaturan ini dipakai bersama {sewa ? "bagian Piket & Pengumuman" : "Rumah Sabilillah"}.{" "}
          {sewa ? <TextLink href="/sb-management/admin/log">Log pesan</TextLink> : null}
        </p>
      </Panel>

      <section aria-labelledby="pesan-otomatis">
        <div className="mb-3">
          <h2 id="pesan-otomatis" className="display text-[1.45rem] text-ink">
            Pesan otomatis
          </h2>
          <p className="mt-0.5 text-[0.95rem] text-muted">
            {sewa ? "Yang dikirim bot ke penyewa dan pengurus." : "Yang dikirim bot ke petugas piket, khotib, muadzin dan pengurus."} Buka satu pesan untuk melihat contohnya; bagian bergaris diisi otomatis.
          </p>
        </div>
        <MessageList section={section} />
      </section>

      <FormCard title="Tes kirim" description={gw.live ? `Kirim satu pesan sungguhan lewat ${gwLabel}, misalnya ke nomor sendiri.` : "Mode demo: pesan hanya masuk outbox."}>
        <ActionForm action={testSendAction} submitLabel="Kirim" pendingLabel="Mengirim…" layout="footer">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-sm font-medium">Ke nomor atau id grup</span>
              <input name="to" required inputMode="tel" placeholder="61412345678 atau 1203…@g.us" className={inputCls} />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-medium">Pesan</span>
              <input name="text" placeholder="Tes dari Rumah Sabilillah." className={inputCls} />
            </label>
          </div>
        </ActionForm>
      </FormCard>

      {sewa ? (
      <CollapsibleSheet
        title="Pengumuman nomor baru"
        sub={
          sent
            ? `Dikirim ${formatSentAt(sent.at)} ke ${recipients.length} orang.`
            : `Ke ${recipients.length} orang: penyewa aktif, yang masih punya tunggakan lama, dan pengurus.`
        }
        aside={
          sent ? (
            <span className="inline-flex items-center gap-1.5 rounded-[4px] bg-ok-soft px-2 py-0.5 font-semibold text-ok-ink ring-1 ring-inset ring-ok/35">
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-3.5" aria-hidden="true">
                <path d="m3.5 8.5 3 3 6-7" />
              </svg>
              Terkirim
            </span>
          ) : null
        }
        defaultOpen={!sent}
      >
        <div className="divide-y divide-line">
          {(["id", "en", "admin"] as const).map((g) => {
            const people = recipients.filter((r) => r.group === g);
            if (!people.length) return null;
            return (
              <div key={g} className="space-y-2 px-4 py-4 sm:px-6">
                <h3 className="font-semibold text-ink">
                  {groupLabel[g]} <span className="tabular font-medium text-ink">({people.length})</span>
                </h3>
                <p className="max-w-[70ch] rounded-md bg-well px-3 py-2.5 text-[0.95rem] text-ink-2">{NEW_NUMBER_TEXT[g]}</p>
                <p className="text-[0.95rem] text-muted">{people.map((r) => `${r.name} (${r.reason})`).join(", ")}</p>
              </div>
            );
          })}
        </div>
        {sent ? (
          <p className="border-t border-line bg-well px-4 py-3 text-[0.95rem] text-ink-2 sm:px-6">
            Pengumuman ini hanya dikirim sekali. Kemajuan per nomor ada di dashboard Kirimi → Broadcast.
          </p>
        ) : (
          <div className="border-t border-line px-4 py-4 sm:px-6">
            <ActionForm
              action={sendNewNumberBroadcastAction}
              submitLabel={`Kirim ke ${recipients.length} orang`}
              pendingLabel="Menjadwalkan…"
              confirmText={`Kirim pengumuman nomor baru ke ${recipients.length} orang lewat ${gwLabel}? Jeda 30–60 detik per pesan, hanya bisa sekali.`}
            />
          </div>
        )}
      </CollapsibleSheet>
      ) : null}

      <CollapsibleSheet
        title="Nomor Meta lama"
        sub={env.waEnabled ? "Masih menerima pesan; balasannya dikirim dari nomor bot." : "Tidak diatur."}
      >
        <p className="px-4 py-4 text-[0.95rem] text-ink-2 sm:px-6">
          Nomor bot sebelumnya lewat Meta Cloud API. Meta tidak bisa mengirim ke nomor Indonesia, karena itu bot pindah ke {gwLabel}. Template di bawah
          hanya dipakai bila nomor lama mengirim di luar 24 jam.
        </p>
        <Suspense fallback={<Skeleton rows={2} />}>
          <MetaTemplateStatus section={section} />
        </Suspense>
      </CollapsibleSheet>

      {showGroups || showReminders ? (
        <Panel className="divide-y divide-line">
          <h2 className="px-4 py-4 display text-[1.45rem] text-ink sm:px-6">Tindakan</h2>
          {showGroups ? (
            <div className="space-y-3 px-4 py-4 sm:px-6">
              <p className="text-[0.95rem] text-ink-2">Daftar grup WhatsApp nomor gateway, untuk mengisi PIKET_GROUP_ID.</p>
              <ActionForm action={listGroupsAction} submitLabel="Lihat grup" pendingLabel="Memuat…" variant="secondary" />
            </div>
          ) : null}
          {showReminders ? (
            <div className="space-y-3 px-4 py-4 sm:px-6">
              <p className="text-[0.95rem] text-ink-2">
                Jalankan pengingat hari ini lewat {gwLabel} (pesan sungguhan ke penyewa). Tetap hanya sekali per penyewa per hari.
              </p>
              <ActionForm
                action={runRemindersViaGatewayAction}
                submitLabel="Jalankan pengingat"
                pendingLabel="Menjalankan…"
                variant="secondary"
                confirmText={`Kirim pengingat sungguhan lewat ${gwLabel}?`}
              />
            </div>
          ) : null}
        </Panel>
      ) : null}

      {sewa && env.demoMode ? (
        <>
          <FormCard title="Simulator pesan masuk" description="Pura-pura ada pesan WhatsApp masuk lewat gateway. Balasan bot masuk ke outbox di bawah, tidak benar-benar dikirim.">
            <ActionForm action={simulateIncomingAction} submitLabel="Kirim ke bot" pendingLabel="Memproses…" layout="footer">
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block text-sm font-medium">Dari nomor</span>
                  <input name="from" required placeholder="6281234567890" defaultValue={env.adminPhones[0] ?? ""} className={inputCls} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-sm font-medium">Pesan (atau angka pilihan)</span>
                  <input name="text" placeholder="status" className={inputCls} />
                </label>
                <label className="block sm:col-span-2">
                  <span className="mb-1 block text-sm font-medium">URL gambar bukti transfer (opsional)</span>
                  <input name="media_url" type="url" placeholder="https://…/bukti.jpg" className={inputCls} />
                </label>
              </div>
            </ActionForm>
          </FormCard>

          <section>
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="display text-[1.45rem] text-ink">Outbox demo</h2>
              <ActionForm action={clearOutboxAction} submitLabel="Kosongkan" pendingLabel="…" variant="secondary" layout="button" />
            </div>
            {outbox.length ? (
              <Panel className="overflow-hidden">
                <ul className="divide-y divide-line">
                  {outbox.slice(0, 30).map((m, i) => (
                    <li key={`${m.at}-${i}`} className="px-4 py-3 sm:px-6">
                      <div className="text-sm text-muted">
                        → <span className="tabular">{m.to}</span> ·{" "}
                        <span className="tabular">{new Date(m.at).toLocaleString("id-ID", { timeZone: "Australia/Sydney" })}</span>
                        {m.mediaUrl ? ` · file ${m.mediaUrl}` : ""}
                      </div>
                      <pre className="mt-1 font-sans text-[0.95rem] whitespace-pre-wrap">{m.text}</pre>
                    </li>
                  ))}
                </ul>
              </Panel>
            ) : (
              <p className="text-muted">Belum ada pesan.</p>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}
