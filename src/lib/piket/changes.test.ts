import { beforeEach, describe, expect, it } from "vitest";
import { type Change, type ChangePlan, planChanges } from "./changes";
import { lainDraft, lainDue, occurrences } from "./pengingat";
import { announcementFor } from "./plan";
import { copyRaw, diffRaw } from "./raw";
import { planJumatFor } from "./rotation";
import { dueTasks } from "./schedule";
import { objectToRow, parsePiket, PIKET_TABS, type PiketRaw } from "./schema";
import { buildPiketSeed } from "./seed";
import { kindStep } from "./steps";
import { fillTeks, TEKS_BAWAAN } from "./teks";

/** Changes to the piket Sheet asked for in chat, on the built-in roster. */
const TODAY = "2026-12-28"; // a Monday
let raw: PiketRaw;
let n = 0;
const ctx = { today: TODAY, now: "2026-12-28T00:00:00Z", hour: 8, newId: (p: string) => `${p}-${++n}` };

const data = (r = raw) => parsePiket(r, TODAY);
const plan = (...c: Change[]) => planChanges(raw, c, ctx);
function ok(p: ChangePlan) {
  if (!p.ok) throw new Error(p.message);
  return p;
}
/** Work out changes and keep them, as after "ya". */
function save(...c: Change[]) {
  const p = ok(plan(...c));
  raw = p.raw;
  return p.lines.join("\n");
}
const refused = (...c: Change[]) => {
  const p = plan(...c);
  return p.ok ? `(allowed) ${p.lines.join("\n")}` : p.message;
};
const week = (over: object) =>
  raw[PIKET_TABS.piket].push(objectToRow(PIKET_TABS.piket, { id: `W-${++n}`, jenis: "jumat", status: "menunggu", ...over }));

beforeEach(() => {
  raw = buildPiketSeed({ withDemoPhones: true }) as PiketRaw;
});

describe("people", () => {
  it("changes a number, shown before and after, and writes only that cell", () => {
    const p = ok(plan({ ubah: "orang", isi: { orang: [{ nama: "Mas Fikri", no_wa: "0412 345 678" }] } }));
    expect(p.lines[0]).toMatch(/Nomor \*.*Fikri\*: \+6149900\d+ → \+61412345678/);
    const w = diffRaw(raw, p.raw);
    expect(w.appends).toEqual([]);
    expect(w.cells).toEqual([{ tab: PIKET_TABS.orang, row: expect.any(Number), cells: [{ col: 2, value: "61412345678" }] }]);
  });

  it("leaves the original tabs alone until they are saved", () => {
    const before = copyRaw(raw);
    ok(plan({ ubah: "orang", isi: { orang: [{ nama: "Fikri", nama_baru: "Fikri H" }] } }));
    expect(raw).toEqual(before);
  });

  it("refuses a number that isn't one, an unknown name, and a change that changes nothing", () => {
    expect(refused({ ubah: "orang", isi: { orang: [{ nama: "Fikri", no_wa: "12345" }] } })).toContain("tidak dikenali");
    expect(refused({ ubah: "orang", isi: { orang: [{ nama: "Zzz", no_wa: "61412345678" }] } })).toContain("belum ada di daftar orang");
    const now = data().people.find((p) => p.nama === "Fikri")!.no_wa;
    expect(refused({ ubah: "orang", isi: { orang: [{ nama: "Fikri", no_wa: now }] } })).toContain("Tidak ada yang berubah");
  });

  it("renames someone in every tab, even together with a new number", () => {
    const g = data().jumatGroups[0];
    const old = g.anggota[0];
    week({ tanggal: "2027-01-01", anggota: [old, g.anggota[1]], posisi_awal: "1:1", posisi_akhir: "2:1" });
    save({ ubah: "berhalangan", isi: { tambah: [{ nama: old, dari: "2027-03-01" }] } }, { ubah: "orang", isi: { orang: [{ nama: old, no_wa: "61412000000", nama_baru: "Nama Baru" }] } });
    expect(JSON.stringify(raw)).not.toContain(`"${old}"`);
    const d = data();
    expect(d.jumatGroups[0].anggota[0]).toBe("Nama Baru");
    expect(d.records.find((r) => r.tanggal === "2027-01-01")!.anggota[0]).toBe("Nama Baru");
    expect(d.away[0].nama).toBe("Nama Baru");
    expect(d.warnings).toEqual([]);
  });

  it("removes someone from the groups but keeps the queue on the same person", () => {
    const g = data().jumatGroups[4];
    week({ tanggal: "2026-12-25", status: "terkirim", anggota: ["X"], posisi_awal: "4:1", posisi_akhir: `${g.grup}:3` });
    save({ ubah: "orang", isi: { orang: [{ nama: g.anggota[0], hapus: true }] } });
    const d = data();
    expect(d.people.some((p) => p.nama === g.anggota[0])).toBe(false);
    expect(planJumatFor(d, "2027-01-01").team[0]).toBe(g.anggota[2]);
  });
});

describe("the khotbah schedule (typed, or read from a picture)", () => {
  it("fills several Fridays at once", () => {
    const text = save({ ubah: "khotbah", isi: { jumat: [{ tanggal: "2027-01-01", khotib: "Mas Fikri", muadzin: "Vino", tema: "Sabar" }, { tanggal: "2027-01-08", khotib: "Ustadz Tamu", muadzin: "Pandu" }] } });
    expect(text).toContain("Jumat 1 Januari 2027: khotib Fikri; muadzin Vino; tema Sabar");
    expect(text).toContain("Ustadz Tamu belum ada di daftar orang");
    expect(data().khotbah.find((k) => k.tanggal === "2027-01-01")).toMatchObject({ khotib: "Fikri", tema: "Sabar" });
  });

  it("refuses a date that isn't a Friday (a wrong year in a picture)", () => {
    expect(refused({ ubah: "khotbah", isi: { jumat: [{ tanggal: "2026-01-01", khotib: "Fikri" }] } })).toContain("Kamis, 1 Januari 2026 bukan hari Jumat");
  });

  it("takes a new khotib off that Friday's waiting piket team", () => {
    const team = data().jumatGroups[0].anggota;
    week({ tanggal: "2027-01-01", anggota: team, posisi_awal: "1:1", posisi_akhir: "2:1" });
    const text = save({ ubah: "khotbah", isi: { jumat: [{ tanggal: "2027-01-01", khotib: team[0], muadzin: "Vino" }] } });
    expect(text).toContain("Draf piket Jumat 1 Januari 2027: petugas");
    const rec = data().records.find((r) => r.tanggal === "2027-01-01")!;
    expect(rec.anggota).not.toContain(team[0]);
    expect(rec.ditunda_akhir).toContain(team[0]);
  });
});

describe("workflow steps", () => {
  it("switches the private messages to the piket team off and on again", () => {
    const text = save({ ubah: "alur", isi: { apa: "jumat", matikan: ["pesan_pribadi"] } });
    expect(text).toContain('❌ matikan "pesan pribadi ke petugas"');
    expect(text).toContain("Sudah/Belum tetap dikirim lewat pesan pribadi");
    expect(kindStep(data(), "jumat", "pesan_pribadi")).toBe(false);
    expect(kindStep(data(), "jumat", "pesan_khotib")).toBe(true);
    expect(kindStep(data(), "bersih", "pesan_pribadi")).toBe(true);
    save({ ubah: "alur", isi: { apa: "piket jumatan", nyalakan: ["pesan_pribadi"] } });
    expect(data().settings.tanpa.jumat).toEqual([]);
  });

  it("refuses a step the piket doesn't have", () => {
    expect(refused({ ubah: "alur", isi: { apa: "khotbah", matikan: ["kafaroh"] } })).toContain("tidak punya langkah");
  });

  it("changes what the job does on its days", () => {
    save({ ubah: "alur", isi: { apa: "jumat", matikan: ["cek", "ingat_admin"] } }, { ubah: "pengaturan", isi: { isi: [{ kunci: "jumat_draf_hmin", nilai: "4" }] } });
    const s = data();
    const t = { jumatHmin: s.settings.jumatHmin, bersihHmin: s.settings.bersihHmin, on: (k: "jumat" | "bersih" | "khotbah", l: Parameters<typeof kindStep>[2]) => kindStep(s, k, l) };
    expect(dueTasks("2026-12-28", 9, t)).toContainEqual({ kind: "jumat_draft", friday: "2027-01-01" });
    expect(dueTasks("2026-12-30", 9, t).some((x) => x.kind === "jumat_draft")).toBe(false);
    expect(dueTasks("2026-12-29", 9, t).some((x) => x.kind === "jumat_nudge")).toBe(false);
    expect(dueTasks("2027-01-01", 15, t).some((x) => x.kind === "jumat_check")).toBe(false);
  });

  it("drops the kafaroh lines from the announcement when that step is off", () => {
    save({ ubah: "alur", isi: { apa: "bersih", matikan: ["kafaroh"] } }, { ubah: "minggu", isi: { apa: "bersih", tanggal: "2027-01-02", petugas: data().bersihGroups[0].anggota.slice(0, 2) } });
    const d = data();
    const text = announcementFor(d, d.records.find((r) => r.jenis === "bersih")!);
    expect(text.toLowerCase()).not.toContain("kafaroh");
    expect(text).toContain("2. Semua job 1-5");
  });
});

describe("texts and settings", () => {
  it("replaces an announcement text, and goes back to the standard one", () => {
    const text = save({ ubah: "pengaturan", isi: { isi: [{ kunci: "jumat_teks", nilai: "Piket {tanggal}:\n{petugas}" }] } });
    expect(text).toContain("Piket {tanggal}:\n{petugas}");
    save({ ubah: "minggu", isi: { apa: "jumat", tanggal: "2027-01-01", petugas: ["Fikri"] } });
    const d = data();
    expect(announcementFor(d, d.records.find((r) => r.tanggal === "2027-01-01")!)).toMatch(/^Piket 01-01-2027:\n1\. .*Fikri$/);
    save({ ubah: "pengaturan", isi: { isi: [{ kunci: "jumat_teks", nilai: "" }] } });
    expect(data().settings.teks.jumat).toBe("");
  });

  it("refuses a placeholder that doesn't exist, and says what leaving test mode does", () => {
    expect(refused({ ubah: "pengaturan", isi: { isi: [{ kunci: "jumat_teks", nilai: "{nomor}" }] } })).toContain("{nomor}");
    expect(save({ ubah: "pengaturan", isi: { isi: [{ kunci: "mode_uji", nilai: "tidak" }] } })).toMatch(/benar-benar dikirim ke petugas \(\d+ orang/);
    expect(data().settings.modeUji).toBe(false);
  });

  it("restarts the queue only after the weeks already made", () => {
    week({ tanggal: "2027-01-01", anggota: ["Fikri"], posisi_awal: "1:1", posisi_akhir: "2:1" });
    expect(refused({ ubah: "pengaturan", isi: { isi: [{ kunci: "jumat_mulai_grup", nilai: "5" }] } })).toContain("2027-01-08");
    save({ ubah: "pengaturan", isi: { isi: [{ kunci: "jumat_mulai_grup", nilai: "5" }, { kunci: "jumat_mulai_urutan", nilai: "1" }, { kunci: "jumat_mulai_tanggal", nilai: "2027-01-08" }] } });
    const d = data();
    expect(planJumatFor(d, "2027-01-08").team).toEqual(d.jumatGroups.find((g) => g.grup === 5)!.anggota);
  });

  it("fills placeholders once and drops a line whose only placeholder is empty", () => {
    expect(fillTeks("{nama}\n\n{keterangan}\n\nselesai", { nama: "{keterangan}", keterangan: "" })).toBe("{keterangan}\n\nselesai");
    expect(TEKS_BAWAAN.jumat).toContain("{petugas}");
  });
});

describe("one week", () => {
  it("changes who is on next Friday before its draft exists", () => {
    const d = data();
    const planned = planJumatFor(d, "2027-01-01").team;
    const text = save({ ubah: "minggu", isi: { apa: "jumat", tanggal: "2027-01-01", petugas: ["Fikri", ...planned.slice(1)], pindah_ke_minggu_depan: true } });
    expect(text).toContain("jadi yang pertama Jumat berikutnya");
    expect(planJumatFor(data(), "2027-01-08").team[0]).toBe(planned[0]);
  });

  it("won't jump ahead, or touch a week that went out", () => {
    expect(refused({ ubah: "minggu", isi: { apa: "jumat", tanggal: "2027-01-15", petugas: ["Fikri"] } })).toContain("baru Jumat, 1 Januari 2027");
    week({ tanggal: "2027-01-01", status: "terkirim", anggota: ["Fikri"], posisi_akhir: "2:1" });
    expect(refused({ ubah: "minggu", isi: { apa: "jumat", tanggal: "2027-01-01", petugas: ["Vino"] } })).toContain("sudah dikirim");
  });

  it("cancels a week without moving the queue, and brings it back", () => {
    const planned = planJumatFor(data(), "2027-01-01").team;
    save({ ubah: "minggu", isi: { apa: "jumat", tanggal: "2027-01-01", batalkan: true } });
    expect(planJumatFor(data(), "2027-01-08").team).toEqual(planned);
    save({ ubah: "minggu", isi: { apa: "jumat", tanggal: "2027-01-01", batalkan: false } });
    expect(data().records.filter((r) => r.jenis === "jumat")).toEqual([]);
  });

  it("puts someone away, with the waiting week following, and undoes it", () => {
    const team = data().jumatGroups[0].anggota;
    week({ tanggal: "2027-01-01", anggota: team, posisi_awal: "1:1", posisi_akhir: "2:1" });
    save({ ubah: "berhalangan", isi: { tambah: [{ nama: team[1], dari: "2026-12-30", sampai: "2027-01-05" }] } });
    const rec = () => data().records.find((r) => r.tanggal === "2027-01-01")!;
    expect(rec().anggota).not.toContain(team[1]);
    save({ ubah: "berhalangan", isi: { hapus: [{ nama: team[1] }] } });
    expect(rec().anggota).toEqual(team);
    expect(data().away).toEqual([]);
  });
});

describe("a new piket with its own workflow", () => {
  const dapur: Change = {
    ubah: "pengingat",
    isi: { pengingat: "Piket Dapur", baru: true, ulang: "minggu", hari: ["Sabtu"], grup: [["Fikri", "Vino"], ["Pandu"]], langkah: ["persetujuan", "grup"], keterangan: "Cuci piring", kirim_hmin: 1, kirim_jam: 9 },
  };
  const get = () => data().pengingat[0];

  it("is made in chat, shown with its next dates, teams and text", () => {
    const text = save(dapur);
    expect(text).toContain("Pengingat baru: *Piket Dapur*");
    expect(text).toContain("setiap Sabtu");
    expect(text).toMatch(/Sabtu, 2 Januari 2027 \(.*Fikri.*Vino\); Sabtu, 9 Januari 2027 \(.*Pandu\)/);
    expect(text).toContain("❌ pesan pribadi ke petugas");
    expect(text).toContain("Cuci piring");
    expect(get()).toMatchObject({ nama: "Piket Dapur", aktif: "ya", grup: [["Fikri", "Vino"], ["Pandu"]], langkah: ["persetujuan", "grup"] });
  });

  it("is due the day before at nine, once, and the teams take turns", () => {
    save(dapur);
    expect(lainDue(data(), "2026-12-31", 19)).toEqual([]);
    expect(lainDue(data(), "2027-01-01", 9).map((x) => x.tanggal)).toEqual(["2027-01-02"]);
    raw[PIKET_TABS.piket].push(objectToRow(PIKET_TABS.piket, { ...lainDraft(data(), get(), "2027-01-02"), id: "L-1", status: "terkirim" }));
    expect(lainDue(data(), "2027-01-01", 15)).toEqual([]);
    expect(lainDraft(data(), get(), "2027-01-09").anggota).toEqual(["Pandu"]);
    expect(lainDraft(data(), get(), "2027-01-09").grup).toBe("2");
  });

  it("asks what the steps are when they aren't given, and needs known people", () => {
    const isi = dapur.isi as Extract<Change, { ubah: "pengingat" }>["isi"];
    expect(refused({ ubah: "pengingat", isi: { ...isi, langkah: undefined } })).toContain("tanyakan");
    expect(refused({ ubah: "pengingat", isi: { ...isi, grup: [["Orang Asing"]] } })).toContain("belum ada di daftar orang");
    expect(refused({ ubah: "pengingat", isi: { ...isi, pengingat: "Piket Jumatan" } })).toContain("Sudah ada");
  });

  it("takes a new person and the pengingat that uses them in one go", () => {
    const isi = dapur.isi as Extract<Change, { ubah: "pengingat" }>["isi"];
    save({ ubah: "orang", isi: { orang: [{ nama: "Orang Asing", baru: true, no_wa: "61400111222" }] } }, { ubah: "pengingat", isi: { ...isi, grup: [["Orang Asing"]] } });
    expect(get().grup).toEqual([["Orang Asing"]]);
  });

  it("changes, pauses, skips a date and is removed with its history kept", () => {
    save(dapur);
    expect(save({ ubah: "alur", isi: { apa: "piket dapur", nyalakan: ["cek"] } })).toContain("✅ nyalakan");
    expect(save({ ubah: "pengingat", isi: { pengingat: "dapur", hari: ["minggu"] } })).toContain("setiap Sabtu, mulai 28 Desember 2026 → setiap Minggu");
    save({ ubah: "tanggal", isi: { pengingat: "Piket Dapur", tanggal: [{ tanggal: "2027-01-03", libur: true }, { tanggal: "2027-01-10", petugas: ["Pandu"], keterangan: "Khusus" }] } });
    expect(occurrences(get(), data().jadwalPengingat, TODAY, "2027-01-17")).toEqual(["2027-01-10", "2027-01-17"]);
    expect(lainDraft(data(), get(), "2027-01-10")).toMatchObject({ anggota: ["Pandu"], grup: "" });
    save({ ubah: "pengingat", isi: { pengingat: "Piket Dapur", aktif: false } });
    expect(lainDue(data(), "2027-01-09", 9)).toEqual([]);
    save({ ubah: "pengingat", isi: { pengingat: "Piket Dapur", hapus: true } });
    expect(get().aktif).toBe("hapus");
    expect(refused({ ubah: "pengingat", isi: { pengingat: "Piket Dapur", aktif: true } })).toContain("tidak ada");
  });

  it("falls on month days, ordinal weekdays, and every other week", () => {
    const make = (over: object) => {
      raw = buildPiketSeed() as PiketRaw;
      save({ ubah: "pengingat", isi: { ...(dapur.isi as object), grup: [], ...over } as never });
      return occurrences(get(), data().jadwalPengingat, "2027-01-01", "2027-02-28");
    };
    expect(make({ ulang: "bulan", hari: ["31"] })).toEqual(["2027-01-31", "2027-02-28"]);
    expect(make({ ulang: "bulan", hari: ["jumat 1", "jumat akhir"] })).toEqual(["2027-01-01", "2027-01-29", "2027-02-05", "2027-02-26"]);
    expect(make({ tiap: 2, hari: ["rabu"], mulai: "2027-01-06" })).toEqual(["2027-01-06", "2027-01-20", "2027-02-03", "2027-02-17"]);
  });
});

describe("a Sheet as Google returns it", () => {
  it("takes numbers as numbers, short rows and empty rows, and touches nothing else", () => {
    const people = raw[PIKET_TABS.orang];
    const at = people.findIndex((r) => r[0] === "Fikri");
    people[at] = ["Fikri", "Mas Fikri", 61499000001];
    people.splice(2, 0, []);
    raw[PIKET_TABS.grupJumat] = raw[PIKET_TABS.grupJumat].map((r) => [Number(r[0]), ...r.slice(1).filter((c) => c !== "")]);
    const p = ok(plan({ ubah: "orang", isi: { orang: [{ nama: "Fikri", no_wa: "61412345678" }] } }));
    expect(p.lines[0]).toContain("+61499000001 → +61412345678");
    expect(diffRaw(raw, p.raw)).toEqual({ appends: [], cells: [{ tab: PIKET_TABS.orang, row: raw[PIKET_TABS.orang].findIndex((r) => r[0] === "Fikri"), cells: [{ col: 2, value: "61412345678" }] }] });
  });

  it("works when the tabs for pengingat don't exist yet", () => {
    delete (raw as Record<string, unknown>)[PIKET_TABS.pengingat];
    delete (raw as Record<string, unknown>)[PIKET_TABS.jadwalPengingat];
    const p = ok(plan({ ubah: "pengingat", isi: { pengingat: "Uji", baru: true, ulang: "minggu", hari: ["senin"], langkah: ["grup"] } }));
    expect(diffRaw(raw, p.raw).appends.map((a) => a.tab)).toEqual([PIKET_TABS.pengingat]);
  });
});
