import { describe, expect, it } from "vitest";
import { sydneyDate, sydneyHour } from "../dates";
import { bersihAnnouncement, jumatAnnouncement, khotbahMonthAnnouncement, weekendDmy, weekendPanjang } from "./messages";
import { dueTasks } from "./schedule";
import { DEFAULT_TUGAS_BERSIH, DEFAULT_TUGAS_JUMAT } from "./schema";
import { fillPiketTemplate, PIKET_TEMPLATES } from "./templates";

// The owner's own announcements (WhatsApp's invisible list characters removed).
const OWNER_JUMAT = `Assalamualaikum wr wb

MENGINGATKAN…
Jadwal khotbah dan muadzin

Jumat, 13-11-2026:
Jam 13:05

Khotbah : Pak Ramli
Tema : Khutbah-nya Ali bin Abi Tholib & Abdullah bin Mas’ud, Jilid 3, Halaman 266
Muadzin : Mas Yudha

Amal sholih muadzin untuk datang 30 menit sebelum khotbah dimulai dan langsung adzan pertama.
🤝🤝

Untuk giliran piket jumatan, mulai jam 12.30 PM:

1. Mas Jefri
2. Pak Kemal
3. Pak Luki

TUGAS-TUGAS PIKET :
1. Menjaga Toilet.
2. Mengatur parkir belakang SB.
3. Menata Sandal/Sepatu

Kerjakan karena Alloh, semoga Alloh paring sehat, lancar dan barokah.

Alhamdulillahi jaza kumullohu khoiro 🤝`;

const OWNER_MONTH_START = `Assalamualaikum wr wb

Berikut adalah jadwal Khotbah dan Muadzin bulan November 2026

*6 November*
Khotbah : Mas Fikri
Tema : Khutbah-nya Nabi SAW & Abu Bakar As-Siddiq, Jilid 3, Halaman 258
Muadzin : Mas Vino

*13 November*`;

describe("announcements match the owner's format", () => {
  it("weekly Jumat", () => {
    const text = jumatAnnouncement({
      friday: "2026-11-13",
      jamKhotbah: "13:05",
      khotib: "Pak Ramli",
      tema: "Khutbah-nya Ali bin Abi Tholib & Abdullah bin Mas’ud",
      jilidHalaman: "Jilid 3, Halaman 266",
      muadzin: "Mas Yudha",
      jamPiket: "12.30 PM",
      team: ["Mas Jefri", "Pak Kemal", "Pak Luki"],
      tugas: DEFAULT_TUGAS_JUMAT,
    });
    expect(text).toBe(OWNER_JUMAT);
  });

  it("monthly khotbah", () => {
    const text = khotbahMonthAnnouncement("2026-11", [
      { tanggal: "2026-11-06", khotib: "Mas Fikri", tema: "Khutbah-nya Nabi SAW & Abu Bakar As-Siddiq", jilidHalaman: "Jilid 3, Halaman 258", muadzin: "Mas Vino" },
      { tanggal: "2026-11-13", khotib: "Pak Ramli", tema: "x", jilidHalaman: "", muadzin: "Mas Yudha" },
    ]);
    expect(text.startsWith(OWNER_MONTH_START)).toBe(true);
    expect(text.endsWith("semoga Alloh paring aman, selamat, lancar dan barokah.  Alhamdulillahi jazakumullohu khoiro")).toBe(true);
  });

  it("weekend cleanup", () => {
    const text = bersihAnnouncement({
      saturday: "2026-11-14",
      sunday: "2026-11-15",
      members: ["Pak Gilang", "Pak Jaka", "Mas Krisna", "Mas Zainal", "Mas Tirta"],
      leader: "Pak Gilang",
      tugas: DEFAULT_TUGAS_BERSIH,
      catatanDalamMasjid: "NB : DALAM MASJID ( vakum karpet ) : Pak Jaka.",
      kafaroh: "$50",
    });
    expect(text).toContain("Giliran PIKET BERSIH2 MASJID\nWeekend, Tgl 14/15-11-2026:\n\n1. Pak Gilang\n2. Pak Jaka\n3. Mas Krisna\n4. Mas Zainal\n5. Mas Tirta\n\nLEADER: Pak Gilang");
    expect(text).toContain("Job 5\n1. Membersihkan Toilet perempuan");
    expect(text).toContain("NB : DALAM MASJID ( vakum karpet ) : Pak Jaka.\n\nNOTE :");
    expect(text).toContain("2. BAGI YANG TIDAK MELAKSANAKAN SUPAYA MEMBAYAR KAFAROH $50.");
  });

  it("weekend labels across a month end", () => {
    expect(weekendDmy("2026-10-31", "2026-11-01")).toBe("31-10/01-11-2026");
    expect(weekendPanjang("2026-11-21", "2026-11-22")).toBe("21/22 November 2026");
    expect(weekendPanjang("2026-10-31", "2026-11-01")).toBe("31 Oktober/1 November 2026");
  });
});

describe("templates", () => {
  it("bodies follow Meta's rules: no variable at the very start or end, no doubled variables", () => {
    for (const t of Object.values(PIKET_TEMPLATES)) {
      expect(t.body.trimStart().startsWith("{{")).toBe(false);
      expect(t.body.trimEnd().endsWith("}}")).toBe(false);
      expect(/\}\}\s*\{\{/.test(t.body)).toBe(false);
      const count = Math.max(0, ...[...t.body.matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1])));
      expect(t.example).toHaveLength(count);
      for (const q of t.quickReplies) expect(q.length).toBeLessThanOrEqual(20);
    }
  });

  it("fills the text", () => {
    expect(fillPiketTemplate("piket_cek", ["Mas Miko", "piket Jumatan hari ini (20 November)"])).toContain(
      "Apakah antum sudah melaksanakan piket Jumatan hari ini (20 November)?",
    );
  });
});

describe("schedule", () => {
  const kinds = (date: string, hour: number) => dueTasks(date, hour).map((t) => t.kind);

  it.each([
    ["2026-11-18", 9, ["jumat_draft", "khotbah_check"]], // Wednesday
    ["2026-11-19", 9, ["jumat_nudge", "khotbah_check"]], // Thursday
    ["2026-11-20", 9, ["bersih_close", "bersih_draft", "khotbah_check"]], // Friday
    ["2026-11-20", 15, ["jumat_check", "khotbah_check"]],
    ["2026-11-21", 9, ["bersih_nudge", "khotbah_check"]], // Saturday
    ["2026-11-22", 19, ["bersih_checkin", "khotbah_check"]], // Sunday
    ["2026-11-26", 19, ["bersih_final", "khotbah_check"]], // Thursday
    ["2026-11-23", 9, ["kafaroh_reminders", "khotbah_check"]], // Monday
    ["2026-11-18", 12, []],
  ] as const)("%s %i:00 → %j", (date, hour, expected) => {
    expect(kinds(date, hour)).toEqual(expected);
  });

  it("points each task at the right week", () => {
    expect(dueTasks("2026-11-18", 9)[0]).toEqual({ kind: "jumat_draft", friday: "2026-11-20" });
    expect(dueTasks("2026-11-27", 9).slice(0, 2)).toEqual([
      { kind: "bersih_close", saturday: "2026-11-21" },
      { kind: "bersih_draft", saturday: "2026-11-28" },
    ]);
    expect(dueTasks("2026-11-22", 19)[0]).toEqual({ kind: "bersih_checkin", saturday: "2026-11-21" });
    expect(dueTasks("2026-11-26", 19)[0]).toEqual({ kind: "bersih_final", saturday: "2026-11-21" });
  });

  it("the UTC cron times land on 9/15/19 Sydney on both sides of daylight saving", () => {
    // AEDT (UTC+11) in November, AEST (UTC+10) in June.
    expect([22, 4, 8].map((h) => sydneyHour(new Date(Date.UTC(2026, 10, 17, h))))).toEqual([9, 15, 19]);
    expect([23, 5, 9].map((h) => sydneyHour(new Date(Date.UTC(2026, 5, 16, h))))).toEqual([9, 15, 19]);
    expect(sydneyDate(new Date(Date.UTC(2026, 10, 17, 22)))).toBe("2026-11-18");
  });
});
