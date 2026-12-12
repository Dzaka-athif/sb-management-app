import { describe, expect, it } from "vitest";
import { nextPiket } from "./next";

describe("nextPiket", () => {
  it("is Jumatan from Monday to Thursday", () => {
    expect(nextPiket("2026-12-14")).toEqual({
      jenis: "jumat",
      tanggal: "2026-12-18",
      label: "Piket Jumatan, 18 Des",
    });
    expect(nextPiket("2026-12-17").tanggal).toBe("2026-12-18");
  });
  it("says hari ini on the Friday itself", () => {
    expect(nextPiket("2026-12-18").label).toBe("Piket Jumatan, hari ini");
  });
  it("is that weekend's bersih masjid on Saturday and Sunday", () => {
    expect(nextPiket("2026-12-12")).toEqual({
      jenis: "bersih",
      tanggal: "2026-12-12",
      label: "Piket bersih masjid, hari ini & besok",
    });
    expect(nextPiket("2026-12-13")).toEqual({
      jenis: "bersih",
      tanggal: "2026-12-12",
      label: "Piket bersih masjid, hari ini",
    });
  });
  it("keeps the weekend's Saturday when Sunday starts a new month", () => {
    expect(nextPiket("2026-11-01").tanggal).toBe("2026-10-31");
  });
});
