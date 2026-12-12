import { describe, expect, it } from "vitest";
import { searchArchive } from "./address";
import { parseWhatsAppExport, sydneyToIso } from "./export-parse";
import { archiveRow, chatTabName, parseArchive } from "./schema";

describe("WhatsApp chat export", () => {
  it("reads an iPhone export in Indonesian, with multi-line messages and attachments", () => {
    const txt = [
      "[05/12/26, 19.03.21] Pengurus Sabilillah: ‎Pesan dan panggilan terenkripsi secara end-to-end.",
      "[05/12/26, 19.04.02] Hendri: Assalamualaikum",
      "jadwal asrama terlampir",
      "[05/12/26, 19.04.40] Hendri: ‎<attached: 00000012-PHOTO-2026-12-05-19-04-40.jpg>",
      "[05/12/26, 19.05.00] ‪+61 412 345 678‬: siap",
      "[05/12/26, 19.06.00] Osha: Pesan ini dihapus",
      "[05/12/26, 19.07.00] Hendri menambahkan Fahmi",
    ].join("\n");
    const r = parseWhatsAppExport(txt);
    expect(r.messages.map((m) => [m.name, m.text])).toEqual([
      ["Pengurus Sabilillah", "Pesan dan panggilan terenkripsi secara end-to-end."],
      ["Hendri", "Assalamualaikum\njadwal asrama terlampir"],
      ["Hendri", "[lampiran]"],
      ["+61 412 345 678", "siap"],
    ]);
    expect(r.messages[3].from).toBe("61412345678");
    expect(r.system).toBe(1);
    // 5 Dec 2026 19:04 in Sydney (AEDT, UTC+11) = 08:04 UTC.
    expect(r.messages[1].at).toBe("2026-12-05T08:04:02.000Z");
  });

  it("reads an Android export in English with AM/PM and US day order", () => {
    const txt = ["12/13/26, 2:03 PM - Nasrul: see you tonight", "12/13/26, 12:15 AM - Agustian: <Media omitted>", "1/2/27, 9:00 AM - Nasrul: happy new year <This message was edited>"].join("\n");
    const r = parseWhatsAppExport(txt);
    expect(r.dateOrder).toBe("mdy");
    expect(r.messages.map((m) => m.text)).toEqual(["see you tonight", "[lampiran]", "happy new year"]);
    expect(r.messages[0].at).toBe("2026-12-13T03:03:00.000Z");
    expect(r.messages[1].at).toBe("2026-12-12T13:15:00.000Z");
  });

  it("gives the same message the same id, so importing twice adds nothing", () => {
    const a = parseWhatsAppExport("12/12/26 14.03 - Hendri: oke");
    const b = parseWhatsAppExport("12/12/26 14.03 - Hendri: oke");
    expect(a.messages[0].id).toMatch(/^imp:/);
    expect(a.messages[0].id).toBe(b.messages[0].id);
  });

  it("converts Sydney wall time across daylight saving", () => {
    expect(sydneyToIso(2026, 7, 1, 10, 0)).toBe("2026-07-01T00:00:00.000Z"); // AEST +10
    expect(sydneyToIso(2026, 1, 1, 10, 0)).toBe("2025-12-31T23:00:00.000Z"); // AEDT +11
  });
});

describe("full chat history", () => {
  it("names a group's tab readably and safely", () => {
    expect(chatTabName({ id: "120363111111114821@g.us", nama: "Pengurus: Sydney 2 [aktif]" })).toBe("Chat · Pengurus Sydney 2 aktif · 4821");
    expect(chatTabName({ id: "120363111111114821@g.us", nama: "" })).toBe("Chat · Grup · 4821");
  });

  it("round-trips messages through the tab's rows", () => {
    const m = { id: "k1", at: "2026-12-12T01:00:00.000Z", from: "61400000001", name: "Hendri", text: "foto kalender", media: "https://x.blob.vercel-storage.com/asisten/a.jpg" };
    expect(parseArchive([archiveRow(m, "wa")])).toEqual([{ ...m, sumber: "wa" }]);
  });

  it("searches by words, sender and date, and returns the newest matches", () => {
    const msgs = [
      { at: "2026-10-01T01:00:00Z", from: "1", name: "Hendri", text: "Rapat Asrama CAI hari Senin" },
      { at: "2026-11-01T01:00:00Z", from: "2", name: "Osha", text: "asrama cai diundur" },
      { at: "2026-12-01T01:00:00Z", from: "1", name: "Hendri", text: "Piket bersih masjid" },
      { at: "2026-12-02T01:00:00Z", from: "bot", text: "Jadwal asrama sudah dibuat" },
    ];
    const day = (iso: string) => iso.slice(0, 10);
    expect(searchArchive(msgs, { kata: "ASRAMA cai", jumlah: 60 }, day).found.map((m) => m.name)).toEqual(["Hendri", "Osha"]);
    expect(searchArchive(msgs, { pengirim: "hendri", jumlah: 60 }, day).total).toBe(2);
    expect(searchArchive(msgs, { pengirim: "asisten", jumlah: 60 }, day).total).toBe(1);
    expect(searchArchive(msgs, { dari: "2026-11-01", sampai: "2026-12-01", jumlah: 60 }, day).total).toBe(2);
    const newest = searchArchive(msgs, { kata: "asrama", jumlah: 1 }, day);
    expect([newest.total, newest.found[0].from]).toEqual([3, "bot"]);
  });
});

describe("export with media", () => {
  it("keeps the caption of a photo and finds the chat file among the media", async () => {
    const { parseWhatsAppExport, chatFileIn } = await import("./export-parse");
    const r = parseWhatsAppExport(["12/12/26 14.03 - Hendri: IMG-20261212-WA0003.jpg (file attached)", "Kalender Desember", "12/12/26 14.04 - Osha: ‎<attached: 00000013-PHOTO-2026-12-12-14-04-00.jpg>"].join("\n"));
    expect(r.messages.map((m) => m.text)).toEqual(["[lampiran] Kalender Desember", "[lampiran]"]);
    expect(
      chatFileIn([
        { name: "notulen.txt", size: 90_000 },
        { name: "00000013-PHOTO-2026-12-12-14-04-00.jpg", size: 300_000 },
        { name: "_chat.txt", size: 20_000 },
      ]),
    ).toBe("_chat.txt");
    expect(chatFileIn([{ name: "WhatsApp Chat with Pengurus.txt", size: 1 }, { name: "a.txt", size: 9 }])).toBe("WhatsApp Chat with Pengurus.txt");
  });
});
