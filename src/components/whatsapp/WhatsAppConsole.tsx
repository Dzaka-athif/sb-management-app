import Link from "next/link";
import { connection } from "next/server";
import type { ReactNode } from "react";
import { Suspense } from "react";
import { ActionForm } from "@/components/ActionForm";
import { T } from "@/components/Lang";
import { inputCls } from "@/components/styles";
import { CollapsibleSheet, FormCard, Panel, Skeleton } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { BOT_NUMBER_DISPLAY, NEW_NUMBER_SENT_KEY, NEW_NUMBER_TEXT, newNumberRecipients } from "@/lib/broadcast";
import { getBotSession, readSnapshot } from "@/lib/db/store";
import { env } from "@/lib/env";
import { activeProvider, providerGateway, readProviderChoice, type ProviderName } from "@/lib/gateway";
import { createDemoGateway } from "@/lib/gateway/demo";
import { PROVIDER_LABEL, PROVIDERS } from "@/lib/gateway/provider";
import type { GatewayStatus } from "@/lib/gateway/types";
import { readOutbox } from "@/lib/gateway/demo";
import type { Lang } from "@/lib/format";
import { getLang } from "@/lib/i18n/server";
import { type Pair, translator } from "@/lib/i18n/shared";
import type { CatalogSection } from "@/lib/whatsapp/catalog";
import { LinkAnnouncement } from "./LinkAnnouncement";
import { MessageList } from "./MessageList";
import { MetaTemplateStatus } from "./MetaTemplates";
import { clearOutboxAction, listGroupsAction, runRemindersViaGatewayAction, sendNewNumberBroadcastAction, setProviderAction, simulateIncomingAction, testSendAction } from "./actions";

/**
 * The WhatsApp page of one section (Rumah Sabilillah or Piket). Both show the
 * same bot (one number, one set of settings), but only their own messages
 * and tools, so each section reads like its own app. The bot runs on Kirimi or
 * Fonnte; "Penyedia" switches between them when one is down.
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
      {connected ? <T id="Terhubung" en="Connected" /> : <T id="Terputus" en="Disconnected" />}
    </span>
  );
}

/** A provider's state in words, with a drawn mark (never colour alone). */
function ProviderStateTag({ status }: { status: GatewayStatus | null }) {
  if (!status) {
    return <span className="inline-flex items-center rounded-[4px] bg-well px-2 py-0.5 text-sm font-semibold text-ink-2 ring-1 ring-inset ring-line"><T id="Belum diatur" en="Not set up" /></span>;
  }
  if (status.connected) return <ConnectionTag connected />;
  return (
    <span className="inline-flex items-center gap-1.5 rounded-[4px] bg-late-soft px-2 py-0.5 text-sm font-semibold text-late-ink ring-1 ring-inset ring-late/35">
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-3.5" aria-hidden="true">
        {status.reachable === false ? <path d="m4.5 4.5 7 7M11.5 4.5l-7 7" /> : <path d="M8 4.5v4M8 11.5h.01" />}
      </svg>
      {status.reachable === false ? <T id="Server mati" en="Server down" /> : <T id="Terputus" en="Disconnected" />}
    </span>
  );
}

/** Status of a provider, or null when it isn't configured. Never hangs the page on a dead provider. */
async function providerStatus(p: ProviderName): Promise<GatewayStatus | null> {
  const gw = providerGateway(p);
  if (!gw) return null;
  const silent: GatewayStatus = {
    connected: false,
    reachable: false,
    detail: `${PROVIDER_LABEL[p]} tidak menjawab dalam 12 detik.`, // i18n-ok: the English is on the next line
    detailEn: `${PROVIDER_LABEL[p]} didn't answer within 12 seconds.`,
  };
  const timeout = new Promise<GatewayStatus>((resolve) => setTimeout(() => resolve(silent), 12_000));
  return Promise.race([gw.status().catch((err): GatewayStatus => ({ connected: false, reachable: false, detail: String(err) })), timeout]);
}

const BOT_DIGITS = BOT_NUMBER_DISPLAY.replace(/\D/g, "");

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
function Row({ label, children, hint }: { label: ReactNode; children: ReactNode; hint?: ReactNode }) {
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

function formatSentAt(iso: string, lang: Lang) {
  return new Date(iso).toLocaleString(lang === "en" ? "en-AU" : "id-ID", { timeZone: "Australia/Sydney", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

export async function WhatsAppConsole({ section }: { section: CatalogSection }) {
  await connection();
  await requireAdmin();
  const lang = await getLang();
  const t = translator(lang);
  const detailOf = (s: GatewayStatus) => t(s.detail, s.detailEn ?? s.detail);
  const sewa = section === "sewa";
  const [active, choice, kirimiStatus, fonnteStatus] = await Promise.all([activeProvider(), readProviderChoice(), providerStatus("kirimi"), providerStatus("fonnte")]);
  const statuses: Record<ProviderName, GatewayStatus | null> = { kirimi: kirimiStatus, fonnte: fonnteStatus };
  const gw = (active && providerGateway(active)) || createDemoGateway();
  const status: GatewayStatus = (active && statuses[active]) || { connected: false, detail: "Mode demo", detailEn: "Demo mode" };
  const [outbox, snap, sent] = await Promise.all([
    sewa && env.demoMode ? readOutbox() : Promise.resolve([]),
    sewa ? readSnapshot() : Promise.resolve(null),
    sewa ? getBotSession<{ at: string }>(NEW_NUMBER_SENT_KEY).catch(() => null) : Promise.resolve(null),
  ]);
  const recipients = snap ? newNumberRecipients(snap.renters, snap.payments, env.adminContacts, env.paymentNotifyContacts) : [];
  const groupLabel: Record<"id" | "en" | "admin", Pair> = {
    id: ["Penyewa, bahasa Indonesia", "Renters, Indonesian"],
    en: ["Penyewa, English", "Renters, English"],
    admin: ["Pengurus", "Committee"],
  };
  const gwLabel = active ? PROVIDER_LABEL[active] : "Demo";
  const webhookOf = (p: ProviderName) => `${env.publicBaseUrl}/api/gateway/${p}${env.gatewayWebhookSecret ? "?secret=…" : ""}`;
  const configured = PROVIDERS.filter((p) => statuses[p]);
  const other = PROVIDERS.find((p) => p !== active && statuses[p]);
  // The number on the hero: the bot's own number when the provider is linked to it, else whatever it reports.
  const numberShown = !gw.live
    ? t("Belum ada nomor", "No number yet")
    : status.number && status.number !== BOT_DIGITS
      ? `+${status.number}`
      : gw.name === "kirimi" || status.number === BOT_DIGITS
        ? BOT_NUMBER_DISPLAY
        : gwLabel;
  const down = gw.live && status.reachable === false;
  const prefixes = env.gatewayRoutePrefixes;
  const allThroughGateway = gw.live && prefixes.includes("*");
  const routing = !gw.live
    ? t("Semua lewat Meta (belum ada gateway)", "All through Meta (no gateway yet)")
    : allThroughGateway
      ? t(`Semua nomor lewat ${gwLabel}`, `All numbers through ${gwLabel}`)
      : prefixes.length
        ? t(`Nomor +${prefixes.join(", +")} lewat ${gwLabel}, lainnya lewat Meta`, `Numbers starting with +${prefixes.join(", +")} through ${gwLabel}, the rest through Meta`)
        : t(`Semua lewat Meta; ${gwLabel} hanya membalas yang menulis ke nomornya`, `All through Meta; ${gwLabel} only answers those who write to its number`);
  // Fonnte can list groups through its API (for PIKET_GROUP_ID); Kirimi shows them only in its dashboard.
  const showGroups = !sewa && gw.name === "fonnte";
  // With everything on the gateway, Pengaturan's "Kirim pengingat sekarang" already sends through it.
  const showReminders = sewa && gw.live && !allThroughGateway;

  return (
    <div className="space-y-8">
      <Panel className="overflow-hidden">
        <div className="flex flex-col gap-4 px-4 py-5 sm:flex-row sm:items-end sm:justify-between sm:px-6 sm:py-6">
          <div className="min-w-0">
            <p className="text-[0.95rem] font-semibold text-ink-2">{gw.live ? t(`Lewat ${gwLabel}`, `Through ${gwLabel}`) : t("Mode demo", "Demo mode")}</p>
            <p className={`numeral mt-1.5 text-[2.3rem] text-ink sm:text-[2.8rem] ${numberShown.startsWith("+") ? "[word-spacing:-0.15em]" : ""}`}>{numberShown}</p>
            <p className="mt-2 text-[0.95rem] text-muted">
              {gw.live
                ? status.connected
                  ? t("Siap mengirim dan menerima pesan.", "Ready to send and receive messages.")
                  : detailOf(status)
                : t("Pesan hanya dicatat, tidak dikirim.", "Messages are only kept here, not sent.")}
            </p>
          </div>
          {gw.live ? (
            <div className="shrink-0">
              <ProviderStateTag status={status} />
            </div>
          ) : null}
        </div>
        {gw.live && !status.connected ? (
          <p className="border-t border-line bg-late-soft px-4 py-3 text-[0.95rem] text-late-ink sm:px-6">
            {down
              ? t(`Server ${gwLabel} sedang mati: pesan tidak terkirim.`, `The ${gwLabel} server is down: messages aren't being sent.`)
              : t(
                  `Scan ulang QR di dashboard ${gwLabel}. Pesan yang dikirim selama terputus tidak sampai.`,
                  `Scan the QR code again in the ${gwLabel} dashboard. Messages sent while disconnected don't arrive.`,
                )}{" "}
            {other ? (
              <a href="#penyedia" className="font-semibold underline underline-offset-4">
                {t("Pindah ke", "Switch to")} {PROVIDER_LABEL[other]}
              </a>
            ) : down ? (
              t("Belum ada penyedia cadangan (FONNTE_TOKEN).", "There is no backup provider yet (FONNTE_TOKEN).")
            ) : null}
          </p>
        ) : null}
        <dl className="divide-y divide-line border-t border-line">
          <Row label={t("Pesan keluar", "Outgoing messages")}>{routing}</Row>
          <Row
            label="Webhook"
            hint={
              gw.live && !env.gatewayWebhookSecret
                ? t("Isi GATEWAY_WEBHOOK_SECRET di Vercel dulu.", "Fill in GATEWAY_WEBHOOK_SECRET in Vercel first.")
                : configured.length > 1
                  ? t(
                      "Pasang masing-masing di dashboard penyedianya. Hanya penyedia yang dipakai yang membalas pesan masuk.",
                      "Set each one in its provider's dashboard. Only the provider in use answers incoming messages.",
                    )
                  : t(`Terpasang di ${gwLabel} untuk pesan masuk dan status kirim.`, `Set in ${gwLabel} for incoming messages and delivery status.`)
            }
          >
            {(configured.length ? configured : (["kirimi"] as ProviderName[])).map((p) => (
              <span key={p} className="tabular block text-[0.95rem] text-ink">
                {webhookOf(p)}
              </span>
            ))}
          </Row>
          {!sewa ? (
            <Row
              label={t("Grup piket", "Duty group")}
              hint={
                env.piketGroupId
                  ? t(
                      "Pengumuman yang disetujui langsung dikirim ke grup ini, kecuali yang diberi grup sendiri lewat asisten.",
                      "Approved announcements go straight to this group, except those given their own group through the assistant.",
                    )
                  : t(
                      "Pengumuman diteruskan manual ke grup, kecuali yang diberi grup sendiri lewat asisten.",
                      "Announcements are forwarded to the group by hand, except those given their own group through the assistant.",
                    )
              }
            >
              {env.piketGroupId ? <span className="tabular text-ink">{env.piketGroupId}</span> : t("Belum diatur (PIKET_GROUP_ID)", "Not set (PIKET_GROUP_ID)")}
            </Row>
          ) : null}
        </dl>
        <p className="border-t border-line bg-well px-4 py-3 text-[0.95rem] text-ink-2 sm:px-6">
          {sewa
            ? t("Nomor dan pengaturan ini dipakai bersama bagian Pengingat.", "This number and these settings are shared with Reminders.")
            : t("Nomor dan pengaturan ini dipakai bersama Rumah Sabilillah.", "This number and these settings are shared with Rumah Sabilillah.")}{" "}
          {sewa ? <TextLink href="/sb-management/admin/log">{t("Log pesan", "Message log")}</TextLink> : null}
        </p>
      </Panel>

      <Panel className="overflow-hidden">
        <div id="penyedia" className="scroll-mt-24 px-4 py-4 sm:px-6">
          <h2 className="display text-[1.45rem] text-ink">{t("Penyedia", "Provider")}</h2>
          <p className="mt-0.5 text-[0.95rem] text-muted">
            {t(
              "Bot jalan lewat satu penyedia. Kalau yang dipakai mati, pindahkan ke yang lain; pesan keluar dan masuk ikut pindah dalam 1 menit.",
              "The bot runs through one provider. If that one goes down, switch to the other; outgoing and incoming messages follow within 1 minute.",
            )}
          </p>
        </div>
        <ul className="divide-y divide-line border-t border-line">
          {PROVIDERS.map((p) => {
            const st = statuses[p];
            const label = PROVIDER_LABEL[p];
            const inUse = p === active;
            return (
              <li key={p} className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6 sm:px-6">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-ink">{label}</span>
                    <ProviderStateTag status={st} />
                    {inUse ? <span className="rounded-[4px] bg-ink px-2 py-0.5 text-sm font-semibold text-on-ink">{t("Dipakai", "In use")}</span> : null}
                  </div>
                  <p className="mt-1 break-words text-[0.95rem] text-muted [overflow-wrap:anywhere]">
                    {st
                      ? detailOf(st)
                      : p === "kirimi"
                        ? t("Isi KIRIMI_USER_CODE, KIRIMI_SECRET dan KIRIMI_DEVICE_ID di Vercel.", "Fill in KIRIMI_USER_CODE, KIRIMI_SECRET and KIRIMI_DEVICE_ID in Vercel.")
                        : t("Isi FONNTE_TOKEN di Vercel (fonnte.com → Device → token).", "Fill in FONNTE_TOKEN in Vercel (fonnte.com → Device → token).")}
                  </p>
                  {inUse && choice?.provider === p ? <p className="mt-0.5 text-sm text-muted">
                      {t("Dipilih", "Chosen")} {formatSentAt(choice.at, lang)}.
                    </p> : null}
                </div>
                {st && !inUse ? (
                  <div className="shrink-0">
                    <ActionForm
                      action={setProviderAction}
                      submitLabel={t(`Pakai ${label}`, `Use ${label}`)}
                      pendingLabel={t("Memindahkan…", "Switching…")}
                      variant={active && statuses[active]?.connected ? "secondary" : "primary"}
                      layout="button"
                      confirmText={t(
                        `Pindahkan bot ke ${label}? Pengingat, kuitansi, pengumuman dan balasan bot dikirim lewat ${label} sampai dipindah lagi.${st.connected ? "" : ` ${label} sendiri belum terhubung.`}`,
                        `Switch the bot to ${label}? Reminders, receipts, announcements and replies go through ${label} until you switch again.${st.connected ? "" : ` ${label} itself isn't connected yet.`}`,
                      )}
                    >
                      <input type="hidden" name="provider" value={p} />
                    </ActionForm>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      </Panel>

      <section aria-labelledby="pesan-otomatis">
        <div className="mb-3">
          <h2 id="pesan-otomatis" className="display text-[1.45rem] text-ink">
            {t("Pesan otomatis", "Automatic messages")}
          </h2>
          <p className="mt-0.5 text-[0.95rem] text-muted">
            {sewa
              ? t("Yang dikirim bot ke penyewa dan pengurus.", "What the bot sends to renters and the committee.")
              : t("Yang dikirim bot ke petugas piket, khotib, muadzin dan pengurus.", "What the bot sends to people on duty, khotibs, muadzins and the committee.")}{" "}
            {t("Buka satu pesan untuk melihat contohnya; bagian bergaris diisi otomatis.", "Open a message to see an example; the underlined parts are filled in automatically.")}
          </p>
        </div>
        <MessageList section={section} />
      </section>

      <FormCard title={t("Tes kirim", "Test message")}
        description={
          gw.live
            ? t(`Kirim satu pesan sungguhan lewat ${gwLabel}, misalnya ke nomor sendiri.`, `Send one real message through ${gwLabel}, for example to your own number.`)
            : t("Mode demo: pesan hanya masuk outbox.", "Demo mode: the message only goes to the outbox.")
        }
      >
        <ActionForm action={testSendAction} submitLabel={t("Kirim", "Send")} pendingLabel={t("Mengirim…", "Sending…")} layout="footer">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-sm font-medium">{t("Ke nomor atau id grup", "To a number or group id")}</span>
              <input name="to" required inputMode="tel" placeholder={t("61412345678 atau 1203…@g.us", "61412345678 or 1203…@g.us")} className={inputCls} />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-medium">{t("Pesan", "Message")}</span>
              <input name="text" lang="id" placeholder="Tes dari Rumah Sabilillah." className={inputCls} />
            </label>
          </div>
        </ActionForm>
      </FormCard>

      {sewa ? (
        <Suspense fallback={<Skeleton rows={2} />}>
          <LinkAnnouncement via={gwLabel} />
        </Suspense>
      ) : null}

      {sewa ? (
      <CollapsibleSheet
        title={t("Pengumuman nomor baru", "New number announcement")}
        sub={
          sent
            ? t(`Dikirim ${formatSentAt(sent.at, "id")} ke ${recipients.length} orang.`, `Sent ${formatSentAt(sent.at, "en")} to ${recipients.length} people.`)
            : t(
                `Ke ${recipients.length} orang: penyewa aktif, yang masih punya tunggakan lama, dan pengurus.`,
                `To ${recipients.length} people: active renters, those who still have old arrears, and the committee.`,
              )
        }
        aside={
          sent ? (
            <span className="inline-flex items-center gap-1.5 rounded-[4px] bg-ok-soft px-2 py-0.5 font-semibold text-ok-ink ring-1 ring-inset ring-ok/35">
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-3.5" aria-hidden="true">
                <path d="m3.5 8.5 3 3 6-7" />
              </svg>
              {t("Terkirim", "Sent")}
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
                  {t(...groupLabel[g])} <span className="tabular font-medium text-ink">({people.length})</span>
                </h3>
                <p lang={g === "en" ? "en" : "id"} className="max-w-[70ch] rounded-md bg-well px-3 py-2.5 text-[0.95rem] text-ink-2">{NEW_NUMBER_TEXT[g]}</p>
                <p className="text-[0.95rem] text-muted">{people.map((r) => `${r.name} (${t(...r.reason)})`).join(", ")}</p>
              </div>
            );
          })}
        </div>
        {sent ? (
          <p className="border-t border-line bg-well px-4 py-3 text-[0.95rem] text-ink-2 sm:px-6">
            {t(
              "Pengumuman ini hanya dikirim sekali. Kemajuan per nomor ada di dashboard Kirimi → Broadcast.",
              "This announcement is sent only once. Progress per number is in the Kirimi dashboard → Broadcast.",
            )}
          </p>
        ) : (
          <div className="border-t border-line px-4 py-4 sm:px-6">
            <ActionForm
              action={sendNewNumberBroadcastAction}
              submitLabel={t(`Kirim ke ${recipients.length} orang`, `Send to ${recipients.length} people`)}
              pendingLabel={t("Menjadwalkan…", "Scheduling…")}
              confirmText={t(
                `Kirim pengumuman nomor baru ke ${recipients.length} orang lewat ${gwLabel}? Jeda 30–60 detik per pesan, hanya bisa sekali.`,
                `Send the new number announcement to ${recipients.length} people through ${gwLabel}? 30–60 seconds between messages, and it can only be done once.`,
              )}
            />
          </div>
        )}
      </CollapsibleSheet>
      ) : null}

      <CollapsibleSheet
        title={t("Nomor Meta lama", "Old Meta number")}
        sub={
          env.waEnabled
            ? t("Masih menerima pesan; balasannya dikirim dari nomor bot.", "Still receives messages; replies come from the bot's number.")
            : t("Tidak diatur.", "Not set up.")
        }
      >
        <p className="px-4 py-4 text-[0.95rem] text-ink-2 sm:px-6">
          {t(
            `Nomor bot sebelumnya lewat Meta Cloud API. Meta tidak bisa mengirim ke nomor Indonesia, karena itu bot pindah ke ${gwLabel}. Template di bawah hanya dipakai bila nomor lama mengirim di luar 24 jam.`,
            `The bot's earlier number, through the Meta Cloud API. Meta can't send to Indonesian numbers, so the bot moved to ${gwLabel}. The templates below are only used when the old number sends outside the 24-hour window.`,
          )}
        </p>
        <Suspense fallback={<Skeleton rows={2} />}>
          <MetaTemplateStatus section={section} />
        </Suspense>
      </CollapsibleSheet>

      {showGroups || showReminders ? (
        <Panel className="divide-y divide-line">
          <h2 className="px-4 py-4 display text-[1.45rem] text-ink sm:px-6">{t("Tindakan", "Actions")}</h2>
          {showGroups ? (
            <div className="space-y-3 px-4 py-4 sm:px-6">
              <p className="text-[0.95rem] text-ink-2">
                {t("Daftar grup WhatsApp nomor gateway, untuk mengisi PIKET_GROUP_ID.", "The WhatsApp groups the gateway number is in, for filling in PIKET_GROUP_ID.")}
              </p>
              <ActionForm action={listGroupsAction} submitLabel={t("Lihat grup", "See groups")} pendingLabel={t("Memuat…", "Loading…")} variant="secondary" />
            </div>
          ) : null}
          {showReminders ? (
            <div className="space-y-3 px-4 py-4 sm:px-6">
              <p className="text-[0.95rem] text-ink-2">
                {t(
                  `Jalankan pengingat hari ini lewat ${gwLabel} (pesan sungguhan ke penyewa). Tetap hanya sekali per penyewa per hari.`,
                  `Run today's reminders through ${gwLabel} (real messages to renters). Still only once per renter per day.`,
                )}
              </p>
              <ActionForm
                action={runRemindersViaGatewayAction}
                submitLabel={t("Jalankan pengingat", "Run reminders")}
                pendingLabel={t("Menjalankan…", "Running…")}
                variant="secondary"
                confirmText={t(`Kirim pengingat sungguhan lewat ${gwLabel}?`, `Send real reminders through ${gwLabel}?`)}
              />
            </div>
          ) : null}
        </Panel>
      ) : null}

      {sewa && env.demoMode ? (
        <>
          <FormCard title={t("Simulator pesan masuk", "Incoming message simulator")}
            description={t(
              "Pura-pura ada pesan WhatsApp masuk lewat gateway. Balasan bot masuk ke outbox di bawah, tidak benar-benar dikirim.",
              "Pretend a WhatsApp message came in through the gateway. The bot's replies go to the outbox below and aren't really sent.",
            )}
          >
            <ActionForm action={simulateIncomingAction} submitLabel={t("Kirim ke bot", "Send to bot")} pendingLabel={t("Memproses…", "Working…")} layout="footer">
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block text-sm font-medium">{t("Dari nomor", "From number")}</span>
                  <input name="from" required placeholder="6281234567890" defaultValue={env.adminPhones[0] ?? ""} className={inputCls} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-sm font-medium">{t("Pesan (atau angka pilihan)", "Message (or a choice number)")}</span>
                  <input name="text" placeholder="status" className={inputCls} />
                </label>
                <label className="block sm:col-span-2">
                  <span className="mb-1 block text-sm font-medium">{t("URL gambar bukti transfer (opsional)", "Transfer proof image URL (optional)")}</span>
                  <input name="media_url" type="url" placeholder="https://…/photo.jpg" className={inputCls} />
                </label>
              </div>
            </ActionForm>
          </FormCard>

          <section>
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="display text-[1.45rem] text-ink">{t("Outbox demo", "Demo outbox")}</h2>
              <ActionForm action={clearOutboxAction} submitLabel={t("Kosongkan", "Clear")} pendingLabel="…" variant="secondary" layout="button" />
            </div>
            {outbox.length ? (
              <Panel className="overflow-hidden">
                <ul className="divide-y divide-line">
                  {outbox.slice(0, 30).map((m, i) => (
                    <li key={`${m.at}-${i}`} className="px-4 py-3 sm:px-6">
                      <div className="text-sm text-muted">
                        → <span className="tabular">{m.to}</span> ·{" "}
                        <span className="tabular">{new Date(m.at).toLocaleString(lang === "en" ? "en-AU" : "id-ID", { timeZone: "Australia/Sydney" })}</span>
                        {m.mediaUrl ? ` · file ${m.mediaUrl}` : ""}
                      </div>
                      <pre lang="id" className="mt-1 font-sans text-[0.95rem] whitespace-pre-wrap">{m.text}</pre>
                    </li>
                  ))}
                </ul>
              </Panel>
            ) : (
              <p className="text-muted">{t("Belum ada pesan.", "No messages yet.")}</p>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}
