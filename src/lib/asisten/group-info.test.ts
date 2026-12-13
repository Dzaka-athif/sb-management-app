import { describe, expect, it } from "vitest";
import { groupNameFromExportFile, groupsNamed, infoFor, infoList, infoText, isStandIn, namesOf, standInChatTab, standInGroups } from "./group-info";
import { matchByNames } from "./private-logic";
import { type AsistenGroup, parseGroup, parseGroupInfo } from "./schema";

const KYAI = "120363046589930785@g.us";
const info = (...cells: string[]) => parseGroupInfo(cells)!;
const kyaiGroup = parseGroup([KYAI, "Kyai & Pnrbs Syd 2", "ya"]) as AsistenGroup;

const kyai = info("Kyai dan Penerobos Sydney 2", "Kyai & Pnrbs Syd 2", "Musyawarah pengurus");
const jumatan = info("Piket Jumatan", "grup jumatan, Jumatan Sabilillah", "Koordinasi piket Jumat", "Semua petugas", "Tim pekan ini, tiap Rabu", "", "Chat · Piket Jumatan");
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
  it("leaves out empty columns", () => {
    expect(infoText(jamaah)).toBe("Gabungan Sydney 1 & 2");
    expect(infoText(info("Interstate"))).toBe("");
  });
});

describe("imports", () => {
  it("reads the group's name from the export's file name", () => {
    expect(groupNameFromExportFile("WhatsApp Chat - Piket Jumatan.zip")).toBe("Piket Jumatan");
    expect(groupNameFromExportFile("WhatsApp Chat with Interstate.txt")).toBe("Interstate");
    expect(groupNameFromExportFile("Chat WhatsApp dengan Jamaah Sydney (1).txt")).toBe("Jamaah Sydney");
    expect(groupNameFromExportFile("_chat.txt")).toBe("");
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
