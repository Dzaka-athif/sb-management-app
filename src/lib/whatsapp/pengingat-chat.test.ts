import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgentInput, AgentResult } from "../asisten/agent";

/**
 * Changing Pengingat by message, on demo data in a temporary folder: the real
 * handler, tools, "ya", Sheet writes and scheduled job (spec §15.1). Only the
 * AI's choice of tools is scripted.
 */
type Call = [tool: string, args: object];
const script = vi.hoisted(() => ({ calls: [] as [string, object][], results: [] as string[], input: null as unknown }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidateTag: () => {}, updateTag: () => {}, cacheTag: () => {}, cacheLife: () => {} }));
vi.mock("../asisten/agent", async (original) => {
  const { wholeDraft } = await original<typeof import("../asisten/agent")>();
  const { buildTools } = await import("../asisten/tools");
  const { pictures } = await import("../asisten/address");
  return {
    runAgent: async (input: AgentInput): Promise<AgentResult> => {
      const ctx = {
        grupId: input.group.id, sheets: input.sheets, sender: input.senderName, today: input.today, notes: [], used: [] as string[], files: [], pictures: pictures(input.history),
        private: { ...input.private!, draft: null, perubahan: null, absensi: null, sheet: null, pendingChanges: input.private!.pendingDraft?.perubahan ?? null },
      };
      const tools = buildTools(ctx);
      script.input = input;
      // Together, as the tool runner does when the model asks for several at once.
      script.results = await Promise.all(script.calls.map(async ([name, args]) => {
        const t = tools.find((x) => x.name === name)!;
        return String(await (t.run as (a: object) => unknown)(args));
      }));
      return { text: "Baik.", tools: ctx.used, inputTokens: 0, outputTokens: 0, demo: false, files: [], draft: wholeDraft(ctx.private) };
    },
  };
});

const ADMIN = "61400000099";
const MEMBER = "61400000077";
const home = process.cwd();
let dir = "";
let n = 0;

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "sb-pengingat-chat-"));
  process.chdir(dir);
  for (const k of ["GOOGLE_SHEET_ID", "GOOGLE_SERVICE_ACCOUNT_JSON", "PIKET_SHEET_ID", "ASISTEN_SHEET_ID", "KIRIMI_USER_CODE", "KIRIMI_SECRET", "KIRIMI_DEVICE_ID", "FONNTE_TOKEN", "WA_ACCESS_TOKEN", "WA_PHONE_NUMBER_ID", "ANTHROPIC_API_KEY", "BLOB_READ_WRITE_TOKEN", "PIKET_GROUP_ID", "PAYMENT_NOTIFY_PHONES"]) vi.stubEnv(k, "");
  vi.stubEnv("ADMIN_PHONES", `Athif:${ADMIN}`);
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-28T01:00:00Z") }); // Monday noon in Sydney
});
afterAll(() => {
  vi.useRealTimers();
  process.chdir(home);
  fs.rmSync(dir, { recursive: true, force: true });
  vi.unstubAllEnvs();
});
beforeEach(() => {
  script.calls = [];
  fs.rmSync(path.join(dir, ".data", "piket-demo.json"), { force: true });
});

type Sent = { to: string; text: string };
/** What the bot sent while `run` ran. */
async function sent(run: (gw: Awaited<ReturnType<typeof demo>>) => Promise<unknown>): Promise<Sent[]> {
  const { readOutbox } = await import("../gateway/demo");
  const before = (await readOutbox()).length;
  await run(await demo());
  const all = await readOutbox();
  return all.slice(0, all.length - before).reverse();
}
const demo = async () => (await import("../gateway/demo")).createDemoGateway();

async function say(from: string, text: string, ...calls: Call[]): Promise<string[]> {
  script.calls = calls;
  const { processGatewayIncoming } = await import("../gateway/inbound");
  const out = await sent((gw) => processGatewayIncoming(gw, { id: `p:${++n}`, from, text }));
  return out.filter((e) => e.to === from).map((e) => e.text);
}
/** The scheduled job, sending through the demo gateway. */
async function job(date: string, hour: number) {
  const { runWithGateway } = await import("../gateway");
  const { runPiketJob } = await import("../piket/jobs");
  return sent((gw) => runWithGateway(gw, () => runPiketJob({ date, hour })));
}
const piket = async () => (await import("../piket/store")).readPiket();
const phone = async (nama: string) => (await piket()).people.find((p) => p.nama === nama)!.no_wa;

describe("a change asked for in chat", () => {
  it("is shown before and after, and saved only after ya", async () => {
    const old = await phone("Fikri");
    const out = await say(ADMIN, "ganti nomor Mas Fikri jadi 0412 345 678", ["ubah_orang", { orang: [{ nama: "Mas Fikri", no_wa: "0412 345 678" }] }]);
    expect(out[0]).toBe("Baik.");
    expect(out[1]).toContain(`+${old} → +61412345678`);
    expect(out[1]).toContain("Balas *ya* untuk menyimpan");
    expect(await phone("Fikri")).toBe(old);
    expect(await say(ADMIN, "ya")).toEqual(["✅ Tersimpan."]);
    expect(await phone("Fikri")).toBe("61412345678");
  });

  it("is dropped after tidak, or after another message", async () => {
    const old = await phone("Fikri");
    const change: Call = ["ubah_orang", { orang: [{ nama: "Fikri", no_wa: "61412345678" }] }];
    await say(ADMIN, "ganti", change);
    expect(await say(ADMIN, "tidak")).toEqual(["Dibatalkan, tidak ada yang diubah."]);
    await say(ADMIN, "ganti", change);
    await say(ADMIN, "eh sebentar");
    await say(ADMIN, "ya");
    expect(await phone("Fikri")).toBe(old);
  });

  it("can be carried on into the next message", async () => {
    await say(ADMIN, "ganti", ["ubah_orang", { orang: [{ nama: "Fikri", no_wa: "61412345678" }] }]);
    const out = await say(ADMIN, "sekalian Vino", ["perubahan_menunggu", { cara: "pakai_lagi" }]);
    expect(out[1]).toContain("+61412345678");
    await say(ADMIN, "ya");
    expect(await phone("Fikri")).toBe("61412345678");
  });

  it("isn't saved when the Sheet changed in between", async () => {
    await say(ADMIN, "ganti", ["ubah_orang", { orang: [{ nama: "Fikri", no_wa: "61412345678" }] }]);
    const { applyChanges, previewChanges } = await import("../piket/apply");
    const isi = [{ ubah: "orang" as const, isi: { orang: [{ nama: "Fikri", no_wa: "61499999999" }] } }];
    const p = previewChanges(isi, await (await import("../piket/store")).readPiketRaw());
    expect(p.ok && (await applyChanges({ isi, baris: p.lines })).ok).toBe(true);
    expect((await say(ADMIN, "ya"))[0]).toContain("❌ Belum disimpan. Datanya sudah berubah");
    expect(await phone("Fikri")).toBe("61499999999");
  });

  it("collects several tools called at once in one confirmation", async () => {
    const out = await say(ADMIN, "dua hal", ["ubah_orang", { orang: [{ nama: "Fikri", no_wa: "61412345678" }] }], ["ubah_alur", { apa: "jumat", matikan: ["pesan_pribadi"] }]);
    expect(out[1]).toContain("+61412345678");
    expect(out[1]).toContain("❌ matikan");
  });

  it("isn't offered to anyone but the admin, an extra pengurus included", async () => {
    const { handlePrivateMessage, answerDraft } = await import("../asisten/private");
    const { buildTools } = await import("../asisten/tools");
    const old = await phone("Fikri");
    for (const pengurus of [true, false]) {
      script.calls = [];
      await handlePrivateMessage({ from: MEMBER, id: `m:${pengurus}`, text: "ganti nomor" }, { allowed: true, pengurus, groups: [] });
      const priv = (script.input as AgentInput).private!;
      expect(priv.admin).toBe(false);
      const names = buildTools({ grupId: "x", sender: "x", today: "2026-12-28", notes: [], used: [], files: [], pictures: [], private: { ...priv, draft: null, perubahan: null, absensi: null, sheet: null, pendingChanges: null } }).map((t) => t.name);
      expect(names).toContain("piket_berikutnya");
      expect(names.filter((x) => /^(ubah_|atur_|lihat_pengingat|perubahan_)/.test(x))).toEqual([]);
    }
    // Even a prepared change isn't saved on someone else's "ya".
    const { previewChanges } = await import("../piket/apply");
    const isi = [{ ubah: "orang" as const, isi: { orang: [{ nama: "Fikri", no_wa: "61412345678" }] } }];
    const p = previewChanges(isi, await (await import("../piket/store")).readPiketRaw());
    if (!p.ok) throw new Error(p.message);
    const { setBotSession } = await import("../db/store");
    await setBotSession(`${MEMBER}#asisten-draf`, { items: [], perubahan: { isi, baris: p.lines }, dibuat_pada: "2026-12-28T01:00:00Z" }, 60);
    const out = await sent((gw) => import("../gateway").then(({ runWithGateway }) => runWithGateway(gw, () => answerDraft(MEMBER, true))));
    expect(out.map((m) => m.text).join()).toContain("hanya bisa diubah oleh admin");
    expect(await phone("Fikri")).toBe(old);
  });

  it("keeps a picture for the next message", async () => {
    const { handlePrivateMessage } = await import("../asisten/private");
    const access = { allowed: true, pengurus: true, groups: [] };
    await handlePrivateMessage({ from: ADMIN, id: "g:1", text: "ini jadwalnya", image: { bytes: new Uint8Array([1, 2, 3]), mime: "image/png" } }, access);
    await handlePrivateMessage({ from: ADMIN, id: "g:2", text: "bulan Januari" }, access);
    const kept = (script.input as AgentInput).history.find((m) => m.media);
    expect(kept?.text).toBe("ini jadwalnya");
    const { loadMedia } = await import("../asisten/media");
    expect(await loadMedia(kept!.media!)).toMatchObject({ mime: "image/png", bytes: new Uint8Array([1, 2, 3]) });
  });
});

describe("what the scheduled job then does", () => {
  const live: Call = ["ubah_pengaturan_pengingat", { isi: [{ kunci: "mode_uji", nilai: "tidak" }] }];

  it("sends the piket team nothing privately once that step is off, but still the khotib", async () => {
    await say(ADMIN, "atur", live, ["ubah_alur", { apa: "jumat", matikan: ["pesan_pribadi", "cek"] }], ["ubah_jadwal_khotbah", { jumat: [{ tanggal: "2027-01-01", khotib: "Fikri", muadzin: "Vino" }] }]);
    await say(ADMIN, "ya");
    const drafted = await job("2026-12-30", 9);
    expect(drafted.every((m) => m.to === ADMIN)).toBe(true);
    const rec = (await piket()).records.find((r) => r.tanggal === "2027-01-01")!;
    const { runWithGateway } = await import("../gateway");
    const { approveRecord } = await import("../piket/jobs");
    const out = await sent((gw) => runWithGateway(gw, () => approveRecord(rec.id)));
    expect(out.map((m) => m.to).sort()).toEqual([await phone("Fikri"), await phone("Vino")].sort());
    expect(await job("2027-01-01", 15)).toEqual([]);
  });

  it("runs a new piket with its own workflow: group and private messages without a check, then Sudah/Belum", async () => {
    const make: Call = ["atur_pengingat", { pengingat: "Piket Dapur", baru: true, ulang: "minggu", hari: ["sabtu"], grup: [["Fikri"], ["Vino"]], langkah: ["pesan_pribadi", "grup", "cek"], keterangan: "Cuci piring", kirim_hmin: 1 }];
    const shown = await say(ADMIN, "buat piket dapur", live, make);
    expect(shown[1]).toContain("dikirim langsung tanpa dicek admin");
    await say(ADMIN, "ya");
    const out = await job("2027-01-01", 9);
    const kitchen = out.filter((m) => m.text.includes("Piket Dapur"));
    expect(kitchen.filter((m) => m.to !== ADMIN)).toEqual([{ ...kitchen.find((m) => m.to !== ADMIN)!, to: await phone("Fikri") }]);
    // No group was chosen, so the admin gets the announcement to forward.
    expect(kitchen.some((m) => m.to === ADMIN && m.text.includes("Cuci piring"))).toBe(true);
    expect((await job("2027-01-01", 9)).filter((m) => m.text.includes("Piket Dapur"))).toEqual([]);

    const asked = (await job("2027-01-02", 19)).filter((m) => m.text.includes("Piket Dapur"));
    expect(asked).toHaveLength(1);
    expect(asked[0]).toMatchObject({ to: await phone("Fikri"), text: expect.stringContaining("Apakah antum sudah melaksanakan Piket Dapur Sabtu, 2 Januari 2027?") });
    const { recordAnswer } = await import("../piket/jobs");
    const a = (await piket()).attendance.find((x) => x.jenis === "lain")!;
    expect(await recordAnswer("cek", a.id, "sudah", await phone("Fikri"))).toContain("Piket Dapur");
    const next = (await job("2027-01-08", 9)).filter((m) => m.text.includes("Piket Dapur") && m.to !== ADMIN);
    expect(next.map((m) => m.to)).toEqual([await phone("Vino")]);
  });

  it("waits for the admin when that step is on, with everything to the admin in test mode", async () => {
    await say(ADMIN, "buat", ["atur_pengingat", { pengingat: "Piket Taman", baru: true, ulang: "minggu", hari: ["sabtu"], grup: [["Fikri", "Vino"]], langkah: ["persetujuan", "ingat_admin", "pesan_pribadi", "grup"] }]);
    await say(ADMIN, "ya");
    const drafted = await job("2027-01-01", 9);
    expect(drafted.some((m) => m.text.includes("Piket Taman") && m.text.includes("Cek dulu"))).toBe(true);
    const nudge = await job("2027-01-02", 9);
    expect(nudge.some((m) => m.text.includes("Piket Taman"))).toBe(true);
    const rec = (await piket()).records.find((r) => r.jenis === "lain")!;
    expect(rec.status).toBe("menunggu");
    const { runWithGateway } = await import("../gateway");
    const { approveRecord } = await import("../piket/jobs");
    const out = await sent((gw) => runWithGateway(gw, () => approveRecord(rec.id)));
    expect(out).toHaveLength(2);
    expect(out.every((m) => m.to === ADMIN && m.text.includes("[uji, untuk"))).toBe(true);
  });

  it("makes no draft for a week that was cancelled", async () => {
    await say(ADMIN, "libur", ["ubah_minggu", { apa: "jumat", tanggal: "2027-01-01", batalkan: true }]);
    await say(ADMIN, "ya");
    expect((await job("2026-12-30", 9)).filter((m) => m.text.includes("jumatan"))).toEqual([]);
    expect((await piket()).records.filter((r) => r.jenis === "jumat").map((r) => r.status)).toEqual(["batal"]);
  });

  it("saves a whole year of khotbah themes with one ya, shown in messages WhatsApp takes", async () => {
    const fridays = Array.from({ length: 53 }, (_, i) => new Date(Date.UTC(2027, 0, 1 + 7 * i)).toISOString().slice(0, 10));
    const jumat = fridays.map((tanggal, i) => ({ tanggal, tema: `Menjaga Sholat Berjama'ah bagian ${i + 1}`, jilid_halaman: `Jilid 1, Halaman ${i + 1}` }));
    const shown = (await say(ADMIN, "simpan untuk satu tahun", ["ubah_jadwal_khotbah", { jumat }])).slice(1);
    expect(shown.length).toBeGreaterThan(1);
    expect(shown.every((m) => m.length < 4096)).toBe(true);
    expect(shown.filter((m) => m.includes("Balas *ya*"))).toEqual([shown.at(-1)]);
    const all = shown.join("\n");
    expect(jumat.filter((j) => !all.includes(`${j.tema}; `))).toEqual([]);
    expect(await say(ADMIN, "ya")).toEqual(["✅ Tersimpan."]);
    const saved = (await piket()).khotbah;
    expect(jumat.filter((j) => !saved.some((k) => k.tanggal === j.tanggal && k.tema === j.tema && k.jilid_halaman === j.jilid_halaman))).toEqual([]);
  });

  it("shows a waiting draft again, with its buttons, after a change to it", async () => {
    await job("2026-12-30", 9);
    await say(ADMIN, "khotib", ["ubah_jadwal_khotbah", { jumat: [{ tanggal: "2027-01-01", khotib: "Fikri", muadzin: "Vino" }] }]);
    const out = await say(ADMIN, "ya");
    expect(out[0]).toBe("✅ Tersimpan.");
    expect(out[1]).toMatch(/Khotbah : .*Fikri/);
    expect(out[2]).toContain("Siap, kirim");
  });
});

describe('"buat pengingat setiap hari jumat jam 9 pagi, ke aku dan pak khodim, tentang …"', () => {
  const KHODIM = "61400000055";
  const reminder = (over: object = {}): Call => [
    "atur_pengingat",
    { pengingat: "Rapat pengurus", baru: true, ulang: "minggu", hari: ["jumat"], kirim_jam: 9, grup: [["aku", "Pak Khodim"]], langkah: ["pesan_pribadi"], sungguhan: true, keterangan: "Siapkan laporan mingguan.", ...over },
  ];
  const people: Call = ["ubah_orang", { orang: [{ nama: "Dzaka", baru: true, no_wa: ADMIN }, { nama: "Khodim", baru: true, panggilan: "Pak Khodim", no_wa: KHODIM }] }];

  it("reaches both of them every Friday at nine, also while the piket is in test mode", async () => {
    const out = await say(ADMIN, "buat pengingat", people, reminder());
    const shown = out.join("\n");
    expect(shown).toContain("setiap Jumat");
    expect(shown).toContain(`Dikirim ke: Dzaka (+${ADMIN}), Pak Khodim (+${KHODIM})`);
    expect(shown).toContain("Mengingatkan: *Rapat pengurus*");
    expect(shown).toContain("Siapkan laporan mingguan.");
    expect(shown).not.toContain("giliran");
    expect(shown).not.toContain("masuk ke nomor admin");
    expect(await say(ADMIN, "ya")).toEqual(["✅ Tersimpan."]);
    const mine = (l: Sent[]) => l.filter((m) => m.text.includes("Rapat pengurus")).map((m) => m.to);
    expect(mine(await job("2026-12-31", 9))).toEqual([]);
    expect(mine(await job("2027-01-01", 8))).toEqual([]);
    expect(mine(await job("2027-01-01", 9))).toEqual([ADMIN, KHODIM]);
    expect(mine(await job("2027-01-01", 10))).toEqual([]);
    expect(mine(await job("2027-01-08", 9))).toEqual([ADMIN, KHODIM]);
  });

  it("says what is missing when a number isn't known yet, and offers the one the bot has", async () => {
    await say(ADMIN, "buat pengingat", reminder());
    expect(script.results[0]).toContain(`nomor penanya (+${ADMIN}) belum ada di daftar orang`);
    await say(ADMIN, "buat pengingat", people, reminder({ grup: [["aku", "Pak Tidakada"]] }));
    expect(script.results[1]).toContain("tanyakan nomornya");
    const { readSnapshot } = await import("../db/store");
    const renter = (await readSnapshot()).renters.find((r) => r.status === "aktif" && r.no_wa)!;
    await say(ADMIN, "buat pengingat", people, reminder({ grup: [["aku", `Pak ${renter.nama}`]] }));
    expect(script.results[1]).toContain(`${renter.nama} +${renter.no_wa}`);
  });

  it("goes out at any hour, and once only when that is asked", async () => {
    await say(ADMIN, "besok jam 7", people, reminder({ pengingat: "Ambil kunci", ulang: "jadwal", hari: undefined, tanggal: ["2026-12-29"], kirim_jam: 7, grup: [["aku"]] }));
    await say(ADMIN, "ya");
    const mine = async (d: string, h: number) => (await job(d, h)).filter((m) => m.text.includes("Ambil kunci")).map((m) => m.to);
    expect(await mine("2026-12-29", 7)).toEqual([ADMIN]);
    expect(await mine("2026-12-29", 8)).toEqual([]);
    expect(await mine("2026-12-30", 7)).toEqual([]);
  });

  it("doesn't send late when today's hour has passed (it is Monday noon)", async () => {
    await say(ADMIN, "hari ini jam 9", people, reminder({ ulang: "jadwal", hari: undefined, tanggal: ["2026-12-28"] }));
    expect(script.results[1]).toContain("sudah lewat");
    const out = await say(ADMIN, "tiap Senin jam 9", people, reminder({ hari: ["senin"] }));
    expect(out.join()).toContain("Tanggal berikutnya: Senin, 4 Januari 2027");
    await say(ADMIN, "ya");
    expect((await job("2026-12-28", 13)).filter((m) => m.text.includes("Rapat"))).toEqual([]);
  });

  it("warns when test mode keeps the messages with the admin", async () => {
    const out = await say(ADMIN, "buat", people, reminder({ sungguhan: undefined }));
    expect(out.join()).toContain("Mode uji aktif: pesan Rapat pengurus masuk ke nomor admin dulu");
  });
});
