import { describe, expect, it } from "vitest";
import {
  computeStatus,
  describeCoverage,
  frequencyChangeEffectiveDate,
  immediateFrequencyChange,
  overdueStreakStart,
} from "./engine";
import { nextMondayOnOrAfter, sydneyDate, parseLooseDate } from "../dates";
import type { Payment, Renter } from "../types";

function renter(overrides: Partial<Renter> = {}): Renter {
  return {
    id: "P1",
    nama: "Ahmad Fauzi",
    sapaan: "Bapak",
    no_wa: "61400000001",
    kamar_id: "K1",
    tarif_mingguan: 80,
    frekuensi: "mingguan",
    frekuensi_sebelumnya: null,
    frekuensi_berlaku_mulai: null,
    tanggal_masuk: "2026-11-05",
    mulai_tagih: "2026-11-09",
    tanggal_keluar: null,
    saldo_awal: 0,
    status: "aktif",
    catatan: "",
    utang_lama: 0,
    bahasa: "id",
    ...overrides,
  };
}

let seq = 0;
function pay(jumlah: number, tanggal_bayar = "2026-11-10", overrides: Partial<Payment> = {}): Payment {
  seq += 1;
  return {
    id: `B${seq}`,
    penyewa_id: "P1",
    tanggal_bayar,
    jumlah,
    metode: "tunai",
    status: "disetujui",
    bukti_url: "",
    ai_jumlah: null,
    ai_tanggal: null,
    ai_keyakinan: null,
    sumber: "web",
    dibuat_pada: "",
    disetujui_pada: "",
    catatan: "",
    untuk: "sewa",
    ...overrides,
  };
}

describe("billing start (§4.1)", () => {
  it("is the first Monday on or after move-in; earlier days are free", () => {
    expect(nextMondayOnOrAfter("2026-11-05")).toBe("2026-11-09"); // Thu → Mon
    expect(nextMondayOnOrAfter("2026-11-09")).toBe("2026-11-09"); // Mon → same day
    expect(nextMondayOnOrAfter("2026-11-15")).toBe("2026-11-16"); // Sun → next day
  });

  it("charges nothing before the first billed week has ended", () => {
    const s = computeStatus(renter(), [], "2026-11-12");
    expect(s.dueSoFar).toBe(0);
    expect(s.status).toBe("lunas");
    expect(s.nextDue).toMatchObject({ dueDate: "2026-11-16", amount: 80 });
  });
});

describe("weekly frequency (§4.2, §4.3)", () => {
  it("is due the Monday after the week ends", () => {
    expect(computeStatus(renter(), [], "2026-11-15").overdue).toBe(0);
    const s = computeStatus(renter(), [], "2026-11-16");
    expect(s.overdue).toBe(80);
    expect(s.overdueWeeks).toBe(1);
    expect(s.status).toBe("terlambat");
    expect(s.oldestUnpaidDueDate).toBe("2026-11-16");
    expect(s.overdueRange).toEqual({ start: "2026-11-09", end: "2026-11-15" });
  });
});

describe("fortnightly frequency", () => {
  const r = renter({ frekuensi: "2-mingguan" });
  it("groups two weeks from billing start", () => {
    expect(computeStatus(r, [], "2026-11-22").overdue).toBe(0);
    const s = computeStatus(r, [], "2026-11-23");
    expect(s.overdue).toBe(160);
    expect(s.periods[0]).toMatchObject({ start: "2026-11-09", end: "2026-11-22", dueDate: "2026-11-23" });
    expect(s.nextDue).toMatchObject({ start: "2026-11-23", end: "2026-12-06", dueDate: "2026-12-07", amount: 160 });
  });
});

describe("monthly frequency", () => {
  const r = renter({ frekuensi: "bulanan" });
  it("first month is partial (weeks whose Sunday is in November)", () => {
    const s = computeStatus(r, [], "2026-11-20");
    expect(s.nextDue).toMatchObject({ start: "2026-11-09", end: "2026-11-29", dueDate: "2026-11-30", amount: 240 });
    expect(computeStatus(r, [], "2026-11-29").overdue).toBe(0);
    expect(computeStatus(r, [], "2026-11-30").overdue).toBe(240);
  });

  it("December has 4 weeks (30 Nov – 27 Dec)", () => {
    const s = computeStatus(r, [], "2026-12-01");
    expect(s.periods[1]).toMatchObject({ start: "2026-11-30", end: "2026-12-27", weeks: 4, dueDate: "2026-12-28" });
  });

  it("handles 5-week months (January 2027 has 5 Sundays)", () => {
    const s = computeStatus(r, [], "2027-01-05");
    const jan = s.periods.find((p) => p.start === "2026-12-28")!;
    expect(jan).toMatchObject({ end: "2027-01-31", weeks: 5, amount: 400, dueDate: "2027-02-01" });
  });
});

describe("paid-until before any payment", () => {
  it("go-live renter is paid up to the Sunday before mulai_tagih", () => {
    const r = renter({ tanggal_masuk: "2024-03-01", mulai_tagih: "2026-11-02", frekuensi: "2-mingguan" });
    const s = computeStatus(r, [], "2026-11-12");
    expect(s.status).toBe("lunas");
    expect(s.paidUntil).toBe("2026-11-01");
  });

  it("is empty when billing starts on the move-in day", () => {
    const r = renter({ tanggal_masuk: "2026-11-02", mulai_tagih: "2026-11-02" });
    expect(computeStatus(r, [], "2026-11-12").paidUntil).toBeNull();
  });

  it("is empty while opening debt is unpaid", () => {
    const r = renter({ tanggal_masuk: "2024-03-01", mulai_tagih: "2026-11-02", saldo_awal: -100 });
    expect(computeStatus(r, [], "2026-11-05").paidUntil).toBeNull();
  });
});

describe("partial payments and credit (§4.4)", () => {
  it("applies FIFO: $40 then $120", () => {
    const today = "2026-11-24";
    const s1 = computeStatus(renter(), [pay(40)], today);
    expect(s1.weeks[0]).toMatchObject({ start: "2026-11-09", paid: 40, state: "sebagian" });
    expect(s1.overdue).toBe(120); // 160 due − 40
    expect(s1.paidUntil).toBe("2026-11-08"); // free days before billing started

    const s2 = computeStatus(renter(), [pay(40), pay(120)], today);
    expect(s2.weeks[0].state).toBe("lunas");
    expect(s2.weeks[1].state).toBe("lunas");
    expect(s2.overdue).toBe(0);
    expect(s2.paidUntil).toBe("2026-11-22");
    expect(s2.status).toBe("lunas");
  });

  it("overpayment becomes credit that covers future weeks", () => {
    const s = computeStatus(renter(), [pay(400)], "2026-11-17");
    expect(s.dueSoFar).toBe(80);
    expect(s.credit).toBe(320);
    expect(s.paidUntil).toBe("2026-12-13"); // 5 weeks covered
    expect(s.weeks.filter((w) => w.state === "lunas")).toHaveLength(5);
  });

  it("ignores pending and rejected payments but reports pending", () => {
    const s = computeStatus(
      renter(),
      [pay(80, "2026-11-16", { status: "menunggu" }), pay(80, "2026-11-16", { status: "ditolak" })],
      "2026-11-17",
    );
    expect(s.overdue).toBe(80);
    expect(s.pendingCount).toBe(1);
    expect(s.pendingAmount).toBe(80);
    expect(s.status).toBe("menunggu");
  });

  it("handles cents without floating point drift", () => {
    const s = computeStatus(renter(), [pay(26.67), pay(26.67), pay(26.66)], "2026-11-17");
    expect(s.overdue).toBe(0);
    expect(s.weeks[0].state).toBe("lunas");
  });
});

describe("opening balance (§9)", () => {
  it("negative opening balance is owed first", () => {
    const r = renter({ saldo_awal: -160 });
    const s = computeStatus(r, [], "2026-11-10");
    expect(s.overdue).toBe(160);
    expect(s.oldestUnpaidDueDate).toBe("2026-11-09");
    const s2 = computeStatus(r, [pay(200)], "2026-11-17");
    expect(s2.openingOutstanding).toBe(0);
    expect(s2.weeks[0]).toMatchObject({ paid: 40, state: "sebagian" });
    expect(s2.overdue).toBe(40);
  });

  it("positive opening balance is credit", () => {
    const s = computeStatus(renter({ saldo_awal: 160 }), [], "2026-11-17");
    expect(s.overdue).toBe(0);
    expect(s.credit).toBe(80);
    expect(s.paidUntil).toBe("2026-11-22");
  });
});

describe("move-out (§4.5)", () => {
  it("charges the full week containing the move-out date and stops", () => {
    const r = renter({ tanggal_keluar: "2026-11-25", status: "keluar" }); // Wed in week 23–29
    const s = computeStatus(r, [], "2026-12-20");
    expect(s.weeks).toHaveLength(3);
    expect(s.dueSoFar).toBe(240);
    expect(s.overdue).toBe(240);
    expect(s.status).toBe("keluar");
    expect(s.nextDue).toBeNull();
  });

  it("truncates a monthly period at move-out", () => {
    const r = renter({ frekuensi: "bulanan", tanggal_keluar: "2026-12-09" });
    const s = computeStatus(r, [], "2026-12-20");
    const last = s.periods[s.periods.length - 1];
    expect(last).toMatchObject({ start: "2026-11-30", end: "2026-12-13", dueDate: "2026-12-14", weeks: 2 });
    expect(s.overdue).toBe(400);
  });

  it("moving out before billing start owes nothing", () => {
    const r = renter({ tanggal_keluar: "2026-11-07", status: "keluar" });
    const s = computeStatus(r, [], "2026-12-01");
    expect(s.weeks).toHaveLength(0);
    expect(s.dueSoFar).toBe(0);
  });

  it("credit after move-out is reported as leftover on the receipt", () => {
    const r = renter({ tanggal_keluar: "2026-11-11", status: "keluar" });
    const cov = describeCoverage(r, [], 100, "2026-11-20");
    expect(cov.weeks).toEqual([{ start: "2026-11-09", end: "2026-11-15", state: "lunas", remaining: 0 }]);
    expect(cov.leftover).toBe(20);
  });
});

describe("frequency change (§4.3)", () => {
  it("current period finishes under the old frequency", () => {
    const r = renter({ frekuensi: "2-mingguan" });
    // On 1 Dec the current fortnight is 23 Nov – 6 Dec, so the change applies from 7 Dec.
    expect(frequencyChangeEffectiveDate(r, "2026-12-01")).toBe("2026-12-07");
    const changed = renter({
      frekuensi: "mingguan",
      frekuensi_sebelumnya: "2-mingguan",
      frekuensi_berlaku_mulai: "2026-12-07",
    });
    const s = computeStatus(changed, [], "2026-12-15");
    expect(s.periods.map((p) => [p.start, p.end])).toEqual([
      ["2026-11-09", "2026-11-22"],
      ["2026-11-23", "2026-12-06"],
      ["2026-12-07", "2026-12-13"],
      ["2026-12-14", "2026-12-20"],
    ]);
    expect(s.overdue).toBe(400);
  });

  it("weekly → monthly starts a (possibly partial) month at the change", () => {
    const r = renter({ frekuensi: "bulanan", frekuensi_sebelumnya: "mingguan", frekuensi_berlaku_mulai: "2026-11-23" });
    const s = computeStatus(r, [], "2026-11-24");
    expect(s.periods.map((p) => [p.start, p.end])).toEqual([
      ["2026-11-09", "2026-11-15"],
      ["2026-11-16", "2026-11-22"],
      ["2026-11-23", "2026-11-29"],
    ]);
  });

  it("before billing start, the change applies immediately", () => {
    expect(frequencyChangeEffectiveDate(renter(), "2026-11-06")).toBe("2026-11-09");
  });
});

describe("immediate frequency change (§4.3, berlaku segera)", () => {
  const apply = (r: Renter, patch: Partial<Renter> | null) => ({ ...r, ...(patch ?? {}) });

  it("weekly → fortnightly mid-week starts the new period this week; past weeks stay due", () => {
    const r = renter(); // weekly from 9 Nov
    const patch = immediateFrequencyChange(r, "2-mingguan", "2026-11-26"); // Thu, week of 23 Nov
    expect(patch).toEqual({ frekuensi: "2-mingguan", frekuensi_sebelumnya: "mingguan", frekuensi_berlaku_mulai: "2026-11-23" });
    const s = computeStatus(apply(r, patch), [], "2026-11-26");
    expect(s.overdue).toBe(160); // 9–15 and 16–22 Nov were already due
    expect(s.nextDue).toMatchObject({ start: "2026-11-23", end: "2026-12-06", dueDate: "2026-12-07", amount: 160 });
  });

  it("fortnightly → monthly in the 2nd week re-cuts the whole current fortnight", () => {
    const r = renter({ frekuensi: "2-mingguan" }); // fortnights 9–22 Nov, 23 Nov–6 Dec
    const patch = immediateFrequencyChange(r, "bulanan", "2026-12-02");
    expect(patch).toEqual({ frekuensi: "bulanan", frekuensi_sebelumnya: "2-mingguan", frekuensi_berlaku_mulai: "2026-11-23" });
    const s = computeStatus(apply(r, patch), [], "2026-12-02");
    expect(s.periods.map((p) => [p.start, p.end])).toEqual([
      ["2026-11-09", "2026-11-22"],
      ["2026-11-23", "2026-11-29"],
      ["2026-11-30", "2026-12-27"],
    ]);
    expect(s.overdue).toBe(240); // 9–22 Nov fortnight + 23–29 Nov (end of November)
  });

  it("monthly → weekly makes the finished weeks of this month due now", () => {
    const r = renter({ frekuensi: "bulanan" });
    const patch = immediateFrequencyChange(r, "mingguan", "2026-12-16"); // December period began 30 Nov
    expect(patch).toEqual({ frekuensi: "mingguan", frekuensi_sebelumnya: "bulanan", frekuensi_berlaku_mulai: "2026-11-30" });
    const s = computeStatus(apply(r, patch), [], "2026-12-16");
    // November (3 weeks) + 30 Nov–6 Dec + 7–13 Dec are due; 14–20 Dec is running.
    expect(s.overdue).toBe(400);
    expect(s.nextDue).toMatchObject({ start: "2026-12-14", end: "2026-12-20" });
  });

  it("when the current period started at billing start, the whole record switches", () => {
    const r = renter({ frekuensi: "mingguan", mulai_tagih: "2026-11-02" });
    expect(immediateFrequencyChange(r, "2-mingguan", "2026-11-04")).toEqual({
      frekuensi: "2-mingguan",
      frekuensi_sebelumnya: null,
      frekuensi_berlaku_mulai: null,
    });
  });

  it("returns null when nothing changes, and cancels a scheduled change back to today's frequency", () => {
    expect(immediateFrequencyChange(renter(), "mingguan", "2026-11-20")).toBeNull();
    const scheduled = renter({ frekuensi: "bulanan", frekuensi_sebelumnya: "mingguan", frekuensi_berlaku_mulai: "2026-12-07" });
    expect(immediateFrequencyChange(scheduled, "mingguan", "2026-11-20")).toEqual({
      frekuensi: "mingguan",
      frekuensi_sebelumnya: null,
      frekuensi_berlaku_mulai: null,
    });
  });

  it("before billing start it just sets the frequency", () => {
    expect(immediateFrequencyChange(renter(), "bulanan", "2026-11-06")).toEqual({
      frekuensi: "bulanan",
      frekuensi_sebelumnya: null,
      frekuensi_berlaku_mulai: null,
    });
  });

  it("a second change keeps everything before it as already due", () => {
    let r = renter();
    r = apply(r, immediateFrequencyChange(r, "bulanan", "2026-11-26")); // monthly from 23 Nov
    r = apply(r, immediateFrequencyChange(r, "mingguan", "2026-12-16")); // weekly again from 30 Nov
    expect(r).toMatchObject({ frekuensi: "mingguan", frekuensi_sebelumnya: "bulanan", frekuensi_berlaku_mulai: "2026-11-30" });
    const s = computeStatus(r, [], "2026-12-16");
    expect(s.overdue).toBe(80 * 5); // 9 Nov – 13 Dec
  });
});

describe("receipt coverage (§5.3)", () => {
  it("matches the spec example: $120 covers week 1 fully and week 2 short $40", () => {
    const cov = describeCoverage(renter(), [], 120, "2026-11-08");
    expect(cov.weeks).toEqual([
      { start: "2026-11-09", end: "2026-11-15", state: "lunas", remaining: 0 },
      { start: "2026-11-16", end: "2026-11-22", state: "sebagian", remaining: 40 },
    ]);
  });

  it("continues from earlier payments", () => {
    const cov = describeCoverage(renter(), [pay(40)], 120, "2026-11-20");
    expect(cov.weeks).toEqual([
      { start: "2026-11-09", end: "2026-11-15", state: "lunas", remaining: 0 },
      { start: "2026-11-16", end: "2026-11-22", state: "lunas", remaining: 0 },
    ]);
  });
});

describe("overdue streak (§6 cadence)", () => {
  it("starts at the first due date and is not reset by a new period falling due", () => {
    expect(overdueStreakStart(renter(), [], "2026-11-15")).toBeNull();
    expect(overdueStreakStart(renter(), [], "2026-11-16")).toBe("2026-11-16");
    expect(overdueStreakStart(renter(), [], "2026-11-30")).toBe("2026-11-16");
  });

  it("restarts after the renter pays down to zero", () => {
    const payments = [pay(80, "2026-11-18")];
    // Paid week 1 on 18 Nov; week 2 falls due on 23 Nov → fresh streak.
    expect(overdueStreakStart(renter(), payments, "2026-11-24")).toBe("2026-11-23");
  });

  it("opening debt streak starts on the go-live Monday, not before", () => {
    const r = renter({ saldo_awal: -160 });
    expect(overdueStreakStart(r, [], "2026-11-12")).toBe("2026-11-09");
  });

  it("continues through a partial catch-up", () => {
    const payments = [pay(80, "2026-11-25")];
    // Overdue from 16 Nov; on 25 Nov they pay one week but week 2 is still owed.
    expect(overdueStreakStart(renter(), payments, "2026-11-26")).toBe("2026-11-16");
  });
});

describe("dates & timezone", () => {
  it("uses Sydney date including daylight saving", () => {
    // 2026-11-10 14:30 UTC = 11 Nov 01:30 AEDT (UTC+11)
    expect(sydneyDate(new Date("2026-11-10T14:30:00Z"))).toBe("2026-11-11");
    // 2026-06-10 13:30 UTC = 10 Jun 23:30 AEST (UTC+10)
    expect(sydneyDate(new Date("2026-06-10T13:30:00Z"))).toBe("2026-06-10");
  });

  it("billing across the DST change (5 Apr 2026) keeps 7-day weeks", () => {
    const r = renter({ tanggal_masuk: "2026-03-30", mulai_tagih: "2026-03-30" });
    const s = computeStatus(r, [], "2026-04-14");
    expect(s.weeks.map((w) => w.start)).toEqual(["2026-03-30", "2026-04-06", "2026-04-13"]);
    expect(s.overdue).toBe(160);
  });

  it("parses loose dates from chat and the sheet", () => {
    expect(parseLooseDate("3/11", "2026-11-10")).toBe("2026-11-03");
    expect(parseLooseDate("3/11/26", "2026-11-10")).toBe("2026-11-03");
    expect(parseLooseDate("2026-11-03", "2026-11-10")).toBe("2026-11-03");
    expect(parseLooseDate(46329, "2026-11-10")).toBe("2026-11-03");
    expect(parseLooseDate("31/2", "2026-11-10")).toBeNull();
    expect(parseLooseDate("besok", "2026-11-10")).toBeNull();
  });
});

describe("old debt (utang lama)", () => {
  it("is tracked apart from rent: old-debt payments don't pay rent", () => {
    const r = renter({ utang_lama: 200 });
    const s = computeStatus(r, [pay(160), pay(50, "2026-11-10", { untuk: "utang_lama" })], "2026-11-24");
    expect(s.overdue).toBe(0); // the $160 covers two weeks
    expect(s.totalPaid).toBe(160);
    expect(s.oldDebt).toEqual({ total: 200, paid: 50, remaining: 150 });
  });

  it("never makes the renter late on its own", () => {
    const s = computeStatus(renter({ utang_lama: 200 }), [pay(80)], "2026-11-17");
    expect(s.status).toBe("lunas");
    expect(s.oldDebt?.remaining).toBe(200);
  });

  it("is null without old debt", () => {
    expect(computeStatus(renter(), [pay(80)], "2026-11-17").oldDebt).toBeNull();
  });
});
