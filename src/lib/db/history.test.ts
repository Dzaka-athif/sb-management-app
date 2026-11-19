import { describe, expect, it } from "vitest";
import { parseHistory } from "./schema";

describe("old-sheet history rows (RiwayatSewa)", () => {
  it("reads weeks, moves a Sunday to its Monday, and skips bad or blank rows", () => {
    const rows = parseHistory(
      [
        ["P1", "2024-05-05", 60, 60, "lunas", "2024-05-06", ""], // Sunday → Monday 29 Apr
        ["P1", "2025-01-27", 80, 20, "sebagian", "", "60 belum"],
        ["P1", "2025-02-03", "", "", "tidak_tinggal", "", "(pulang)"],
        [],
        ["P1", "2025-02-10", 80, 0, "lunas?", "", ""],
      ],
      "2026-11-19",
    );
    expect(rows).toEqual([
      { penyewa_id: "P1", minggu: "2024-04-29", tarif: 60, dibayar: 60, status: "lunas", tanggal_bayar: "2024-05-06", catatan: "" },
      { penyewa_id: "P1", minggu: "2025-01-27", tarif: 80, dibayar: 20, status: "sebagian", tanggal_bayar: null, catatan: "60 belum" },
      { penyewa_id: "P1", minggu: "2025-02-03", tarif: 0, dibayar: 0, status: "tidak_tinggal", tanggal_bayar: null, catatan: "(pulang)" },
    ]);
  });
});
