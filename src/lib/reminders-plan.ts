/**
 * Pure reminder planning (spec §6). No I/O, so it is unit-tested.
 * Runtime sending lives in ./reminders.ts.
 */
import { computeStatus, overdueStreakStart, type StatusResult } from "./billing/engine";
import { type DateStr, diffDays } from "./dates";
import { formatDateLong, formatMoney, formatRange } from "./format";
import { SIGNATURE } from "./messages";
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

export function isDigestDay(today: DateStr): boolean {
  return (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7 === 0; // Monday
}

/** Monday admin digest (Q2): late renters and pending approvals. */
export function adminDigestText(snapshot: Snapshot, today: DateStr, adminUrl: string): string {
  const roomsById = new Map(snapshot.rooms.map((r) => [r.id, r]));
  const late = snapshot.renters
    .map((renter) => ({ renter, status: computeStatus(renter, snapshot.payments, today) }))
    .filter((x) => x.status.overdue > 0)
    .sort((a, b) => Number(a.status.movedOut) - Number(b.status.movedOut) || b.status.overdue - a.status.overdue);

  const pending = snapshot.payments.filter((p) => p.status === "menunggu");
  const pendingTotal = pending.reduce((s, p) => s + p.jumlah, 0);
  const totalOverdue = late.reduce((s, x) => s + x.status.overdue, 0);

  const lines = [`Ringkasan mingguan — ${formatDateLong(today)}`, ""];
  if (late.length) {
    lines.push(`Penyewa dengan tunggakan (${late.length}):`);
    for (const { renter, status } of late) {
      const house = roomsById.get(renter.kamar_id)?.rumah ?? "-";
      const tags = [status.movedOut ? "keluar" : "", status.pendingCount > 0 ? "menunggu verifikasi" : ""]
        .filter(Boolean)
        .join(", ");
      lines.push(
        `• ${renter.nama} (${house}) — ${formatMoney(status.overdue)} (${status.overdueWeeks} minggu)${tags ? ` [${tags}]` : ""}`,
      );
    }
    lines.push(`Total tunggakan: ${formatMoney(totalOverdue)}`);
  } else {
    lines.push("Alhamdulillah, tidak ada penyewa yang terlambat.");
  }
  lines.push("");
  lines.push(
    pending.length
      ? `Menunggu verifikasi: ${pending.length} pembayaran (${formatMoney(pendingTotal)})`
      : "Tidak ada pembayaran yang menunggu verifikasi.",
  );
  lines.push(`Detail: ${adminUrl}`);
  lines.push(SIGNATURE);
  return lines.join("\n");
}
