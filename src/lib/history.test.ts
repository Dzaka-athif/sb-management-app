import { describe, expect, it } from "vitest";
import { applyOldDebtPayments } from "./history";
import { fxPayment } from "./test-fixtures";
import type { HistoryWeek } from "./types";

const wk = (minggu: string, status: HistoryWeek["status"], tarif = 80, dibayar = 0): HistoryWeek => ({
  penyewa_id: "P9",
  minggu,
  tarif,
  dibayar: status === "lunas" ? tarif : dibayar,
  status,
  tanggal_bayar: null,
  catatan: "",
});

// Bima-like: 19 Jan partly paid ($60 left), then unpaid weeks.
const history = [
  wk("2026-01-12", "lunas"),
  wk("2026-01-19", "sebagian", 80, 20),
  wk("2026-01-26", "tidak_tinggal", 0),
  wk("2026-02-02", "belum"),
  wk("2026-02-09", "belum"),
  wk("2026-02-16", "dibebaskan"),
  wk("2026-02-23", "belum"),
];

describe("old-debt payments fill the unpaid history weeks", () => {
  it("pays the oldest unpaid week first and leaves paid, away and waived weeks alone", () => {
    const out = applyOldDebtPayments(history, [fxPayment("P9", 160, "2026-11-19", { untuk: "utang_lama" })]);
    expect(out.map((w) => [w.minggu, w.status, w.dibayar])).toEqual([
      ["2026-01-12", "lunas", 80],
      ["2026-01-19", "lunas", 80],
      ["2026-01-26", "tidak_tinggal", 0],
      ["2026-02-02", "lunas", 80],
      ["2026-02-09", "sebagian", 20],
      ["2026-02-16", "dibebaskan", 0],
      ["2026-02-23", "belum", 0],
    ]);
    expect(out[1].tanggal_bayar).toBe("2026-11-19");
  });

  it("ignores rent payments and unapproved ones, and spreads payments in date order", () => {
    const out = applyOldDebtPayments(history, [
      fxPayment("P9", 80, "2026-12-03", { untuk: "utang_lama" }),
      fxPayment("P9", 60, "2026-11-19", { untuk: "utang_lama" }),
      fxPayment("P9", 500, "2026-11-20", { untuk: "sewa" }),
      fxPayment("P9", 500, "2026-11-21", { untuk: "utang_lama", status: "menunggu" }),
    ]);
    expect(out[1]).toMatchObject({ status: "lunas", tanggal_bayar: "2026-11-19", dibayar_cicilan: ["2026-11-19"] });
    expect(out[3]).toMatchObject({ status: "lunas", tanggal_bayar: "2026-12-03", dibayar_cicilan: ["2026-12-03"] });
    expect(out[4].status).toBe("belum");
  });

  it("stops when the unpaid weeks run out", () => {
    const out = applyOldDebtPayments(history, [fxPayment("P9", 5000, "2026-11-19", { untuk: "utang_lama" })]);
    expect(out.filter((w) => w.status === "belum" || w.status === "sebagian")).toHaveLength(0);
    expect(out.reduce((s, w) => s + w.dibayar, 0)).toBe(80 + 80 + 80 + 80 + 80);
  });
});
