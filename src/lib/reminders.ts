import "server-only";
import { computeStatus, type StatusResult } from "./billing/engine";
import { type DateStr, todaySydney } from "./dates";
import { addReminderLog, readReminderLogs, readSnapshot } from "./db/store";
import { env } from "./env";
import { formatRange } from "./format";
import { langOf, reminderTemplateParams, reminderText, templateLink, fillTemplate } from "./messages";
import { adminDigestTemplateParams, isDigestDay, planReminders, type SkippedReminder } from "./reminders-plan";
import type { Renter } from "./types";
import { sendNotice } from "./whatsapp/client";

export { isDigestDay, planReminders, reminderDue } from "./reminders-plan";

/** The approved reminder template, used when the renter's 24-hour window is closed. */
function reminderFallback(renter: Renter, status: StatusResult) {
  const name = env.waTemplates.reminder;
  return name ? { name, lang: langOf(renter), params: reminderTemplateParams(renter, status), urlParam: renter.id } : null;
}

function reminderLink(renter: Renter) {
  return templateLink("pengingat_sewa", langOf(renter), env.publicBaseUrl, renter.id);
}

export interface ReminderJobSummary {
  date: DateStr;
  sent: { id: string; nama: string; jumlah: number; hari: number }[];
  skipped: SkippedReminder[];
  failed: { id: string; nama: string; error: string }[];
  /** Number of admin numbers that received the Monday digest. */
  digestSent: number;
}

/**
 * Daily reminder job (spec §6). Safe to run more than once a day: every
 * successful reminder is logged and not repeated for the same renter + date.
 */
export async function runReminderJob(opts: { today?: DateStr } = {}): Promise<ReminderJobSummary> {
  const today = opts.today ?? todaySydney();
  const [snapshot, logs] = await Promise.all([readSnapshot(), readReminderLogs()]);
  const plan = planReminders(snapshot, logs, today);
  const summary: ReminderJobSummary = { date: today, sent: [], skipped: plan.skipped, failed: [], digestSent: 0 };

  for (const item of plan.toSend) {
    const text = reminderText(item.renter, item.status);
    let ok = false;
    let error = "";
    try {
      const r = await sendNotice(item.renter.no_wa, text, reminderFallback(item.renter, item.status), reminderLink(item.renter));
      ok = r.ok;
      error = r.error ?? "";
    } catch (err) {
      error = err instanceof Error ? err.message : String(err);
    }
    await addReminderLog({
      penyewa_id: item.renter.id,
      tanggal: today,
      jenis: "pengingat",
      jumlah: item.status.overdue,
      periode: item.periode,
      status: ok ? "terkirim" : "gagal",
      catatan: ok ? `hari ke-${item.day}` : error,
    });
    if (ok) summary.sent.push({ id: item.renter.id, nama: item.renter.nama, jumlah: item.status.overdue, hari: item.day });
    else summary.failed.push({ id: item.renter.id, nama: item.renter.nama, error });
  }

  if (isDigestDay(today) && env.adminPhones.length) {
    // Same words as the ringkasan_mingguan template.
    const params = adminDigestTemplateParams(snapshot, today);
    const text = fillTemplate("ringkasan_mingguan", "id", params);
    const digestLink = templateLink("ringkasan_mingguan", "id", env.publicBaseUrl);
    const digestTemplate = env.waTemplates.adminDigest;
    const fallback = digestTemplate ? { name: digestTemplate, lang: "id" as const, params } : null;
    for (const phone of env.adminPhones) {
      const already = logs.some(
        (l) =>
          l.jenis === "ringkasan_admin" &&
          l.penyewa_id === "admin" &&
          l.tanggal === today &&
          l.status === "terkirim" &&
          l.catatan === phone,
      );
      if (already) continue;
      let ok = false;
      let error = "";
      try {
        const r = await sendNotice(phone, text, fallback, digestLink);
        ok = r.ok;
        error = r.error ?? "";
      } catch (err) {
        error = err instanceof Error ? err.message : String(err);
      }
      await addReminderLog({
        penyewa_id: "admin",
        tanggal: today,
        jenis: "ringkasan_admin",
        jumlah: 0,
        periode: "",
        status: ok ? "terkirim" : "gagal",
        // The phone is kept in `catatan` so each admin number is deduplicated separately.
        catatan: ok ? phone : `${phone}: ${error}`,
      });
      if (ok) summary.digestSent += 1;
    }
  }

  return summary;
}

/**
 * Send one renter their reminder right now, outside the daily schedule (admin
 * button on the renter page). Logged like a scheduled reminder, so the daily
 * job won't send a second one the same day.
 */
export async function sendReminderNow(renterId: string): Promise<{ ok: boolean; message: string }> {
  const today = todaySydney();
  const snapshot = await readSnapshot();
  const renter = snapshot.renters.find((r) => r.id === renterId);
  if (!renter) return { ok: false, message: "Penyewa tidak ditemukan" };
  if (!renter.no_wa) return { ok: false, message: "Nomor WhatsApp penyewa kosong" };
  const status = computeStatus(renter, snapshot.payments, today);
  if (status.movedOut) return { ok: false, message: "Penyewa sudah keluar" };
  if (status.overdue <= 0) return { ok: false, message: "Tidak ada tunggakan, jadi tidak ada pengingat yang dikirim" };

  let ok = false;
  let error = "";
  try {
    const r = await sendNotice(renter.no_wa, reminderText(renter, status), reminderFallback(renter, status), reminderLink(renter));
    ok = r.ok;
    error = r.error ?? "";
  } catch (err) {
    error = err instanceof Error ? err.message : String(err);
  }
  await addReminderLog({
    penyewa_id: renter.id,
    tanggal: today,
    jenis: "pengingat",
    jumlah: status.overdue,
    periode: status.overdueRange ? formatRange(status.overdueRange.start, status.overdueRange.end, true) : "saldo awal",
    status: ok ? "terkirim" : "gagal",
    catatan: ok ? "manual" : `manual: ${error}`,
  });
  return ok
    ? { ok: true, message: `Pengingat terkirim ke +${renter.no_wa}.` }
    : { ok: false, message: `Pengingat gagal terkirim: ${error || "tanpa keterangan"}` };
}
