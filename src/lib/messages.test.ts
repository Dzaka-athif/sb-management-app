import { describe, expect, it } from "vitest";
import { computeStatus } from "./billing/engine";
import { reminderText, renterText, statusReplyText } from "./messages";
import { fxPayment, fxRenter } from "./test-fixtures";

describe("renter message language", () => {
  const today = "2026-11-24";
  it("uses English for renters with bahasa = en", () => {
    const r = fxRenter({ nama: "Omar Khalid", sapaan: "Bapak", bahasa: "en" });
    const s = computeStatus(r, [fxPayment(r.id, 80, "2026-11-10")], today);
    const reminder = reminderText(r, s);
    expect(reminder).toContain("Assalamu'alaikum Brother Omar,");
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
    expect(status).toContain("Assalamu'alaikum Mbak Ratna,");
    expect(status).toContain("Tunggakan:");
    expect(status).toMatch(/Des 2026/);
  });
});
