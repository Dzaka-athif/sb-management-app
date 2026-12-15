import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it } from "vitest";
import { openMacDb } from "./mac-db";
import { appleToIso, isoToApple, macMessage, type MacRow, matchChats, newMacMessages, parseMacGroups, parseMacStatus } from "./mac-sync";
import type { GroupInfo } from "./schema";

const row = (r: Partial<MacRow>): MacRow => ({ pk: 1, stanza: "ABC", from_me: 0, text: null, date: isoToApple("2026-12-15T01:00:00.000Z"), type: 0, member_jid: null, member_name: null, push_name: null, caption: null, ...r });
const info = (nama: string, extra: Partial<GroupInfo> = {}): GroupInfo => ({ nama, nama_lain: [], ringkasan: "", anggota: "", pengumuman: "", id_grup: "", tab_chat: "", chat_sampai: "", ...extra });

describe("WhatsApp Mac sync: rows", () => {
  it("converts Apple time", () => {
    expect(appleToIso(0)).toBe("2001-01-01T00:00:00.000Z");
    expect(appleToIso(isoToApple("2026-12-15T01:02:03.000Z"))).toBe("2026-12-15T01:02:03.000Z");
  });

  it("reads a text message from a member, by number or LID", () => {
    expect(macMessage(row({ text: " Assalamualaikum ", member_jid: "61412345678@s.whatsapp.net", member_name: "Hendri" }), "Dzaka")).toEqual({
      id: "mac:ABC",
      at: "2026-12-15T01:00:00.000Z",
      from: "61412345678",
      name: "Hendri",
      text: "Assalamualaikum",
    });
    const lid = macMessage(row({ text: "siap", member_jid: "123456789012345@lid", push_name: "Osha" }), "Dzaka");
    expect([lid?.from, lid?.name]).toEqual(["123456789012345@lid", "Osha"]);
  });

  it("names Dzaka's own messages", () => {
    expect(macMessage(row({ text: "oke", from_me: 1 }), "Dzaka")).toMatchObject({ from: "", name: "Dzaka", text: "oke" });
  });

  it("marks attachments and locations, keeps captions, skips system and empty rows", () => {
    expect(macMessage(row({ type: 1, caption: "jadwal asrama" }), "D")?.text).toBe("[lampiran] jadwal asrama");
    expect(macMessage(row({ type: 15 }), "D")?.text).toBe("[lampiran]");
    expect(macMessage(row({ type: 5 }), "D")?.text).toBe("[lokasi]");
    expect(macMessage(row({ type: 6, text: "Hendri menambahkan Fahmi" }), "D")).toBeNull();
    expect(macMessage(row({ type: 14 }), "D")).toBeNull();
    expect(macMessage(row({ type: 0, text: "  " }), "D")).toBeNull();
    expect(macMessage(row({ type: 99 }), "D")).toBeNull();
    expect(macMessage(row({ type: 99, text: "baru" }), "D")?.text).toBe("baru");
  });

  it("falls back to the row number when there's no stanza id", () => {
    expect(macMessage(row({ stanza: null, pk: 42, text: "x" }), "D")?.id).toBe("mac:pk42");
  });
});

describe("WhatsApp Mac sync: groups", () => {
  const chats = [
    { pk: 1, jid: "1@g.us", name: "KHOTBAH , MUADZIN & piket JUMATAN" },
    { pk: 2, jid: "2@g.us", name: "Pengurus" },
    { pk: 3, jid: "3@g.us", name: "Pengurus" },
    { pk: 4, jid: "4@g.us", name: "Interstate" },
  ];

  it("matches by id_grup, then by name or other names, and refuses two chats with one name", () => {
    const infos = [info("Piket Jumat", { nama_lain: ["khotbah , muadzin & piket jumatan"] }), info("Pengurus"), info("Antar negara", { id_grup: "4@g.us" }), info("Lain")];
    const r = matchChats(["Piket Jumat", "Pengurus", "Antar negara", "Lain", "Hilang"], chats, infos);
    expect(r.map((m) => m.chat?.pk ?? m.error)).toEqual([
      1,
      "2 grup di WhatsApp Mac bernama sama; isi id_grup di AsistenInfoGrup",
      4,
      "tidak ditemukan di WhatsApp Mac; tulis nama grup persis seperti di WhatsApp di kolom nama_lain",
      "tidak ada lagi di tab AsistenInfoGrup",
    ]);
  });
});

describe("WhatsApp Mac sync: what is added", () => {
  const m = (id: string, at: string) => ({ id, at, from: "", text: id });

  it("skips ids already there, messages up to the last import, and from the time the assistant went live", () => {
    const existing = [
      { ...m("imp:1", "2026-12-01T00:00:00.000Z"), sumber: "impor" },
      { ...m("mac:a", "2026-12-02T00:00:00.000Z"), sumber: "mac" },
      { ...m("wa:1", "2026-12-10T00:00:00.000Z"), sumber: "wa" },
    ];
    const incoming = [m("mac:old", "2026-11-30T00:00:00.000Z"), m("mac:a", "2026-12-02T00:00:00.000Z"), m("mac:c", "2026-12-05T00:00:00.000Z"), m("mac:b", "2026-12-03T00:00:00.000Z"), m("mac:live", "2026-12-11T00:00:00.000Z")];
    expect(newMacMessages(incoming, existing).map((x) => x.id)).toEqual(["mac:b", "mac:c"]);
  });

  it("reads the saved groups and status", () => {
    expect(parseMacGroups("Piket, Jumat\n\n Pengurus \n")).toEqual(["Piket, Jumat", "Pengurus"]);
    expect(parseMacStatus('{"at":"2026-12-15T00:00:00.000Z","grup":[{"nama":"A","ditambahkan":"3"}]}')).toEqual({ at: "2026-12-15T00:00:00.000Z", grup: [{ nama: "A", ditambahkan: 3 }] });
    expect(parseMacStatus("")).toBeNull();
    expect(parseMacStatus("{bad")).toBeNull();
  });
});

describe("WhatsApp Mac database", () => {
  const dirs: string[] = [];
  afterEach(() => dirs.splice(0).forEach((d) => fs.rmSync(d, { recursive: true, force: true })));

  function fixture(withOptional = true): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mac-fixture-"));
    dirs.push(dir);
    const file = path.join(dir, "ChatStorage.sqlite");
    const db = new DatabaseSync(file);
    db.exec(`
      CREATE TABLE ZWACHATSESSION (Z_PK INTEGER PRIMARY KEY, ZCONTACTJID TEXT, ZPARTNERNAME TEXT, ZSESSIONTYPE INTEGER);
      CREATE TABLE ZWAMESSAGE (Z_PK INTEGER PRIMARY KEY, ZCHATSESSION INTEGER, ZSTANZAID TEXT, ZISFROMME INTEGER, ZTEXT TEXT, ZMESSAGEDATE REAL, ZMESSAGETYPE INTEGER, ZGROUPMEMBER INTEGER, ZMEDIAITEM INTEGER);
      CREATE TABLE ZWAGROUPMEMBER (Z_PK INTEGER PRIMARY KEY, ZMEMBERJID TEXT, ZCONTACTNAME TEXT);
      INSERT INTO ZWACHATSESSION VALUES (1, '1@g.us', 'Piket', 1), (2, '61400000000@s.whatsapp.net', 'Teman', 0);
      INSERT INTO ZWAGROUPMEMBER VALUES (1, '61412345678@s.whatsapp.net', NULL);
      INSERT INTO ZWAMESSAGE VALUES (1, 1, 'S1', 0, 'pertama', 100, 0, 1, NULL), (2, 1, 'S2', 0, NULL, 200, 1, 1, 1), (3, 2, 'S3', 0, 'pribadi', 300, 0, NULL, NULL);
    `);
    if (withOptional)
      db.exec(`
        CREATE TABLE ZWAPROFILEPUSHNAME (Z_PK INTEGER PRIMARY KEY, ZJID TEXT, ZPUSHNAME TEXT);
        CREATE TABLE ZWAMEDIAITEM (Z_PK INTEGER PRIMARY KEY, ZTITLE TEXT);
        INSERT INTO ZWAPROFILEPUSHNAME VALUES (1, '61412345678@s.whatsapp.net', 'Hendri');
        INSERT INTO ZWAMEDIAITEM VALUES (1, 'foto jadwal');
      `);
    db.close();
    return file;
  }

  it("lists only group chats and reads one chat's messages from a copy", () => {
    const file = fixture();
    const db = openMacDb(file);
    try {
      expect(db.check()).toEqual({ missing: [], optionalMissing: [] });
      expect(db.chats()).toEqual([{ pk: 1, jid: "1@g.us", name: "Piket" }]);
      const msgs = db.messages(1, 0).map((r) => macMessage(r, "Dzaka"));
      expect(msgs.map((x) => [x?.name, x?.text])).toEqual([
        ["Hendri", "pertama"],
        ["Hendri", "[lampiran] foto jadwal"],
      ]);
      expect(db.messages(1, 150)).toHaveLength(1);
      expect([db.firstMessage(1), db.newest()]).toEqual([100, 300]);
    } finally {
      db.close();
    }
  });

  it("works without the optional tables, and reports a changed layout", () => {
    const file = fixture(false);
    const db = openMacDb(file);
    try {
      expect(db.check().optionalMissing).toEqual(["ZWAPROFILEPUSHNAME", "ZWAMEDIAITEM"]);
      expect(macMessage(db.messages(1, 0)[0], "D")?.name).toBe("61412345678");
    } finally {
      db.close();
    }
    const broken = new DatabaseSync(file);
    broken.exec("ALTER TABLE ZWAMESSAGE RENAME COLUMN ZTEXT TO ZBODY");
    broken.close();
    const db2 = openMacDb(file);
    try {
      expect(db2.check().missing).toEqual(["ZWAMESSAGE.ZTEXT"]);
    } finally {
      db2.close();
    }
  });

  it("explains a missing database", () => {
    expect(() => openMacDb("/nonexistent/ChatStorage.sqlite")).toThrow(/tidak ada/);
  });
});
