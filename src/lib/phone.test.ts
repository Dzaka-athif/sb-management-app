import { describe, expect, it } from "vitest";
import { formatNamedPhone, parsePhoneList } from "./phone";

describe("parsePhoneList", () => {
  it("accepts bare numbers and names in several forms", () => {
    expect(
      parsePhoneList("61400000023, Pak Harun:61400000021,Om Darto = +61 400 000 022, 0412345678 (Budi)"),
    ).toEqual([
      { phone: "61400000023", name: "" },
      { phone: "61400000021", name: "Pak Harun" },
      { phone: "61400000022", name: "Om Darto" },
      { phone: "61412345678", name: "Budi" },
    ]);
  });

  it("skips blanks and duplicates", () => {
    expect(parsePhoneList(" , Athif:61400000023, 61400000023 ")).toEqual([{ phone: "61400000023", name: "Athif" }]);
    expect(parsePhoneList("")).toEqual([]);
  });

  it("formats with or without a name", () => {
    expect(formatNamedPhone({ phone: "61400000021", name: "Pak Harun" })).toBe("Pak Harun (+61400000021)");
    expect(formatNamedPhone({ phone: "61400000021", name: "" })).toBe("+61400000021");
  });
});
