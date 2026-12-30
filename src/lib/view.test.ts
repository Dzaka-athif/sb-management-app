import { describe, expect, it } from "vitest";
import { fxPayment, fxRenter, fxRoom, fxSnapshot } from "./test-fixtures";
import type { HistoryWeek } from "./types";
import { parseCore } from "./db/schema";
import { buildOverview, sheetWarningEn } from "./view";

const TODAY = "2026-12-12"; // a Saturday; the current week starts 2026-12-07

function hist(minggu: string, overrides: Partial<HistoryWeek> = {}): HistoryWeek {
  return { penyewa_id: "P1", minggu, tarif: 80, dibayar: 80, status: "lunas", tanggal_bayar: null, catatan: "", ...overrides };
}

describe("sheetWarningEn", () => {
  it("puts every kind of Sheet warning in English", () => {
    const { warnings } = parseCore(
      {
        Kamar: [["", "SB9", "", "x", ""]],
        Penyewa: [
          ["P1", "Umar", "", "", "K1", 80, "mingguan", "2026-11-09"],
          ["P1", "Umar", "", "", "K1", 80, "mingguan", "bukan"],
          ["P1", "Umar", "", "", "K1", 80, "mingguan", "2026-11-09"],
        ],
        Pembayaran: [["B1", "P9", "2026-11-09", 80]],
      },
      TODAY,
    );
    expect(warnings.map((w) => sheetWarningEn(w.message))).toEqual([
      'id is empty; rumah isn\'t valid: "SB9"; nama_kamar is empty; tarif_mingguan isn\'t a number: "x"',
      'tanggal_masuk isn\'t a date: "bukan"',
      "duplicate id: P1",
      "payment B1: penyewa_id P9 not found",
    ]);
  });
});

describe("buildOverview recentWeeks", () => {
  it("fills the weeks before billing started from the old sheet", () => {
    // Entered at go-live: lived there long before, billed by the app from 16 Nov.
    const renter = fxRenter({ tanggal_masuk: "2025-01-06", mulai_tagih: "2026-11-16" });
    const history = ["2026-10-12", "2026-10-19", "2026-10-26", "2026-11-02", "2026-11-09"].map((m) => hist(m));
    history[1] = hist("2026-10-19", { status: "belum", dibayar: 0 });
    // A stray sheet row for a week the app already bills is ignored.
    history.push(hist("2026-11-16", { status: "belum", dibayar: 0 }));
    const payments = [fxPayment("P1", 320, "2026-11-16")];
    const { rows } = buildOverview(fxSnapshot({ renters: [renter], rooms: [fxRoom()], payments }), TODAY, history);
    const weeks = rows[0].recentWeeks;
    expect(weeks.map((w) => w.start)).toEqual([
      "2026-10-19", "2026-10-26", "2026-11-02", "2026-11-09",
      "2026-11-16", "2026-11-23", "2026-11-30", "2026-12-07",
    ]);
    expect(weeks.map((w) => w.state)).toEqual(["belum", "lunas", "lunas", "lunas", "lunas", "lunas", "lunas", "lunas"]);
  });

  it("does not change what is owed", () => {
    const renter = fxRenter({ tanggal_masuk: "2025-01-06", mulai_tagih: "2026-11-16" });
    const snap = fxSnapshot({ renters: [renter], rooms: [fxRoom()] });
    const without = buildOverview(snap, TODAY).rows[0];
    const withHistory = buildOverview(snap, TODAY, [hist("2026-11-09", { status: "belum", dibayar: 0 })]).rows[0];
    expect({ ...withHistory, recentWeeks: [] }).toEqual({ ...without, recentWeeks: [] });
    expect(withHistory.recentWeeks[0]).toMatchObject({ start: "2026-11-09", state: "belum" });
  });

  it("shows the free days after a mid-week move-in, and nothing before it", () => {
    const renter = fxRenter({ tanggal_masuk: "2026-11-05", mulai_tagih: "2026-11-09" });
    const { rows } = buildOverview(fxSnapshot({ renters: [renter], rooms: [fxRoom()] }), TODAY);
    expect(rows[0].recentWeeks[0]).toMatchObject({ start: "2026-11-05", state: "gratis" });
    expect(rows[0].recentWeeks.map((w) => w.start).slice(1)).toEqual(["2026-11-09", "2026-11-16", "2026-11-23", "2026-11-30", "2026-12-07"]);
  });
});
