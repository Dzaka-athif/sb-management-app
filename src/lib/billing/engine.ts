/**
 * Pure billing engine (spec §4). No I/O: the website, the WhatsApp bot and the
 * reminder job all call these functions so they always agree.
 *
 * Money is handled in cents internally and returned in dollars.
 */
import {
  addDays,
  type DateStr,
  diffDays,
  isoWeekday,
  maxDate,
  minDate,
  mondayOf,
  monthKey,
} from "../dates";
import type { Frequency, Payment, Renter } from "../types";

export type WeekState = "lunas" | "sebagian" | "belum" | "berjalan" | "mendatang";

export interface Week {
  start: DateStr; // Monday
  end: DateStr; // Sunday
  /** Charge for this week, dollars. */
  amount: number;
  /** Amount allocated to this week (FIFO), dollars. */
  paid: number;
  periodIndex: number;
  /** True when the period containing this week has ended (rent is due). */
  due: boolean;
  state: WeekState;
}

export interface Period {
  index: number;
  frequency: Frequency;
  start: DateStr;
  end: DateStr;
  dueDate: DateStr; // Monday after `end`
  weeks: number;
  amount: number;
  paid: number;
  ended: boolean;
}

export type DisplayStatus = "lunas" | "terlambat" | "menunggu" | "keluar";

export interface StatusResult {
  status: DisplayStatus;
  movedOut: boolean;
  /** Amount due so far: ended periods + opening debt. */
  dueSoFar: number;
  /** Approved payments + opening credit. */
  totalPaid: number;
  overdue: number;
  credit: number;
  /** Sunday of the last fully covered week, or null if nothing is covered yet. */
  paidUntil: DateStr | null;
  overdueWeeks: number;
  /** Range of the ended-but-unpaid weeks (for reminder text). */
  overdueRange: { start: DateStr; end: DateStr } | null;
  /** Opening debt still unpaid (dollars). */
  openingOutstanding: number;
  /** Due date of the oldest unpaid item (period or opening debt). */
  oldestUnpaidDueDate: DateStr | null;
  nextDue: { dueDate: DateStr; start: DateStr; end: DateStr; amount: number; remaining: number } | null;
  pendingCount: number;
  pendingAmount: number;
  weeks: Week[];
  periods: Period[];
  opening: { amount: number; paid: number } | null;
  /** Old debt kept apart from rent; null when the renter has none. */
  oldDebt: OldDebt | null;
}

export interface OldDebt {
  total: number;
  paid: number;
  remaining: number;
}

/**
 * Old debt (`utang_lama`) is separate from rent: only payments marked
 * `untuk: "utang_lama"` reduce it, and it never affects the rent status.
 */
export function oldDebtStatus(renter: Renter, payments: Payment[]): OldDebt | null {
  const totalCents = toCents(renter.utang_lama || 0);
  let paidCents = 0;
  for (const p of payments) {
    if (p.penyewa_id === renter.id && p.status === "disetujui" && p.untuk === "utang_lama") paidCents += toCents(p.jumlah);
  }
  if (totalCents <= 0 && paidCents <= 0) return null;
  return {
    total: toDollars(totalCents),
    paid: toDollars(paidCents),
    remaining: toDollars(Math.max(0, totalCents - paidCents)),
  };
}

const MAX_WEEKS = 52 * 10;

const toCents = (dollars: number) => Math.round(dollars * 100);
const toDollars = (cents: number) => cents / 100;

/** The billing start: first Monday on or after move-in (stored as `mulai_tagih`). */
export { nextMondayOnOrAfter as billingStartFor } from "../dates";

/** Monday of the last billed week, or null if the renter is open-ended. */
function lastBilledWeek(renter: Renter): DateStr | null {
  if (!renter.tanggal_keluar) return null;
  // Q1 default: charge the full week containing the move-out date.
  return mondayOf(renter.tanggal_keluar);
}

/** Sunday on or before the last day of the month `ym` ("YYYY-MM"). */
function lastSundayOfMonth(ym: string): DateStr {
  const [y, m] = ym.split("-").map(Number);
  const nextMonthFirst = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
  const monthEnd = addDays(nextMonthFirst, -1);
  const wd = isoWeekday(monthEnd); // 6 = Sunday
  return wd === 6 ? monthEnd : addDays(monthEnd, -(wd + 1));
}

interface PeriodKey {
  key: string;
  frequency: Frequency;
  naturalEnd: DateStr;
}

/** Determine which period a week (by its Monday) belongs to. */
function periodKeyFor(week: DateStr, renter: Renter): PeriodKey {
  const change = renter.frekuensi_berlaku_mulai;
  const inOldSegment = !!change && week < change;
  const frequency: Frequency = inOldSegment
    ? (renter.frekuensi_sebelumnya ?? renter.frekuensi)
    : renter.frekuensi;
  const anchor = inOldSegment || !change ? renter.mulai_tagih : change;
  const segment = inOldSegment ? "a" : "b";
  const segmentEnd = inOldSegment ? addDays(change!, -1) : null;

  let key: string;
  let naturalEnd: DateStr;
  switch (frequency) {
    case "mingguan":
      key = `${segment}:W:${week}`;
      naturalEnd = addDays(week, 6);
      break;
    case "2-mingguan": {
      const idx = Math.floor(diffDays(anchor, week) / 14);
      key = `${segment}:F:${idx}`;
      naturalEnd = addDays(anchor, (idx + 1) * 14 - 1);
      break;
    }
    case "bulanan": {
      const ym = monthKey(addDays(week, 6)); // month of the week's Sunday
      key = `${segment}:M:${ym}`;
      naturalEnd = lastSundayOfMonth(ym);
      break;
    }
  }
  if (segmentEnd) naturalEnd = minDate(naturalEnd, segmentEnd);
  return { key, frequency, naturalEnd };
}

interface Allocation {
  weeks: Week[];
  periods: Period[];
  opening: { amount: number; paid: number } | null;
  /** Pool not absorbed by any week (only possible after move-out), cents. */
  leftoverCents: number;
}

/**
 * Build weeks and periods and allocate a payment pool to them, oldest first.
 * Weeks are generated from billing start through the later of: the current
 * week + `extraWeeks`, or as far as the pool reaches (credit covers future weeks).
 */
function allocate(
  renter: Renter,
  approvedCents: number,
  today: DateStr,
  extraWeeks = 0,
): Allocation {
  const rateCents = toCents(renter.tarif_mingguan);
  const openingDebtCents = renter.saldo_awal < 0 ? toCents(-renter.saldo_awal) : 0;
  let pool = approvedCents + (renter.saldo_awal > 0 ? toCents(renter.saldo_awal) : 0);

  let opening: Allocation["opening"] = null;
  if (openingDebtCents > 0) {
    const paid = Math.min(pool, openingDebtCents);
    pool -= paid;
    opening = { amount: toDollars(openingDebtCents), paid: toDollars(paid) };
  }

  const lastWeek = lastBilledWeek(renter);
  const lastBilledEnd = lastWeek ? addDays(lastWeek, 6) : null;
  // Always generate through the end of the period containing the current
  // (or first) week + extraWeeks, so the "next due" period is complete.
  const displayWeek = maxDate(addDays(mondayOf(today), 7 * extraWeeks), renter.mulai_tagih);
  const stopAfter = periodKeyFor(displayWeek, renter).naturalEnd;

  const weeks: Week[] = [];
  const periods: Period[] = [];
  let currentKey: string | null = null;

  for (let i = 0, w = renter.mulai_tagih; i < MAX_WEEKS; i++, w = addDays(w, 7)) {
    if (lastWeek && w > lastWeek) break;
    if (w > stopAfter && (pool <= 0 || rateCents <= 0)) break;

    const pk = periodKeyFor(w, renter);
    if (pk.key !== currentKey) {
      currentKey = pk.key;
      const end = lastBilledEnd ? minDate(pk.naturalEnd, lastBilledEnd) : pk.naturalEnd;
      periods.push({
        index: periods.length,
        frequency: pk.frequency,
        start: w,
        end,
        dueDate: addDays(end, 1),
        weeks: 0,
        amount: 0,
        paid: 0,
        ended: today > end,
      });
    }
    const period = periods[periods.length - 1];
    const paidCents = Math.min(pool, rateCents);
    pool -= paidCents;

    const weekEnd = addDays(w, 6);
    let state: WeekState;
    if (paidCents >= rateCents) state = "lunas";
    else if (paidCents > 0) state = "sebagian";
    else if (period.ended) state = "belum";
    else if (w <= today) state = "berjalan";
    else state = "mendatang";

    weeks.push({
      start: w,
      end: weekEnd,
      amount: toDollars(rateCents),
      paid: toDollars(paidCents),
      periodIndex: period.index,
      due: period.ended,
      state,
    });
    period.weeks += 1;
    period.amount = toDollars(toCents(period.amount) + rateCents);
    period.paid = toDollars(toCents(period.paid) + paidCents);
  }

  return { weeks, periods, opening, leftoverCents: pool };
}

function sumApprovedCents(payments: Payment[], renterId: string, asOf?: DateStr): number {
  let total = 0;
  for (const p of payments) {
    if (p.penyewa_id !== renterId || p.status !== "disetujui") continue;
    if (p.untuk === "utang_lama") continue; // old debt is tracked separately (oldDebtStatus)
    if (asOf && p.tanggal_bayar > asOf) continue;
    total += toCents(p.jumlah);
  }
  return total;
}

export function isMovedOut(renter: Renter, today: DateStr): boolean {
  return renter.status === "keluar" || (!!renter.tanggal_keluar && today > renter.tanggal_keluar);
}

/**
 * Compute everything the UI, bot and reminders need for one renter on `today`.
 * `extraWeeks` adds upcoming weeks to `weeks` for display purposes only.
 */
export function computeStatus(
  renter: Renter,
  payments: Payment[],
  today: DateStr,
  extraWeeks = 0,
): StatusResult {
  const approvedCents = sumApprovedCents(payments, renter.id);
  const { weeks, periods, opening } = allocate(renter, approvedCents, today, extraWeeks);

  const openingCents = opening ? toCents(opening.amount) : 0;
  const openingPaidCents = opening ? toCents(opening.paid) : 0;

  let dueCents = openingCents;
  for (const w of weeks) if (w.due) dueCents += toCents(w.amount);
  const paidCents = approvedCents + (renter.saldo_awal > 0 ? toCents(renter.saldo_awal) : 0);

  const overdueCents = Math.max(0, dueCents - paidCents);
  const creditCents = Math.max(0, paidCents - dueCents);

  // Paid-until: last week in the fully-paid prefix (FIFO makes it a prefix).
  // Billing starts at mulai_tagih, so with no opening debt left everything
  // before it is settled: go-live renters are paid up to the Sunday before
  // (§9), new renters' free days count too. Not shown if that Sunday is before
  // the move-in date (nothing has been paid yet).
  let paidUntil: DateStr | null = null;
  if (openingPaidCents >= openingCents) {
    const beforeBilling = addDays(renter.mulai_tagih, -1);
    if (beforeBilling >= renter.tanggal_masuk) paidUntil = beforeBilling;
    for (const w of weeks) {
      if (w.state !== "lunas") break;
      paidUntil = w.end;
    }
  }

  const unpaidDue = weeks.filter((w) => w.due && w.paid < w.amount);
  const overdueRange = unpaidDue.length
    ? { start: unpaidDue[0].start, end: unpaidDue[unpaidDue.length - 1].end }
    : null;

  let oldestUnpaidDueDate: DateStr | null = null;
  if (openingPaidCents < openingCents) oldestUnpaidDueDate = renter.mulai_tagih;
  else if (unpaidDue.length) oldestUnpaidDueDate = periods[unpaidDue[0].periodIndex].dueDate;

  const nextPeriod = periods.find((p) => !p.ended);
  const nextDue = nextPeriod
    ? {
        dueDate: nextPeriod.dueDate,
        start: nextPeriod.start,
        end: nextPeriod.end,
        amount: nextPeriod.amount,
        remaining: toDollars(toCents(nextPeriod.amount) - toCents(nextPeriod.paid)),
      }
    : null;

  const pending = payments.filter((p) => p.penyewa_id === renter.id && p.status === "menunggu");
  const movedOut = isMovedOut(renter, today);

  let status: DisplayStatus;
  if (movedOut) status = "keluar";
  else if (pending.length > 0) status = "menunggu";
  else if (overdueCents > 0) status = "terlambat";
  else status = "lunas";

  return {
    status,
    movedOut,
    dueSoFar: toDollars(dueCents),
    totalPaid: toDollars(paidCents),
    overdue: toDollars(overdueCents),
    credit: toDollars(creditCents),
    paidUntil,
    overdueWeeks: unpaidDue.length,
    overdueRange,
    openingOutstanding: toDollars(openingCents - openingPaidCents),
    oldestUnpaidDueDate,
    nextDue: movedOut ? null : nextDue,
    pendingCount: pending.length,
    pendingAmount: toDollars(pending.reduce((s, p) => s + toCents(p.jumlah), 0)),
    weeks,
    periods,
    opening,
    oldDebt: oldDebtStatus(renter, payments),
  };
}

/** Amount overdue on `date`, counting only payments dated on or before it. */
export function overdueOn(renter: Renter, payments: Payment[], date: DateStr): number {
  const approvedCents = sumApprovedCents(payments, renter.id, date);
  const { weeks, opening } = allocate(renter, approvedCents, date, 0);
  let dueCents = opening ? toCents(opening.amount) : 0;
  for (const w of weeks) if (w.due) dueCents += toCents(w.amount);
  const paidCents = approvedCents + (renter.saldo_awal > 0 ? toCents(renter.saldo_awal) : 0);
  return toDollars(Math.max(0, dueCents - paidCents));
}

/**
 * First day of the current uninterrupted run of days on which the renter was
 * overdue (spec §6: a new period falling due while still overdue does not
 * restart the cadence; paying down to zero does). Null if not overdue today.
 */
export function overdueStreakStart(
  renter: Renter,
  payments: Payment[],
  today: DateStr,
  maxLookbackDays = 400,
): DateStr | null {
  if (overdueOn(renter, payments, today) <= 0) return null;
  let start = today;
  for (let i = 1; i <= maxLookbackDays; i++) {
    const d = addDays(today, -i);
    // Nothing can be due before billing starts (opening debt is due on mulai_tagih).
    if (d < renter.mulai_tagih) break;
    if (overdueOn(renter, payments, d) <= 0) break;
    start = d;
  }
  return start;
}

export interface CoverageLine {
  start: DateStr;
  end: DateStr;
  state: "lunas" | "sebagian";
  /** Remaining after this payment (only for "sebagian"). */
  remaining: number;
}

export interface Coverage {
  openingCovered: number;
  weeks: CoverageLine[];
  /** Credit not absorbed by any billable week (only after move-out). */
  leftover: number;
}

/**
 * Which weeks a new payment covers, given the payments approved before it.
 * Used for the receipt message (§5.3).
 */
export function describeCoverage(
  renter: Renter,
  approvedBefore: Payment[],
  amount: number,
  today: DateStr,
): Coverage {
  const beforeCents = sumApprovedCents(approvedBefore, renter.id);
  const before = allocate(renter, beforeCents, today);
  const after = allocate(renter, beforeCents + toCents(amount), today);

  const beforePaid = new Map(before.weeks.map((w) => [w.start, toCents(w.paid)]));
  const lines: CoverageLine[] = [];
  for (const w of after.weeks) {
    const prev = beforePaid.get(w.start) ?? 0;
    const now = toCents(w.paid);
    if (now > prev) {
      lines.push({
        start: w.start,
        end: w.end,
        state: now >= toCents(w.amount) ? "lunas" : "sebagian",
        remaining: toDollars(toCents(w.amount) - now),
      });
    }
  }
  const openingCovered =
    (after.opening ? toCents(after.opening.paid) : 0) - (before.opening ? toCents(before.opening.paid) : 0);
  return {
    openingCovered: toDollars(openingCovered),
    weeks: lines,
    leftover: toDollars(after.leftoverCents - before.leftoverCents),
  };
}

/**
 * When the admin changes a renter's frequency, the current period finishes
 * under the old frequency (§4.3). Returns the Monday the new one applies from.
 */
export function frequencyChangeEffectiveDate(renter: Renter, today: DateStr): DateStr {
  if (today < renter.mulai_tagih) return renter.mulai_tagih;
  return addDays(periodKeyFor(mondayOf(today), renter).naturalEnd, 1);
}

/** The frequency that applies to the week containing `today`. */
export function currentFrequency(renter: Renter, today: DateStr): Frequency {
  const change = renter.frekuensi_berlaku_mulai;
  if (change && mondayOf(today) < change) return renter.frekuensi_sebelumnya ?? renter.frekuensi;
  return renter.frekuensi;
}

/**
 * Switch a renter's frequency right away (§4.3, "berlaku segera"). The period
 * that contains today is re-cut under the new frequency, starting from its
 * first Monday. Every earlier period has already ended, so the total due so far
 * is unchanged by switching to a longer frequency; switching to a shorter one
 * makes the already-finished weeks of the current period due now.
 *
 * Returns the fields to write, or null when nothing would change.
 */
export function immediateFrequencyChange(renter: Renter, next: Frequency, today: DateStr): Partial<Renter> | null {
  const reset = { frekuensi: next, frekuensi_sebelumnya: null, frekuensi_berlaku_mulai: null };
  const current = currentFrequency(renter, today);
  const pendingLater = !!renter.frekuensi_berlaku_mulai && mondayOf(today) < renter.frekuensi_berlaku_mulai;

  if (today < renter.mulai_tagih) return renter.frekuensi === next && !renter.frekuensi_berlaku_mulai ? null : reset;
  // Same as today's frequency: only a scheduled (future) change needs cancelling.
  // Before that change everything runs on `current`, so clearing it is exact.
  if (current === next) return pendingLater ? reset : null;

  // First Monday of the period that contains today.
  const week = mondayOf(today);
  const key = periodKeyFor(week, renter).key;
  let start = week;
  while (start > renter.mulai_tagih) {
    const prev = addDays(start, -7);
    if (prev < renter.mulai_tagih || periodKeyFor(prev, renter).key !== key) break;
    start = prev;
  }

  if (start <= renter.mulai_tagih) return reset;
  return { frekuensi: next, frekuensi_sebelumnya: current, frekuensi_berlaku_mulai: start };
}
