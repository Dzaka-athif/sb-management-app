import { describe, expect, it } from "vitest";
import { adminDigestTemplateParams, isDigestDay, isOldDebtReminderDay, planOldDebtReminders, planReminders, reminderDue } from "./reminders-plan";
import { fxPayment, fxRenter, fxRoom, fxSnapshot } from "./test-fixtures";
import type { ReminderLog } from "./types";

function log(overrides: Partial<ReminderLog>): ReminderLog {
  return {
    id: "R1",
    penyewa_id: "P1",
    tanggal: "2026-11-16",
    jenis: "pengingat",
    jumlah: 80,
    periode: "",
    status: "terkirim",
    catatan: "",
    dibuat_pada: "",
    ...overrides,
  };
}

describe("reminderDue cadence", () => {
  const start = "2026-11-16"; // Monday
  it.each([
    ["2026-11-15", false],
    ["2026-11-16", true], // day 0
    ["2026-11-17", true], // day 1
    ["2026-11-18", true], // day 2
    ["2026-11-19", false],
    ["2026-11-22", false],
    ["2026-11-23", true], // day 7
    ["2026-11-24", false],
    ["2026-11-30", true], // day 14
    ["2026-12-07", true], // day 21
    ["2026-12-08", false],
  ])("%s → %s", (today, expected) => {
    expect(reminderDue(start, today)).toBe(expected);
  });
});

describe("planReminders", () => {
  const room = fxRoom();

  it("reminds an overdue renter on day 0, 1, 2 and weekly", () => {
    const snap = fxSnapshot({ rooms: [room], renters: [fxRenter()] });
    for (const d of ["2026-11-16", "2026-11-17", "2026-11-18", "2026-11-23"]) {
      expect(planReminders(snap, [], d).toSend.map((x) => x.renter.id)).toEqual(["P1"]);
    }
    const off = planReminders(snap, [], "2026-11-19");
    expect(off.toSend).toHaveLength(0);
    expect(off.skipped[0].reason).toMatch(/hari ke-3/);
  });

  it("includes newly due periods in the amount without restarting the burst", () => {
    const snap = fxSnapshot({ rooms: [room], renters: [fxRenter()] });
    // 24 Nov: day 8 of the streak that started 16 Nov → not a reminder day,
    // even though a second week fell due on 23 Nov.
    expect(planReminders(snap, [], "2026-11-24").toSend).toHaveLength(0);
    const day14 = planReminders(snap, [], "2026-11-30").toSend[0];
    expect(day14.status.overdue).toBe(240);
    expect(day14.periode).toBe("9 Nov – 29 Nov 2026");
  });

  it("does not remind renters who are paid up (silently)", () => {
    const snap = fxSnapshot({ renters: [fxRenter()], payments: [fxPayment("P1", 80, "2026-11-15")] });
    const plan = planReminders(snap, [], "2026-11-16");
    expect(plan.toSend).toHaveLength(0);
    expect(plan.skipped).toHaveLength(0);
  });

  it("pauses while a payment is pending approval", () => {
    const snap = fxSnapshot({
      renters: [fxRenter()],
      payments: [fxPayment("P1", 80, "2026-11-16", { status: "menunggu" })],
    });
    const plan = planReminders(snap, [], "2026-11-16");
    expect(plan.toSend).toHaveLength(0);
    expect(plan.skipped[0].reason).toMatch(/menunggu/);
  });

  it("never reminds moved-out renters", () => {
    const snap = fxSnapshot({ renters: [fxRenter({ tanggal_keluar: "2026-11-12", status: "keluar" })] });
    const plan = planReminders(snap, [], "2026-11-16");
    expect(plan.toSend).toHaveLength(0);
    expect(plan.skipped[0].reason).toBe("sudah keluar");
  });

  it("does not send twice on the same day, but retries after a failure", () => {
    const snap = fxSnapshot({ renters: [fxRenter()] });
    expect(planReminders(snap, [log({})], "2026-11-16").toSend).toHaveLength(0);
    expect(planReminders(snap, [log({ status: "gagal" })], "2026-11-16").toSend).toHaveLength(1);
    expect(planReminders(snap, [log({ tanggal: "2026-11-16" })], "2026-11-17").toSend).toHaveLength(1);
  });

  it("starts a fresh cadence after paying down to zero", () => {
    const snap = fxSnapshot({ renters: [fxRenter()], payments: [fxPayment("P1", 80, "2026-11-18")] });
    // Week 2 falls due 23 Nov → new streak: 23, 24, 25 Nov.
    const plan = planReminders(snap, [], "2026-11-25");
    expect(plan.toSend[0]).toMatchObject({ streakStart: "2026-11-23", day: 2 });
  });

  it("skips renters without a WhatsApp number", () => {
    const snap = fxSnapshot({ renters: [fxRenter({ no_wa: "" })] });
    expect(planReminders(snap, [], "2026-11-16").skipped[0].reason).toMatch(/WA/);
  });
});

describe("admin digest", () => {
  it("runs on Mondays only", () => {
    expect(isDigestDay("2026-11-16")).toBe(true);
    expect(isDigestDay("2026-11-17")).toBe(false);
    expect(isDigestDay("2026-11-15")).toBe(false);
  });

  it("fills the ringkasan_mingguan template on one line per value", () => {
    const snap = fxSnapshot({
      rooms: [fxRoom()],
      renters: [fxRenter(), fxRenter({ id: "P2", nama: "Siti Rahmawati", sapaan: "Ibu" })],
      payments: [fxPayment("P2", 80, "2026-11-15"), fxPayment("P2", 50, "2026-11-23", { status: "menunggu" })],
    });
    const params = adminDigestTemplateParams(snap, "2026-11-23");
    expect(params).toHaveLength(4);
    expect(params[1]).toBe("Ahmad Fauzi (SB7) $160, 2 mgg; Siti Rahmawati (SB7) $80, 1 mgg");
    expect(params[2]).toBe("$240");
    expect(params[3]).toBe("1 pembayaran ($50)");
    expect(params.some((p) => p.includes("\n"))).toBe(false);
    expect(adminDigestTemplateParams(fxSnapshot({ renters: [fxRenter()] }), "2026-11-09").slice(1)).toEqual([
      "tidak ada",
      "$0",
      "tidak ada",
    ]);
  });
});

describe("monthly old-debt reminder", () => {
  const room = fxRoom();
  // Moved out, no rent left, $1,660 old debt with $160 paid off.
  const hafed = fxRenter({
    id: "P9",
    nama: "Bima Santosa",
    sapaan: "Mas",
    no_wa: "61400000026",
    mulai_tagih: "2026-06-15",
    tanggal_keluar: "2026-06-14",
    status: "keluar",
    utang_lama: 1660,
  });
  const paid = fxPayment("P9", 160, "2026-11-19", { untuk: "utang_lama" });

  it("goes out on the 1st only", () => {
    expect(isOldDebtReminderDay("2026-12-01")).toBe(true);
    expect(isOldDebtReminderDay("2026-12-02")).toBe(false);
    expect(isOldDebtReminderDay("2026-11-30")).toBe(false);
  });

  it("includes renters who moved out, with what is left", () => {
    const snap = fxSnapshot({ rooms: [room], renters: [hafed, fxRenter({ id: "P2" })], payments: [paid] });
    const plan = planOldDebtReminders(snap, [], "2026-12-01");
    expect(plan.toSend.map((x) => [x.renter.id, x.oldDebt.remaining, x.oldDebt.total])).toEqual([["P9", 1500, 1660]]);
  });

  it("leaves out paid-off debt, missing numbers, pending payments and a reminder already sent this month", () => {
    const paidOff = fxRenter({ id: "P3", utang_lama: 200 });
    const noPhone = fxRenter({ id: "P4", no_wa: "", utang_lama: 100 });
    const pending = fxRenter({ id: "P5", utang_lama: 100 });
    const snap = fxSnapshot({
      rooms: [room],
      renters: [hafed, paidOff, noPhone, pending],
      payments: [fxPayment("P3", 200, "2026-11-01", { untuk: "utang_lama" }), fxPayment("P5", 50, "2026-11-30", { status: "menunggu", untuk: "utang_lama" })],
    });
    const sent = log({ penyewa_id: "P9", tanggal: "2026-12-01", jenis: "pengingat_utang_lama" });
    const plan = planOldDebtReminders(snap, [sent], "2026-12-01");
    expect(plan.toSend).toHaveLength(0);
    expect(Object.fromEntries(plan.skipped.map((x) => [x.id, x.reason]))).toEqual({
      P9: "tunggakan lama: sudah dikirim bulan ini",
      P4: "tunggakan lama: nomor WA kosong",
      P5: "tunggakan lama: ada pembayaran menunggu verifikasi",
    });
    // Last month's reminder doesn't block this month's.
    const lastMonth = log({ penyewa_id: "P9", tanggal: "2026-11-01", jenis: "pengingat_utang_lama" });
    expect(planOldDebtReminders(snap, [lastMonth], "2026-12-01").toSend.map((x) => x.renter.id)).toEqual(["P9"]);
  });
});
