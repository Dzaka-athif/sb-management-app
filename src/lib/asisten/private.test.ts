import { describe, expect, it } from "vitest";
import { parseAsistenPrefix } from "../whatsapp/commands";
import { ASISTEN_JENIS, draftPreview, editUser, matchByName, membersToRecord, privateAccess, readableGroups, uniqueContacts, withProgramMessages } from "./private-logic";
import { type AsistenGroup, type AsistenUser, findUser, type HistoryMessage, isHiddenId, parseGroup, parseUser, privateChatId, userKey } from "./schema";

const user = (id: string, over: Partial<AsistenUser> = {}): AsistenUser => ({ id, nama: "", grup: [], izin: true, diperbarui_pada: "", id_wa: "", ...over });
const group = (id: string, nama: string): AsistenGroup => ({
  id,
  nama,
  aktif: true,
  siapa: "admin",
  riwayat: 50,
  instruksi: "",
  ditemukan_pada: "",
  diperbarui_pada: "",
  tab_chat: "",
  pribadi: false,
  baca_semua: false,
});

const KYAI = "1203630001@g.us";
const PENGURUS = "1203630002@g.us";
const settings = { pengirimTambahan: ["98765432109876"] };
const admins = ["61400000023"];

describe("privateAccess", () => {
  it("lets pengurus in, reading every group", () => {
    expect(privateAccess("61400000023", settings, [], admins)).toMatchObject({ allowed: true, pengurus: true });
    expect(privateAccess("98765432109876@lid", settings, [], admins)).toMatchObject({ allowed: true, pengurus: true });
  });

  it("lets a permitted member in, limited to their groups", () => {
    const users = [user("6281234567890", { nama: "Ust. Hasan", grup: [KYAI] })];
    expect(privateAccess("+62 812-3456-7890", settings, users, admins)).toEqual({ allowed: true, pengurus: false, nama: "Ust. Hasan", groups: [KYAI] });
  });

  it("matches a LID on the list by its digits", () => {
    const users = [user("123456789012345@lid", { grup: [KYAI] })];
    expect(privateAccess("123456789012345@lid", settings, users, admins).allowed).toBe(true);
  });

  it("refuses someone whose permit was switched off, or who isn't listed", () => {
    expect(privateAccess("6281234567890", settings, [user("6281234567890", { izin: false })], admins).allowed).toBe(false);
    expect(privateAccess("6281111111111", settings, [], admins).allowed).toBe(false);
  });
});

describe("a person with a number and a hidden id", () => {
  const LID = "235501764276283";
  const basit = user(LID, { nama: "Basit Febrian", grup: [KYAI] });
  const edited = editUser(basit, "Basit", "0412 345 678", [basit]);
  it("is moved to their phone number, keeping the hidden id and the groups", () => {
    expect(edited).toEqual({ row: LID, save: { ...basit, id: "61412345678", id_wa: LID, nama: "Basit" } });
  });
  it("is then recognised in a private chat and in the group, once", () => {
    const users = [(edited as { save: AsistenUser }).save];
    expect(privateAccess("61412345678", settings, [basit], admins).allowed).toBe(false);
    expect(privateAccess("61412345678", settings, users, admins)).toMatchObject({ allowed: true, pengurus: false, groups: [KYAI] });
    expect(membersToRecord(KYAI, [{ id: LID, nama: "Basit Febrian" }], users)).toEqual({ add: [], tag: [] });
    expect(membersToRecord(PENGURUS, [{ id: LID, nama: "" }], users).tag[0]).toMatchObject({ id: "61412345678", id_wa: LID, grup: [KYAI, PENGURUS] });
    expect(privateAccess(LID, settings, [{ ...users[0], izin: false }], admins).allowed).toBe(false);
  });
  it("can have a mistyped number corrected", () => {
    const typo = user("61412345679", { nama: "Basit", id_wa: LID, grup: [KYAI] });
    expect(editUser(typo, "Basit", "61412345678", [typo])).toMatchObject({ row: "61412345679", save: { id: "61412345678", id_wa: LID } });
  });
  it("is merged with a row already added by hand, and stays off if either was", () => {
    const manual = user("61412345678", { nama: "Basit (manual)" });
    expect(editUser(basit, "Basit", "61412345678", [basit, manual])).toMatchObject({ row: "61412345678", remove: LID, save: { id: "61412345678", id_wa: LID, grup: [KYAI], izin: true } });
    expect(editUser(basit, "Basit", "61412345678", [basit, { ...manual, izin: false }])).toMatchObject({ save: { izin: false } });
  });
  it("can't take a number that belongs to someone else", () => {
    const other = user("61412345678", { nama: "Fauzan", id_wa: "158970044018893" });
    expect(editUser(basit, "Basit", "61412345678", [basit, other])).toEqual({ error: "Nomor itu sudah dipakai Fauzan di daftar ini." });
  });
  it("refuses something that isn't a number, but lets only the name change", () => {
    expect(editUser(basit, "Basit", "123", [basit])).toHaveProperty("error");
    expect(editUser(basit, "Basit F.", LID, [basit])).toEqual({ row: LID, save: { ...basit, nama: "Basit F." } });
  });
  it("tells hidden ids from numbers, and reads rows from before the column", () => {
    expect([LID, "22643252154442", "1@lid", "61412345678", "6281234567890"].map(isHiddenId)).toEqual([true, true, true, false, false]);
    expect(parseUser([LID, "Basit", KYAI, "ya", ""])!.id_wa).toBe("");
    expect(findUser([basit], "")).toBeUndefined();
  });
});

describe("readableGroups", () => {
  const groups = [group(KYAI, "Kyai dan Penerobos"), group(PENGURUS, "Pengurus")];
  it("gives pengurus every group and members only their own", () => {
    expect(readableGroups({ allowed: true, pengurus: true, groups: [] }, groups)).toHaveLength(2);
    expect(readableGroups({ allowed: true, pengurus: false, groups: [KYAI] }, groups).map((g) => g.nama)).toEqual(["Kyai dan Penerobos"]);
  });
});

describe("membersToRecord", () => {
  it("adds new senders once, keeping LIDs reachable", () => {
    const r = membersToRecord(KYAI, [
      { id: "6281234567890", nama: "Hasan" },
      { id: "123456789012345@lid", nama: "" },
      { id: "6281234567890", nama: "Hasan lama" },
      { id: "bot", nama: "" },
    ], []);
    expect(r.add.map((u) => [u.id, u.nama, u.grup])).toEqual([
      ["6281234567890", "Hasan", [KYAI]],
      ["123456789012345@lid", "", [KYAI]],
    ]);
    expect(r.tag).toEqual([]);
  });

  it("links someone already listed to another group, and leaves a revoked permit off", () => {
    const users = [user("6281234567890", { grup: [PENGURUS], nama: "Hasan" }), user("6289999999999", { izin: false })];
    const r = membersToRecord(KYAI, [{ id: "6281234567890", nama: "x" }, { id: "6289999999999", nama: "y" }], users);
    expect(r.add).toEqual([]);
    expect(r.tag.map((u) => [u.id, u.grup, u.izin])).toEqual([
      ["6281234567890", [PENGURUS, KYAI], true],
      ["6289999999999", [KYAI], false],
    ]);
  });

  it("does nothing for someone already linked to the group", () => {
    expect(membersToRecord(KYAI, [{ id: "6281234567890", nama: "" }], [user("6281234567890", { grup: [KYAI] })])).toEqual({ add: [], tag: [] });
  });
});

describe("matchByName", () => {
  const groups = [group(KYAI, "Kyai dan Penerobos"), group(PENGURUS, "Pengurus Sydney 2"), group("3@g.us", "Pengurus Sydney 1")];
  const name = (g: AsistenGroup) => g.nama;
  it("finds by words, ignoring case and punctuation", () => {
    expect(matchByName("kyai", groups, name).map(name)).toEqual(["Kyai dan Penerobos"]);
    expect(matchByName("pengurus sydney 2", groups, name).map(name)).toEqual(["Pengurus Sydney 2"]);
  });
  it("returns every candidate when the name is ambiguous", () => {
    expect(matchByName("Pengurus", groups, name)).toHaveLength(2);
  });
  it("prefers an exact name", () => {
    const g = [group("a", "Pengurus"), group("b", "Pengurus Sydney")];
    expect(matchByName("pengurus", g, name).map((x) => x.id)).toEqual(["a"]);
  });
  it("matches word starts only", () => {
    expect(matchByName("rus", groups, name)).toEqual([]);
  });
});

describe("drafts", () => {
  it("shows one text for several groups, with the calendar", () => {
    const text = draftPreview({
      dibuat_pada: "",
      items: [
        { to: KYAI, label: "Grup Kyai", teks: "Assalamualaikum", kalender: { grup_id: KYAI, bulan: "2027-01", label: "gambar kalender Januari 2027" } },
        { to: PENGURUS, label: "Grup Pengurus", teks: "Assalamualaikum", kalender: { grup_id: KYAI, bulan: "2027-01", label: "gambar kalender Januari 2027" } },
      ],
    });
    expect(text).toContain("Akan dikirim ke *Grup Kyai* dan *Grup Pengurus*:");
    expect(text.match(/Assalamualaikum/g)).toHaveLength(1);
    expect(text).toContain("[gambar kalender Januari 2027]");
    expect(text).toContain("Balas *ya*");
  });

  it("lists each text when they differ", () => {
    const text = draftPreview({ dibuat_pada: "", items: [{ to: "a", label: "A", teks: "satu" }, { to: "b", label: "B", teks: "dua" }] });
    expect(text).toContain("➡️ A:\nsatu");
    expect(text).toContain("➡️ B:\ndua");
  });
});

describe("uniqueContacts", () => {
  it("keeps the first entry per number and skips nameless ones", () => {
    const r = uniqueContacts([
      { nama: "Athif", no: "61400000023", peran: "pengurus" },
      { nama: "Athif (penyewa)", no: "+61 400 000 023", peran: "penyewa" },
      { nama: "", no: "6281111111111", peran: "penyewa" },
    ]);
    expect(r).toEqual([{ nama: "Athif", no: "61400000023", peran: "pengurus" }]);
  });
});

describe("parseAsistenPrefix", () => {
  it("takes the call word off", () => {
    expect(parseAsistenPrefix("asisten, cash Ahmad 120 itu kapan?")).toBe("cash Ahmad 120 itu kapan?");
    expect(parseAsistenPrefix("@Asisten rangkum grup")).toBe("rangkum grup");
    expect(parseAsistenPrefix("Asisten")).toBe("");
  });
  it("ignores other words", () => {
    expect(parseAsistenPrefix("asistennya mana")).toBeNull();
    expect(parseAsistenPrefix("cash Ahmad 120")).toBeNull();
  });
});

describe("schema", () => {
  it("reads the permit list, keeping LIDs and defaulting izin to on", () => {
    expect(parseUser(["123456789012345@lid", "Hasan", `${KYAI}, ${PENGURUS}`, "", ""])).toEqual({
      id: "123456789012345@lid",
      nama: "Hasan",
      id_wa: "",
      grup: [KYAI, PENGURUS],
      izin: true,
      diperbarui_pada: "",
    });
    expect(parseUser(["+61 412 345 678", "", "", "tidak", ""])?.izin).toBe(false);
    expect(parseUser(["", "x"])).toBeNull();
  });

  it("reads the group's pribadi flag (off for old rows)", () => {
    expect(parseGroup([KYAI, "Kyai", "ya", "admin", 50, "", "", "", "", "ya"])?.pribadi).toBe(true);
    expect(parseGroup([KYAI, "Kyai", "ya", "admin", 50])?.pribadi).toBe(false);
  });

  it("keys a private chat and a user by digits", () => {
    expect(privateChatId("+61 400 000 023")).toBe("pribadi:61400000023");
    expect(privateChatId("123456789012345@lid")).toBe("pribadi:123456789012345");
    expect(userKey("123456789012345@lid")).toBe("123456789012345@lid");
    expect(userKey("+62 812 3456 7890")).toBe("6281234567890");
  });
});

describe("withProgramMessages", () => {
  const ME = "61400000023";
  const now = Date.parse("2026-12-24T10:00:00Z");
  const opts = { from: ME, name: "Athif", now, keep: 40, currentId: "now" };
  const log = (dibuat_pada: string, isi: string, over: object = {}) => ({ wa_message_id: "", arah: "keluar" as const, no_wa: ME, jenis: "text", isi, status: "ok" as const, dibuat_pada, ...over });
  const mine = (at: string, text: string, over: Partial<HistoryMessage> = {}): HistoryMessage => ({ at, from: ME, name: "Athif", text, ...over });
  const texts = (m: HistoryMessage[]) => m.map((x) => `${x.name ?? x.from}: ${x.text}`);

  it("puts the program's messages between the assistant's own, by time", () => {
    const history = [mine("2026-12-24T08:00:00Z", "halo", { id: "a" }), { at: "2026-12-24T08:01:00Z", from: "bot", text: "Halo." }];
    const out = withProgramMessages(history, [log("2026-12-24T08:30:00Z", "Pembayaran baru: Budi"), log("2026-12-24T07:00:00Z", "Pengingat")], opts);
    expect(texts(out)).toEqual(["Program admin: Pengingat", "Athif: halo", "bot: Halo.", "Program admin: Pembayaran baru: Budi"]);
  });

  it("skips what the assistant knows, wrote itself, or never arrived, and other people's chats", () => {
    const logs = [
      log("2026-12-24T08:00:00Z", "halo", { arah: "masuk", wa_message_id: "a" }),
      log("2026-12-24T08:01:00Z", "Halo.", { jenis: ASISTEN_JENIS }),
      log("2026-12-24T08:02:00Z", "gagal", { status: "error" }),
      log("2026-12-24T08:03:00Z", "orang lain", { no_wa: "61400000001" }),
      log("2026-12-24T09:59:00Z", "pertanyaan sekarang", { arah: "masuk", wa_message_id: "now" }),
      log("2026-12-10T08:00:00Z", "dua minggu lalu"),
    ];
    const history = [mine("2026-12-24T08:00:00Z", "halo", { id: "a" })];
    expect(withProgramMessages(history, logs, opts)).toEqual(history);
  });

  it("goes no further back than a full memory, and keeps the newest 30", () => {
    const history = [mine("2026-12-24T08:00:00Z", "halo", { id: "a" })];
    const old = [log("2026-12-24T07:00:00Z", "lebih lama")];
    expect(withProgramMessages(history, old, { ...opts, keep: 1 })).toEqual(history);
    const many = Array.from({ length: 35 }, (_, i) => log(new Date(now - (35 - i) * 60_000).toISOString(), `p${i}`));
    const out = withProgramMessages([], many, opts);
    expect(out).toHaveLength(30);
    expect(out.at(-1)?.text).toBe("p34");
  });
});
