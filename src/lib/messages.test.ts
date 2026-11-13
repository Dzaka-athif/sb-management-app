import { describe, expect, it } from "vitest";
import { computeStatus, describeCoverage } from "./billing/engine";
import { markReceiptUpdated, receiptTemplateParams, receiptText, reminderTemplateParams, reminderText, renterText, statusReplyText } from "./messages";
import { fxPayment, fxRenter } from "./test-fixtures";

describe("renter message language", () => {
  const today = "2026-11-24";
  it("uses English for renters with bahasa = en", () => {
    const r = fxRenter({ nama: "Omar Khalid", sapaan: "Bapak", bahasa: "en" });
    const s = computeStatus(r, [fxPayment(r.id, 80, "2026-11-10")], today);
    const reminder = reminderText(r, s);
    expect(reminder).toContain("Assalamualaikum wr wb, Brother Omar,");
    expect(reminder).toContain("automated reminder");
    expect(reminder).toContain("Rumah Sabilillah system (automated message)");
    expect(reminder).not.toContain("Pembayaran");
    const status = statusReplyText(r, s, "https://example.test/p");
    expect(status).toContain("Paid up to: 15 Nov 2026");
    expect(status).toContain("Overdue: *$80* (1 week)");
    expect(renterText(r).help).toContain("Type *status*");
  });

  it("stays Indonesian by default, with Indonesian month names", () => {
    const r = fxRenter({ sapaan: "Mbak", nama: "Ratna" });
    const s = computeStatus(r, [], "2026-12-20");
    const status = statusReplyText(r, s, "https://example.test/p");
    expect(status).toContain("Assalamualaikum wr wb, Mbak Ratna,");
    expect(status).toContain("Tunggakan:");
    expect(status).toMatch(/Des 2026/);
  });
});

describe("template parameters", () => {
  it("builds reminder values in the renter's language", () => {
    const en = fxRenter({ nama: "Omar Khalid", sapaan: "Bapak", bahasa: "en" });
    const s = computeStatus(en, [], "2026-11-24");
    expect(reminderTemplateParams(en, s)).toEqual(["Brother Omar", "9 Nov – 22 Nov 2026", "$160"]);
    const id = fxRenter({ nama: "Ratna Sari", sapaan: "Mbak" });
    expect(reminderTemplateParams(id, computeStatus(id, [], "2026-11-24"))[0]).toBe("Mbak Ratna");
  });

  it("builds a one-line receipt status", () => {
    const r = fxRenter({ sapaan: "Mbak", nama: "Ratna", utang_lama: 200 });
    const after = computeStatus(r, [fxPayment(r.id, 80, "2026-11-12")], "2026-11-17");
    expect(receiptTemplateParams(r, 80, "transfer", "2026-11-12", after, false)).toEqual([
      "Mbak Ratna",
      "$80 (transfer)",
      "12 Nov 2026",
      "lunas s/d 15 Nov 2026, tunggakan lama $200",
    ]);
  });
});

describe("cash instructions in help", () => {
  it("tells renters how to report cash, in both languages", () => {
    expect(renterText(fxRenter()).help).toContain("Serahkan uangnya ke Penerobos Sydney 2 (Athif)");
    expect(renterText(fxRenter()).help).toContain("*tunai 120*");
    expect(renterText(fxRenter({ bahasa: "en" })).help).toContain("Hand the money to Penerobos Sydney 2 (Athif)");
    expect(renterText(fxRenter({ bahasa: "en" }), "Pak Budi").cashReported("$120")).toContain("$120");
  });
});

describe("salam and closing", () => {
  it("uses the owner's preferred wording", async () => {
    const { renterText } = await import("./messages");
    const text = renterText({ sapaan: "Mas", nama: "Dzaka (uji coba)", bahasa: "id" }).rejected();
    expect(text).toContain("Assalamualaikum wr wb, Mas Dzaka,");
    expect(text).toContain("Alhamdulillahi jazakumullohu khoiro.");
  });
});

describe("updated receipt", () => {
  it("puts the 'updated' line right after the greeting and keeps the rest", () => {
    const today = "2026-11-13";
    const r = fxRenter({ nama: "Joko", tarif_mingguan: 60, tanggal_masuk: "2026-09-21", mulai_tagih: "2026-09-21" });
    const p = fxPayment(r.id, 480, "2026-11-13", { metode: "transfer" });
    const text = markReceiptUpdated(
      receiptText(r, 480, "transfer", p.tanggal_bayar, describeCoverage(r, [], 480, today), computeStatus(r, [p], today)),
      "id",
    );
    const lines = text.split("\n");
    expect(lines[0]).toBe("Assalamualaikum wr wb, Bapak Joko,");
    expect(lines[2]).toBe("_Kuitansi diperbarui: menggantikan kuitansi sebelumnya._");
    expect(lines[6]).toBe("Pembayaran ini melunasi sewa sampai *15 Nov 2026*.");
    expect(text).toContain("Lunas s/d: 15 Nov 2026");
    expect(text).toContain("21 Sep");
    expect(markReceiptUpdated("Hi", "en")).toBe("_Updated receipt: this replaces the previous one._\n\nHi");
  });
});

describe("receipt 'paid up to' line", () => {
  const today = "2026-11-20";
  const r = fxRenter({ tarif_mingguan: 80, mulai_tagih: "2026-11-09" });
  const receipt = (amount: number, renter = r) => {
    const p = fxPayment(renter.id, amount, today);
    return receiptText(renter, amount, "tunai", today, describeCoverage(renter, [], amount, today), computeStatus(renter, [p], today));
  };
  it("names the last week the payment fully paid, even with a partial week after it", () => {
    expect(receipt(200)).toContain("Pembayaran ini melunasi sewa sampai *22 Nov 2026*.");
    expect(receipt(200)).toContain("kurang $40");
    expect(receipt(160, { ...r, bahasa: "en" })).toContain("This payment pays your rent up to *22 Nov 2026*.");
  });
  it("leaves the line out when no week is fully paid", () => {
    expect(receipt(50)).not.toContain("melunasi sewa sampai");
  });
});
