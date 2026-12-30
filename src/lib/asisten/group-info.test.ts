import { describe, expect, it } from "vitest";
import { chatSpan, groupNameFromExportFile, groupsNamed, infoFor, infoList, infoText, isStandIn, namesOf, otherGroups, standInChatTab, standInGroups, withImportedUntil, withLiveSince } from "./group-info";
import { matchByNames } from "./private-logic";
import { formatInTimeZone, stampInTimeZone } from "./time";
import { type AsistenGroup, parseGroup, parseGroupInfo } from "./schema";

const KYAI = "120363046589930785@g.us";
const info = (...cells: string[]) => parseGroupInfo(cells)!;
const kyaiGroup = parseGroup([KYAI, "Kyai & Pnrbs Syd 2", "ya"]) as AsistenGroup;

const kyai = info("Kyai dan Penerobos Sydney 2", "Kyai & Pnrbs Syd 2", "Musyawarah pengurus");
const jumatan = info("Piket Jumatan", "grup jumatan; Jumatan Sabilillah", "Koordinasi piket Jumat", "Semua petugas", "Tim pekan ini, tiap Rabu", "", "Chat · Piket Jumatan");
const jamaah = info("Jamaah Sydney", "", "Gabungan Sydney 1 & 2");
const infos = [kyai, jumatan, jamaah];

describe("parseGroupInfo", () => {
  it("reads a row and skips rows without a name", () => {
    expect(jumatan).toMatchObject({ nama: "Piket Jumatan", nama_lain: ["grup jumatan", "Jumatan Sabilillah"], tab_chat: "Chat · Piket Jumatan" });
    expect(parseGroupInfo(["", "", "tanpa nama"])).toBeNull();
    expect(parseGroupInfo([])).toBeNull();
  });
});

describe("infoFor", () => {
  it("links by name or other name while id_grup is empty", () => {
    expect(infoFor(kyaiGroup, infos)).toBe(kyai);
  });
  it("prefers the row with the group's id, and never uses a row that belongs to another id", () => {
    const byId = info("Nama bebas", "", "", "", "", KYAI);
    expect(infoFor(kyaiGroup, [kyai, byId])).toBe(byId);
    expect(infoFor(kyaiGroup, [info("Kyai & Pnrbs Syd 2", "", "", "", "", "1@g.us")])).toBeUndefined();
  });
  it("links nothing to a group without a name", () => {
    expect(infoFor({ id: "9@g.us", nama: "" }, infos)).toBeUndefined();
  });
});

describe("standInGroups", () => {
  const standIns = standInGroups(infos, [kyaiGroup]);
  it("holds only the groups the assistant isn't in, with their imported chat", () => {
    expect(standIns.map((g) => g.nama)).toEqual(["Piket Jumatan", "Jamaah Sydney"]);
    expect(standIns.every((g) => isStandIn(g.id) && !g.aktif)).toBe(true);
    expect(standIns[0].tab_chat).toBe("Chat · Piket Jumatan");
  });
  it("is found by its other names", () => {
    const find = (q: string) => matchByNames(q, [kyaiGroup, ...standIns], (g) => namesOf(g, infos)).map((g) => g.nama);
    expect(find("grup jumatan")).toEqual(["Piket Jumatan"]);
    expect(find("penerobos")).toEqual(["Kyai & Pnrbs Syd 2"]);
    expect(find("jamaah sydney")).toEqual(["Jamaah Sydney"]);
  });
});

describe("text for the assistant", () => {
  it("shows each group once and says where the assistant isn't", () => {
    const text = infoList(infos, [kyaiGroup]);
    expect(text).toContain("- Kyai dan Penerobos Sydney 2 (di daftar grup: Kyai & Pnrbs Syd 2): Musyawarah pengurus");
    expect(text).toContain("- Jamaah Sydney (asisten belum ada di grup ini): Gabungan Sydney 1 & 2");
    expect(text.match(/^- /gm)).toHaveLength(3);
  });
  it("says until when an imported chat goes", () => {
    expect(infoText(info("X", "", "", "", "", "", "Chat · X", "13 Des 2026 14.31 AEDT"))).toBe("Chat tersimpan: impor lengkap sampai 13 Des 2026 14.31 AEDT");
  });
  it("leaves out empty columns", () => {
    expect(infoText(jamaah)).toBe("Gabungan Sydney 1 & 2");
    expect(infoText(info("Interstate"))).toBe("");
  });
});

describe("otherGroups", () => {
  const data = { groups: [kyaiGroup], infos, history: new Map(), notes: [] };
  const open = { ...kyaiGroup, baca_semua: true };
  it("opens every group only when the switch is on and a pengurus asks", () => {
    expect(otherGroups(open, data, true)).toMatchObject({ groups: [kyaiGroup], infos });
    expect(otherGroups(open, data, true)!.standIns).toHaveLength(2);
    expect(otherGroups(open, data, false)).toBeUndefined();
    expect(otherGroups(kyaiGroup, data, true)).toBeUndefined();
  });
  it("is off for rows from before the column existed", () => {
    expect(kyaiGroup.baca_semua).toBe(false);
    expect(parseGroup([KYAI, "X", "ya", "admin", 50, "", "", "", "", "", "ya"])!.baca_semua).toBe(true);
  });
});

describe("chat_sampai", () => {
  const LIVE = "pesan langsung (live) sejak 20 Des 2026 09.00 AEDT";
  const at = "2026-12-19T22:00:00.000Z";
  it("gets the live half once, after what the import wrote", () => {
    expect(withLiveSince("13 Des 2026 14.31 AEDT", at)).toBe(`13 Des 2026 14.31 AEDT; ${LIVE}`);
    expect(withLiveSince("", at)).toBe(LIVE);
    expect(withLiveSince(`13 Des 2026 14.31 AEDT; ${LIVE}`, "2027-01-01T00:00:00.000Z")).toBeNull();
    expect(withLiveSince("13 Des 2026, live sejak 14 Des", at)).toBeNull();
  });
  it("keeps the live half when a newer export is imported", () => {
    expect(withImportedUntil(`13 Des 2026 14.31 AEDT; ${LIVE}`, "21 Des 2026 10.00 AEDT")).toBe(`21 Des 2026 10.00 AEDT; ${LIVE}`);
    expect(withImportedUntil("13 Des 2026 14.31 AEDT", "21 Des 2026 10.00 AEDT")).toBe("21 Des 2026 10.00 AEDT");
  });
  it("uses Sydney time with the right zone in winter too", () => {
    expect(chatSpan(withLiveSince("", "2027-06-30T23:05:00.000Z")!).live).toBe("pesan langsung (live) sejak 1 Jul 2027 09.05 AEST");
  });
  it("shows both halves in English on the English website", () => {
    const both = `13 Des 2026 14.31 AEDT (WhatsApp Mac); ${LIVE}`;
    expect(chatSpan(both, "en")).toEqual({ until: "13 Dec 2026 14:31 AEDT (WhatsApp Mac)", live: `live messages since ${stampInTimeZone(at, "en")}` });
    expect(chatSpan("13 Des 2026, live sejak 14 Des", "en")).toEqual({ until: "13 Dec 2026", live: "live messages since 14 Dec" });
    expect(stampInTimeZone("2027-06-30T23:05:00.000Z", "en")).toBe("1 Jul 2027 09:05 AEST");
    expect(formatInTimeZone("2026-12-12T03:03:00.000Z", "en")).toBe("Sat 12 Dec 14:03");
    expect(formatInTimeZone("2026-12-12T03:03:00.000Z")).toBe("Sab 12 Des 14.03");
  });
  it("reads well without an import", () => {
    expect(infoText(info("X", "", "", "", "", "", "", LIVE))).toBe(`Chat tersimpan: ${LIVE}`);
  });
});

describe("imports", () => {
  it("reads the group's name from the export's file name", () => {
    expect(groupNameFromExportFile("WhatsApp Chat - Piket Jumatan.zip")).toBe("Piket Jumatan");
    expect(groupNameFromExportFile("WhatsApp Chat with Interstate.txt")).toBe("Interstate");
    expect(groupNameFromExportFile("Chat WhatsApp dengan Jamaah Sydney (1).txt")).toBe("Jamaah Sydney");
    expect(groupNameFromExportFile("WhatsApp Chat - 4S - Sydney 2 - without media.zip")).toBe("4S - Sydney 2");
    expect(groupNameFromExportFile("WhatsApp Chat - PENGURUS Se DAERAH -  with media.zip")).toBe("PENGURUS Se DAERAH");
    expect(groupNameFromExportFile("_chat.txt")).toBe("");
  });
  it("matches a WhatsApp name with commas and emoji", () => {
    const khotbah = [info("Piket Jumatan", "✅ KHOTBAH , MUADZIN & piket JUMATAN barokah ✅")];
    expect(groupsNamed("✅ KHOTBAH , MUADZIN & piket JUMATAN barokah ✅", standInGroups(khotbah, []), khotbah)).toHaveLength(1);
  });
  it("only accepts an exact name", () => {
    const all = [kyaiGroup, ...standInGroups(infos, [kyaiGroup])];
    expect(groupsNamed("Jumatan", all, infos)).toEqual([]);
    expect(groupsNamed("jumatan sabilillah", all, infos).map((g) => g.nama)).toEqual(["Piket Jumatan"]);
  });
  it("makes a tab name Sheets accepts", () => {
    expect(standInChatTab("Gabungan 4S: Kel. Syd 1/2")).toBe("Chat · Gabungan 4S Kel. Syd 1 2");
  });
});
