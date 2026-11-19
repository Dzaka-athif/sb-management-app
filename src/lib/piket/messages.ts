/**
 * Announcement texts in the owner's own format (pure). The group
 * announcements go to the owner to forward; the private messages use the
 * templates in `./templates.ts`.
 */
import type { DateStr } from "../dates";

export const BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];

const parts = (d: DateStr) => {
  const [y, m, day] = d.split("-").map(Number);
  return { y, m, day };
};
const pad = (n: number) => String(n).padStart(2, "0");

/** "13-11-2026" */
export function dmy(d: DateStr): string {
  const { y, m, day } = parts(d);
  return `${pad(day)}-${pad(m)}-${y}`;
}

/** "20 November 2026" (withYear) or "20 November" */
export function tanggalPanjang(d: DateStr, withYear = true): string {
  const { y, m, day } = parts(d);
  return `${day} ${BULAN[m - 1]}${withYear ? ` ${y}` : ""}`;
}

/** "November 2026" for a "YYYY-MM" month. */
export function bulanTahun(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return `${BULAN[m - 1]} ${y}`;
}

/** Weekend label as in the announcement: "14/15-11-2026", or "31-10/01-11-2026" across months. */
export function weekendDmy(saturday: DateStr, sunday: DateStr): string {
  const a = parts(saturday);
  const b = parts(sunday);
  if (a.m === b.m) return `${pad(a.day)}/${pad(b.day)}-${pad(a.m)}-${a.y}`;
  if (a.y === b.y) return `${pad(a.day)}-${pad(a.m)}/${pad(b.day)}-${pad(b.m)}-${b.y}`;
  return `${dmy(saturday)}/${dmy(sunday)}`;
}

/** Weekend label for private messages: "21/22 November 2026" or "31 Oktober/1 November 2026". */
export function weekendPanjang(saturday: DateStr, sunday: DateStr): string {
  const a = parts(saturday);
  const b = parts(sunday);
  if (a.m === b.m) return `${a.day}/${b.day} ${BULAN[a.m - 1]} ${a.y}`;
  return `${a.day} ${BULAN[a.m - 1]}/${b.day} ${BULAN[b.m - 1]} ${b.y}`;
}

export function temaLine(tema: string, jilidHalaman: string): string {
  const t = tema.trim();
  const j = jilidHalaman.trim();
  if (!t) return j || "-";
  return j ? `${t}, ${j}` : t;
}

const numbered = (items: string[]) => items.map((s, i) => `${i + 1}. ${s}`);

// ---------------------------------------------------------------------------
// Group announcements

export interface JumatAnnouncement {
  friday: DateStr;
  jamKhotbah: string;
  khotib: string;
  tema: string;
  jilidHalaman: string;
  muadzin: string;
  jamPiket: string;
  team: string[];
  tugas: string[];
}

export function jumatAnnouncement(a: JumatAnnouncement): string {
  return [
    "Assalamualaikum wr wb",
    "",
    "MENGINGATKAN…",
    "Jadwal khotbah dan muadzin",
    "",
    `Jumat, ${dmy(a.friday)}:`,
    `Jam ${a.jamKhotbah}`,
    "",
    `Khotbah : ${a.khotib || "-"}`,
    `Tema : ${temaLine(a.tema, a.jilidHalaman)}`,
    `Muadzin : ${a.muadzin || "-"}`,
    "",
    "Amal sholih muadzin untuk datang 30 menit sebelum khotbah dimulai dan langsung adzan pertama.",
    "🤝🤝",
    "",
    `Untuk giliran piket jumatan, mulai jam ${a.jamPiket}:`,
    "",
    ...numbered(a.team),
    "",
    "TUGAS-TUGAS PIKET :",
    ...numbered(a.tugas),
    "",
    "Kerjakan karena Alloh, semoga Alloh paring sehat, lancar dan barokah.",
    "",
    "Alhamdulillahi jaza kumullohu khoiro 🤝",
  ].join("\n");
}

export interface BersihAnnouncement {
  saturday: DateStr;
  sunday: DateStr;
  members: string[];
  leader: string;
  tugas: string;
  catatanDalamMasjid: string;
  kafaroh: string;
}

export function bersihAnnouncement(a: BersihAnnouncement): string {
  return [
    "Assalamualaikum wr wb",
    "",
    "MENGINGATKAN.",
    "",
    "Giliran PIKET BERSIH2 MASJID",
    `Weekend, Tgl ${weekendDmy(a.saturday, a.sunday)}:`,
    "",
    ...numbered(a.members),
    "",
    `LEADER: ${a.leader || "-"}`,
    "",
    "TUGAS - TUGAS:",
    "",
    a.tugas,
    "",
    a.catatanDalamMasjid,
    "",
    "NOTE :",
    "1. AMSOL THE LEADER MENGECEK JOB ANGGOTA2-nya.",
    `2. BAGI YANG TIDAK MELAKSANAKAN SUPAYA MEMBAYAR KAFAROH ${a.kafaroh}.`,
    "3. Semua job 1-5 HARUS ADA YANG MENGERJAKAN, walaupun ada yang bayar kafaroh.",
    "",
    "✅ Amal Soleh dikerjakan sakpol kemampuan, semoga Allah paring sehat, kuat, barokah ✅",
    "",
    "Alhamdulillah jaza kumullohu khoiro.",
  ].join("\n");
}

export interface KhotbahMonthDay {
  tanggal: DateStr;
  khotib: string;
  tema: string;
  jilidHalaman: string;
  muadzin: string;
}

export function khotbahMonthAnnouncement(month: string, days: KhotbahMonthDay[]): string {
  const blocks = days.map((d) =>
    [`*${tanggalPanjang(d.tanggal, false)}*`, `Khotbah : ${d.khotib || "-"}`, `Tema : ${temaLine(d.tema, d.jilidHalaman)}`, `Muadzin : ${d.muadzin || "-"}`].join("\n"),
  );
  return [
    "Assalamualaikum wr wb",
    "",
    `Berikut adalah jadwal Khotbah dan Muadzin bulan ${bulanTahun(month)}`,
    "",
    blocks.join("\n\n"),
    "",
    "Amal sholih dikerjakan karena Alloh, semoga Alloh paring aman, selamat, lancar dan barokah.  Alhamdulillahi jazakumullohu khoiro",
  ].join("\n");
}

// ---------------------------------------------------------------------------
// Template values (keep the order of {{n}} in ./templates.ts)

export const KHOTIB_NOTE = "Jazakumullohu khoiro atas kesediaannya menyampaikan khotbah.";
export const MUADZIN_NOTE = "Amal sholih muadzin untuk datang 30 menit sebelum khotbah dimulai dan langsung adzan pertama.";

export function jumatTugasParams(name: string, friday: DateStr, jamPiket: string, tugas: string[]): string[] {
  return [name, tanggalPanjang(friday), jamPiket, tugas.map((t) => t.replace(/\.$/, "")).join("; ")];
}

export function khotbahPengingatParams(name: string, role: "khotib" | "muadzin", friday: DateStr, jam: string, tema: string, jilidHalaman: string): string[] {
  return [name, role, tanggalPanjang(friday), jam, temaLine(tema, jilidHalaman), role === "khotib" ? KHOTIB_NOTE : MUADZIN_NOTE];
}

export function bersihLeaderParams(name: string, saturday: DateStr, sunday: DateStr, others: string[], deadline: DateStr): string[] {
  return [name, weekendPanjang(saturday, sunday), others.join(", ") || "-", tanggalPanjang(deadline, false)];
}

export function bersihAnggotaParams(name: string, saturday: DateStr, sunday: DateStr, leader: string, deadline: DateStr, kafaroh: string): string[] {
  return [name, weekendPanjang(saturday, sunday), leader || "-", tanggalPanjang(deadline, false), kafaroh];
}

export function cekParams(name: string, what: string): string[] {
  return [name, what];
}
