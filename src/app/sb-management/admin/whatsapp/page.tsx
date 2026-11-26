import { connection } from "next/server";
import { Suspense } from "react";
import { ActionForm } from "@/components/ActionForm";
import { inputCls } from "@/components/styles";
import { FormCard, PageTitle, Panel, Skeleton } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { env } from "@/lib/env";
import { gatewayFromEnv } from "@/lib/gateway";
import { readOutbox } from "@/lib/gateway/demo";
import { NEW_NUMBER_TEXT, newNumberRecipients } from "@/lib/broadcast";
import { readSnapshot } from "@/lib/db/store";
import { Templates } from "./templates";
import { clearOutboxAction, listGroupsAction, runRemindersViaGatewayAction, sendNewNumberBroadcastAction, simulateIncomingAction, testSendAction } from "./actions";

export const metadata = { title: "WhatsApp" };

export default function GatewayConsolePage() {
  return (
    <>
      <PageTitle sub="Nomor bot, status gateway, tes kirim dan pengumuman.">WhatsApp</PageTitle>
      <Suspense fallback={<Skeleton rows={6} />}>
        <Console />
      </Suspense>
    </>
  );
}

function Row({ label, value, ok }: { label: string; value: string; ok?: boolean }) {
  return (
    <li className="flex flex-col gap-0.5 px-4 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-6 sm:px-6">
      <span className="shrink-0 font-semibold">{label}</span>
      <span className={`min-w-0 text-[0.95rem] break-words [overflow-wrap:anywhere] sm:text-right ${ok === false ? "text-late-ink" : "text-muted"}`}>{value}</span>
    </li>
  );
}

async function Console() {
  await connection();
  await requireAdmin();
  const gw = gatewayFromEnv();
  const [status, outbox, snap] = await Promise.all([gw.status(), readOutbox(), readSnapshot()]);
  const recipients = newNumberRecipients(snap.renters, snap.payments, env.adminContacts, env.paymentNotifyContacts);
  const groupLabel = { admin: "Admin", id: "Indonesia", en: "English" } as const;
  const gwLabel = gw.name === "kirimi" ? "Kirimi" : gw.name === "fonnte" ? "Fonnte" : "Demo";
  const webhook = `${env.publicBaseUrl}/api/gateway/${gw.name === "fonnte" ? "fonnte" : "kirimi"}${env.gatewayWebhookSecret ? "?secret=…" : ""}`;
  const prefixes = env.gatewayRoutePrefixes;
  const routing = !gw.live
    ? "Semua lewat Meta (belum ada gateway)"
    : prefixes.includes("*")
      ? `Semua nomor lewat ${gwLabel}`
      : prefixes.length
        ? `Nomor +${prefixes.join(", +")} lewat ${gwLabel}, lainnya lewat Meta`
        : `Semua lewat Meta; ${gwLabel} hanya membalas yang menulis ke nomornya`;

  return (
    <div className="space-y-8">
      <Panel className="overflow-hidden">
        <ul className="divide-y divide-line">
          <Row label="Gateway" value={gw.live ? `${gwLabel} (aktif)` : "Demo (KIRIMI_* atau FONNTE_TOKEN belum diisi)"} />
          <Row label="Status" value={status.detail} ok={status.connected} />
          <Row label={`Webhook untuk ${gw.live ? gwLabel : "gateway"}`} value={gw.live && !env.gatewayWebhookSecret ? `${webhook} (isi GATEWAY_WEBHOOK_SECRET dulu)` : webhook} ok={!gw.live || !!env.gatewayWebhookSecret} />
          <Row label="Grup pengumuman piket" value={env.piketGroupId || "Belum diatur (PIKET_GROUP_ID); pengumuman tetap diteruskan manual"} />
          <Row label="Rute pesan keluar" value={routing} />
          <Row label="Meta Cloud API" value={env.waEnabled ? "Aktif" : "Mode demo"} />
        </ul>
      </Panel>

      <Suspense fallback={<Skeleton rows={3} />}>
        <Templates />
      </Suspense>

      <FormCard
        title="Pengumuman nomor baru"
        description={`Ke ${recipients.length} orang: penyewa aktif, yang masih punya tunggakan lama, admin dan penerima notifikasi bayar. Lewat broadcast Kirimi, jeda 30–60 detik per pesan. Hanya bisa dikirim sekali.`}
      >
        <div className="space-y-4">
          {(["id", "en", "admin"] as const).map((g) => (
            <div key={g}>
              <p className="text-sm font-semibold">
                {groupLabel[g]} ({recipients.filter((r) => r.group === g).length})
              </p>
              <p className="mt-1 text-[0.95rem] whitespace-pre-wrap text-ink-2">{NEW_NUMBER_TEXT[g]}</p>
              <p className="mt-1 text-sm text-muted">
                {recipients
                  .filter((r) => r.group === g)
                  .map((r) => `${r.name} (${r.reason})`)
                  .join(", ") || "—"}
              </p>
            </div>
          ))}
          <ActionForm
            action={sendNewNumberBroadcastAction}
            submitLabel={`Kirim ke ${recipients.length} orang`}
            pendingLabel="Menjadwalkan…"
            confirmText={`Kirim pengumuman nomor baru ke ${recipients.length} orang lewat ${gwLabel}?`}
          />
        </div>
      </FormCard>

      <FormCard
        title="Simulator pesan masuk"
        description={
          env.demoMode
            ? "Pura-pura ada pesan WhatsApp masuk lewat gateway. Selalu memakai gateway demo: balasan bot masuk ke outbox, tidak benar-benar dikirim."
            : "Tidak aktif di situs ini: data penyewa asli (Google Sheet) bisa berubah. Coba di komputer sendiri dengan mode demo (pnpm dev)."
        }
      >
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
          <h2 className="text-lg font-semibold">Outbox demo</h2>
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

      <FormCard title="Tes kirim" description={gw.live ? `Mengirim pesan sungguhan lewat ${gwLabel}.` : "Mode demo: pesan hanya masuk outbox."}>
        <ActionForm action={testSendAction} submitLabel="Kirim" pendingLabel="Mengirim…" layout="footer">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-sm font-medium">Ke nomor atau id grup</span>
              <input name="to" required placeholder="6281234567890 atau 1203…@g.us" className={inputCls} />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-medium">Pesan</span>
              <input name="text" placeholder="Tes dari Rumah Sabilillah." className={inputCls} />
            </label>
          </div>
        </ActionForm>
      </FormCard>

      <Panel className="space-y-4 p-4 sm:p-6">
        <h2 className="text-lg font-bold text-sampul">Tindakan</h2>
        <div className="space-y-3">
          <p className="text-[0.95rem] text-muted">Daftar grup WhatsApp nomor gateway, untuk mengisi PIKET_GROUP_ID.</p>
          <ActionForm action={listGroupsAction} submitLabel="Lihat grup" pendingLabel="Memuat…" variant="secondary" />
        </div>
        <div className="space-y-3 border-t border-line pt-4">
          <p className="text-[0.95rem] text-muted">
            Jalankan pengingat hari ini lewat gateway{gw.live ? " (pesan sungguhan ke penyewa)" : " (demo: ke outbox)"}. Pengingat tetap hanya sekali per penyewa per hari, termasuk yang sudah dikirim versi utama.
          </p>
          <ActionForm
            action={runRemindersViaGatewayAction}
            submitLabel="Jalankan pengingat"
            pendingLabel="Menjalankan…"
            variant="secondary"
            confirmText={gw.live ? `Kirim pengingat sungguhan lewat ${gwLabel}?` : undefined}
          />
        </div>
      </Panel>
    </div>
  );
}
