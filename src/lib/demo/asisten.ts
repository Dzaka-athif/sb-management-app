/**
 * The public demo's WhatsApp assistant: a made-up group, and scripted answers
 * built from the demo's own piket data with the site's own text builders. The
 * real assistant uses Claude and takes any question; this one only knows the
 * questions listed here and says so on the page. Pure, no I/O.
 */
import { type CalendarEvent, daysInMonth, type MonthCalendar } from "../asisten/calendar";
import type { AsistenLogEntry, AsistenNote } from "../asisten/schema";
import { addDays, type DateStr, isoWeekday, monthKey } from "../dates";
import type { Lang } from "../format";
import { translator } from "../i18n/shared";
import { bulanTahun, tanggalPanjang } from "../piket/messages";
import { nextPiket, nextPiketTeam } from "../piket/next";
import { displayName } from "../piket/people";
import { khotbahMonthText } from "../piket/plan";
import { nextMonth } from "../piket/rotation";
import type { PiketData } from "../piket/types";

export const DEMO_GROUP = { id: "demo", nama: "Pengurus Masjid" };
export const demoGroupName = (id: string, lang: Lang) => (id === "*" ? translator(lang)("Semua grup", "All groups") : DEMO_GROUP.nama);

/** One message in the group. */
export interface GroupLine {
  id: string;
  from: "anggota" | "saya" | "asisten";
  name: string;
  text: string;
  /** A calendar picture sent with the message, as it was then. */
  calendar?: MonthCalendar;
}

export interface DemoAsisten {
  lines: GroupLine[];
  notes: AsistenNote[];
  calendars: MonthCalendar[];
  /** Newest first. */
  logs: AsistenLogEntry[];
}

export type QuestionId = "khotib" | "piket" | "pengumuman" | "rangkum" | "ingat" | "kalender" | "ubah";

/** What a visitor can ask: as typed in the group, and what it means. */
export const QUESTIONS: { id: QuestionId; ask: string; english: string }[] = [
  { id: "khotib", ask: "Asisten, siapa khotib Jumat ini?", english: "Who is the khotib this Friday?" },
  { id: "piket", ask: "Asisten, siapa yang piket berikutnya?", english: "Who is on duty next?" },
  { id: "rangkum", ask: "Asisten, rangkum obrolan soal AC", english: "Sum up the chat about the air conditioner" },
  { id: "pengumuman", ask: "Asisten, buatkan pengumuman khotbah bulan depan", english: "Write next month’s khotbah announcement" },
  { id: "kalender", ask: "Asisten, buatkan kalender kegiatan bulan depan", english: "Draw next month’s activity calendar" },
  { id: "ubah", ask: "Asisten, di kalender bulan ini tanggal 20 ganti jadi Kerja bakti", english: "Change the 20th on this month’s calendar" },
  { id: "ingat", ask: "Asisten, ingat: kunci gudang ada di Pak Karim", english: "Remember who has the storeroom key" },
];

const CHAT: [name: string, text: string][] = [
  ["Pak Hendra", "Assalamualaikum. AC ruang belakang mati sejak kemarin."],
  ["Pak Karim", "Waalaikumsalam. Saya sudah telepon tukang, bisa datang Kamis jam 10."],
  ["Pak Gunawan", "Siapa yang bisa buka pintu?"],
  ["Mas Faisal", "Saya bisa, tapi hanya sampai jam 12."],
  ["Pak Hendra", "Baik. Biayanya sekitar $180, pakai kas dulu."],
];

/** The month's regular activities, as the assistant would fill them in. */
export function demoCalendar(bulan: string): MonthCalendar {
  const acara: CalendarEvent[] = [];
  let wednesday = 0;
  let sunday = 0;
  for (let i = 0; i < daysInMonth(bulan); i++) {
    const tanggal = addDays(`${bulan}-01`, i);
    const day = isoWeekday(tanggal);
    if (day === 2) acara.push((wednesday += 1) === 1 ? { tanggal, acara: "Rapat pengurus", warna: "kuning" } : { tanggal, acara: "Pengajian umum", warna: "biru" });
    if (day === 4) acara.push({ tanggal, acara: "Sholat Jumat", warna: "hijau" });
    if (day === 5) acara.push({ tanggal, acara: "Piket bersih masjid", warna: "" });
    if (day === 6 && (sunday += 1) % 2 === 0) acara.push({ tanggal, acara: "Kelas anak-anak", warna: "ungu" }, { tanggal, acara: "Makan siang bersama", warna: "" });
  }
  return { grup_id: DEMO_GROUP.id, bulan, judul: DEMO_GROUP.nama, acara };
}

export function demoAsisten(today: DateStr): DemoAsisten {
  const at = (days: number, time: string) => `${addDays(today, -days)}T${time}:00.000Z`;
  const log = (id: string, dari: string, permintaan: string, jawaban: string, alat: string, token: [number, number], dibuat_pada: string, status: AsistenLogEntry["status"] = "ok"): AsistenLogEntry => ({
    id,
    grup_id: DEMO_GROUP.id,
    dari,
    permintaan,
    jawaban,
    alat,
    status,
    token_masuk: token[0],
    token_keluar: token[1],
    dibuat_pada,
  });
  return {
    lines: CHAT.map(([name, text], i) => ({ id: `g${i + 1}`, from: "anggota", name, text })),
    notes: [
      { id: "C-1", grup_id: "*", isi: "Pengumuman piket dikirim ke grup setiap Rabu malam.", oleh: "Pak Karim", dibuat_pada: at(30, "09:10") },
      { id: "C-2", grup_id: DEMO_GROUP.id, isi: "Rapat pengurus: Rabu pertama setiap bulan, sesudah Isya.", oleh: "Pak Hendra", dibuat_pada: at(12, "10:42") },
    ],
    calendars: [{ ...demoCalendar(monthKey(today)), diperbarui_pada: at(6, "08:20") }],
    logs: [
      log("L-3", "Pak Gunawan", "asisten, jam berapa khotbah Jumat?", "Khotbah Jumat mulai pukul 13:05.", "jadwal_khotbah", [4210, 64], at(1, "03:15")),
      log("L-2", "Pak Hendra", "asisten, ingat rapat pengurus Rabu pertama setiap bulan sesudah Isya", "Baik, sudah saya catat.", "simpan_catatan", [3980, 88], at(12, "10:42")),
      log("L-1", "Mas Iqbal", "asisten, hapus semua catatan", "Maaf, hanya pengurus yang bisa meminta itu di grup ini.", "", [0, 0], at(15, "07:05"), "ditolak"),
    ],
  };
}

/** Ask one of the questions: the message, the answer, and whatever it saved. */
export function ask(state: DemoAsisten, id: QuestionId, piket: PiketData, today: DateStr, now: string): DemoAsisten {
  const q = QUESTIONS.find((x) => x.id === id)!;
  const a = answer(state, id, piket, today, now);
  const n = state.lines.length;
  return {
    lines: [...state.lines, { id: `g${n + 1}`, from: "saya", name: "Anda", text: q.ask }, { id: `g${n + 2}`, from: "asisten", name: "Asisten", text: a.text, calendar: a.calendar }],
    notes: a.notes ?? state.notes,
    calendars: a.calendar ? [...state.calendars.filter((c) => c.bulan !== a.calendar!.bulan), a.calendar] : state.calendars,
    logs: [
      { id: `L-${state.logs.length + 1}`, grup_id: DEMO_GROUP.id, dari: "Anda", permintaan: q.ask, jawaban: a.text, alat: a.tool, status: "ok", token_masuk: 0, token_keluar: 0, dibuat_pada: now },
      ...state.logs,
    ],
  };
}

function answer(state: DemoAsisten, id: QuestionId, piket: PiketData, today: DateStr, now: string): { text: string; tool: string; notes?: AsistenNote[]; calendar?: MonthCalendar } {
  const dn = (n: string) => displayName(piket.people, n);
  const month = monthKey(today);
  switch (id) {
    case "khotib": {
      const friday = addDays(today, (4 - isoWeekday(today) + 7) % 7);
      const k = piket.khotbah.find((x) => x.tanggal === friday);
      return {
        tool: "jadwal_khotbah",
        text: k ? `Khotib Jumat ${tanggalPanjang(friday, false)}: *${dn(k.khotib)}*, muadzin ${dn(k.muadzin)}.\nTema: ${k.tema}.` : "Jadwal Jumat ini belum diisi.",
      };
    }
    case "piket": {
      const next = nextPiket(today);
      return { tool: "piket_berikutnya", text: `*${next.jenis === "jumat" ? "Piket Jumatan" : "Piket bersih masjid"}*, ${tanggalPanjang(next.tanggal)}.\nPetugas: ${nextPiketTeam(piket, next) ?? "belum diketahui"}.` };
    }
    case "pengumuman":
      return { tool: "pengumuman_khotbah_bulanan", text: khotbahMonthText(piket, nextMonth(month)) };
    case "rangkum":
      return {
        tool: "",
        text: "Ringkasan soal AC ruang belakang:\n- Mati sejak kemarin, dilaporkan Pak Hendra.\n- Tukang datang *Kamis jam 10* (sudah dihubungi Pak Karim).\n- Mas Faisal membuka pintu, bisa sampai jam 12.\n- Biaya sekitar $180, dari kas.",
      };
    case "ingat": {
      const isi = "Kunci gudang ada di Pak Karim.";
      if (state.notes.some((n) => n.isi === isi)) return { tool: "", text: "Itu sudah ada di catatan saya: kunci gudang ada di Pak Karim." };
      return { tool: "simpan_catatan", text: "Baik, sudah saya catat: kunci gudang ada di Pak Karim.", notes: [...state.notes, { id: `C-${state.logs.length + 1}`, grup_id: DEMO_GROUP.id, isi, oleh: "Anda", dibuat_pada: now }] };
    }
    case "kalender": {
      const bulan = nextMonth(month);
      const calendar = { ...demoCalendar(bulan), diperbarui_pada: now };
      return { tool: "buat_kalender", calendar, text: `Ini kalender ${bulanTahun(bulan)}, ${calendar.acara.length} acara. Kalau ada yang perlu diganti, sebutkan tanggalnya.` };
    }
    case "ubah": {
      const tanggal = `${month}-20`;
      const base = state.calendars.find((c) => c.bulan === month) ?? demoCalendar(month);
      const acara = [...base.acara.filter((e) => e.tanggal !== tanggal), { tanggal, acara: "Kerja bakti", warna: "oranye" as const }].sort((a, b) => a.tanggal.localeCompare(b.tanggal));
      return { tool: "lihat_kalender, buat_kalender", calendar: { ...base, acara, diperbarui_pada: now }, text: `Sudah diganti. ${tanggalPanjang(tanggal, false)}: Kerja bakti.` };
    }
  }
}

export const removeNote = (state: DemoAsisten, id: string): DemoAsisten => ({ ...state, notes: state.notes.filter((n) => n.id !== id) });
