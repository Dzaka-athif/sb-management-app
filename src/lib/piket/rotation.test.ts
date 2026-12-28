import { describe, expect, it } from "vitest";
import { nameKey } from "./people";
import {
  bersihGroupFor,
  formatCursor,
  fridaysOf,
  jumatStateBefore,
  khotbahMonthsReady,
  parseCursor,
  planJumatFor,
  planJumatWeek,
} from "./rotation";
import { parsePiket } from "./schema";
import { buildPiketSeed } from "./seed";
import type { PiketData, PiketRecord } from "./types";

const TODAY = "2026-11-14";

function seedData(): PiketData {
  return parsePiket(buildPiketSeed(), TODAY);
}

function record(over: Partial<PiketRecord>): PiketRecord {
  return {
    id: "X",
    jenis: "jumat",
    tanggal: "2026-11-20",
    grup: "",
    anggota: [],
    posisi_awal: "",
    ditunda_awal: [],
    posisi_akhir: "",
    ditunda_akhir: [],
    dilewati: [],
    ditandai: [],
    status: "terkirim",
    dibuat_pada: "",
    diberitahu_pada: "",
    diingatkan_pada: "",
    dikirim_pada: "",
    catatan: "",
    pengingat: "",
    ...over,
  };
}

/** Plan a Friday and save it as a sent week, like the jobs do. */
function step(data: PiketData, friday: string, marked: string[] = []) {
  const w = planJumatFor(data, friday, marked);
  data.records.push(
    record({
      tanggal: friday,
      anggota: w.team,
      posisi_awal: formatCursor(w.cursorBefore),
      ditunda_awal: w.deferredBefore,
      posisi_akhir: formatCursor(w.cursorAfter),
      ditunda_akhir: w.deferredAfter,
    }),
  );
  return w;
}

const set = (...names: string[]) => new Set(names.map(nameKey));

describe("seed data", () => {
  it("parses the rosters without warnings", () => {
    const d = seedData();
    expect(d.warnings).toEqual([]);
    expect(d.jumatGroups).toHaveLength(22);
    expect(d.jumatGroups[21].anggota).toEqual(["Hilman", "Ikhsan", "Johan", "Bima"]);
    expect(d.bersihGroups).toHaveLength(16);
    expect(d.bersihGroups[11]).toEqual({ grup: 12, leader: "Eko", anggota: ["Aldi", "Danang", "Eben", "Benny"] });
    expect(d.settings.modeUji).toBe(true);
  });
});

describe("Jumat queue from today's real state", () => {
  it("20 Nov is group 17; Pandu is muadzin so he moves to next week and Surya fills in", () => {
    const d = seedData();
    const w = step(d, "2026-11-20");
    expect(w.team).toEqual(["Miko", "Rizky", "Surya"]);
    expect(w.grup).toBe("17, 18");
    expect(w.deferredAfter).toEqual(["Pandu"]);
    expect(formatCursor(w.cursorAfter)).toBe("18:2");
  });

  it("27 Nov starts with Pandu, then the rest of group 18; 4 Dec is group 19 again", () => {
    const d = seedData();
    step(d, "2026-11-20");
    const w27 = step(d, "2026-11-27");
    expect(w27.team).toEqual(["Pandu", "Tomi", "Usman"]);
    expect(w27.deferredAfter).toEqual([]);
    const w4 = step(d, "2026-12-04");
    expect(w4.team).toEqual(["Wawan", "Yanto", "Zulfan"]);
  });

  it("someone away is skipped and the shift carries forward", () => {
    const d = seedData();
    d.away.push({ nama: "Wawan", dari: "2026-12-01", sampai: "2026-12-10", catatan: "" });
    step(d, "2026-11-20");
    step(d, "2026-11-27");
    expect(step(d, "2026-12-04").team).toEqual(["Yanto", "Zulfan", "Ardi"]);
    expect(step(d, "2026-12-11").team).toEqual(["Benny", "Dedi", "Edo"]);
    expect(step(d, "2026-12-18").team).toEqual(["Ferry", "Guntur", "Hilman"]);
  });

  it("someone away waits for the next full cycle (not owed a turn)", () => {
    const w = planJumatWeek({
      groups: [
        { grup: 1, anggota: ["A", "B", "C"] },
        { grup: 2, anggota: ["D", "E", "F"] },
      ],
      cursor: { grup: 1, idx: 0 },
      deferred: [],
      unavailable: set("B"),
      clash: set(),
    });
    expect(w.team).toEqual(["A", "C", "D"]);
    expect(w.skipped).toEqual(["B"]);
    expect(w.deferredAfter).toEqual([]);
  });

  it("takes as many people as the group whose turn it is (group 22 has 4)", () => {
    const d = seedData();
    d.settings.jumatMulai = { tanggal: "2026-11-20", grup: 22, urutan: 1 };
    d.khotbah = [];
    const w = step(d, "2026-11-20");
    expect(w.headcount).toBe(4);
    expect(w.team).toEqual(["Hilman", "Ikhsan", "Johan", "Bima"]);
  });

  it("wraps from group 22 back to group 1", () => {
    const d = seedData();
    d.settings.jumatMulai = { tanggal: "2026-11-20", grup: 22, urutan: 3 };
    d.khotbah = [];
    const w = step(d, "2026-11-20");
    expect(w.team).toEqual(["Johan", "Bima", "Andra", "Bayu"]);
    expect(formatCursor(w.cursorAfter)).toBe("1:3");
  });

  it("marking someone unavailable recomputes the same week from the same start", () => {
    const d = seedData();
    const w = planJumatFor(d, "2026-11-20", ["Rizky"]);
    expect(w.team).toEqual(["Miko", "Surya", "Tomi"]);
    expect(w.skipped).toEqual(["Rizky"]);
    expect(w.deferredAfter).toEqual(["Pandu"]);
  });

  it("a deferred person who clashes again stays deferred", () => {
    const w = planJumatWeek({
      groups: [
        { grup: 1, anggota: ["A", "B", "C"] },
        { grup: 2, anggota: ["D", "E", "F"] },
      ],
      cursor: { grup: 2, idx: 0 },
      deferred: ["A"],
      unavailable: set(),
      clash: set("A"),
    });
    expect(w.team).toEqual(["D", "E", "F"]);
    expect(w.deferredAfter).toEqual(["A"]);
  });

  it("matches khotib/muadzin typed with a title", () => {
    const d = seedData();
    d.khotbah.find((k) => k.tanggal === "2026-11-20")!.muadzin = "Mas Pandu";
    expect(planJumatFor(d, "2026-11-20").deferredAfter).toEqual(["Pandu"]);
  });

  it("cursor text round-trips", () => {
    expect(parseCursor("17:2")).toEqual({ grup: 17, idx: 1 });
    expect(formatCursor({ grup: 3, idx: 0 })).toBe("3:1");
    expect(parseCursor("x")).toBeNull();
  });

  it("starts from the settings when there's no earlier week", () => {
    const d = seedData();
    expect(jumatStateBefore(d.records, d.settings, "2026-11-20")).toEqual({ cursor: { grup: 17, idx: 0 }, deferred: [] });
  });
});

describe("cleanup rotation", () => {
  it("21/22 Nov is group 12, then 13 … 16, then back to 1", () => {
    const d = seedData();
    const order: number[] = [];
    let sat = "2026-11-21";
    for (let i = 0; i < 6; i++) {
      const g = bersihGroupFor(d.bersihGroups, d.records, d.settings, sat)!;
      order.push(g.grup);
      d.records.push(record({ jenis: "bersih", tanggal: sat, grup: String(g.grup) }));
      const [y, m, day] = sat.split("-").map(Number);
      sat = new Date(Date.UTC(y, m - 1, day + 7)).toISOString().slice(0, 10);
    }
    expect(order).toEqual([12, 13, 14, 15, 16, 1]);
  });
});

describe("khotbah months", () => {
  it("lists Fridays", () => {
    expect(fridaysOf("2026-12")).toEqual(["2026-12-04", "2026-12-11", "2026-12-18", "2026-12-25"]);
  });

  it("November is already announced; December becomes ready once every Friday is filled", () => {
    const d = seedData();
    expect(khotbahMonthsReady(d.khotbah, d.records, TODAY)).toEqual([]);
    for (const k of d.khotbah.filter((x) => x.tanggal.startsWith("2026-12"))) {
      k.khotib = "Pak Ramli";
      k.muadzin = "Mas Vino";
    }
    expect(khotbahMonthsReady(d.khotbah, d.records, TODAY)).toEqual(["2026-12"]);
  });
});
