/**
 * Pure reminder planning (spec §6). No I/O, so it is unit-tested.
 * Runtime sending lives in ./reminders.ts.
 */
import { computeStatus, type OldDebt, oldDebtStatus, overdueStreakStart, type StatusResult } from "./billing/engine";
import { type DateStr, diffDays } from "./dates";
import { formatDateLong, formatMoney, formatRange } from "./format";
import type { ReminderLog, Renter, Snapshot } from "./types";

/** Day 0, 1, 2 after the streak start, then every 7 days (7, 14, 21, …). */
export function reminderDue(streakStart: DateStr, today: DateStr): boolean {
  const d = diffDays(streakStart, today);
  if (d < 0) return false;
  return d <= 2 || d % 7 === 0;
}

export interface PlannedReminder {
  renter: Renter;
  status: StatusResult;
  streakStart: DateStr;
  day: number;
  periode: string;
}

export interface SkippedReminder {
  id: string;
  nama: string;
  reason: string;
}

export interface ReminderPlan {
  toSend: PlannedReminder[];
  skipped: SkippedReminder[];
}

/**
 * Decide who gets a reminder today. Renters with nothing overdue are left out
 * silently; overdue renters who are not reminded are listed with a reason.
 */
export function planReminders(snapshot: Snapshot, logs: ReminderLog[], today: DateStr): ReminderPlan {
  const toSend: PlannedReminder[] = [];
  const skipped: SkippedReminder[] = [];

  for (const renter of snapshot.renters) {
    const status = computeStatus(renter, snapshot.payments, today);
    if (status.overdue <= 0) continue;
    const skip = (reason: string) => skipped.push({ id: renter.id, nama: renter.nama, reason });

    if (status.movedOut) {
      skip("sudah keluar");
      continue;
    }
    if (status.pendingCount > 0) {
      skip("ada pembayaran menunggu verifikasi");
      continue;
    }
    if (!renter.no_wa) {
      skip("nomor WA kosong");
      continue;
    }
    const alreadySent = logs.some(
      (l) => l.jenis === "pengingat" && l.penyewa_id === renter.id && l.tanggal === today && l.status === "terkirim",
    );
    if (alreadySent) {
      skip("sudah dikirim hari ini");
      continue;
    }
    const streakStart = overdueStreakStart(renter, snapshot.payments, today);
    if (!streakStart) continue; // defensive: overdue today implies a streak
    const day = diffDays(streakStart, today);
    if (!reminderDue(streakStart, today)) {
      skip(`bukan jadwal pengingat (hari ke-${day})`);
      continue;
    }
    const periode = status.overdueRange ? formatRange(status.overdueRange.start, status.overdueRange.end, true) : "saldo awal";
    toSend.push({ renter, status, streakStart, day, periode });
  }

  return { toSend, skipped };
}

/** The monthly old-debt reminder goes out on the 1st of each month. */
export function isOldDebtReminderDay(today: DateStr): boolean {
  return today.slice(8, 10) === "01";
}

export interface PlannedOldDebtReminder {
  renter: Renter;
  oldDebt: OldDebt;
}

/**
 * Who gets the monthly old-debt reminder: everyone with old debt left and a
 * WhatsApp number, including renters who have moved out. At most one sent
 * reminder per renter per month (a manual one earlier that month counts).
 */
export function planOldDebtReminders(
  snapshot: Snapshot,
  logs: ReminderLog[],
  today: DateStr,
): { toSend: PlannedOldDebtReminder[]; skipped: SkippedReminder[] } {
  const toSend: PlannedOldDebtReminder[] = [];
  const skipped: SkippedReminder[] = [];
  const month = today.slice(0, 7);
  for (const renter of snapshot.renters) {
    const oldDebt = oldDebtStatus(renter, snapshot.payments);
    if (!oldDebt || oldDebt.remaining <= 0) continue;
    const skip = (reason: string) => skipped.push({ id: renter.id, nama: renter.nama, reason: `tunggakan lama: ${reason}` });
    if (!renter.no_wa) {
      skip("nomor WA kosong");
      continue;
    }
    if (snapshot.payments.some((p) => p.penyewa_id === renter.id && p.status === "menunggu")) {
      skip("ada pembayaran menunggu verifikasi");
      continue;
    }
    const sentThisMonth = logs.some(
      (l) => l.jenis === "pengingat_utang_lama" && l.penyewa_id === renter.id && l.tanggal.startsWith(month) && l.status === "terkirim",
    );
    if (sentThisMonth) {
      skip("sudah dikirim bulan ini");
      continue;
    }
    toSend.push({ renter, oldDebt });
  }
  return { toSend, skipped };
}

export function isDigestDay(today: DateStr): boolean {
  return (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7 === 0; // Monday
}

/** What the Monday admin digest reports: late renters and pending approvals. */
function digestData(snapshot: Snapshot, today: DateStr) {
  const roomsById = new Map(snapshot.rooms.map((r) => [r.id, r]));
  const late = snapshot.renters
    .map((renter) => ({ renter, status: computeStatus(renter, snapshot.payments, today) }))
    .filter((x) => x.status.overdue > 0)
    .sort((a, b) => Number(a.status.movedOut) - Number(b.status.movedOut) || b.status.overdue - a.status.overdue)
    .map((x) => ({ ...x, house: roomsById.get(x.renter.kamar_id)?.rumah ?? "-" }));
  const pending = snapshot.payments.filter((p) => p.status === "menunggu");
  return {
    late,
    pending,
    pendingTotal: pending.reduce((s, p) => s + p.jumlah, 0),
    totalOverdue: late.reduce((s, x) => s + x.status.overdue, 0),
  };
}

/**
 * Values for the `ringkasan_mingguan` template (sent when the admin's 24-hour
 * window is closed): {{1}} date, {{2}} late renters, {{3}} total, {{4}} pending.
 */
export function adminDigestTemplateParams(snapshot: Snapshot, today: DateStr): string[] {
  const { late, pending, pendingTotal, totalOverdue } = digestData(snapshot, today);
  const lateList = late.length
    ? late
        .map(
          ({ renter, status, house }) =>
            `${renter.nama} (${house}${status.movedOut ? ", keluar" : ""}) ${formatMoney(status.overdue)}, ${status.overdueWeeks} mgg`,
        )
        .join("; ")
    : "tidak ada";
  return [
    formatDateLong(today),
    lateList,
    formatMoney(totalOverdue),
    pending.length ? `${pending.length} pembayaran (${formatMoney(pendingTotal)})` : "tidak ada",
  ];
}
