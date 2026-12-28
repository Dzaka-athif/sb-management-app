import { describe, expect, it } from "vitest";
import { mergeEdits, planEdits, type SheetEdit, type Table, tableText } from "./sheet-edit";
import { type AsistenSheet, parseSheet, plainSheets, sheetLines, sheetRow, sheetsFor, ownToolLines, withOldLinks, withOwnSheets } from "./sheet-list";

const link = (c: string) => `https://docs.google.com/spreadsheets/d/${c.repeat(40)}/edit#gid=0`;
const sheet = (nama: string, over: Partial<AsistenSheet> = {}): AsistenSheet => ({ nama, link: link("a"), untuk: "", siapa: "admin", akses: "baca", jenis: "umum", status: "", dicek_pada: "", ...over });

describe("the list of sheets", () => {
  it("reads back what it writes", () => {
    const s = sheet("Kas", { untuk: "Kas bulanan", siapa: "pengurus", akses: "ubah", status: "baca", dicek_pada: "2026-12-28T00:00:00Z" });
    expect(sheetRow(s)).toEqual(["Kas", link("a"), "Kas bulanan", "pengurus", "baca dan ubah", "tabel biasa", "hanya bisa dibaca", "2026-12-28T00:00:00Z"]);
    expect(parseSheet(sheetRow(s))).toEqual(s);
  });

  it("takes the careful choice for a row typed by hand that isn't clear", () => {
    expect(parseSheet(["Kas", link("a")])).toMatchObject({ siapa: "admin", akses: "baca", jenis: "umum", status: "" });
    expect(parseSheet(["Kas", link("a"), "", "Semua", "jangan diubah"])).toMatchObject({ siapa: "semua", akses: "baca" });
    expect(parseSheet(["Kas", link("a"), "", "", "Ubah"])).toMatchObject({ akses: "ubah" });
    expect(parseSheet(["Absen", link("a"), "", "semua", "ubah", "absensi"])).toMatchObject({ siapa: "admin", jenis: "absensi" });
    expect(parseSheet(["Kas", ""])).toBeNull();
  });

  it("shows each person only their sheets, and groups only those for everyone", () => {
    const all = [sheet("A"), sheet("P", { siapa: "pengurus" }), sheet("S", { siapa: "semua" })];
    const names = (who: "admin" | "pengurus" | "anggota") => sheetsFor(all, who).map((s) => s.nama).join("");
    expect([names("admin"), names("pengurus"), names("anggota")]).toEqual(["APS", "PS", "S"]);
  });

  it("keeps teachers' schedules from the old setting, once", () => {
    const l = withOldLinks([sheet("Jadwal 2026", { link: link("b"), jenis: "jadwal_pengajar" })], [link("b"), link("c"), link("d")]);
    expect(l.map((s) => s.nama)).toEqual(["Jadwal 2026", "Jadwal pengajar", "Jadwal pengajar 2"]);
    expect(l[1]).toMatchObject({ siapa: "semua", akses: "baca", jenis: "jadwal_pengajar" });
    expect(plainSheets(l)).toEqual([]);
  });

  it("always holds the app's own sheets, out of reach of the general tools", () => {
    const own = [{ id: "o".repeat(40), nama: "Pengingat", untuk: "Piket" }, { id: "p".repeat(40), nama: "Sewa", untuk: "Penyewa" }, { id: "p".repeat(40), nama: "Asisten", untuk: "" }, { id: "", nama: "Kosong", untuk: "" }];
    // Someone listed one as a plain table that may be edited by everyone.
    const l = withOwnSheets([sheet("Pengingat", { link: link("b") }), sheet("Punyaku", { link: link("o"), siapa: "semua", akses: "ubah" })], own);
    expect(l.map((s) => [s.nama, s.jenis, s.siapa, s.akses])).toEqual([["Pengingat", "umum", "admin", "baca"], ["Punyaku", "aplikasi", "admin", "baca"], ["Sewa", "aplikasi", "admin", "baca"]]);
    expect(plainSheets(l).map((s) => s.nama)).toEqual(["Pengingat"]);
    expect(sheetRow(l[2]).slice(3, 6)).toEqual(["admin saja", "lewat alatnya sendiri", "sheet aplikasi"]);
    expect(parseSheet(sheetRow(l[2]))).toEqual(l[2]);
    expect(withOwnSheets(l, own)).toEqual(l);
  });

  it("names the tools of sheets that have their own", () => {
    const l = [sheet("Kas"), sheet("Absen", { jenis: "absensi", akses: "ubah" }), sheet("Jadwal", { jenis: "jadwal_pengajar" }), sheet("Sewa", { jenis: "aplikasi", untuk: "Penyewa" })];
    expect(ownToolLines(l, true)).toBe("- Absen (alat: lihat_absensi, cari_nomor, ubah_absensi)\n- Jadwal (alat: jadwal_pengajar)\n- Sewa (data aplikasi): Penyewa");
    expect(ownToolLines(l, false)).not.toContain("ubah_absensi");
  });

  it("says what may be edited only to someone who may", () => {
    const l = [sheet("Kas", { akses: "ubah", untuk: "Kas bulanan" })];
    expect(sheetLines(l, true)).toBe("- Kas (bisa dibaca dan diubah): Kas bulanan");
    expect(sheetLines(l, false)).toContain("hanya dibaca");
  });
});

const rows = [["Kas Desember"], ["Tanggal", "Nama", "Jumlah", "Lunas"], ["1/12", "Budi", "10", "TRUE"], ["2/12", "Rudi", "20", "FALSE"], ["", "", "", "FALSE"], ["", "Total", "30"]];
const kas = (over: Partial<Table> = {}): Table => ({ rows: rows.slice(0, 5), formulas: rows.slice(0, 5), rowCount: 100, colCount: 5, ...over });
const plan = (isi: SheetEdit[], t = kas()) => planEdits(isi, () => t);
const at = { sheet: "Kas", tab: "Des" };

describe("a sheet as text", () => {
  it("numbers rows and columns, and finds rows with their column names", () => {
    expect(tableText(kas())).toContain("Kolom | A | B | C | D\n1 | Kas Desember\n2 | Tanggal | Nama | Jumlah | Lunas\n3 | 1/12 | Budi | 10 | TRUE");
    expect(tableText(kas(), { cari: "rudi" })).toBe("Kolom | A | B | C | D\n2 | Tanggal | Nama | Jumlah | Lunas\n4 | 2/12 | Rudi | 20 | FALSE");
    expect(tableText(kas(), { cari: "tidakada" })).toContain("Tidak ada baris");
    const long = kas({ rows: Array.from({ length: 900 }, (_, i) => [`Nama ${i}`, "x".repeat(60)]) });
    const first = tableText(long);
    const next = Number(/dari_baris (\d+)/.exec(first)![1]);
    expect(tableText(long, { dari: next })).toContain(`\n${next} | Nama ${next - 1}`);
  });
});

describe("changes to a sheet", () => {
  it("shows what the cell is about, before and after", () => {
    expect(plan([{ ...at, sel: "c4", nilai: 25 }])).toEqual({ ok: true, baris: ["*Kas · Des*", '• C4 (Jumlah, baris "2/12"): 20 → 25'], writes: [{ ...at, row: 3, col: 2, value: 25 }] });
  });

  it("adds rows under the last filled one, not under unticked checkboxes", () => {
    const r = plan([{ ...at, baris: ["3/12", "Sari", 15] }, { ...at, baris: ["", "Wati", 5] }]);
    expect(r.ok && r.baris.slice(1)).toEqual(["• baris baru 5: Tanggal = 3/12; Nama = Sari; Jumlah = 15", "• baris baru 6: Nama = Wati; Jumlah = 5"]);
    expect(r.ok && r.writes.map((w) => `${w.row},${w.col}`)).toEqual(["4,0", "4,1", "4,2", "5,1", "5,2"]);
  });

  it("leaves formulas alone, writes none, and refuses cells that aren't there", () => {
    const t = kas({ rows, formulas: [...rows.slice(0, 5), ["", "Total", "=SUM(C3:C4)"]] });
    const why = (e: SheetEdit) => {
      const r = plan([e], t);
      return r.ok ? "" : r.message;
    };
    expect(why({ ...at, sel: "C6", nilai: 99 })).toContain("berisi rumus");
    expect(why({ ...at, sel: "C3", nilai: '=IMPORTXML("http://x")' })).toContain("Rumus tidak bisa");
    expect(why({ ...at, baris: ["=1+1"] })).toContain("Rumus tidak bisa");
    expect(why({ ...at, sel: "H3", nilai: 1 })).toContain("Kolom H tidak ada");
    expect(why({ ...at, sel: "C500", nilai: 1 })).toContain("Baris 500 tidak ada");
    expect(why({ ...at, sel: "Budi", nilai: 1 })).toContain("bukan alamat sel");
    expect(why({ ...at, sel: "C3", nilai: 10 })).toContain("memang sudah 10");
  });

  it("keeps phone numbers as written", () => {
    const value = (nilai: string) => {
      const r = plan([{ ...at, sel: "B3", nilai }]);
      return r.ok && r.writes[0].value;
    };
    expect([value("0412345678"), value("+61412345678"), value("-5"), value("0.5"), value("28/12/2026")]).toEqual(["'0412345678", "'+61412345678", "-5", "0.5", "28/12/2026"]);
  });

  it("replaces an earlier change of the same cell", () => {
    expect(mergeEdits([{ ...at, sel: "C4", nilai: 1 }, { ...at, baris: ["x"] }], [{ ...at, sel: "$c$4", nilai: 2 }])).toEqual([{ ...at, baris: ["x"] }, { ...at, sel: "$c$4", nilai: 2 }]);
  });
});
