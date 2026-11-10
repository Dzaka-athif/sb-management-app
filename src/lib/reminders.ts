import "server-only";
import { type DateStr, todaySydney } from "./dates";
import { addReminderLog, readReminderLogs, readSnapshot } from "./db/store";
import { env } from "./env";
import { reminderText } from "./messages";
import { adminDigestText, isDigestDay, planReminders, type SkippedReminder } from "./reminders-plan";
import { sendNotice } from "./whatsapp/client";

export { adminDigestText, isDigestDay, planReminders, reminderDue } from "./reminders-plan";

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
      const r = await sendNotice(item.renter.no_wa, text, env.waTemplates.reminder || undefined);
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
    const text = adminDigestText(snapshot, today, `${env.publicBaseUrl}/admin`);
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
        const r = await sendNotice(phone, text);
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
