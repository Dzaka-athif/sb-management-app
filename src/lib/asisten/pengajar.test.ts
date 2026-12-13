import { describe, expect, it } from "vitest";
import { diffDays } from "../dates";
import { parsePengajar, pengajarText, spreadsheetId, type SheetCell, type SheetTab } from "./pengajar";

const serial = (d: string) => diffDays("1899-12-30", d);
const week = (...dates: string[]): SheetCell[] => ["", "", ...dates.map((d) => (d ? serial(d) : ""))];
const DAYS = ["", "", "MONDAY", "TUE", "WED"];

const nov: SheetTab = {
  nama: "Nov",
  rows: [
    ["", "DAILY SCHEDULE"],
    ["", "Minggu: 1", "", "", "Sambung Daerah"],
    week("2026-11-02", "2026-11-03", "2026-11-04"),
    DAYS,
    ["", "Generus GP", "", "pak Gun", "pak Fredy"],
    ["", "Generus  A\n"],
    ["", "Balita", "Mba Ana F", " Mba  Nisa ", "Mba Umi & Mba Tria"],
    [],
    // The real sheet has the leftover as a date cell.
    ["", "Minggu: 4", serial("2025-02-03")],
    week("2026-11-30", "2026-12-01"),
    DAYS,
    ["", "Generus GP", "", "salinan lama"],
  ],
};
const oct: SheetTab = {
  nama: "Oct",
  rows: [["", "Minggu: 5", "3 February"], week("2026-11-02", "2026-11-03", "2026-11-04"), DAYS, ["", "Generus GP", "", "Mas Awal", "mas Fredy"]],
};
const dec: SheetTab = {
  nama: "Dec",
  rows: [["", "Minggu: 1"], week("", "2026-12-01", "2026-12-02"), DAYS, ["", "Generus GP", "", "Mas Irsan"], ["", "Generus A"]],
};

describe("parsePengajar", () => {
  const days = parsePengajar([oct, nov, dec]);
  it("reads a day's classes, with blanks kept and spaces tidied", () => {
    expect(days.get("2026-11-03")).toEqual({
      tanggal: "2026-11-03",
      tab: "Nov",
      kelas: [
        { kelas: "Generus GP", pengajar: "pak Gun" },
        { kelas: "Generus A", pengajar: "" },
        { kelas: "Balita", pengajar: "Mba Nisa" },
      ],
      keterangan: [],
    });
  });
  it("takes the tab of the date's own month, whatever the tab order", () => {
    for (const tabs of [[oct, nov, dec], [dec, nov, oct]]) {
      const d = parsePengajar(tabs);
      expect(d.get("2026-11-04")!.kelas[0].pengajar).toBe("pak Fredy");
      expect(d.get("2026-12-01")!.kelas[0].pengajar).toBe("Mas Irsan");
    }
  });
  it("uses another tab when the month's own has nobody filled in", () => {
    const blank: SheetTab = { nama: "Dec", rows: [["", "Minggu: 1"], week("", "2026-12-01", "2026-12-02"), DAYS, ["", "Generus GP"]] };
    expect(parsePengajar([nov, blank]).get("2026-12-01")!.kelas[0].pengajar).toBe("salinan lama");
  });
  it("keeps remarks above a day, but not the leftover template date", () => {
    expect(days.get("2026-11-04")!.keterangan).toEqual(["Sambung Daerah"]);
    expect(days.get("2026-11-30")!.keterangan).toEqual([]);
    expect(parsePengajar([oct]).get("2026-11-02")!.keterangan).toEqual([]);
  });
  it("spreads a merged remark over its days", () => {
    const merged = { ...nov, rows: nov.rows.map((r, i) => (i === 1 ? ["", "Minggu: 1", "", "TURBA PUSAT"] : r)), merges: [{ startRowIndex: 1, endRowIndex: 2, startColumnIndex: 3, endColumnIndex: 5 }] };
    const d = parsePengajar([merged]);
    expect(["2026-11-02", "2026-11-03", "2026-11-04"].map((t) => d.get(t)!.keterangan)).toEqual([[], ["TURBA PUSAT"], ["TURBA PUSAT"]]);
  });
  it("finds nothing in a sheet laid out differently", () => {
    expect(parsePengajar([{ nama: "Lain", rows: [["Nama", "Nomor"], ["A", 12]] }]).size).toBe(0);
  });
});

describe("pengajarText", () => {
  const days = parsePengajar([oct, nov, dec]);
  it("lists a day, and which classes are still open", () => {
    expect(pengajarText(days, "2026-11-03")).toBe("Selasa, 3 November 2026:\n- Generus GP: pak Gun\n- Balita: Mba Nisa\n- Belum diisi: Generus A");
  });
  it("says which days are empty and which aren't in the sheet", () => {
    const t = pengajarText(days, "2026-12-01", "2026-12-03");
    expect(t).toContain("Tidak ada pengajar yang diisi: Rabu, 2 Desember.");
    expect(t).toContain("Tidak ada di sheet jadwal: Kamis, 3 Desember.");
  });
  it("finds one teacher", () => {
    expect(pengajarText(days, "2026-11-02", "2026-11-04", "umi")).toBe("Rabu, 4 November 2026 (keterangan hari ini di jadwal: Sambung Daerah):\n- Balita: Mba Umi & Mba Tria");
    expect(pengajarText(days, "2026-11-02", "2026-11-04", "Budi")).toBe('Tidak ada "Budi" di jadwal untuk tanggal itu.');
  });
  it("refuses bad dates and caps long ranges", () => {
    expect(pengajarText(days, "besok")).toContain("tidak valid");
    expect(pengajarText(days, "2026-11-04", "2026-11-03")).toContain("lebih awal");
    expect(pengajarText(days, "2026-11-01", "2027-11-01")).toContain("Hanya sampai");
  });
});

describe("spreadsheetId", () => {
  const id = "1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789abcdef";
  it("reads a link or a bare id", () => {
    expect(spreadsheetId(`https://docs.google.com/spreadsheets/d/${id}/edit?gid=1#gid=1`)).toBe(id);
    expect(spreadsheetId(id)).toBe(id);
    expect(spreadsheetId("https://example.com/x")).toBe("");
  });
});
