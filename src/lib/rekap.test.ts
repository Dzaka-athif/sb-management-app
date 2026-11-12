import { describe, expect, it } from "vitest";
import { buildRekapGrid, REKAP_COLORS, rekapWeekColumns } from "./rekap-grid";
import { fxPayment, fxRenter, fxRoom, fxSnapshot } from "./test-fixtures";

const rooms = [
  fxRoom({ id: "K3", rumah: "SB3", nama_kamar: "Kamar 1" }),
  fxRoom({ id: "K7", rumah: "SB7", nama_kamar: "Kamar 2" }),
];
const today = "2026-11-25"; // Wed; current week starts 23 Nov

describe("buildRekapGrid", () => {
  const snap = fxSnapshot({
    rooms,
    renters: [
      fxRenter({ id: "A", nama: "Ahmad", kamar_id: "K7" }),
      fxRenter({ id: "B", nama: "Budi", kamar_id: "K3", mulai_tagih: "2026-11-16", tanggal_masuk: "2026-11-12" }),
      fxRenter({ id: "C", nama: "Citra", kamar_id: "K7", tanggal_keluar: "2026-11-11", status: "keluar" }),
    ],
    payments: [fxPayment("A", 120, "2026-11-10")],
  });
  const grid = buildRekapGrid(snap, today);
  const header = grid[0].map((c) => c.value);

  it("has name/room/rate, one column per week to current + 4, then summary columns", () => {
    expect(header.slice(0, 3)).toEqual(["Nama", "Kamar", "Tarif"]);
    expect(header.slice(3, -4)).toEqual(["9 Nov", "16 Nov", "23 Nov", "30 Nov", "7 Des", "14 Des", "21 Des"]);
    expect(header.slice(-4)).toEqual(["Lunas s/d", "Tunggakan", "Status", "Tunggakan lama"]);
    expect(grid[0].every((c) => c.bold)).toBe(true);
  });

  it("groups by house, SB3 first, with bold house rows; moved-out last", () => {
    const firstCol = grid.map((r) => r[0]?.value);
    expect(firstCol.slice(1, 6)).toEqual(["SB3", "Budi", "SB7", "Ahmad", "Citra"]);
    expect(grid[1][0]).toMatchObject({ bold: true, bg: REKAP_COLORS.house });
  });

  it("colours weeks: paid, partial, unpaid-due, free, not-yet-due", () => {
    const ahmad = grid.find((r) => r[0].value === "Ahmad")!;
    expect(ahmad[3]).toEqual({ value: 80, bg: REKAP_COLORS.paid }); // 9 Nov
    expect(ahmad[4]).toEqual({ value: 40, bg: REKAP_COLORS.partial }); // 16 Nov (due)
    expect(ahmad[5]).toEqual({ value: "", bg: REKAP_COLORS.open }); // 23 Nov (current)
    const budi = grid.find((r) => r[0].value === "Budi")!;
    expect(budi[3].bg).toBe(REKAP_COLORS.free); // before billing start
    expect(budi[4]).toEqual({ value: "", bg: REKAP_COLORS.unpaid }); // 16 Nov due, unpaid
    const citra = grid.find((r) => r[0].value === "Citra")!;
    expect(citra[3].bg).toBe(REKAP_COLORS.unpaid); // charged full week of move-out
    expect(citra[4].bg).toBe(REKAP_COLORS.free); // after move-out
  });

  it("fills summary columns", () => {
    const ahmad = grid.find((r) => r[0].value === "Ahmad")!;
    expect(ahmad.slice(-4).map((c) => c.value)).toEqual(["15 Nov 2026", 40, "Terlambat", ""]);
    const citra = grid.find((r) => r[0].value === "Citra")!;
    expect(citra.at(-2)!.value).toBe("Keluar");
  });

  it("lists renters with an unknown room under 'Lainnya'", () => {
    const g = buildRekapGrid(fxSnapshot({ rooms, renters: [fxRenter({ kamar_id: "X" })] }), today);
    expect(g.map((r) => r[0]?.value)).toContain("Lainnya");
  });
});

describe("rekapWeekColumns", () => {
  it("is empty without renters", () => {
    expect(rekapWeekColumns([], today)).toEqual([]);
  });
});
