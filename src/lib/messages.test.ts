import { describe, expect, it } from "vitest";
import { computeStatus } from "./billing/engine";
import {
  fillTemplate,
  languageChangedText,
  markReceiptUpdated,
  oldDebtReminderText,
  receiptTemplateParams,
  reminderTemplateParams,
  reminderText,
  renterText,
  statusLine,
  statusReplyText,
  templateLink,
  paymentNoticeWithLinks,
} from "./messages";
import { fxPayment, fxRenter } from "./test-fixtures";

describe("renter message language", () => {
  const today = "2026-11-24";
  it("uses English for renters with bahasa = en", () => {
    const r = fxRenter({ nama: "Omar Khalid", sapaan: "Bapak", bahasa: "en" });
    const s = computeStatus(r, [fxPayment(r.id, 80, "2026-11-10")], today);
    const reminder = reminderText(r, s);
    expect(reminder).toContain("Assalamualaikum wr wb, Brother Omar,");
    expect(reminder).toContain("This is an automated reminder from Rumah Sabilillah. The rent payment for 16 Nov – 22 Nov 2026 of $80 has not been recorded yet.");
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
    expect(renterText(fxRenter()).help).toContain("Serahkan uangnya ke Bendahara SB");
    expect(renterText(fxRenter()).help).toContain("*tunai 120*");
    expect(renterText(fxRenter({ bahasa: "en" })).help).toContain("Hand the money to Bendahara SB");
    expect(renterText(fxRenter({ bahasa: "en" }), "Pak Budi").cashReported("$120")).toContain("$120");
  });

  it("uses the configured cash recipient after a language switch", () => {
    expect(languageChangedText(fxRenter({ bahasa: "en" }), "Pak Budi")).toContain("Hand the money to Pak Budi");
    expect(languageChangedText(fxRenter(), "Pak Budi")).toContain("Serahkan uangnya ke Pak Budi");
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
    const params = receiptTemplateParams(r, 480, "transfer", p.tanggal_bayar, computeStatus(r, [p], today), false);
    const text = markReceiptUpdated(fillTemplate("kuitansi_pembayaran", "id", params), "id");
    const lines = text.split("\n");
    expect(lines[0]).toBe("Assalamualaikum wr wb, Bapak Joko,");
    expect(lines[2]).toBe("_Kuitansi diperbarui: menggantikan kuitansi sebelumnya._");
    expect(text).toContain("Status sekarang: lunas s/d 15 Nov 2026.");
    expect(markReceiptUpdated("Hi", "en")).toBe("_Updated receipt: this replaces the previous one._\n\nHi");
  });
});

describe("bot messages match the templates", () => {
  it("fills the template text and builds the same link", () => {
    const r = fxRenter({ id: "P-ABC", nama: "Yoga Pratama", sapaan: "Mas" });
    expect(fillTemplate("kuitansi_pembayaran", "id", ["Mas Yoga", "$80 (transfer)", "14 Nov 2026", "lunas s/d 15 Nov 2026"])).toBe(
      "Assalamualaikum wr wb, Mas Yoga,\n\nPembayaran sebesar $80 (transfer) telah diterima pada 14 Nov 2026.\n\nStatus sekarang: lunas s/d 15 Nov 2026.\n\nAlhamdulillahi jazakumullohu khoiro.",
    );
    expect(templateLink("kuitansi_pembayaran", "en", "https://x.test", r.id)).toEqual({ text: "View rent status", url: "https://x.test/sb-management/penyewa/P-ABC" });
    expect(templateLink("ringkasan_mingguan", "id", "https://x.test")).toEqual({ text: "Lihat ringkasan", url: "https://x.test/sb-management" });
  });

  it("puts the status in the payment notice, and leaves the line out when a value is missing", () => {
    const four = fillTemplate("info_pembayaran", "id", ["Yoga Pratama (SB7 – Kamar Depan 2)", "$80 (transfer)", "14 Nov 2026", "lunas s/d 15 Nov 2026"]);
    expect(four).toContain("Tanggal bayar: 14 Nov 2026\nStatus: lunas s/d 15 Nov 2026\n");
    const three = fillTemplate("info_pembayaran", "id", ["Yoga Pratama (SB7 – Kamar Depan 2)", "$80 (transfer)", "14 Nov 2026"]);
    expect(three).not.toContain("Status");
    expect(three).toContain("Tanggal bayar: 14 Nov 2026\n\nPesan otomatis");
  });

  it("puts the status in the new-payment alert to admins", () => {
    const four = fillTemplate("notifikasi_admin", "id", ["Yoga Pratama (SB7 – Kamar Depan 2)", "$80", "14 Nov 2026", "lunas s/d 15 Nov 2026"]);
    expect(four).toContain("Tanggal bayar: 14 Nov 2026\nStatus: lunas s/d 15 Nov 2026\n\nDetailnya");
  });

  it("always shows lunas s/d to staff, also for an old-debt payment", () => {
    const r = fxRenter({ utang_lama: 300 });
    const after = computeStatus(r, [fxPayment(r.id, 100, "2026-11-12", { untuk: "utang_lama" })], "2026-11-14");
    expect(statusLine(after, "id", false)).toBe("lunas s/d 8 Nov 2026, tunggakan lama $200");
    expect(statusLine(after, "id", true)).toBe("sisa tunggakan lama $200");
  });
});

describe("old-debt reminder", () => {
  it("matches the template text in both languages", () => {
    const old = { total: 1660, paid: 160, remaining: 1500 };
    expect(oldDebtReminderText(fxRenter({ nama: "Bima Santosa", sapaan: "Mas" }), old)).toBe(
      "Assalamualaikum wr wb, Mas Bima,\n\nIni pengingat bulanan dari Rumah Sabilillah. Sisa tunggakan lama yang belum dibayar sebesar $1,500 (dari total $1,660).\n\nMinggu mana saja yang belum dibayar bisa dilihat di halaman status lewat tombol di bawah.\n\nCicilan bisa ditransfer kapan saja. Mohon kirim bukti transfer ke nomor ini agar tercatat, atau abaikan pesan ini apabila sudah membayar tunai kepada pengurus.\n\nAlhamdulillahi jazakumullohu khoiro.",
    );
    const en = oldDebtReminderText(fxRenter({ nama: "Omar Khalid", sapaan: "Bapak", bahasa: "en" }), { total: 400, paid: 0, remaining: 400 });
    expect(en).toContain("Your remaining old arrears are $400 (of $400 in total).");
    expect(templateLink("pengingat_tunggakan_lama", "en", "https://x.test", "P-ABC")).toEqual({ text: "View status", url: "https://x.test/sb-management/penyewa/P-ABC" });
  });
});

describe("payment notice with links", () => {
  it("adds the renter's page, then the reader's own list link marked as theirs", () => {
    const text = paymentNoticeWithLinks("Pembayaran diterima.", { text: "Lihat status penyewa", url: "https://x.test/r" }, "Pak Harun", "https://x.test/l");
    expect(text).toBe("Pembayaran diterima.\n\nLihat status penyewa:\nhttps://x.test/r\n\nDaftar semua penyewa (link khusus Pak Harun, mohon jangan diteruskan):\nhttps://x.test/l");
  });
});
