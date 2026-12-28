/**
 * Who is on duty (pure functions, no I/O).
 *
 * Jumat piket: the groups form one long queue (group 1 → 22, then back to 1).
 * Each week takes as many people as the group whose turn it is has members.
 * - Someone away is skipped and waits for the next full cycle; the next person
 *   in the queue fills their place, so every later week shifts by one.
 * - Someone who is khotib or muadzin that Friday is skipped for that week only
 *   and goes first in next week's team.
 *
 * Bersih masjid: the cleanup groups simply rotate, one group per weekend.
 */
import { addDays, type DateStr, isoWeekday, monthKey } from "../dates";
import { awayOn, canonicalName, nameKey } from "./people";
import type { BersihGroup, JumatGroup, KhotbahDay, PiketRecord, PiketSettings, Person } from "./types";

/** Position in the queue: group number and 0-based member index. Written "17:2" (1-based) in the sheet. */
export interface Cursor {
  grup: number;
  idx: number;
}

export function formatCursor(c: Cursor): string {
  return `${c.grup}:${c.idx + 1}`;
}

export function parseCursor(s: string): Cursor | null {
  const m = /^\s*(\d+)\s*:\s*(\d+)\s*$/.exec(s);
  if (!m) return null;
  return { grup: Number(m[1]), idx: Math.max(0, Number(m[2]) - 1) };
}

/** Snap a cursor onto an existing member (groups may have been edited since). */
function normalize(groups: JumatGroup[], c: Cursor): Cursor {
  if (!groups.length) return c;
  let gi = groups.findIndex((g) => g.grup >= c.grup);
  let idx = c.idx;
  if (gi < 0) {
    gi = 0;
    idx = 0;
  } else if (groups[gi].grup !== c.grup) idx = 0;
  if (idx >= groups[gi].anggota.length) {
    gi = (gi + 1) % groups.length;
    idx = 0;
  }
  return { grup: groups[gi].grup, idx };
}

function advance(groups: JumatGroup[], c: Cursor): Cursor {
  const gi = groups.findIndex((g) => g.grup === c.grup);
  if (c.idx + 1 < groups[gi].anggota.length) return { grup: c.grup, idx: c.idx + 1 };
  return { grup: groups[(gi + 1) % groups.length].grup, idx: 0 };
}

export interface JumatWeekInput {
  groups: JumatGroup[];
  cursor: Cursor;
  /** People deferred from last week (they were khotib/muadzin then). */
  deferred: string[];
  /** Name keys (see `nameKey`) of people away, or marked unavailable by the owner, this Friday. */
  unavailable: Set<string>;
  /** Name keys of this Friday's khotib and muadzin. */
  clash: Set<string>;
}

export interface JumatWeek {
  team: string[];
  /** Groups the team came from, e.g. "17, 18". */
  grup: string;
  headcount: number;
  cursorAfter: Cursor;
  deferredAfter: string[];
  /** Away/unavailable people passed over this week. */
  skipped: string[];
}

export function planJumatWeek(input: JumatWeekInput): JumatWeek {
  const groups = input.groups.filter((g) => g.anggota.length);
  if (!groups.length) return { team: [], grup: "", headcount: 0, cursorAfter: input.cursor, deferredAfter: [...input.deferred], skipped: [] };

  let cur = normalize(groups, input.cursor);
  const headcount = groups.find((g) => g.grup === cur.grup)!.anggota.length;
  const team: string[] = [];
  const from = new Set<number>();
  const deferredAfter: string[] = [];
  const skipped: string[] = [];
  const has = (list: string[], n: string) => list.some((x) => nameKey(x) === nameKey(n));

  for (const d of input.deferred) {
    const k = nameKey(d);
    if (has(team, d) || has(deferredAfter, d)) continue;
    if (input.unavailable.has(k)) skipped.push(d);
    else if (input.clash.has(k) || team.length >= headcount) deferredAfter.push(d);
    else team.push(d);
  }

  const total = groups.reduce((n, g) => n + g.anggota.length, 0);
  for (let steps = 0; team.length < headcount && steps < total; steps++) {
    const g = groups.find((x) => x.grup === cur.grup)!;
    const nama = g.anggota[cur.idx];
    const here = cur.grup;
    cur = advance(groups, cur);
    const k = nameKey(nama);
    if (has(team, nama) || has(deferredAfter, nama)) continue;
    if (input.unavailable.has(k)) {
      skipped.push(nama);
      continue;
    }
    if (input.clash.has(k)) {
      deferredAfter.push(nama);
      continue;
    }
    team.push(nama);
    from.add(here);
  }

  return {
    team,
    grup: [...from].sort((a, b) => a - b).join(", "),
    headcount,
    cursorAfter: cur,
    deferredAfter,
    skipped,
  };
}

/** The queue state before `friday`: from the latest earlier week, else the configured start. A start set later than that week restarts the queue there. */
export function jumatStateBefore(records: PiketRecord[], settings: PiketSettings, friday: DateStr): { cursor: Cursor; deferred: string[] } {
  const prev = records
    .filter((r) => r.jenis === "jumat" && r.status !== "batal" && r.tanggal < friday && r.tanggal >= settings.jumatMulai.tanggal)
    .sort((a, b) => b.tanggal.localeCompare(a.tanggal))[0];
  const cursor = prev ? parseCursor(prev.posisi_akhir) : null;
  if (prev && cursor) return { cursor, deferred: prev.ditunda_akhir };
  return { cursor: { grup: settings.jumatMulai.grup, idx: settings.jumatMulai.urutan - 1 }, deferred: [] };
}

/** This Friday's khotib and muadzin as name keys. */
export function clashOn(khotbah: KhotbahDay[], people: Person[], friday: DateStr): Set<string> {
  const day = khotbah.find((k) => k.tanggal === friday);
  const out = new Set<string>();
  for (const n of [day?.khotib ?? "", day?.muadzin ?? ""]) if (n.trim()) out.add(nameKey(canonicalName(people, n)));
  return out;
}

/** Plan a Friday from the sheet: the queue state, who's away, the clash, and names the owner marked. */
export function planJumatFor(
  data: { jumatGroups: JumatGroup[]; records: PiketRecord[]; settings: PiketSettings; khotbah: KhotbahDay[]; people: Person[]; away: { nama: string; dari: DateStr; sampai: DateStr; catatan: string }[] },
  friday: DateStr,
  marked: string[] = [],
  state = jumatStateBefore(data.records, data.settings, friday),
): JumatWeek & { cursorBefore: Cursor; deferredBefore: string[] } {
  const unavailable = awayOn(data.away, data.people, friday);
  for (const m of marked) unavailable.add(nameKey(canonicalName(data.people, m)));
  const week = planJumatWeek({
    groups: data.jumatGroups,
    cursor: state.cursor,
    deferred: state.deferred,
    unavailable,
    clash: clashOn(data.khotbah, data.people, friday),
  });
  return { ...week, cursorBefore: state.cursor, deferredBefore: state.deferred };
}

// ---------------------------------------------------------------------------
// Bersih masjid

export function nextBersihGroup(groups: BersihGroup[], after: number): BersihGroup | null {
  if (!groups.length) return null;
  return groups.find((g) => g.grup > after) ?? groups[0];
}

/** The cleanup group for the weekend starting `saturday`: the one after the latest earlier weekend's, counting from the configured start. */
export function bersihGroupFor(groups: BersihGroup[], records: PiketRecord[], settings: PiketSettings, saturday: DateStr): BersihGroup | null {
  const prev = records
    .filter((r) => r.jenis === "bersih" && r.status !== "batal" && r.tanggal < saturday && r.tanggal >= settings.bersihMulai.tanggal)
    .sort((a, b) => b.tanggal.localeCompare(a.tanggal))[0];
  const prevGrup = prev ? Number(prev.grup) : NaN;
  if (prev && Number.isInteger(prevGrup)) return nextBersihGroup(groups, prevGrup);
  return groups.find((g) => g.grup === settings.bersihMulai.grup) ?? nextBersihGroup(groups, settings.bersihMulai.grup - 1);
}

/** Leader first, then the members. */
export function bersihMembers(g: BersihGroup): string[] {
  return [g.leader, ...g.anggota].filter(Boolean);
}

// ---------------------------------------------------------------------------
// Khotbah months

/** Every Friday in a month ("YYYY-MM"). */
export function fridaysOf(month: string): DateStr[] {
  const out: DateStr[] = [];
  for (let d = `${month}-01`; monthKey(d) === month; d = addDays(d, 1)) if (isoWeekday(d) === 4) out.push(d);
  return out;
}

export function nextMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
}

export interface KhotbahMonthStatus {
  month: string;
  fridays: DateStr[];
  /** Fridays with both khotib and muadzin filled in. */
  filled: DateStr[];
  announced: boolean;
}

export function khotbahMonthStatus(khotbah: KhotbahDay[], records: PiketRecord[], month: string): KhotbahMonthStatus {
  const fridays = fridaysOf(month);
  const filled = fridays.filter((f) => {
    const d = khotbah.find((k) => k.tanggal === f);
    return !!d && !!d.khotib.trim() && !!d.muadzin.trim();
  });
  const announced = records.some((r) => r.jenis === "khotbah" && r.status !== "batal" && monthKey(r.tanggal) === month);
  return { month, fridays, filled, announced };
}

/** Months (this one and next) whose schedule is complete and not yet announced. */
export function khotbahMonthsReady(khotbah: KhotbahDay[], records: PiketRecord[], today: DateStr): string[] {
  const months = [monthKey(today), nextMonth(monthKey(today))];
  return months.filter((m) => {
    const s = khotbahMonthStatus(khotbah, records, m);
    return !s.announced && s.fridays.length > 0 && s.filled.length === s.fridays.length && s.fridays[s.fridays.length - 1] >= today;
  });
}
