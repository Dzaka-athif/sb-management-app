"use server";

import { refresh } from "next/cache";
import type { ActionState } from "@/components/ActionForm";
import { requireAdmin } from "@/lib/auth";
import { invalidateFromAction } from "@/lib/db/cached";
import { env } from "@/lib/env";
import { gatewayFromEnv, runWithGateway } from "@/lib/gateway";
import { clearOutbox, createDemoGateway } from "@/lib/gateway/demo";
import { processGatewayIncoming } from "@/lib/gateway/inbound";
import { normalizePhone } from "@/lib/phone";
import { runReminderJob } from "@/lib/reminders";

const done = (message: string): ActionState => ({ ok: true, message });
const fail = (message: string): ActionState => ({ ok: false, message });
const errText = (err: unknown) => (err instanceof Error ? err.message : String(err));

/**
 * Pretend a WhatsApp message arrived through the gateway. Always uses the
 * demo gateway, so the bot's replies land in the outbox below and nothing is
 * really sent, even when Fonnte is configured.
 */
export async function simulateIncomingAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  if (!env.demoMode) return fail("Simulator hanya untuk data demo. Dengan Google Sheet asli, pesan simulasi bisa mengubah data penyewa.");
  const from = normalizePhone(String(form.get("from") ?? ""));
  const text = String(form.get("text") ?? "").trim();
  const mediaUrl = String(form.get("media_url") ?? "").trim();
  if (!from) return fail("Isi nomor pengirim.");
  if (!text && !mediaUrl) return fail("Isi pesan atau URL gambar.");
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
    return done(`Diproses (${result}). Balasan bot ada di outbox demo.`);
  } catch (err) {
    return fail(errText(err));
  }
}

/** Send one real message through the configured gateway (demo → outbox only). */
export async function testSendAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const raw = String(form.get("to") ?? "").trim();
  const to = raw.endsWith("@g.us") ? raw : normalizePhone(raw);
  const text = String(form.get("text") ?? "").trim() || "Tes dari Rumah Sabilillah v2.";
  if (!to) return fail("Isi nomor tujuan atau id grup.");
  const gw = gatewayFromEnv();
  const r = await gw.sendText(to, text);
  refresh();
  return r.ok ? done(`Terkirim lewat ${gw.name}${r.id ? ` (id ${r.id})` : ""}.`) : fail(`Gagal: ${r.error ?? "?"}`);
}

/** List the WhatsApp groups the gateway number is in, to find PIKET_GROUP_ID. */
export async function listGroupsAction(): Promise<ActionState> {
  await requireAdmin();
  try {
    const groups = await gatewayFromEnv().listGroups();
    if (!groups.length) return done("Tidak ada grup. (Fonnte: jalankan sekali 'fetch-group' di dashboard Fonnte dulu.)");
    return done(groups.map((g) => `${g.name}: ${g.id}`).join("\n"));
  } catch (err) {
    return fail(errText(err));
  }
}

/** Run today's reminder job through the gateway (still deduplicated per renter per day). */
export async function runRemindersViaGatewayAction(): Promise<ActionState> {
  await requireAdmin();
  try {
    const gw = gatewayFromEnv();
    // A demo gateway would mark today's reminders as sent without sending them, so the real ones would be skipped.
    if (!gw.live && !env.demoMode) return fail("FONNTE_TOKEN belum diisi. Dengan data asli, pengingat lewat gateway demo akan menandai pengingat hari ini terkirim padahal tidak.");
    const r = await runWithGateway(gw, () => runReminderJob({}));
    invalidateFromAction();
    refresh();
    return done(
      [`Lewat: ${gw.name}`, `Tanggal: ${r.date}`, `Terkirim: ${r.sent.length}`, `Gagal: ${r.failed.length}`, `Dilewati: ${r.skipped.length}`].join("\n"),
    );
  } catch (err) {
    return fail(errText(err));
  }
}

export async function clearOutboxAction(): Promise<ActionState> {
  await requireAdmin();
  await clearOutbox();
  refresh();
  return done("Outbox dikosongkan.");
}
