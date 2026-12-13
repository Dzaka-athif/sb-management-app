import "server-only";
import { computeStatus, type OldDebt, oldDebtStatus, type StatusResult } from "./billing/engine";
import { type DateStr, todaySydney } from "./dates";
import { addReminderLog, readReminderLogs, readSnapshot } from "./db/store";
import { env } from "./env";
import { formatMoney, formatRange } from "./format";
import { fillTemplate, langOf, oldDebtReminderParams, oldDebtReminderText, reminderTemplateParams, reminderText, templateLink } from "./messages";
import {
  adminDigestTemplateParams,
  isDigestDay,
  isOldDebtReminderDay,
  planOldDebtReminders,
  planReminders,
  type SkippedReminder,
} from "./reminders-plan";
import { linkCode } from "./renter-link";
import type { Renter } from "./types";
import { sendNotice } from "./whatsapp/client";

export { isDigestDay, isOldDebtReminderDay, planOldDebtReminders, planReminders, reminderDue } from "./reminders-plan";

/** The approved reminder template, used when the renter's 24-hour window is closed. */
function reminderFallback(renter: Renter, status: StatusResult) {
  const name = env.waTemplates.reminder;
  return name ? { name, lang: langOf(renter), params: reminderTemplateParams(renter, status), urlParam: linkCode(renter) } : null;
}

function reminderLink(renter: Renter) {
  return templateLink("pengingat_sewa", langOf(renter), env.publicBaseUrl, linkCode(renter));
}

/** Send one old-debt reminder (template when the 24-hour window is closed) and log it. */
async function sendOldDebtReminder(renter: Renter, old: OldDebt, today: DateStr, how: string): Promise<{ ok: boolean; error: string }> {
  const name = env.waTemplates.oldDebtReminder;
  const fallback = name ? { name, lang: langOf(renter), params: oldDebtReminderParams(renter, old), urlParam: linkCode(renter) } : null;
  const link = templateLink("pengingat_tunggakan_lama", langOf(renter), env.publicBaseUrl, linkCode(renter));
  let ok = false;
  let error = "";
  try {
    const r = await sendNotice(renter.no_wa, oldDebtReminderText(renter, old), fallback, link);
    ok = r.ok;
    error = r.error ?? "";
  } catch (err) {
    error = err instanceof Error ? err.message : String(err);
  }
  await addReminderLog({
    penyewa_id: renter.id,
    tanggal: today,
    jenis: "pengingat_utang_lama",
    jumlah: old.remaining,
    periode: "tunggakan lama",
    status: ok ? "terkirim" : "gagal",
    catatan: ok ? how : `${how}: ${error}`,
  });
  return { ok, error };
}

export interface ReminderJobSummary {
  date: DateStr;
  sent: { id: string; nama: string; jumlah: number; hari: number }[];
  skipped: SkippedReminder[];
  failed: { id: string; nama: string; error: string }[];
  /** Number of admin numbers that received the Monday digest. */
  digestSent: number;
  /** Monthly old-debt reminders (1st of the month). */
  oldDebt: { sent: { id: string; nama: string; sisa: number }[]; failed: { id: string; nama: string; error: string }[] };
}

/**
 * Daily reminder job (spec §6). Safe to run more than once a day: every
 * successful reminder is logged and not repeated for the same renter + date.
 */
export async function runReminderJob(opts: { today?: DateStr } = {}): Promise<ReminderJobSummary> {
  const today = opts.today ?? todaySydney();
  const [snapshot, logs] = await Promise.all([readSnapshot(), readReminderLogs()]);
  const plan = planReminders(snapshot, logs, today);
  const summary: ReminderJobSummary = {
    date: today,
    sent: [],
    skipped: plan.skipped,
    failed: [],
    digestSent: 0,
    oldDebt: { sent: [], failed: [] },
  };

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

  if (isOldDebtReminderDay(today)) {
    const oldPlan = planOldDebtReminders(snapshot, logs, today);
    summary.skipped.push(...oldPlan.skipped);
    for (const item of oldPlan.toSend) {
      const r = await sendOldDebtReminder(item.renter, item.oldDebt, today, "bulanan");
      if (r.ok) summary.oldDebt.sent.push({ id: item.renter.id, nama: item.renter.nama, sisa: item.oldDebt.remaining });
      else summary.oldDebt.failed.push({ id: item.renter.id, nama: item.renter.nama, error: r.error });
    }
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

/**
 * Send one renter their old-debt reminder right now (admin button on the
 * renter page). Works for renters who have moved out too. Logged, so the
 * monthly run skips them if this happens on the 1st before 9 AM.
 */
export async function sendOldDebtReminderNow(renterId: string): Promise<{ ok: boolean; message: string }> {
  const today = todaySydney();
  const snapshot = await readSnapshot();
  const renter = snapshot.renters.find((r) => r.id === renterId);
  if (!renter) return { ok: false, message: "Penyewa tidak ditemukan" };
  if (!renter.no_wa) return { ok: false, message: "Nomor WhatsApp penyewa kosong" };
  const old = oldDebtStatus(renter, snapshot.payments);
  if (!old || old.remaining <= 0) return { ok: false, message: "Tidak ada sisa tunggakan lama" };
  const r = await sendOldDebtReminder(renter, old, today, "manual");
  return r.ok
    ? { ok: true, message: `Pengingat tunggakan lama (${formatMoney(old.remaining)}) terkirim ke +${renter.no_wa}.` }
    : { ok: false, message: `Pengingat gagal terkirim: ${r.error || "tanpa keterangan"}` };
}
