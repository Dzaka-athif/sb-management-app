import { describe, expect, it } from "vitest";
import { parseAmount, parseCommand, parseModeSwitch, parseRenterCash } from "./commands";

const today = "2026-11-10";

describe("parseAmount", () => {
  it("accepts common formats", () => {
    expect(parseAmount("120")).toBe(120);
    expect(parseAmount("$120")).toBe(120);
    expect(parseAmount("120.50")).toBe(120.5);
    expect(parseAmount("120,50")).toBe(120.5);
  });
  it("rejects junk and zero", () => {
    expect(parseAmount("80 dollar")).toBeNull();
    expect(parseAmount("0")).toBeNull();
    expect(parseAmount("abc")).toBeNull();
  });
});

describe("parseCommand", () => {
  it("parses cash with and without date", () => {
    expect(parseCommand("cash Ahmad 120", today)).toEqual({ type: "cash", method: "tunai", name: "Ahmad", amount: 120, date: null, oldDebt: false });
    expect(parseCommand("CASH Ahmad Fauzi $120 3/11", today)).toEqual({
      type: "cash",
      method: "tunai",
      name: "Ahmad Fauzi",
      amount: 120,
      date: "2026-11-03",
      oldDebt: false,
    });
    expect(parseCommand("tunai siti 400", today)).toMatchObject({ type: "cash", name: "siti", amount: 400 });
  });

  it("parses cash for the old debt", () => {
    expect(parseCommand("cash Ratna 50 utang", today)).toEqual({ type: "cash", method: "tunai", name: "Ratna", amount: 50, date: null, oldDebt: true });
    expect(parseCommand("cash Ratna 50 3/11 hutang lama", today)).toEqual({
      type: "cash",
      method: "tunai",
      name: "Ratna",
      amount: 50,
      date: "2026-11-03",
      oldDebt: true,
    });
    expect(parseCommand("cash Teddy 80 tunggakan lama", today)).toMatchObject({ name: "Teddy", amount: 80, oldDebt: true });
  });

  it("parses transfer like cash, with method transfer", () => {
    expect(parseCommand("transfer salsa 320 21/11", today)).toEqual({
      type: "cash",
      method: "transfer",
      name: "salsa",
      amount: 320,
      date: "2026-11-21",
      oldDebt: false,
    });
    expect(parseCommand("tf Ahmad Fauzi $120", today)).toEqual({ type: "cash", method: "transfer", name: "Ahmad Fauzi", amount: 120, date: null, oldDebt: false });
    expect(parseCommand("TRF Ratna 50 utang", today)).toMatchObject({ type: "cash", method: "transfer", name: "Ratna", amount: 50, oldDebt: true });
    expect(parseCommand("transfer Ahmad", today)).toEqual({ type: "cash_invalid", method: "transfer", reason: "format" });
  });

  it("reports invalid cash commands", () => {
    expect(parseCommand("cash Ahmad", today)).toEqual({ type: "cash_invalid", method: "tunai", reason: "format" });
    expect(parseCommand("cash Ahmad seratus", today)).toEqual({ type: "cash_invalid", method: "tunai", reason: "date" });
    expect(parseCommand("cash Ahmad 120 31/2", today)).toEqual({ type: "cash_invalid", method: "tunai", reason: "date" });
    expect(parseCommand("cash 120", today)).toEqual({ type: "cash_invalid", method: "tunai", reason: "format" });
  });

  it("parses status, help, yes/no", () => {
    expect(parseCommand("Status", today)).toEqual({ type: "status", name: null });
    expect(parseCommand("status ahmad", today)).toEqual({ type: "status", name: "ahmad" });
    expect(parseCommand("bantuan", today)).toEqual({ type: "help" });
    expect(parseCommand("YA", today)).toEqual({ type: "yes" });
    expect(parseCommand("Ya.", today)).toEqual({ type: "yes" });
    expect(parseCommand("batal", today)).toEqual({ type: "no" });
  });

  it("parses bare numbers and amounts", () => {
    expect(parseCommand("2", today)).toEqual({ type: "number", value: 2 });
    expect(parseCommand("120", today)).toEqual({ type: "number", value: 120 });
    expect(parseCommand("$120", today)).toEqual({ type: "amount", value: 120 });
    expect(parseCommand("120.50", today)).toEqual({ type: "amount", value: 120.5 });
  });

  it("parses frequency changes", () => {
    expect(parseCommand("frekuensi", today)).toEqual({ type: "frequency", value: null, given: "" });
    expect(parseCommand("Frekuensi bulanan", today)).toEqual({ type: "frequency", value: "bulanan", given: "bulanan" });
    expect(parseCommand("ganti frekuensi ke 2 mingguan", today)).toMatchObject({ value: "2-mingguan" });
    expect(parseCommand("frekuensi bayar jadi dua mingguan", today)).toMatchObject({ value: "2-mingguan" });
    expect(parseCommand("ubah frekuensi 2-mingguan", today)).toMatchObject({ value: "2-mingguan" });
    expect(parseCommand("frekuensi mingguan", today)).toMatchObject({ value: "mingguan" });
    expect(parseCommand("frekuensi per bulan", today)).toMatchObject({ value: "bulanan" });
    expect(parseCommand("frekuensi tahunan", today)).toEqual({ type: "frequency", value: null, given: "tahunan" });
  });

  it("falls back to unknown", () => {
    expect(parseCommand("halo pak", today)).toEqual({ type: "unknown", text: "halo pak" });
  });
});

describe("parseModeSwitch", () => {
  it("recognises renter and admin mode", () => {
    expect(parseModeSwitch("mode penyewa")).toBe("penyewa");
    expect(parseModeSwitch("  Mode   Penyewa. ")).toBe("penyewa");
    expect(parseModeSwitch("mode tenant")).toBe("penyewa");
    expect(parseModeSwitch("MODE ADMIN")).toBe("admin");
    expect(parseModeSwitch("mode admin2")).toBe("admin2");
    expect(parseModeSwitch("Mode Admin 2")).toBe("admin2");
  });
  it("ignores anything else", () => {
    expect(parseModeSwitch("mode")).toBeNull();
    expect(parseModeSwitch("status")).toBeNull();
    expect(parseModeSwitch("mode penyewa sekarang")).toBeNull();
  });
});

describe("English renter commands", () => {
  it("parses frequency in English", () => {
    expect(parseCommand("frequency", today)).toEqual({ type: "frequency", value: null, given: "" });
    expect(parseCommand("frequency monthly", today)).toMatchObject({ type: "frequency", value: "bulanan" });
    expect(parseCommand("change frequency to fortnightly", today)).toMatchObject({ type: "frequency", value: "2-mingguan" });
    expect(parseCommand("Frequency every week", today)).toMatchObject({ type: "frequency", value: "mingguan" });
    expect(parseCommand("frequency every 2 weeks", today)).toMatchObject({ type: "frequency", value: "2-mingguan" });
  });
  it("understands yes / cancel / help", () => {
    expect(parseCommand("Yes", today)).toEqual({ type: "yes" });
    expect(parseCommand("cancel", today)).toEqual({ type: "no" });
    expect(parseCommand("help", today)).toEqual({ type: "help" });
  });
});

describe("language command", () => {
  it("shows options or switches", () => {
    expect(parseCommand("bahasa", today)).toEqual({ type: "language", value: null, given: "" });
    expect(parseCommand("language", today)).toEqual({ type: "language", value: null, given: "" });
    expect(parseCommand("bahasa inggris", today)).toMatchObject({ type: "language", value: "en" });
    expect(parseCommand("ganti bahasa ke english", today)).toMatchObject({ type: "language", value: "en" });
    expect(parseCommand("language indonesian", today)).toMatchObject({ type: "language", value: "id" });
    expect(parseCommand("change language to Indonesia", today)).toMatchObject({ type: "language", value: "id" });
    expect(parseCommand("English", today)).toMatchObject({ type: "language", value: "en" });
    expect(parseCommand("bahasa jawa", today)).toMatchObject({ type: "language", value: null, given: "jawa" });
  });
});

describe("parseRenterCash", () => {
  it("reads a renter's cash report", () => {
    expect(parseRenterCash("tunai 120")).toEqual({ amount: 120, oldDebt: false });
    expect(parseRenterCash("Cash $80")).toEqual({ amount: 80, oldDebt: false });
    expect(parseRenterCash("sudah bayar tunai 160")).toEqual({ amount: 160, oldDebt: false });
    expect(parseRenterCash("paid cash 100")).toEqual({ amount: 100, oldDebt: false });
    expect(parseRenterCash("tunai 50 utang")).toEqual({ amount: 50, oldDebt: true });
    expect(parseRenterCash("cash 50 for old arrears")).toEqual({ amount: 50, oldDebt: true });
    expect(parseRenterCash("tunai 50 untuk tunggakan lama")).toEqual({ amount: 50, oldDebt: true });
  });
  it("asks for an amount when missing, ignores admin-style commands", () => {
    expect(parseRenterCash("tunai")).toEqual({ amount: null, oldDebt: false });
    expect(parseRenterCash("cash Ahmad 120")).toEqual({ amount: null, oldDebt: false });
    expect(parseRenterCash("status")).toBeNull();
  });
});
