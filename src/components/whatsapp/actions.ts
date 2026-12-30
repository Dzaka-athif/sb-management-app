"use server";

import { refresh } from "next/cache";
import { after } from "next/server";
import type { ActionState } from "@/components/ActionForm";
import { requireAdmin } from "@/lib/auth";
import { invalidateFromAction } from "@/lib/db/cached";
import { env } from "@/lib/env";
import { activeProvider, configuredProviders, currentGateway, liveGateway, providerGateway, runWithGateway, saveProviderChoice } from "@/lib/gateway";
import { getLang } from "@/lib/i18n/server";
import { translator } from "@/lib/i18n/shared";
import { isProviderName, PROVIDER_LABEL } from "@/lib/gateway/provider";
import { NEW_NUMBER_SENT_KEY, NEW_NUMBER_TEXT, newNumberRecipients } from "@/lib/broadcast";
import { addWaLog, getBotSession, readSnapshot, setBotSession } from "@/lib/db/store";
import { clearOutbox, createDemoGateway } from "@/lib/gateway/demo";
import { processGatewayIncoming } from "@/lib/gateway/inbound";
import { LINK_ANNOUNCEMENT_KEY, type LinkAnnouncementState } from "@/lib/link-announcement";
import { normalizePhone } from "@/lib/phone";
import { runReminderJob } from "@/lib/reminders";
import { readLinkAnnouncement } from "./link-announcement-data";

const done = (message: string): ActionState => ({ ok: true, message });
const fail = (message: string): ActionState => ({ ok: false, message });
const errText = (err: unknown) => (err instanceof Error ? err.message : String(err));

/**
 * Pretend a WhatsApp message arrived through the gateway. Always uses the
 * demo gateway, so the bot's replies land in the outbox below and nothing is
 * really sent, even when a live gateway is configured.
 */
export async function simulateIncomingAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const t = translator(await getLang());
  if (!env.demoMode) return fail(t("Simulator hanya untuk data demo. Dengan Google Sheet asli, pesan simulasi bisa mengubah data penyewa.", "The simulator is only for demo data. With the real Google Sheet, a simulated message could change renters' data."));
  const from = normalizePhone(String(form.get("from") ?? ""));
  const text = String(form.get("text") ?? "").trim();
  const mediaUrl = String(form.get("media_url") ?? "").trim();
  if (!from) return fail(t("Isi nomor pengirim.", "Fill in the sender's number."));
  if (!text && !mediaUrl) return fail(t("Isi pesan atau URL gambar.", "Fill in a message or an image URL."));
  try {
    const result = await processGatewayIncoming(createDemoGateway(), {
      id: `sim-${Date.now()}`,
      from,
      text: text || undefined,
      mediaUrl: mediaUrl || undefined,
      extension: mediaUrl ? (mediaUrl.split("?")[0].split(".").pop() ?? "jpg") : undefined,
      timestamp: String(Math.floor(Date.now() / 1000)),
    });
    invalidateFromAction();
    refresh();
    return done(t(`Diproses (${result}). Balasan bot ada di outbox demo.`, `Done (${result}). The bot's replies are in the demo outbox.`));
  } catch (err) {
    return fail(errText(err));
  }
}

/**
 * Switch the bot between Kirimi and Fonnte (e.g. when one of them is down).
 * Every send, cron and webhook follows within about 20 seconds; only the
 * active provider answers incoming messages.
 */
export async function setProviderAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const t = translator(await getLang());
  const provider = form.get("provider");
  if (!isProviderName(provider)) return fail(t("Penyedia tidak dikenal.", "Unknown provider."));
  const label = PROVIDER_LABEL[provider];
  if (!configuredProviders().includes(provider)) {
    return fail(t(`${label} belum diatur di Vercel (${provider === "kirimi" ? "KIRIMI_USER_CODE, KIRIMI_SECRET, KIRIMI_DEVICE_ID" : "FONNTE_TOKEN"}).`, `${label} isn't set up in Vercel (${provider === "kirimi" ? "KIRIMI_USER_CODE, KIRIMI_SECRET, KIRIMI_DEVICE_ID" : "FONNTE_TOKEN"}).`));
  }
  if ((await activeProvider()) === provider) return done(t(`Bot sudah lewat ${label}.`, `The bot already runs through ${label}.`));
  try {
    await saveProviderChoice(provider);
  } catch (err) {
    return fail(t(`Gagal menyimpan pilihan: ${errText(err)}`, `Couldn't save the choice: ${errText(err)}`));
  }
  // i18n-ok: a row in the log.
  await addWaLog({ wa_message_id: "", arah: "keluar", no_wa: "", jenis: "gateway:penyedia", isi: `Pindah ke ${label}`, status: "ok", catatan: "dari halaman WhatsApp" }).catch(() => {});
  const status = await providerGateway(provider)!.status().catch(() => null);
  invalidateFromAction();
  refresh();
  // The switch is saved either way; a disconnected number is worth saying straight away.
  const warning = status && !status.connected ? t(`\nPerhatian: ${label} belum siap (${status.detail}).`, `\nNote: ${label} isn't ready yet (${status.detailEn ?? status.detail}).`) : "";
  return done(t(`Bot sekarang lewat ${label}. Pesan keluar dan masuk pindah dalam 1 menit.${warning}`, `The bot now runs through ${label}. Outgoing and incoming messages follow within 1 minute.${warning}`));
}

/**
 * Send one real message through the configured gateway (demo → outbox only).
 * It is saved in the WhatsApp log like every other private message; LogWA
 * holds private chats only, so a send to a group isn't.
 */
export async function testSendAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const t = translator(await getLang());
  const raw = String(form.get("to") ?? "").trim();
  const to = raw.endsWith("@g.us") ? raw : normalizePhone(raw);
  const text = String(form.get("text") ?? "").trim() || "Tes dari Rumah Sabilillah."; // i18n-ok: a WhatsApp message
  if (!to) return fail(t("Isi nomor tujuan atau id grup.", "Fill in a number or a group id."));
  const gw = await currentGateway();
  const r = await gw.sendText(to, text).catch((err) => ({ ok: false, id: undefined, error: errText(err) }));
  let logged = true;
  if (!to.endsWith("@g.us")) {
    await addWaLog({
      wa_message_id: r.id ?? "",
      arah: "keluar",
      no_wa: to,
      jenis: "manual",
      isi: text,
      status: r.ok ? "ok" : "error",
      catatan: r.ok ? `via ${gw.name}` : (r.error ?? "gagal"),
    }).catch((err) => {
      logged = false;
      console.error("failed to log test send", err);
    });
  }
  refresh();
  // The message has gone out either way: say so, or it gets sent twice.
  const note = logged ? "" : t(" Catatan: pesan ini gagal dicatat di Log.", " Note: this message couldn't be saved in the Log.");
  return r.ok ? done(t(`Terkirim lewat ${gw.name}${r.id ? ` (id ${r.id})` : ""}.${note}`, `Sent through ${gw.name}${r.id ? ` (id ${r.id})` : ""}.${note}`)) : fail(t(`Gagal: ${r.error ?? "?"}${note}`, `Failed: ${r.error ?? "?"}${note}`));
}

/** List the WhatsApp groups the gateway number is in, to find PIKET_GROUP_ID. */
export async function listGroupsAction(): Promise<ActionState> {
  await requireAdmin();
  const t = translator(await getLang());
  try {
    const groups = await (await currentGateway()).listGroups();
    if (!groups.length) return done(t("Tidak ada grup lewat API. (Kirimi: lihat id grup di tab Grup perangkat di dashboard Kirimi.)", "No groups through the API. (Kirimi: see the group id on the device's Grup tab in the Kirimi dashboard.)"));
    return done(groups.map((g) => `${g.name}: ${g.id}`).join("\n"));
  } catch (err) {
    return fail(errText(err));
  }
}

/** Run today's reminder job through the gateway (still deduplicated per renter per day). */
export async function runRemindersViaGatewayAction(): Promise<ActionState> {
  await requireAdmin();
  const t = translator(await getLang());
  try {
    const gw = await currentGateway();
    // A demo gateway would mark today's reminders as sent without sending them, so the real ones would be skipped.
    if (!gw.live && !env.demoMode) return fail(t("Gateway belum diatur (KIRIMI_* / FONNTE_TOKEN). Dengan data asli, pengingat lewat gateway demo akan menandai pengingat hari ini terkirim padahal tidak.", "The gateway isn't set up (KIRIMI_* / FONNTE_TOKEN). With real data, reminders through the demo gateway would mark today's reminders as sent when they weren't."));
    const r = await runWithGateway(gw, () => runReminderJob({}));
    invalidateFromAction();
    refresh();
    return done(
      [
        `${t("Lewat", "Through")}: ${gw.name}`,
        `${t("Tanggal", "Date")}: ${r.date}`,
        `${t("Terkirim", "Sent")}: ${r.sent.length}`,
        `${t("Gagal", "Failed")}: ${r.failed.length}`,
        `${t("Dilewati", "Skipped")}: ${r.skipped.length}`,
      ].join("\n"),
    );
  } catch (err) {
    return fail(errText(err));
  }
}

export async function clearOutboxAction(): Promise<ActionState> {
  await requireAdmin();
  const t = translator(await getLang());
  await clearOutbox();
  refresh();
  return done(t("Outbox dikosongkan.", "Outbox cleared."));
}

/**
 * Tell active renters, renters with old debt and admins about the new bot
 * number, in their language. Kirimi paces the messages (30–60 s apart), so
 * this returns as soon as the broadcasts are queued. Runs once.
 */
export async function sendNewNumberBroadcastAction(): Promise<ActionState> {
  await requireAdmin();
  const t = translator(await getLang());
  const gw = await liveGateway();
  if (!gw?.broadcast) return fail(t("Butuh gateway Kirimi atau Fonnte (di Vercel) untuk broadcast.", "A broadcast needs the Kirimi or Fonnte gateway (in Vercel)."));
  const already = await getBotSession<{ at: string }>(NEW_NUMBER_SENT_KEY).catch(() => null);
  if (already) return fail(t(`Sudah dikirim (${already.at}). Tidak dikirim ulang.`, `Already sent (${already.at}). Not sent again.`));

  const snap = await readSnapshot();
  const list = newNumberRecipients(snap.renters, snap.payments, env.adminContacts, env.paymentNotifyContacts);
  const lines: string[] = [];
  let failed = 0;
  for (const group of ["admin", "id", "en"] as const) {
    const people = list.filter((r) => r.group === group);
    if (!people.length) continue;
    // i18n-ok: the broadcast's name at the provider.
    const r = await gw.broadcast(people.map((p) => p.phone), NEW_NUMBER_TEXT[group], `nomor-baru-${group}`);
    if (!r.ok) failed++;
    lines.push(t(`${group === "admin" ? "Admin" : group === "id" ? "Bahasa Indonesia" : "English"}: ${people.length} orang, ${r.ok ? "dijadwalkan" : `gagal (${r.error})`}`, `${group === "admin" ? "Admin" : group === "id" ? "Indonesian" : "English"}: ${people.length} people, ${r.ok ? "scheduled" : `failed (${r.error})`}`));
    for (const p of people) {
      await addWaLog({
        wa_message_id: r.id ? `${r.id}:${p.phone}` : "",
        arah: "keluar",
        no_wa: p.phone,
        jenis: "broadcast:nomor_baru",
        isi: NEW_NUMBER_TEXT[group],
        status: r.ok ? "ok" : "error",
        catatan: r.ok ? `via ${gw.name} broadcast` : (r.error ?? "gagal"),
      }).catch(() => {});
    }
  }
  if (failed === 0) await setBotSession(NEW_NUMBER_SENT_KEY, { at: new Date().toISOString() }, 60 * 24 * 60).catch(() => {});
  refresh();
  const minutes = Math.ceil((list.length * 45) / 60);
  return (failed ? fail : done)([...lines, failed ? "" : t(`${PROVIDER_LABEL[gw.name === "fonnte" ? "fonnte" : "kirimi"]} mengirim satu per satu (jeda 30–60 detik), selesai sekitar ${minutes} menit lagi.`, `${PROVIDER_LABEL[gw.name === "fonnte" ? "fonnte" : "kirimi"]} sends them one by one (30–60 seconds apart), done in about ${minutes} minutes.`)].filter(Boolean).join("\n"));
}

const SIXTY_DAYS = 60 * 24 * 60;

/**
 * Send every renter their private link and tell the payment-notification
 * contacts (link-announcement.ts). One message at a time with a pause, like a
 * person would, after the response: the page shows how far it is. Who has had
 * it is saved after every message, so pressing again only sends to the rest.
 */
export async function sendLinkAnnouncementAction(): Promise<ActionState> {
  await requireAdmin();
  const t = translator(await getLang());
  // Demo data has made-up numbers, so it never leaves the demo outbox, even with a real token configured.
  const gw = env.demoMode ? createDemoGateway() : await liveGateway();
  if (!gw) return fail(t("Butuh gateway Kirimi atau Fonnte (di Vercel).", "This needs the Kirimi or Fonnte gateway (in Vercel)."));
  let current: Awaited<ReturnType<typeof readLinkAnnouncement>>;
  try {
    current = await readLinkAnnouncement();
  } catch (err) {
    return fail(t(`Gagal membaca data: ${errText(err)}`, `Couldn't read the data: ${errText(err)}`));
  }
  const { waiting, busy, problem } = current;
  if (problem) return fail(t(...problem));
  if (busy) return fail(t("Masih ada pengiriman yang berjalan. Muat ulang halaman sebentar lagi.", "Messages are still being sent. Reload the page in a moment."));
  if (!waiting.length) return done(t("Semua sudah terkirim.", "All sent already."));
  const status = await gw.status().catch(() => null);
  if (gw.live && !status?.connected) return fail(t(`WhatsApp belum terhubung (${status?.detail ?? "tidak ada jawaban"}). Belum ada yang dikirim.`, `WhatsApp isn't connected (${status?.detailEn ?? status?.detail ?? "no answer"}). Nothing was sent.`));

  const started = Date.now();
  // Stop with time to spare before the function's 300 s; the rest goes with the next press.
  const deadline = started + 250_000;
  const state: LinkAnnouncementState = { sent: { ...current.state.sent }, failed: {}, busyUntil: new Date(started + 300_000).toISOString() };
  try {
    await setBotSession(LINK_ANNOUNCEMENT_KEY, state, SIXTY_DAYS);
  } catch (err) {
    return fail(t(`Gagal menyimpan, belum ada yang dikirim: ${errText(err)}`, `Couldn't save, so nothing was sent: ${errText(err)}`));
  }

  after(async () => {
    const save = () => setBotSession(LINK_ANNOUNCEMENT_KEY, state, SIXTY_DAYS);
    try {
      for (const [i, p] of waiting.entries()) {
        if (i) await new Promise((r) => setTimeout(r, gw.live ? 8_000 + Math.random() * 7_000 : 100));
        if (Date.now() > deadline) break;
        const r = await gw.sendText(p.phone, p.text).catch((err) => ({ ok: false, id: undefined, error: errText(err) }));
        if (r.ok) state.sent[p.key] = new Date().toISOString();
        else state.failed[p.key] = r.error ?? "gagal";
        // Not knowing who had it would send it twice: if this can't be saved, stop.
        await save();
        await addWaLog({
          wa_message_id: r.id ?? "",
          arah: "keluar",
          no_wa: p.phone,
          jenis: "broadcast:link_pribadi",
          isi: p.text,
          status: r.ok ? "ok" : "error",
          catatan: r.ok ? `via ${gw.name}` : (r.error ?? "gagal"),
        }).catch(() => {});
      }
    } catch (err) {
      console.error("link announcement stopped", err);
    } finally {
      delete state.busyUntil;
      await save().catch((err) => console.error("link announcement state not saved", err));
    }
  });
  refresh();
  return done(t(`Mulai mengirim ke ${waiting.length} orang, satu per satu. Selesai sekitar ${Math.ceil((waiting.length * 14) / 60)} menit lagi. Muat ulang halaman untuk melihat kemajuannya.`, `Started sending to ${waiting.length} people, one by one. Done in about ${Math.ceil((waiting.length * 14) / 60)} minutes. Reload the page to see how far it is.`));
}
