import { describe, expect, it } from "vitest";
import { levenshtein, matchNames, matchRenters, scoreName } from "./fuzzy";

const renters = [
  { nama: "Ahmad Fauzi", status: "aktif" },
  { nama: "Ahmad Ridwan", status: "aktif" },
  { nama: "Siti Rahmawati", status: "aktif" },
  { nama: "Budi Santoso", status: "aktif" },
  { nama: "Agus Salim", status: "keluar" },
];

describe("fuzzy name matching", () => {
  it("computes edit distance", () => {
    expect(levenshtein("ahmad", "ahmat")).toBe(1);
    expect(levenshtein("", "abc")).toBe(3);
  });

  it("scores exact, prefix, word and typo matches", () => {
    expect(scoreName("Ahmad Fauzi", "Ahmad Fauzi")).toBe(100);
    expect(scoreName("fauzi", "Ahmad Fauzi")).toBe(85);
    expect(scoreName("sit", "Siti Rahmawati")).toBe(90);
    expect(scoreName("budy", "Budi Santoso")).toBeGreaterThan(0);
    expect(scoreName("xyz", "Budi Santoso")).toBe(0);
  });

  it("returns several candidates when ambiguous", () => {
    const res = matchRenters("ahmad", renters);
    expect(res.map((r) => r.nama)).toEqual(["Ahmad Fauzi", "Ahmad Ridwan"]);
  });

  it("returns a single clear winner", () => {
    expect(matchRenters("ahmad f", renters).map((r) => r.nama)).toEqual(["Ahmad Fauzi"]);
    expect(matchRenters("siti", renters).map((r) => r.nama)).toEqual(["Siti Rahmawati"]);
    expect(matchRenters("santoso", renters).map((r) => r.nama)).toEqual(["Budi Santoso"]);
  });

  it("tolerates typos", () => {
    expect(matchRenters("rahmawti", renters).map((r) => r.nama)).toEqual(["Siti Rahmawati"]);
  });

  it("ignores moved-out renters unless they are the only match", () => {
    expect(matchRenters("agus", renters).map((r) => r.nama)).toEqual(["Agus Salim"]);
    const withActive = [...renters, { nama: "Agus Wijaya", status: "aktif" }];
    expect(matchRenters("agus", withActive).map((r) => r.nama)).toEqual(["Agus Wijaya"]);
  });

  it("matchNames returns empty for no match", () => {
    expect(matchNames("zzz", renters, (r) => r.nama)).toEqual([]);
  });
});
