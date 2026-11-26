import { describe, expect, it } from "vitest";
import { fillSegments, messageCatalog } from "./catalog";

describe("message catalogue", () => {
  it("marks example values in place of {{n}}", () => {
    expect(fillSegments("Halo {{1}}, bayar {{2}}.", ["Bu Rina", "$80"])).toEqual([
      { text: "Halo " },
      { text: "Bu Rina", value: true },
      { text: ", bayar " },
      { text: "$80", value: true },
      { text: "." },
    ]);
  });

  it("covers every rent and piket message with no unfilled placeholder", () => {
    const list = messageCatalog();
    expect(list.filter((e) => e.section === "sewa")).toHaveLength(6);
    expect(list.filter((e) => e.section === "piket")).toHaveLength(8);
    for (const e of list) {
      expect(e.versions.length).toBeGreaterThan(0);
      for (const v of e.versions) expect(v.segments.map((s) => s.text).join("")).not.toMatch(/\{\{\d+\}\}/);
    }
  });
});
