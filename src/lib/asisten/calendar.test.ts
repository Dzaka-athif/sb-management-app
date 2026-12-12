import { describe, expect, it } from "vitest";
import { calendarRows, calendarText, calendarTitle, daysInMonth, layoutCalendar, monthWeeks, parseCalendars, WARNA, wrappedLines } from "./calendar";
import { recentImageFor } from "./address";

describe("calendar layout", () => {
  it("lays out November 2026 Monday-first, like the pengurus calendar", () => {
    const weeks = monthWeeks("2026-11");
    expect(weeks).toHaveLength(6);
    expect(weeks[0].slice(0, 6).every((d) => d === null)).toBe(true);
    expect(weeks[0][6]).toBe("2026-11-01"); // Sunday 1 Nov
    expect(weeks[5][0]).toBe("2026-11-30");
    expect(weeks[5].slice(1).every((d) => d === null)).toBe(true);
    expect(daysInMonth("2026-02")).toBe(28);
    expect(daysInMonth("2028-02")).toBe(29);
  });

  it("titles the picture with the month and the group's title", () => {
    expect(calendarTitle({ bulan: "2026-11", judul: "Sydney 2 (Pengurus)" })).toBe("NOVEMBER – SYDNEY 2 (PENGURUS)");
    expect(calendarTitle({ bulan: "2026-12", judul: "" })).toBe("DECEMBER");
  });

  it("wraps text by word", () => {
    expect(wrappedLines("Sambung Desa", 16)).toBe(1);
    expect(wrappedLines("Sambung Kelompok Sydney 2 (Khotbah)", 16)).toBe(3);
    expect(wrappedLines("x".repeat(40), 16)).toBe(3);
  });

  it("colours a day by its first coloured event and grows a week to fit", () => {
    const l = layoutCalendar({
      grup_id: "g",
      bulan: "2026-11",
      judul: "",
      acara: [
        { tanggal: "2026-11-21", acara: "Sambung Ibu2 Daerah", warna: "" },
        { tanggal: "2026-11-21", acara: "Sambung Muda/i Daerah", warna: "ungu" },
        { tanggal: "2026-11-21", acara: "Teks English", warna: "" },
        { tanggal: "2026-12-01", acara: "bulan lain", warna: "merah" },
      ],
    });
    const sat21 = l.weeks[3].days[5];
    expect(sat21.day).toBe(21);
    expect(sat21.color).toBe(WARNA.ungu);
    expect(sat21.events.map((e) => e.text)).toEqual(["Sambung Ibu2 Daerah", "Sambung Muda/i Daerah", "Teks English"]);
    expect(l.weeks[3].eventsHeight).toBeGreaterThanOrEqual(sat21.events.reduce((s, e) => s + e.height, 0));
    expect(l.weeks.flatMap((w) => w.days).some((d) => d.events.some((e) => e.text === "bulan lain"))).toBe(false);
  });
});

describe("calendar storage", () => {
  it("round-trips through sheet rows, grouping by group and month", () => {
    const cal = {
      grup_id: "1@g.us",
      bulan: "2026-11",
      judul: "Sydney 2 (Pengurus)",
      acara: [
        { tanggal: "2026-11-03" as const, acara: "Sambung Kelompok", warna: "biru" as const },
        { tanggal: "2026-11-03" as const, acara: "Musyawarah", warna: "" as const },
      ],
    };
    const rows = calendarRows(cal, "2026-12-12T00:00:00Z");
    const other = calendarRows({ ...cal, grup_id: "2@g.us", acara: [] }, "2026-12-12T00:00:00Z");
    const parsed = parseCalendars([...rows, ...other], "2026-12-12");
    expect(parsed).toHaveLength(2);
    expect(parsed[0]).toMatchObject({ grup_id: "1@g.us", bulan: "2026-11", judul: "Sydney 2 (Pengurus)", acara: cal.acara });
    expect(parsed[1]).toMatchObject({ grup_id: "2@g.us", acara: [] });
    expect(calendarText(parsed[0])).toContain("- tanggal 3: Sambung Kelompok [biru]");
  });

  it("reads rows typed by hand tolerantly", () => {
    const parsed = parseCalendars([["1@g.us", "", "", "5/11/2026", "Sambung Desa", "Pink", ""]], "2026-12-12");
    expect(parsed[0]).toMatchObject({ bulan: "2026-11", acara: [{ tanggal: "2026-11-05", acara: "Sambung Desa", warna: "" }] });
  });
});

describe("a picture sent with a request", () => {
  const at = (min: number) => new Date(Date.UTC(2026, 11, 12, 10, min)).toISOString();
  it("uses the request's own picture, else the same person's picture from the last 10 minutes", () => {
    const req = { from: "61400000001", at: at(20), text: "asisten, buat seperti ini" };
    expect(recentImageFor({ ...req, media: "https://x/own.jpg" }, [])).toBe("https://x/own.jpg");
    const history = [
      { from: "61400000001", at: at(5), text: "[lampiran]", media: "https://x/old.jpg" },
      { from: "61400000002", at: at(15), text: "[lampiran]", media: "https://x/other.jpg" },
      { from: "61400000001", at: at(14), text: "[lampiran]", media: "https://x/mine.jpg" },
    ];
    expect(recentImageFor(req, history)).toBe("https://x/mine.jpg");
    expect(recentImageFor(req, history.slice(0, 2))).toBeUndefined();
  });
});

describe("pictures in the chat", () => {
  it("numbers pictures in the transcript and finds them by number", async () => {
    const { pictures, transcript } = await import("./address");
    const history = [
      { from: "61400000001", name: "Hendri", at: "2026-12-12T01:00:00Z", text: "[lampiran]", media: "https://x/desa.jpg" },
      { from: "61400000002", name: "Osha", at: "2026-12-12T01:01:00Z", text: "ini kalender daerah", media: "https://x/daerah.jpg" },
      { from: "61400000001", name: "Hendri", at: "2026-12-12T01:02:00Z", text: "oke" },
    ];
    const t = transcript(history);
    expect(t).toContain("Hendri: [gambar 1]");
    expect(t).toContain("Osha: [gambar 2] ini kalender daerah");
    expect(pictures(history).map((p) => p.media)).toEqual(["https://x/desa.jpg", "https://x/daerah.jpg"]);
  });
});

describe("chat memory size", () => {
  it("keeps the stored history under the Google Sheets cell limit", async () => {
    const { appendHistory, HISTORY_MAX_CHARS } = await import("./address");
    const long = (i: number) => ({ at: "2026-12-12T00:00:00Z", from: "61400000001", text: `${i} ${"x".repeat(2000)}` });
    const out = appendHistory([], Array.from({ length: 80 }, (_, i) => long(i)), 80);
    expect(JSON.stringify(out).length).toBeLessThanOrEqual(HISTORY_MAX_CHARS);
    expect(out.at(-1)!.text.startsWith("79 ")).toBe(true);
    expect(out.length).toBeGreaterThan(20);
  });
});
