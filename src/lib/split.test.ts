import { describe, expect, it } from "vitest";
import { computeStatus } from "./billing/engine";
import { mentionsOldDebt, movedOutOldDebtPart, oldDebtPartFromMessage, recentSplittablePayment, recentTexts } from "./split";
import { fxPayment, fxRenter } from "./test-fixtures";

const today = "2026-11-19";
const hafed = fxRenter({ id: "P9", mulai_tagih: "2026-06-15", tanggal_keluar: "2026-06-14", status: "keluar", utang_lama: 1660 });

describe("moved-out renter with no rent due", () => {
  it("sends the whole transfer to the old debt, capped at what is left", () => {
    expect(movedOutOldDebtPart(computeStatus(hafed, [], today), 160)).toBe(160);
    const nearlyDone = [fxPayment("P9", 1600, "2026-11-01", { untuk: "utang_lama" })];
    expect(movedOutOldDebtPart(computeStatus(hafed, nearlyDone, today), 160)).toBe(60);
  });

  it("leaves the choice to the AI for active renters, unpaid final rent, or no old debt", () => {
    expect(movedOutOldDebtPart(computeStatus(fxRenter({ utang_lama: 300 }), [], today), 200)).toBeNull();
    const owesLastWeeks = fxRenter({ id: "P8", mulai_tagih: "2026-10-05", tanggal_keluar: "2026-10-25", status: "keluar", utang_lama: 100 });
    expect(movedOutOldDebtPart(computeStatus(owesLastWeeks, [], today), 80)).toBeNull();
    expect(movedOutOldDebtPart(computeStatus({ ...hafed, utang_lama: 0 }, [], today), 160)).toBeNull();
  });
});


describe("reading the split from the renter's message", () => {
  it.each([
    ["100 sewa 100 nyicil", 200, 100],
    ["sewa 100, nyicil 100", 200, 100],
    ["$100 untuk sewa dan $100 untuk cicilan", 200, 100],
    ["Assalamualaikum mas, saya baru mulai tf cicil utang sb 7 lagi", 160, 160],
    ["sewa 150 sisanya utang", 200, 50],
    ["utang 40", 120, 40],
    ["cicil 500", 160, 160], // never more than the transfer
    ["rent 80 + old debt 40", 120, 40],
    ["sewa 100 nyicil 100", 200, 100],
    ["sewa 120 utang 80", 200, 80],
  ])("%s (of $%s) → $%s for the old debt", (text, total, part) => {
    expect(oldDebtPartFromMessage(text, total)).toBe(part);
  });

  it("says nothing when the old debt isn't mentioned", () => {
    expect(mentionsOldDebt("sewa 2 minggu")).toBe(false);
    expect(oldDebtPartFromMessage("sewa 2 minggu", 200)).toBeNull();
    expect(oldDebtPartFromMessage("Assalamualaikum, sudah transfer ya", 200)).toBeNull();
  });

  it("collects the renter's texts from the last 10 minutes before the screenshot", () => {
    const now = Date.parse("2026-11-19T08:16:00Z");
    const log = (isi: string, at: string, extra: object = {}) => ({ arah: "masuk", jenis: "text", no_wa: "61400000024", isi, dibuat_pada: at, ...extra });
    const logs = [
      log("too old", "2026-11-19T08:00:00Z"),
      log("100 sewa 100 nyicil", "2026-11-19T08:12:00Z"),
      log("[gambar]", "2026-11-19T08:15:00Z", { jenis: "image" }),
      log("someone else", "2026-11-19T08:14:00Z", { no_wa: "61400000000" }),
      log("from the bot", "2026-11-19T08:14:30Z", { arah: "keluar" }),
    ];
    expect(recentTexts(logs, (a, b) => a === b, "61400000024", now)).toEqual(["100 sewa 100 nyicil"]);
  });
});

describe("which payment a follow-up message re-splits", () => {
  const now = Date.parse("2026-11-19T08:20:00Z");
  const p = (id: string, at: string, extra: object = {}) => fxPayment("P9", 200, "2026-11-19", { id, sumber: "wa", status: "disetujui", dibuat_pada: at, ...extra });
  it("takes the newest approved WhatsApp payment from the last 15 minutes, never the old-debt half of a split", () => {
    const payments = [
      p("B-OLD", "2026-11-19T07:50:00Z"),
      p("B-MAIN", "2026-11-19T08:15:00Z"),
      p("B-HALF", "2026-11-19T08:15:01Z", { catatan: "bagian tunggakan lama dari B-MAIN", untuk: "utang_lama" }),
      p("B-WEB", "2026-11-19T08:16:00Z", { sumber: "web" }),
      p("B-OTHER", "2026-11-19T08:17:00Z", { penyewa_id: "P1" }),
    ];
    expect(recentSplittablePayment(payments, "P9", now)?.id).toBe("B-MAIN");
    expect(recentSplittablePayment(payments.slice(0, 1), "P9", now)).toBeNull();
  });
});
