import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgentInput, AgentResult } from "../asisten/agent";

/**
 * Attendance by message (spec §17.11): the real handler, tools, "ya" and sheet
 * code against a made-up sheet behind a stand-in for the Sheets API. Only the
 * AI's choice of tools is scripted.
 */
type Call = [tool: string, args: object];
const script = vi.hoisted(() => ({ calls: [] as [string, object][], results: [] as string[], tools: [] as string[] }));
const google = vi.hoisted(() => ({ tabs: {} as Record<string, (string | number)[][]>, options: [] as string[], writes: [] as { range: string; values: unknown[][] }[], down: false, viewOnly: false, added: 0 }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidateTag: () => {}, updateTag: () => {}, cacheTag: () => {}, cacheLife: () => {} }));
vi.mock("../asisten/pengajar-sheet", () => {
  const tabOf = (range: string) => /^'(.+)'!/.exec(range)![1].replace(/''/g, "'");
  const up = () => {
    if (google.down) throw Object.assign(new Error("no access"), { status: 403 });
  };
  return {
    readPengajarSheet: async () => ({ judul: "", tabs: [] }),
    serviceAccountEmail: () => "",
    sheetsApi: () => ({
      spreadsheets: {
        get: async (q: { ranges?: string[] }) => {
          up();
          if (!q.ranges) return { data: { sheets: Object.keys(google.tabs).map((title) => ({ properties: { title, sheetId: 1, gridProperties: { rowCount: google.tabs[title].length + google.added, columnCount: 8 } } })) } };
          const rule = { values: [{ dataValidation: { condition: { type: "ONE_OF_LIST", values: google.options.map((userEnteredValue) => ({ userEnteredValue })) } } }] };
          return { data: { sheets: [{ data: [{ rowData: [rule, {}, rule] }] }] } };
        },
        // The access check asks for an edit on a tab that doesn't exist; adding rows is the only other use.
        batchUpdate: async (q: { requestBody: { requests: { appendDimension?: { length: number } }[] } }) => {
          up();
          if (google.viewOnly) throw Object.assign(new Error("no permission"), { status: 403 });
          const rows = q.requestBody.requests[0].appendDimension;
          if (!rows) throw Object.assign(new Error("No grid with id"), { status: 400 });
          google.added += rows.length;
        },
        values: {
          get: async (q: { range: string }) => (up(), { data: { values: google.tabs[tabOf(q.range)] } }),
          batchGet: async (q: { ranges: string[] }) => (up(), { data: { valueRanges: q.ranges.map((r) => ({ values: structuredClone(google.tabs[tabOf(r)]) })) } }),
          batchUpdate: async (q: { requestBody: { data: { range: string; values: string[][] }[] } }) => {
            up();
            for (const d of q.requestBody.data) {
              google.writes.push(d);
              const [, col, row] = /!([A-Z])(\d+)$/.exec(d.range)!;
              (google.tabs[tabOf(d.range)][Number(row) - 1] ??= [])[col.charCodeAt(0) - 65] = d.values[0][0];
            }
          },
        },
      },
    }),
  };
});
vi.mock("../asisten/agent", async (original) => {
  const { wholeDraft } = await original<typeof import("../asisten/agent")>();
  const { buildTools } = await import("../asisten/tools");
  return {
    runAgent: async (input: AgentInput): Promise<AgentResult> => {
      const ctx = {
        grupId: input.group.id, sheets: input.sheets, sender: input.senderName, today: input.today, notes: [], used: [] as string[], files: [], pictures: [],
        private: { ...input.private!, draft: null, perubahan: null, absensi: null, sheet: null, pendingChanges: input.private!.pendingDraft?.perubahan ?? null },
      };
      const tools = buildTools(ctx);
      script.tools = tools.map((t) => t.name);
      script.results = await Promise.all(script.calls.map(async ([name, args]) => String(await (tools.find((x) => x.name === name)!.run as (a: object) => unknown)(args))));
      return { text: "Baik.", tools: ctx.used, inputTokens: 0, outputTokens: 0, demo: false, files: [], draft: wholeDraft(ctx.private) };
    },
  };
});

const ADMIN = "61400000099";
const MEMBER = "61400000077";
const BUDI = "61400000055";
const home = process.cwd();
let dir = "";
let n = 0;

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "sb-absensi-chat-"));
  process.chdir(dir);
  for (const k of ["GOOGLE_SHEET_ID", "GOOGLE_SERVICE_ACCOUNT_JSON", "PIKET_SHEET_ID", "ASISTEN_SHEET_ID", "KIRIMI_USER_CODE", "KIRIMI_SECRET", "KIRIMI_DEVICE_ID", "FONNTE_TOKEN", "WA_ACCESS_TOKEN", "WA_PHONE_NUMBER_ID", "ANTHROPIC_API_KEY", "BLOB_READ_WRITE_TOKEN", "PIKET_GROUP_ID", "PAYMENT_NOTIFY_PHONES"]) vi.stubEnv(k, "");
  vi.stubEnv("ADMIN_PHONES", `Athif:${ADMIN}`);
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-28T01:00:00Z") });
  const { saveSheet } = await import("../asisten/store");
  await saveSheet({ nama: "Absensi", link: `https://docs.google.com/spreadsheets/d/${"x".repeat(40)}/edit`, untuk: "", siapa: "admin", akses: "ubah", jenis: "absensi", status: "", dicek_pada: "" });
});
afterAll(() => {
  vi.useRealTimers();
  process.chdir(home);
  fs.rmSync(dir, { recursive: true, force: true });
  vi.unstubAllEnvs();
});
beforeEach(() => {
  google.down = google.viewOnly = false;
  google.added = 0;
  google.writes = [];
  google.options = ["Hadir/ OT", "Hadir/ LT", "Alpa", "Hadir online", "Idzin kerja", "Idzin sakit", "Idzin other", "Bepergian"];
  google.tabs = {
    "Nov 26": [["", "", "Rab, 25/11"], ["No.", "Nama", "Keterangan"], ["1", "Budi", "Alpa"], ["2", "Athif", "Hadir/ OT"]],
    "Des 26": [
      ["", "", "Sen, 21/12/26", "Sel, 22/12/26", "Day, DD/MM"],
      ["No.", "Nama", "Keterangan", "Keterangan", "Keterangan"],
      ["1", "Athif", "Hadir/ OT", ""],
      ["2", "Budi", "Hadir/ LT", ""],
      ["", "WHV"],
      ["3", "Rudi Hartono", "Alpa", "Idzin kerja"],
      ["4", "Rudi Salam", "", "Hadir online"],
      ["", "Persentase Kehadiran Kolektif"],
      ["", "Hadir/ OT", "0.5", "0"],
    ],
    Members: [["phone", "gp", "kelompok", "desa"], [`+${ADMIN}`, "", "Athif", "Athif"], [`\u202a+61 400 000 055\u202c`, "", "Budi", "Budi Santoso"], ["", "", "Rudi Salam", ""]],
    Bot_Log: [["timestamp"]],
  };
});

async function say(from: string, text: string, ...calls: Call[]): Promise<string[]> {
  script.calls = calls;
  const { processGatewayIncoming } = await import("../gateway/inbound");
  const { createDemoGateway, readOutbox } = await import("../gateway/demo");
  const before = (await readOutbox()).length;
  await processGatewayIncoming(createDemoGateway(), { id: `a:${++n}`, from, text });
  const all = await readOutbox();
  return all.slice(0, all.length - before).reverse().filter((e) => e.to === from).map((e) => e.text);
}
const fix = (nama: string, status: string, tanggal = "2026-12-22"): Call => ["ubah_absensi", { tanggal, daftar: [{ nama, status }] }];

describe("asking about attendance", () => {
  it("answers for one person, over several months, and for one session", async () => {
    await say(ADMIN, "Budi hadir?", ["lihat_absensi", { dari: "2026-11-01", sampai: "2026-12-31", nama: "Pak Budi" }], ["lihat_absensi", { dari: "2026-12-22" }], ["lihat_absensi", {}], ["lihat_absensi", { dari: "2026-12-25" }]);
    const [one, session, month, none] = script.results;
    expect(one).toContain("- Rabu, 25 November 2026: Alpa");
    expect(one).toContain("- Selasa, 22 Desember 2026: belum tercatat");
    expect(one).toContain("Jumlah dari 3 sesi: Alpa 1, Hadir/ LT 1, belum tercatat 1.");
    expect(session).toContain("4 orang");
    expect(session).toContain("- Belum tercatat (2): Athif, Budi");
    expect(session).not.toContain("WHV");
    expect(month).toContain("Senin, 21 Desember 2026: ");
    expect(none).toContain("Tidak ada sesi");
  });

  it("knows who aku is, and asks when a name fits two people", async () => {
    await say(ADMIN, "aku hadir?", ["lihat_absensi", { dari: "2026-12-21", nama: "aku" }], ["lihat_absensi", { dari: "2026-12-21", nama: "Rudi" }], ["lihat_absensi", { dari: "2026-12-21", nama: "Budy" }]);
    expect(script.results[0]).toContain("Absensi Athif:");
    expect(script.results[1]).toContain("Rudi Hartono / Rudi Salam");
    expect(script.results[2]).toContain("Yang mirip: Budi, Rudi Hartono");
  });

  it("says so when the sheet can't be opened, and still answers", async () => {
    google.down = true;
    expect(await say(ADMIN, "Budi hadir?", ["lihat_absensi", { nama: "Budi" }], ["cari_nomor", { nama: "Budi" }])).toEqual(["Baik."]);
    expect(script.results[0]).toContain("tidak bisa dibuka");
    expect(script.results[1]).toContain("tidak bisa dibuka");
  });
});

describe("correcting attendance", () => {
  it("shows before and after, and writes only that cell after ya", async () => {
    const out = await say(ADMIN, "Budi hadir semalam", fix("Budi", "hadir/ot"));
    expect(out[1]).toContain("📝 Akan dicatat di absensi:");
    expect(out[1]).toContain("*Selasa, 22 Desember 2026*\n• Budi: kosong → Hadir/ OT");
    expect(google.writes).toEqual([]);
    expect(await say(ADMIN, "ya")).toEqual(["✅ Absensi tersimpan."]);
    expect(google.writes).toEqual([{ range: "'Des 26'!D4", values: [["Hadir/ OT"]] }]);
  });

  it("takes several people and sessions in one confirmation", async () => {
    const out = await say(ADMIN, "dua orang", fix("Budi", "Hadir/ OT"), fix("aku", "Bepergian"), fix("Rudi Hartono", "kosong", "2026-12-21"), fix("Budi", "Hadir/ LT"));
    expect(out[1]).toContain("• Rudi Hartono: Alpa → kosong");
    expect(out[1]).toContain("• Athif: kosong → Bepergian");
    expect(out[1]).toContain("• Budi: kosong → Hadir/ LT");
    expect(out[1]).not.toContain("Budi: kosong → Hadir/ OT");
    await say(ADMIN, "ya");
    expect(google.writes.map((w) => `${w.range} ${w.values[0][0]}`).sort()).toEqual(["'Des 26'!C6 ", "'Des 26'!D3 Bepergian", "'Des 26'!D4 Hadir/ LT"]);
  });

  it("saves nothing when the attendance bot filled the cell in between", async () => {
    await say(ADMIN, "Budi hadir", fix("Budi", "Hadir/ OT"));
    google.tabs["Des 26"][3][3] = "Idzin sakit";
    expect((await say(ADMIN, "ya"))[0]).toContain("❌ Absensi belum disimpan. Absensinya sudah berubah");
    expect(google.writes).toEqual([]);
  });

  it("saves nothing after tidak", async () => {
    await say(ADMIN, "Budi hadir", fix("Budi", "Hadir/ OT"));
    expect(await say(ADMIN, "tidak")).toEqual(["Dibatalkan, tidak ada yang diubah."]);
    expect(await say(ADMIN, "ya")).not.toContain("✅ Absensi tersimpan.");
    expect(google.writes).toEqual([]);
  });

  it("refuses a date without a session, a word the dropdown doesn't have, and what is already so", async () => {
    const out = await say(ADMIN, "salah", fix("Budi", "Alpa", "2026-12-25"), fix("Budi", "Hadir banget"), fix("Budi", "Hadir/ LT", "2026-12-21"), fix("Budi", "Alpa", "2027-01-05"));
    expect(out).toEqual(["Baik."]);
    expect(script.results[0]).toContain("Tidak ada sesi pada Jumat, 25 Desember 2026");
    expect(script.results[1]).toContain("Pilihannya: Hadir/ OT; Hadir/ LT");
    expect(script.results[2]).toContain("memang sudah Hadir/ LT");
    expect(script.results[3]).toContain("Belum ada tab absensi untuk Januari 2027");
  });

  it("waits for one ya together with a message, and doesn't send it when the attendance isn't saved", async () => {
    const both: Call[] = [fix("Budi", "Hadir/ OT"), ["kirim_pesan", { tujuan: ["Budi"], teks: "Sudah dicatat hadir." }]];
    await say(ADMIN, "catat dan kabari", ...both);
    google.tabs["Des 26"][3][3] = "Alpa";
    expect((await say(ADMIN, "ya"))[0]).toContain("Pesannya juga tidak dikirim.");
    google.tabs["Des 26"][3][3] = "";
    const out = await say(ADMIN, "catat dan kabari", ...both);
    expect(out.join("\n")).toContain("Budi (jamaah)");
    expect((await say(ADMIN, "ya"))[0]).toContain("✅ Absensi tersimpan.");
  });
});

describe("numbers of the jamaah", () => {
  it("are found by any of their names, and used for a new reminder", async () => {
    await say(ADMIN, "nomor Budi?", ["cari_nomor", { nama: "Pak Budi Santoso" }], ["cari_nomor", { nama: "Rudi Salam" }], [
      "atur_pengingat",
      { pengingat: "Rapat", baru: true, ulang: "minggu", hari: ["jumat"], kirim_jam: 9, grup: [["Pak Budi"]], langkah: ["pesan_pribadi"], sungguhan: true, keterangan: "Rapat." },
    ]);
    expect(script.results[0]).toContain(`Budi (juga ditulis Budi Santoso): +${BUDI} (jamaah)`);
    expect(script.results[1]).toContain("tidak ada di kontak, atau nomornya belum diisi");
    expect(script.results[2]).toContain(`Budi +${BUDI} (jamaah)`);
  });

  it("and the attendance are for the admin only", async () => {
    await say(ADMIN, "halo");
    expect(script.tools).toContain("lihat_absensi");
    const { handlePrivateMessage, answerDraft } = await import("../asisten/private");
    const { setBotSession } = await import("../db/store");
    script.calls = [];
    await handlePrivateMessage({ from: MEMBER, text: "nomor Budi?" }, { allowed: true, pengurus: true, groups: [] });
    for (const t of ["lihat_absensi", "ubah_absensi", "cari_nomor"]) expect(script.tools).not.toContain(t);
    await setBotSession(`${MEMBER}#asisten-draf`, { items: [], absensi: { isi: [{ tanggal: "2026-12-22", nama: "Budi", status: "Alpa" }], baris: ["*Selasa, 22 Desember 2026*", "• Budi: kosong → Alpa"] }, dibuat_pada: "" }, 60);
    await answerDraft(MEMBER, true);
    expect(google.writes).toEqual([]);
  });
});

describe("any other sheet in the list", () => {
  const kas = { nama: "Kas kelompok", link: `https://docs.google.com/spreadsheets/d/${"k".repeat(40)}/edit`, untuk: "Kas bulanan", siapa: "semua" as const, akses: "ubah" as const, jenis: "umum" as const, status: "" as const, dicek_pada: "" };
  const store = () => import("../asisten/store");
  const row = async () => (await (await store()).readAsisten()).sheets.find((s) => s.nama === kas.nama)!;
  const pay: Call = ["ubah_sheet", { sheet: "kas", tab: "Kas", sel: [{ sel: "B2", nilai: 25 }], baris_baru: [["Sari", 15]] }];
  beforeEach(async () => {
    google.tabs.Kas = [["Nama", "Jumlah"], ["Budi", "10"]];
    await (await store()).deleteSheet(kas.nama);
    await (await store()).saveSheet(kas);
  });

  it("is read, and changed after ya, a new row included", async () => {
    const out = await say(ADMIN, "Budi bayar 25, Sari 15", ["lihat_sheet", { sheet: "Kas kelompok", tab: "Kas" }], pay);
    expect(script.results[0]).toContain("2 | Budi | 10");
    expect(out[1]).toContain('📝 Akan disimpan di Google Sheet:\n\n*Kas kelompok · Kas*\n• B2 (Jumlah, baris "Budi"): 10 → 25\n• baris baru 3: Nama = Sari; Jumlah = 15');
    expect(google.writes).toEqual([]);
    expect(await say(ADMIN, "ya")).toEqual(["✅ Google Sheet tersimpan."]);
    expect(google.tabs.Kas).toEqual([["Nama", "Jumlah"], ["Budi", 25], ["Sari", 15]]);
    expect(google.added).toBe(1);
  });

  it("isn't changed when it changed in between, or when the list no longer allows it", async () => {
    await say(ADMIN, "Budi bayar", pay);
    google.tabs.Kas[1][1] = "12";
    expect((await say(ADMIN, "ya"))[0]).toContain("sudah berubah sejak disiapkan");
    await say(ADMIN, "Budi bayar", pay);
    await (await store()).saveSheet({ ...kas, akses: "baca" }, kas.nama);
    expect((await say(ADMIN, "ya"))[0]).toContain("tidak boleh diubah");
    expect(google.writes).toEqual([]);
    await say(ADMIN, "halo");
    expect(script.tools).toContain("lihat_sheet");
    expect(script.tools).not.toContain("ubah_sheet");
  });

  it("can be read but not changed by others, and is unknown to them when it's for the admin", async () => {
    const { handlePrivateMessage } = await import("../asisten/private");
    script.calls = [];
    const ask = () => handlePrivateMessage({ from: MEMBER, text: "kas?" }, { allowed: true, pengurus: true, groups: [] });
    await ask();
    expect(script.tools).toContain("lihat_sheet");
    expect(script.tools).not.toContain("ubah_sheet");
    await (await store()).saveSheet({ ...kas, siapa: "admin" }, kas.nama);
    await ask();
    expect(script.tools).not.toContain("lihat_sheet");
  });

  it("has its real access checked and noted", async () => {
    const { checkAllSheets } = await import("../asisten/sheet-access");
    await checkAllSheets();
    expect((await row()).status).toBe("ubah");
    google.viewOnly = true;
    await checkAllSheets();
    expect(await row()).toMatchObject({ status: "baca", akses: "ubah" });
    google.down = true;
    await say(ADMIN, "kas?", ["lihat_sheet", { sheet: "Kas" }]);
    expect(script.results[0]).toContain("sedang tidak bisa dibuka");
    expect((await row()).status).toBe("tidak");
  });

  it("never opens the app's own data", async () => {
    vi.stubEnv("GOOGLE_SHEET_ID", "k".repeat(40));
    await say(ADMIN, "kas?");
    const listed = (await (await store()).readAsisten()).sheets.find((s) => s.link === kas.link);
    vi.stubEnv("GOOGLE_SHEET_ID", "");
    expect(script.tools).not.toContain("lihat_sheet");
    expect(listed).toMatchObject({ jenis: "aplikasi", siapa: "admin", akses: "baca" });
  });

  it("keeps the teachers' schedule from the old setting, and moves it into the list once", async () => {
    const { MemoryBackend } = await import("../db/memory-backend");
    const b = new MemoryBackend({ store: "asisten", seed: () => ({}) });
    const old = `https://docs.google.com/spreadsheets/d/${"j".repeat(40)}/edit`;
    await b.appendRows("AsistenPengaturan", [["jadwal_pengajar", old, ""]]);
    const read = async () => (await (await store()).readAsisten()).sheets.filter((s) => s.jenis === "jadwal_pengajar");
    expect(await read()).toMatchObject([{ nama: "Jadwal pengajar", link: old, siapa: "semua" }]);
    await say(ADMIN, "siapa mengajar?");
    expect(script.tools).toContain("jadwal_pengajar");
    await (await store()).saveSheet({ ...kas, untuk: "Kas" }, kas.nama);
    expect(await read()).toHaveLength(1);
    expect((await (await store()).readAsisten()).settings.jadwalPengajar).toEqual([]);
    expect(await (await store()).deleteSheet("Jadwal pengajar")).toBe(true);
    expect(await read()).toEqual([]);
  });
});
