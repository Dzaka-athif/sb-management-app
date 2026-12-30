import { describe, expect, it } from "vitest";
import { cashHeld } from "./cash";
import { formatCashParts, parseCash } from "./db/schema";
import { fxPayment } from "./test-fixtures";
import type { CashHandover, OtherCash } from "./types";

const handover = (rincian: CashHandover["rincian"], o: Partial<CashHandover> = {}): CashHandover => ({
  id: "T1",
  tanggal: "2026-12-31",
  jumlah: rincian.reduce((s, r) => s + r.jumlah, 0),
  penerima: "Keuangan Staff",
  rincian,
  catatan: "",
  dibuat_pada: "",
  dibatalkan_pada: "",
  ...o,
});
const other: OtherCash = { id: "TL1", penyewa_id: "P1", tanggal: "2026-11-03", jumlah: 20, catatan: "", dibuat_pada: "", dibatalkan_pada: "" };

describe("cashHeld", () => {
  it("counts approved cash and cash from outside the app, not transfers or cancelled payments", () => {
    const r = cashHeld(
      [
        fxPayment("P1", 400, "2026-12-02", { id: "A" }),
        fxPayment("P2", 60, "2026-12-01", { id: "B", untuk: "utang_lama" }),
        fxPayment("P1", 80, "2026-12-03", { metode: "transfer" }),
        fxPayment("P1", 90, "2026-12-03", { status: "ditolak" }),
        fxPayment("P1", 70, "2026-12-03", { status: "menunggu" }),
      ],
      [other],
      [],
    );
    expect(r.items.map((x) => x.id)).toEqual(["TL1", "B", "A"]);
    expect(r.total).toBe(480);
  });

  it("leaves out what was transferred, and counts it again once undone", () => {
    const payments = [fxPayment("P1", 400, "2026-12-02", { id: "A" }), fxPayment("P2", 120, "2026-12-08", { id: "B" })];
    const h = handover([{ id: "A", jumlah: 400 }, { id: "TL1", jumlah: 20 }]);
    expect(cashHeld(payments, [other], [h])).toMatchObject({ total: 120, items: [{ id: "B" }] });
    expect(cashHeld(payments, [other], [{ ...h, dibatalkan_pada: "2026-12-31T01:00:00.000Z" }]).total).toBe(540);
  });

  it("keeps the difference when a payment changes after its transfer", () => {
    const h = [handover([{ id: "A", jumlah: 120 }])];
    expect(cashHeld([fxPayment("P1", 150, "2026-12-02", { id: "A" })], [], h).total).toBe(30);
    expect(cashHeld([fxPayment("P1", 120, "2026-12-02", { id: "A", status: "ditolak" })], [], h).total).toBe(-120);
    // Split into rent and old arrears: the same money, so nothing is left over.
    expect(cashHeld([fxPayment("P1", 100, "2026-12-02", { id: "A" }), fxPayment("P1", 20, "2026-12-02", { id: "A2" })], [], h).total).toBe(0);
  });

  it("adds cents exactly", () => {
    expect(cashHeld([fxPayment("P1", 0.1, "2026-12-02"), fxPayment("P1", 0.2, "2026-12-02")], [], []).total).toBe(0.3);
  });
});

describe("parseCash", () => {
  const row = (rincian: string) => ["T1", "2026-12-31", 420, "Keuangan Staff", rincian, "", "", ""];
  it("reads back what a transfer was made up of", () => {
    const parts = [{ id: "B-1", jumlah: 400 }, { id: "TL-2", jumlah: 19.5 }];
    const r = parseCash({ handovers: [row(formatCashParts(parts))], other: [] }, "2026-12-31");
    expect(r.handovers[0].rincian).toEqual(parts);
    expect(r.warnings).toEqual([]);
  });
  it("reports a row it can't read", () => {
    const r = parseCash({ handovers: [row("B-1=abc")], other: [["TL-1", "P1", "2026-12-31", "x"]] }, "2026-12-31");
    expect(r.handovers).toEqual([]);
    expect(r.warnings).toHaveLength(2);
  });
});
