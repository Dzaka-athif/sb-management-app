import { addDays, isoWeekday, maxDate, type DateStr } from "@/lib/dates";
import { formatDateShort } from "@/lib/format";
import { displayName } from "./people";
import { bersihGroupFor, bersihMembers, planJumatFor } from "./rotation";
import type { PiketData } from "./types";

/** The next piket of either kind, for the landing page. */
export interface NextPiket {
  jenis: "jumat" | "bersih";
  /** Friday for Jumatan, the Saturday of the weekend for bersih masjid. */
  tanggal: DateStr;
  /** "Piket Jumatan, 18 Des", or on its weekend "Piket bersih masjid, hari ini & besok". */
  label: string;
}

/**
 * Whichever piket comes first: Jumatan on Friday, or the bersih-masjid weekend
 * (Saturday and Sunday, so still the next one on its Sunday). Monday to Friday
 * that is Jumatan; Saturday and Sunday it is that weekend's bersih masjid.
 */
export function nextPiket(today: DateStr): NextPiket {
  const wd = isoWeekday(today); // Monday 0 … Sunday 6
  if (wd >= 5) {
    const saturday = wd === 5 ? today : addDays(today, -1);
    return {
      jenis: "bersih",
      tanggal: saturday,
      label: `Piket bersih masjid, ${wd === 5 ? "hari ini & besok" : "hari ini"}`,
    };
  }
  const friday = addDays(today, 4 - wd);
  return {
    jenis: "jumat",
    tanggal: friday,
    label: `Piket Jumatan, ${friday === today ? "hari ini" : formatDateShort(friday)}`,
  };
}

/**
 * Who is on duty for that piket, by the same rule as the Piket page: the week's
 * record if there is one, else the bot's plan. Null before the bot's start date
 * or when nobody is known.
 */
export function nextPiketTeam(data: PiketData, next: NextPiket): string | null {
  const start =
    next.jenis === "jumat"
      ? data.settings.jumatMulai.tanggal
      : data.settings.bersihMulai.tanggal;
  if (maxDate(next.tanggal, start) !== next.tanggal) return null;
  const rec = data.records.find(
    (r) =>
      r.jenis === next.jenis &&
      r.status !== "batal" &&
      r.tanggal === next.tanggal,
  );
  let names: string[];
  if (rec) names = rec.anggota;
  else if (next.jenis === "jumat")
    names = planJumatFor(data, next.tanggal).team;
  else {
    const g = bersihGroupFor(
      data.bersihGroups,
      data.records,
      data.settings,
      next.tanggal,
    );
    names = g ? bersihMembers(g) : [];
  }
  return names.length
    ? names.map((n) => displayName(data.people, n)).join(", ")
    : null;
}
