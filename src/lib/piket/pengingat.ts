/**
 * Pengingat made in chat with the assistant (pure): on which dates they fall,
 * whose turn it is, and when they are due.
 */
import { addDays, type DateStr, diffDays, isoWeekday, maxDate, mondayOf, monthKey } from "../dates";
import type { Lang } from "../format";
import { awayOn, canonicalName, nameKey } from "./people";
import type { PiketDraft } from "./plan";
import type { JadwalPengingat, Pengingat, PiketData, PiketRecord } from "./types";

export const HARI_KEY = ["senin", "selasa", "rabu", "kamis", "jumat", "sabtu", "minggu"];

/** Is `h` a day this repeat understands? */
export function validHari(ulang: Pengingat["ulang"], h: string): boolean {
  if (ulang === "minggu") return HARI_KEY.includes(h);
  if (ulang !== "bulan") return false;
  if (h === "akhir") return true;
  if (/^\d{1,2}$/.test(h)) return Number(h) >= 1 && Number(h) <= 31;
  const m = /^([a-z]+) ([1-4]|akhir)$/.exec(h);
  return !!m && HARI_KEY.includes(m[1]);
}

function fitsMonth(h: string, d: DateStr): boolean {
  const day = Number(d.slice(8));
  const last = monthKey(addDays(d, 1)) !== monthKey(d);
  if (h === "akhir") return last;
  // The 31st in a short month falls on its last day.
  if (/^\d+$/.test(h)) return day === Number(h) || (last && day < Number(h));
  const [hari, ke] = h.split(" ");
  if (HARI_KEY[isoWeekday(d)] !== hari) return false;
  return ke === "akhir" ? monthKey(addDays(d, 7)) !== monthKey(d) : Math.ceil(day / 7) === Number(ke);
}

function repeatsOn(p: Pengingat, d: DateStr): boolean {
  if (p.ulang === "jadwal" || d < p.mulai || (p.sampai && d > p.sampai)) return false;
  if (p.ulang === "bulan") return p.hari.some((h) => fitsMonth(h, d));
  const weeks = Math.floor(diffDays(mondayOf(p.mulai), d) / 7);
  return weeks % p.tiap === 0 && p.hari.includes(HARI_KEY[isoWeekday(d)]);
}

export function rowFor(rows: JadwalPengingat[], id: string, d: DateStr): JadwalPengingat | undefined {
  return rows.find((r) => r.pengingat === id && r.tanggal === d);
}

/** Its dates from `from` to `to`, both included. A row in JadwalPengingat adds a date, or takes one away (libur). */
export function occurrences(p: Pengingat, rows: JadwalPengingat[], from: DateStr, to: DateStr): DateStr[] {
  const out: DateStr[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const row = rowFor(rows, p.id, d);
    if (row ? !row.libur : repeatsOn(p, d)) out.push(d);
  }
  return out;
}

export function lainRecords(records: PiketRecord[], id: string): PiketRecord[] {
  return records.filter((r) => r.jenis === "lain" && r.pengingat === id);
}

/** The number (from 1) of the team whose turn it is on `d`: the one after the last date that used a team. */
export function turnOn(p: Pengingat, records: PiketRecord[], d: DateStr): number {
  if (!p.grup.length) return 0;
  const prev = lainRecords(records, p.id)
    .filter((r) => r.status !== "batal" && r.tanggal < d && Number(r.grup) > 0)
    .sort((a, b) => b.tanggal.localeCompare(a.tanggal))[0];
  const n = prev ? Number(prev.grup) + 1 : p.mulai_grup;
  return ((n - 1) % p.grup.length) + 1;
}

export function lainDraft(data: PiketData, p: Pengingat, tanggal: DateStr): PiketDraft {
  const row = rowFor(data.jadwalPengingat, p.id, tanggal);
  const own = !!row?.petugas.length;
  const turn = own ? 0 : turnOn(p, data.records, tanggal);
  const names = own ? row!.petugas : (p.grup[turn - 1] ?? []);
  const away = awayOn(data.away, data.people, tanggal);
  const isAway = (n: string) => away.has(nameKey(canonicalName(data.people, n)));
  return {
    jenis: "lain",
    pengingat: p.id,
    tanggal,
    grup: turn ? String(turn) : "",
    anggota: names.filter((n) => !isAway(n)),
    posisi_awal: "",
    ditunda_awal: [],
    posisi_akhir: "",
    ditunda_akhir: [],
    dilewati: [],
    ditandai: names.filter(isAway),
    status: "menunggu",
    diberitahu_pada: "",
    diingatkan_pada: "",
    dikirim_pada: "",
    catatan: "",
  };
}

/** The next `count` dates after today (today included) with who is on, as things stand. */
export function upcoming(data: PiketData, p: Pengingat, today: DateStr, count: number): PiketDraft[] {
  const out: PiketDraft[] = [];
  const records = [...data.records];
  const from = maxDate(today, p.ulang === "jadwal" ? today : p.mulai);
  for (const d of occurrences(p, data.jadwalPengingat, from, addDays(from, 400))) {
    const rec = lainRecords(records, p.id).find((r) => r.tanggal === d);
    if (rec?.status === "batal") continue;
    const draft = rec ?? lainDraft({ ...data, records }, p, d);
    out.push(draft);
    if (!rec) records.push({ ...draft, id: `rencana-${d}`, dibuat_pada: "" });
    if (out.length >= count) break;
  }
  return out;
}

/** "YYYY-MM-DD HH", so times of the day compare as text. */
const slot = (d: DateStr, hour: number) => `${d} ${String(hour).padStart(2, "0")}`;

/** Dates to handle now: due by this run, not past, and without a week yet (a cancelled one counts as handled). */
export function lainDue(data: PiketData, today: DateStr, hour: number): { p: Pengingat; tanggal: DateStr }[] {
  return data.pengingat
    .filter((p) => p.aktif === "ya")
    .flatMap((p) => {
      const done = new Set(lainRecords(data.records, p.id).map((r) => r.tanggal));
      return occurrences(p, data.jadwalPengingat, today, addDays(today, p.kirim_hmin))
        .filter((d) => !done.has(d) && slot(addDays(d, -p.kirim_hmin), p.kirim_jam) <= slot(today, hour))
        .map((tanggal) => ({ p, tanggal }));
    });
}

/** Sent dates whose Sudah/Belum question goes out in this run. */
export function lainChecks(data: PiketData, today: DateStr, hour: number): PiketRecord[] {
  return data.records.filter((r) => {
    if (r.jenis !== "lain" || r.status !== "terkirim") return false;
    const p = data.pengingat.find((x) => x.id === r.pengingat);
    return !!p && p.aktif === "ya" && p.langkah.includes("cek") && p.cek_jam === hour && addDays(r.tanggal, p.cek_hplus) === today;
  });
}

const ke = ["", "pertama", "kedua", "ketiga", "keempat"];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "setiap Senin dan Kamis", "setiap 2 minggu, Sabtu", "setiap bulan: Jumat pertama". */
export function repeatText(p: Pick<Pengingat, "ulang" | "tiap" | "hari">, lang: Lang = "id"): string {
  if (lang === "en") return repeatTextEn(p);
  if (p.ulang === "jadwal") return "pada tanggal tertentu";
  if (p.ulang === "minggu" && p.tiap === 1 && new Set(p.hari).size === 7) return "setiap hari";
  if (p.ulang === "minggu") return `setiap ${p.tiap > 1 ? `${p.tiap} minggu, ` : ""}${p.hari.map(cap).join(" dan ")}`;
  const days = p.hari.map((h) => {
    if (h === "akhir") return "hari terakhir";
    if (/^\d+$/.test(h)) return `tanggal ${h}`;
    const [hari, n] = h.split(" ");
    return `${cap(hari)} ${n === "akhir" ? "terakhir" : ke[Number(n)]}`;
  });
  return `setiap bulan: ${days.join(" dan ")}`;
}

const KE_EN = ["", "first", "second", "third", "fourth"];
const HARI_EN = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const hariEn = (h: string) => HARI_EN[HARI_KEY.indexOf(h)] ?? h;

/** "every Monday and Thursday", "every 2 weeks, Saturday", "every month: first Friday". */
function repeatTextEn(p: Pick<Pengingat, "ulang" | "tiap" | "hari">): string {
  if (p.ulang === "jadwal") return "on set dates";
  if (p.ulang === "minggu" && p.tiap === 1 && new Set(p.hari).size === 7) return "every day";
  if (p.ulang === "minggu") return `every ${p.tiap > 1 ? `${p.tiap} weeks, ` : ""}${p.hari.map(hariEn).join(" and ")}`;
  const days = p.hari.map((h) => {
    if (h === "akhir") return "last day";
    if (/^\d+$/.test(h)) return `day ${h}`;
    const [hari, n] = h.split(" ");
    return `${n === "akhir" ? "last" : KE_EN[Number(n)]} ${hariEn(hari)}`;
  });
  return `every month: ${days.join(" and ")}`;
}
