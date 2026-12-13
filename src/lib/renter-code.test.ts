import { describe, expect, it } from "vitest";
import { findByCode, findViewer, renterCode, viewerCode } from "./renter-code";

const renters = [{ id: "P-AAA111" }, { id: "P-BBB222" }];

describe("private renter links", () => {
  it("makes a stable code that is safe in a WhatsApp link and doesn't contain the id", () => {
    const code = renterCode("secret", "P-AAA111");
    expect(code).toMatch(/^[0-9a-f]{24}$/);
    expect(renterCode("secret", "P-AAA111")).toBe(code);
  });

  it("differs per renter and per secret", () => {
    const codes = [renterCode("secret", "P-AAA111"), renterCode("secret", "P-BBB222"), renterCode("other", "P-AAA111")];
    expect(new Set(codes).size).toBe(3);
  });

  it("finds the renter by code", () => {
    expect(findByCode("secret", renterCode("secret", "P-BBB222"), renters)).toBe(renters[1]);
  });

  it("finds nobody for an old id link, a wrong code or a code from another secret", () => {
    for (const code of ["P-AAA111", "", "0".repeat(24), renterCode("other", "P-AAA111"), renterCode("secret", "P-AAA111").slice(0, 23)])
      expect(findByCode("secret", code, renters)).toBeUndefined();
  });

  it("makes and accepts nothing without a secret", () => {
    expect(renterCode("", "P-AAA111")).toBe("");
    expect(findByCode("", "", renters)).toBeUndefined();
  });
});

describe("view-only links for pengurus", () => {
  const contacts = [{ phone: "61400000021" }, { phone: "61400000022" }];

  it("opens for the contact it belongs to, until they are off the list", () => {
    const code = viewerCode("secret", "61400000022");
    expect(findViewer("secret", code, contacts)).toBe(contacts[1]);
    expect(findViewer("secret", code, [contacts[0]])).toBeUndefined();
  });

  it("never mixes with renter links, even for the same id", () => {
    const renter = renterCode("secret", "61400000021");
    expect(findViewer("secret", renter, contacts)).toBeUndefined();
    expect(findByCode("secret", viewerCode("secret", "P-AAA111"), renters)).toBeUndefined();
  });

  it("opens for nobody without a secret or with a wrong code", () => {
    expect(findViewer("", "", contacts)).toBeUndefined();
    expect(findViewer("secret", "0".repeat(24), contacts)).toBeUndefined();
  });
});
