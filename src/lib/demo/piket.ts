/**
 * The public demo's piket data: a made-up roster run through the site's own
 * rotation, and what its buttons do. Pure, no I/O. The names are invented and
 * must not overlap with the real roster (piket/seed.ts); demo.test.ts checks.
 */
import { addDays, type DateStr, isoWeekday, monthKey } from "../dates";
import type { Lang } from "../format";
import { translator } from "../i18n/shared";
import { bersihAnggotaParams, bersihLeaderParams, bulanTahun, jumatTugasParams, khotbahPengingatParams, tanggalPanjang } from "../piket/messages";
import { canonicalName, displayName, sameName } from "../piket/people";
import { bersihDraft, findRecord, jumatDraft, khotbahDraft, type PiketDraft, recipientsOf, recordLabel, unavailableChange } from "../piket/plan";
import { fridaysOf, nextMonth, planJumatFor } from "../piket/rotation";
import { bersihDeadline } from "../piket/schedule";
import { DEFAULT_SETTINGS } from "../piket/schema";
import { fillPiketTemplate } from "../piket/templates";
import type { Attendance, KhotbahDay, PiketData, PiketRecord } from "../piket/types";

/** A private message the site would send. */
export interface PiketMessage {
  to: string;
  text: string;
}

export type PiketChange = { ok: true; piket: PiketData; message: string; sent?: PiketMessage[] } | { ok: false; message: string };

const JUMAT_GROUPS = [
  ["Anwar", "Basuki", "Darmawan"],
  ["Effendi", "Firman", "Gunawan"],
  ["Hendra", "Imam", "Jamal"],
  ["Karim", "Lukman", "Mansur"],
  ["Nasrul", "Purwanto", "Ridwan"],
  ["Samsul", "Teguh", "Umar"],
  ["Widodo", "Yahya", "Zainuddin"],
  ["Agung", "Bambang", "Dodi"],
];

/** [leader, ...members] */
const BERSIH_GROUPS = [
  ["Karim", "Anwar", "Teguh", "Yahya"],
  ["Gunawan", "Mansur", "Dodi", "Imam"],
  ["Ridwan", "Basuki", "Umar", "Agung"],
  ["Hendra", "Widodo", "Firman", "Nasrul"],
  ["Samsul", "Jamal", "Bambang", "Lukman"],
  ["Zainuddin", "Effendi", "Darmawan", "Purwanto"],
];

/** Sermon only. */
const KHOTIB = ["Hidayat", "Mukhlis", "Syafii", "Burhan", "Salman"];
const MUADZIN = ["Faisal", "Naufal", "Khalid", "Marwan", "Iqbal"];
const THEMES = [
  "Menjaga sholat lima waktu",
  "Birrul walidain: berbakti kepada orang tua",
  "Keutamaan infaq dan shodaqoh",
  "Menjaga lisan dan akhlak",
  "Syukur dan sabar",
  "Adab bertetangga",
  "Mendidik anak dengan teladan",
  "Keutamaan menuntut ilmu",
  "Amanah dalam bekerja",
];

export const DEMO_PIKET_NAMES = [...new Set([...JUMAT_GROUPS, ...BERSIH_GROUPS, KHOTIB, MUADZIN].flat())];

const emptyAttendance = { kafaroh: "" as const, kafaroh_lunas_pada: "", dicek_pada: "", kafaroh_diingatkan: "", diperbarui_pada: "", catatan: "" };

const record = (id: string, draft: PiketDraft, now: string): PiketRecord => ({ ...draft, id, dibuat_pada: now });

/** The rows saved when a week is approved: everyone who gets a message. */
function attendanceOf(data: PiketData, rec: PiketRecord): Attendance[] {
  return recipientsOf(data, rec).map((r, i) => {
    const absent = rec.jenis === "bersih" && rec.ditandai.some((m) => sameName(m, r.nama));
    return {
      ...emptyAttendance,
      id: `${rec.id}-${i + 1}`,
      piket_id: rec.id,
      jenis: rec.jenis,
      tanggal: rec.tanggal,
      nama: r.nama,
      peran: r.peran,
      status: absent ? "berhalangan" : "",
      kafaroh: absent ? "perlu" : "",
      catatan: absent ? "ditandai berhalangan oleh admin" : "",
    };
  });
}

export function demoPiket(today: DateStr): PiketData {
  const friday = addDays(today, (4 - isoWeekday(today) + 7) % 7);
  const saturday = addDays(today, (5 - isoWeekday(today) + 7) % 7);
  const months = [monthKey(addDays(`${monthKey(today)}-01`, -1)), monthKey(today), nextMonth(monthKey(today))];
  const khotbah: KhotbahDay[] = months.flatMap(fridaysOf).map((tanggal, i) => ({
    tanggal,
    jam: "",
    khotib: KHOTIB[i % KHOTIB.length],
    muadzin: MUADZIN[i % MUADZIN.length],
    tema: THEMES[i % THEMES.length],
    jilid_halaman: "",
  }));
  const data: PiketData = {
    people: DEMO_PIKET_NAMES.map((nama) => ({
      nama,
      panggilan: KHOTIB.includes(nama) ? `Ustadz ${nama}` : MUADZIN.includes(nama) ? `Mas ${nama}` : `Pak ${nama}`,
      no_wa: "61491570006",
      catatan: "",
    })),
    jumatGroups: JUMAT_GROUPS.map((anggota, i) => ({ grup: i + 1, anggota })),
    bersihGroups: BERSIH_GROUPS.map(([leader, ...anggota], i) => ({ grup: i + 1, leader, anggota })),
    khotbah,
    away: [],
    records: [],
    attendance: [],
    pengingat: [],
    jadwalPengingat: [],
    settings: {
      modeUji: false,
      jamPiketJumat: "12.30 PM",
      jamKhotbah: "13:05",
      tugasJumat: ["Menjaga toilet", "Mengatur parkir", "Menata sandal dan sepatu"],
      tugasBersih: [
        "Job 1: teras, halaman dan taman",
        "Job 2: rumput dan luar pagar",
        "Job 3: ruang kelas anak-anak",
        "Job 4: toilet dan tempat wudhu laki-laki",
        "Job 5: toilet dan tempat wudhu perempuan",
      ].join("\n"),
      catatanDalamMasjid: "NB: dalam masjid (vakum karpet) oleh pengurus.",
      kafaroh: "$50",
      jumatMulai: { tanggal: addDays(friday, -28), grup: 2, urutan: 1 },
      bersihMulai: { tanggal: addDays(saturday, -28), grup: 1 },
      tanpa: DEFAULT_SETTINGS.tanpa,
      teks: DEFAULT_SETTINGS.teks,
      keGrup: DEFAULT_SETTINGS.keGrup,
      jumatHmin: DEFAULT_SETTINGS.jumatHmin,
      bersihHmin: DEFAULT_SETTINGS.bersihHmin,
    },
    warnings: [],
  };

  // Four finished weeks of each, then this week's drafts waiting for a check.
  const stamp = (d: DateStr) => `${d}T00:05:00.000Z`;
  for (let w = 4; w >= 1; w--) {
    const fri = addDays(friday, -7 * w);
    const sat = addDays(saturday, -7 * w);
    for (const [id, draft, made] of [
      [`J-${w}`, jumatDraft(data, fri), addDays(fri, -2)],
      [`S-${w}`, bersihDraft(data, sat)!, addDays(sat, -1)],
    ] as const) {
      const rec: PiketRecord = { ...record(id, draft, stamp(made)), status: "terkirim", dikirim_pada: stamp(made) };
      data.records.push(rec);
      data.attendance.push(...attendanceOf(data, rec).map((a) => (a.peran === "khotib" || a.peran === "muadzin" ? a : { ...a, status: "sudah" as const })));
    }
  }
  // Two people missed a cleanup: one still owes the kafaroh, one has paid it.
  const missed = (id: string, patch: Partial<Attendance>) => {
    data.attendance = data.attendance.map((a) => (a.id === id ? { ...a, status: "belum" as const, ...patch } : a));
  };
  missed("S-2-3", { kafaroh: "perlu" });
  missed("S-4-2", { kafaroh: "lunas", kafaroh_lunas_pada: addDays(saturday, -14) });

  // Someone in this Friday's team is travelling, so the queue moves up by one.
  const traveller = planJumatFor(data, friday).team[1];
  if (traveller) data.away.push({ nama: traveller, dari: addDays(friday, -3), sampai: addDays(friday, 4), catatan: "ke luar kota" });
  data.records.push(record("J-0", jumatDraft(data, friday), stamp(today)), record("S-0", bersihDraft(data, saturday)!, stamp(today)));
  // This month's sermons are announced; next month's are filled in and ready.
  data.records.push({ ...record("K-0", khotbahDraft(monthKey(today)), stamp(`${monthKey(today)}-01`)), status: "terkirim", dikirim_pada: stamp(`${monthKey(today)}-01`) });
  return data;
}

// ---------------------------------------------------------------------------
// What the buttons do

const patchRecord = (data: PiketData, id: string, patch: Partial<PiketRecord>): PiketData => ({ ...data, records: data.records.map((r) => (r.id === id ? { ...r, ...patch } : r)) });
const patchAttendance = (data: PiketData, id: string, patch: Partial<Attendance>): PiketData => ({ ...data, attendance: data.attendance.map((a) => (a.id === id ? { ...a, ...patch } : a)) });

/** The private messages an approved week would send, in the site's own words. */
function messagesFor(data: PiketData, rec: PiketRecord, rows: Attendance[]): PiketMessage[] {
  const s = data.settings;
  const dn = (n: string) => displayName(data.people, n);
  if (rec.jenis === "jumat") {
    const day = data.khotbah.find((k) => k.tanggal === rec.tanggal);
    return rows.map((a) => ({
      to: dn(a.nama),
      text:
        a.peran === "piket"
          ? fillPiketTemplate("piket_jumat_tugas", jumatTugasParams(dn(a.nama), rec.tanggal, s.jamPiketJumat, s.tugasJumat))
          : fillPiketTemplate("khotbah_pengingat", khotbahPengingatParams(dn(a.nama), a.peran === "khotib" ? "khotib" : "muadzin", rec.tanggal, day?.jam || s.jamKhotbah, day?.tema ?? "", day?.jilid_halaman ?? "")),
    }));
  }
  if (rec.jenis === "bersih") {
    const sunday = addDays(rec.tanggal, 1);
    const deadline = bersihDeadline(rec.tanggal);
    const leader = dn(rec.anggota[0] ?? "");
    const absent = (n: string) => rec.ditandai.some((m) => sameName(m, n));
    const others = rec.anggota.slice(1).map((n) => `${dn(n)}${absent(n) ? " (berhalangan)" : ""}`);
    return rows
      .filter((a) => a.peran === "leader" || a.status !== "berhalangan")
      .map((a) => ({
        to: dn(a.nama),
        text:
          a.peran === "leader"
            ? fillPiketTemplate("piket_bersih_leader", bersihLeaderParams(dn(a.nama), rec.tanggal, sunday, others, deadline))
            : fillPiketTemplate("piket_bersih_anggota", bersihAnggotaParams(dn(a.nama), rec.tanggal, sunday, leader, deadline, s.kafaroh)),
      }));
  }
  const month = monthKey(rec.tanggal);
  const days = data.khotbah.filter((k) => monthKey(k.tanggal) === month);
  const is = (typed: string, nama: string) => !!typed && sameName(canonicalName(data.people, typed), nama);
  return rows.map((a) => {
    const duties = days.flatMap((k) => [
      ...(is(k.khotib, a.nama) ? [`Khotbah Jumat ${tanggalPanjang(k.tanggal, false)} (${k.tema})`] : []),
      ...(is(k.muadzin, a.nama) ? [`Muadzin Jumat ${tanggalPanjang(k.tanggal, false)}`] : []),
    ]);
    return { to: dn(a.nama), text: fillPiketTemplate("khotbah_jadwal", [dn(a.nama), bulanTahun(month), duties.join("; ")]) };
  });
}

export function approveWeek(data: PiketData, id: string, now: string, lang: Lang = "id"): PiketChange {
  const t = translator(lang);
  const rec = data.records.find((r) => r.id === id);
  if (!rec) return { ok: false, message: t("Jadwal tidak ditemukan.", "Schedule not found.") };
  if (rec.status !== "menunggu") return { ok: false, message: t(`Pesan ${recordLabel(rec)} sudah dikirim.`, `The messages for ${recordLabel(rec, undefined, "en")} have already been sent.`) };
  const rows = rec.jenis === "khotbah" ? [] : attendanceOf(data, rec);
  const sent = messagesFor(data, rec, rec.jenis === "khotbah" ? attendanceOf(data, rec) : rows);
  const next = patchRecord(data, id, { status: "terkirim", dikirim_pada: now });
  return { ok: true, piket: { ...next, attendance: [...next.attendance, ...rows] }, message: t(`Pesan ${recordLabel(rec)} dikirim.`, `Messages for ${recordLabel(rec, undefined, "en")} sent.`), sent };
}

export function markUnavailable(data: PiketData, id: string, name: string, unavailable: boolean, lang: Lang = "id"): PiketChange {
  const t = translator(lang);
  const rec = data.records.find((r) => r.id === id);
  if (!rec) return { ok: false, message: t("Jadwal tidak ditemukan.", "Schedule not found.") };
  const change = unavailableChange(data, rec, name, unavailable, lang);
  return change.ok ? { ok: true, piket: patchRecord(data, id, change.patch), message: change.message } : change;
}

export function setAttendance(data: PiketData, id: string, lang: Lang = "id"): PiketChange {
  return { ok: true, piket: patchAttendance(data, id, { status: "sudah" }), message: translator(lang)("Disimpan.", "Saved.") };
}

export function payKafaroh(data: PiketData, id: string, today: DateStr, lang: Lang = "id"): PiketChange {
  return { ok: true, piket: patchAttendance(data, id, { kafaroh: "lunas", kafaroh_lunas_pada: today, catatan: "ditandai lunas oleh admin" }), message: translator(lang)("Kafaroh ditandai lunas.", "Kafaroh marked as paid.") };
}

export function draftWeek(data: PiketData, jenis: string, date: DateStr, now: string, lang: Lang = "id"): PiketChange {
  const t = translator(lang);
  if (jenis !== "jumat" && jenis !== "bersih") return { ok: false, message: t("Jenis tidak valid.", "Not a valid type.") };
  if (findRecord(data, jenis, date)) return { ok: false, message: t("Draf sudah ada.", "The draft already exists.") };
  const draft = jenis === "jumat" ? jumatDraft(data, date) : bersihDraft(data, date);
  if (!draft) return { ok: false, message: t("Belum ada grup.", "No group yet.") };
  return { ok: true, piket: { ...data, records: [...data.records, record(`${jenis}-${date}`, draft, now)] }, message: t("Draf dibuat. Cek di bawah, lalu kirim.", "Draft made. Check it below, then send.") };
}

export function draftKhotbah(data: PiketData, month: string, now: string, lang: Lang = "id"): PiketChange {
  const t = translator(lang);
  if (findRecord(data, "khotbah", `${month}-01`)) return { ok: false, message: t("Pengumuman bulan ini sudah ada.", "This month's announcement already exists.") };
  return { ok: true, piket: { ...data, records: [...data.records, record(`K-${month}`, khotbahDraft(month), now)] }, message: t("Pengumuman bulanan dibuat. Cek di bawah, lalu kirim.", "Monthly announcement made. Check it below, then send.") };
}
