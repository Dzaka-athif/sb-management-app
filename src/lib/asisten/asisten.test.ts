import { describe, expect, it } from "vitest";
import { parseKirimiWebhook } from "../gateway/kirimi-parse";
import { addressedTo, appendHistory, mentionTokens, transcript } from "./address";
import { idDigits, parseGroup, parseHistory, parseSettings } from "./schema";

const settings = { identitas: ["61400000000", "123456789012345"], kataPanggil: ["asisten", "bot"] };

describe("addressedTo", () => {
  it("answers a tag of its number and takes the tag out", () => {
    const r = addressedTo({ text: "@61400000000 buatkan pengumuman khotbah bulan depan" }, settings);
    expect(r).toEqual({ addressed: true, via: "tag", request: "buatkan pengumuman khotbah bulan depan" });
  });

  it("answers a tag of its LID in the middle of a message, keeping other tags", () => {
    const r = addressedTo({ text: "Tolong @123456789012345 ingatkan @62811111111 soal rapat" }, settings);
    expect(r.addressed).toBe(true);
    expect(r.request).toBe("Tolong ingatkan @62811111111 soal rapat");
  });

  it("answers when the gateway lists it as tagged", () => {
    const r = addressedTo({ text: "@Asisten rangkum", mentions: ["123456789012345@lid"] }, settings);
    expect(r.via).toBe("tag");
  });

  it("answers a reply to its own message", () => {
    expect(addressedTo({ text: "yang ini juga", quotedFrom: "61400000000@s.whatsapp.net" }, settings)).toMatchObject({ addressed: true, via: "balasan" });
  });

  it("answers a call word at the start, with or without @", () => {
    expect(addressedTo({ text: "Asisten, rangkum diskusi tadi" }, settings)).toEqual({ addressed: true, via: "kata", request: "rangkum diskusi tadi" });
    expect(addressedTo({ text: "@bot: jadwal Jumat ini?" }, settings).request).toBe("jadwal Jumat ini?");
  });

  it("ignores other people's tags and a call word inside another word or sentence", () => {
    expect(addressedTo({ text: "@62811111111 sudah transfer" }, settings).addressed).toBe(false);
    expect(addressedTo({ text: "asistennya mana?" }, settings).addressed).toBe(false);
    expect(addressedTo({ text: "nanti tanya asisten saja" }, settings).addressed).toBe(false);
  });

  it("works with only call words before its ids are known", () => {
    expect(addressedTo({ text: "asisten tolong" }, { identitas: [], kataPanggil: ["asisten"] }).addressed).toBe(true);
  });
});

describe("memory", () => {
  it("keeps the newest messages and cuts long ones", () => {
    const h = Array.from({ length: 5 }, (_, i) => ({ at: "", from: "1", text: `m${i}` }));
    const next = appendHistory(h, [{ at: "", from: "2", text: "x".repeat(2000) }], 3);
    expect(next.map((m) => m.text.slice(0, 2))).toEqual(["m3", "m4", "xx"]);
    expect(next[2].text.length).toBe(1501);
    expect(appendHistory(h, [], 0)).toEqual([]);
  });

  it("reads stored history tolerantly", () => {
    expect(parseHistory("not json")).toEqual([]);
    expect(parseHistory(JSON.stringify([{ id: "a", at: "t", from: "1", name: "Budi", text: "hai" }, { nope: 1 }]))).toEqual([{ id: "a", at: "t", from: "1", name: "Budi", text: "hai" }]);
  });

  it("writes the chat as lines with the assistant's own name", () => {
    const t = transcript([
      { at: "2026-12-12T03:03:00.000Z", from: "61411", name: "Athif", text: "Jumat ini khotib Mas Fikri" },
      { at: "2026-12-12T03:04:00.000Z", from: "bot", text: "Baik" },
    ]);
    expect(t).toMatch(/^\[Sab 12 Des 14\.03\] Athif: Jumat ini khotib Mas Fikri\n\[Sab 12 Des 14\.04\] Asisten: Baik$/);
  });

  it("lists tags seen in a text", () => {
    expect(mentionTokens("@123456789012345 dan @123456789012345 juga @61400000000")).toEqual(["123456789012345", "61400000000"]);
  });
});

describe("schema", () => {
  it("reduces numbers and LIDs to comparable ids", () => {
    expect(idDigits("+61 400 000 000")).toBe("61400000000");
    expect(idDigits("0400000000")).toBe("61400000000");
    expect(idDigits("61400000000@s.whatsapp.net")).toBe("61400000000");
    expect(idDigits("0812345678901@lid")).toBe("0812345678901");
  });

  it("parses a group row with safe defaults (off, admins only)", () => {
    expect(parseGroup(["120363@g.us", "Pengurus"])).toMatchObject({ id: "120363@g.us", nama: "Pengurus", aktif: false, siapa: "admin", riwayat: 50, tab_chat: "" });
    expect(parseGroup(["120363@g.us", "", "ya", "semua", 500])).toMatchObject({ aktif: true, siapa: "semua", riwayat: 100 });
    expect(parseGroup(["", ""])).toBeNull();
  });

  it("parses settings, keeping defaults for missing keys", () => {
    const s = parseSettings([
      ["identitas_bot", "0400 000 000, 123456789012345@lid"],
      ["batas_harian", "10"],
    ]);
    expect(s).toEqual({ identitas: ["61400000000", "123456789012345"], kataPanggil: ["asisten"], pengirimTambahan: [], batasHarian: 10, simpanFotoHari: 180, jadwalPengajar: [] });
  });
});

describe("Kirimi group messages", () => {
  const group = {
    event: "message",
    msgId: "GRP1",
    from: "120363000000000000@g.us",
    isFromGroup: true,
    participant: "123456789012345@lid",
    name: "Athif",
    message: "@111111111111111 buatkan pengumuman",
    messageType: "text",
  };

  it("keeps a LID participant as a LID instead of turning it into a phone number", () => {
    const e = parseKirimiWebhook(group);
    expect(e.kind === "message" && e.message.from).toBe("123456789012345@lid");
  });

  it("prefers the mapped real number", () => {
    const e = parseKirimiWebhook({ ...group, senderAlt: "61400000023" });
    expect(e.kind === "message" && e.message.from).toBe("61400000023");
  });

  it("reads tags, the quoted sender and the group name when present", () => {
    const e = parseKirimiWebhook({ ...group, contextInfo: { mentionedJid: ["111111111111111@lid"], participant: "61400000000@s.whatsapp.net" }, groupSubject: "Pengurus" });
    expect(e.kind === "message" && e.message).toMatchObject({ mentions: ["111111111111111@lid"], quotedFrom: "61400000000@s.whatsapp.net", groupName: "Pengurus", groupId: "120363000000000000@g.us" });
  });
});
