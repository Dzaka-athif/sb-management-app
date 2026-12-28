import { describe, expect, it } from "vitest";
import { SHOLAT, waktuSholat, waktuSholatText } from "./waktu-sholat";

/** Google's own 30-day table for "prayer times sydney" (Muslim World League), read on 28 Dec 2026. */
const GOOGLE = `
2026-12-27|04:00|05:44|12:56|16:41|20:08|21:45
2026-12-28|04:00|05:45|12:56|16:41|20:08|21:45
2026-12-29|04:01|05:45|12:57|16:42|20:09|21:46
2026-12-30|04:02|05:46|12:57|16:42|20:09|21:46
2026-12-31|04:03|05:47|12:58|16:43|20:09|21:46
2027-01-01|04:04|05:47|12:58|16:43|20:09|21:46
2027-01-02|04:05|05:48|12:59|16:44|20:10|21:46
2027-01-03|04:06|05:49|12:59|16:44|20:10|21:46
2027-01-04|04:06|05:50|13:00|16:45|20:10|21:46
2027-01-05|04:07|05:50|13:00|16:45|20:10|21:46
2027-01-06|04:09|05:51|13:00|16:46|20:10|21:46
2027-01-07|04:10|05:52|13:01|16:46|20:10|21:46
2027-01-08|04:11|05:53|13:01|16:47|20:10|21:45
2027-01-09|04:12|05:54|13:02|16:47|20:10|21:45
2027-01-10|04:13|05:55|13:02|16:47|20:10|21:45
2027-01-11|04:14|05:56|13:03|16:48|20:10|21:44
2027-01-12|04:15|05:56|13:03|16:48|20:10|21:44
2027-01-13|04:16|05:57|13:03|16:48|20:09|21:44
2027-01-14|04:18|05:58|13:04|16:49|20:09|21:43
2027-01-15|04:19|05:59|13:04|16:49|20:09|21:43
2027-01-16|04:20|06:00|13:05|16:49|20:09|21:42
2027-01-17|04:21|06:01|13:05|16:50|20:08|21:42
2027-01-18|04:23|06:02|13:05|16:50|20:08|21:41
2027-01-19|04:24|06:03|13:06|16:50|20:08|21:40
2027-01-20|04:25|06:04|13:06|16:51|20:07|21:40
2027-01-21|04:27|06:05|13:06|16:51|20:07|21:39
2027-01-22|04:28|06:06|13:06|16:51|20:07|21:38
2027-01-23|04:29|06:07|13:07|16:51|20:06|21:37
2027-01-24|04:31|06:08|13:07|16:51|20:06|21:37
2027-01-25|04:32|06:09|13:07|16:52|20:05|21:36
`
  .trim()
  .split("\n")
  .map((l) => l.split("|"));

const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));

describe("Sydney's prayer times", () => {
  it("match Google's table: most to the minute, never more than one off", () => {
    const off = GOOGLE.flatMap(([d, ...times]) => {
      const t = waktuSholat(d);
      return SHOLAT.map((s, i) => Math.abs(minutes(t[s]) - minutes(times[i])));
    });
    expect(off).toHaveLength(180);
    expect(Math.max(...off)).toBeLessThanOrEqual(1);
    expect(off.filter((x) => x > 0).length).toBeLessThanOrEqual(11);
  });

  it("follow summer time on the days the clock changes", () => {
    const jump = (a: string, b: string) => minutes(waktuSholat(b).Dzuhur) - minutes(waktuSholat(a).Dzuhur);
    expect(jump("2027-04-03", "2027-04-04")).toBeCloseTo(-60, -1);
    expect(jump("2027-10-02", "2027-10-03")).toBeCloseTo(60, -1);
    expect(Math.abs(jump("2027-06-20", "2027-06-21"))).toBeLessThanOrEqual(1);
  });

  it("are given per day, with the time now", () => {
    const out = waktuSholatText("2026-12-28", "2026-12-29", new Date("2026-12-28T08:30:00Z")).split("\n");
    expect(out[0]).toContain("sekarang 19:30");
    expect(out).toHaveLength(3);
    expect(out[1]).toContain("Senin");
    expect(out[2]).toContain("Subuh 04:01, Terbit 05:45, Dzuhur 12:57, Ashar 16:42, Maghrib 20:09, Isya 21:46");
    expect(waktuSholatText("2026-12-28", "2027-03-01")).toContain("Paling banyak 31 hari");
    expect(waktuSholatText("2026-12-28", "2026-12-01")).toContain("sebelum tanggal pertama");
    expect(waktuSholatText("besok", "besok")).toContain("YYYY-MM-DD");
  });
});
