/**
 * A week's draft, its announcement text and who it goes to (pure, no I/O).
 * Used by the jobs (./jobs.ts, which save and send) and by the public demo.
 */
import { addDays, type DateStr, monthKey } from "../dates";
import { bersihAnnouncement, bulanTahun, jumatAnnouncement, khotbahMonthAnnouncement, tanggalPanjang, weekendPanjang } from "./messages";
import { awayOn, canonicalName, displayName, findPerson, nameKey, sameName } from "./people";
import { bersihGroupFor, bersihMembers, formatCursor, parseCursor, planJumatFor } from "./rotation";
import type { Attendance, PiketData, PiketRecord } from "./types";

export type PiketDraft = Omit<PiketRecord, "id" | "dibuat_pada">;

const dn = (data: PiketData, n: string) => displayName(data.people, n);

export function recordLabel(rec: PiketRecord): string {
  if (rec.jenis === "jumat") return `piket Jumat ${tanggalPanjang(rec.tanggal)}`;
  if (rec.jenis === "bersih") return `piket bersih masjid ${weekendPanjang(rec.tanggal, addDays(rec.tanggal, 1))}`;
  return `jadwal khotbah ${bulanTahun(monthKey(rec.tanggal))}`;
}

/** The group announcement for a week (or month), in the owner's format. */
export function announcementFor(data: PiketData, rec: PiketRecord): string {
  const s = data.settings;
  if (rec.jenis === "jumat") {
    const day = data.khotbah.find((k) => k.tanggal === rec.tanggal);
    return jumatAnnouncement({
      friday: rec.tanggal,
      jamKhotbah: day?.jam || s.jamKhotbah,
      khotib: day?.khotib ? dn(data, day.khotib) : "",
      tema: day?.tema ?? "",
      jilidHalaman: day?.jilid_halaman ?? "",
      muadzin: day?.muadzin ? dn(data, day.muadzin) : "",
      jamPiket: s.jamPiketJumat,
      team: rec.anggota.map((n) => dn(data, n)),
      tugas: s.tugasJumat,
    });
  }
  if (rec.jenis === "bersih") {
    return bersihAnnouncement({
      saturday: rec.tanggal,
      sunday: addDays(rec.tanggal, 1),
      members: rec.anggota.map((n) => dn(data, n)),
      leader: rec.anggota[0] ? dn(data, rec.anggota[0]) : "",
      tugas: s.tugasBersih,
      catatanDalamMasjid: s.catatanDalamMasjid,
      kafaroh: s.kafaroh,
    });
  }
  return khotbahMonthText(data, monthKey(rec.tanggal));
}

/** The monthly khotbah announcement for `month` ("2026-12") from the JadwalKhotbah tab, in the owner's format. */
export function khotbahMonthText(data: PiketData, month: string): string {
  const days = data.khotbah
    .filter((k) => monthKey(k.tanggal) === month)
    .map((k) => ({ tanggal: k.tanggal, khotib: k.khotib ? dn(data, k.khotib) : "", tema: k.tema, jilidHalaman: k.jilid_halaman, muadzin: k.muadzin ? dn(data, k.muadzin) : "" }));
  return khotbahMonthAnnouncement(month, days);
}

/** Problems the owner should see before sending: names without a phone, names not in Orang. */
export function recordWarnings(data: PiketData, rec: PiketRecord): string[] {
  const names = recipientsOf(data, rec).map((r) => r.nama);
  const out: string[] = [];
  const unknown = names.filter((n) => !findPerson(data.people, n));
  const noPhone = names.filter((n) => {
    const p = findPerson(data.people, n);
    return p && !p.no_wa;
  });
  if (unknown.length) out.push(`Belum ada di tab Orang: ${unknown.join(", ")}`);
  if (noPhone.length) out.push(`Belum ada nomor WA: ${noPhone.map((n) => dn(data, n)).join(", ")}`);
  if (rec.jenis === "jumat") {
    const day = data.khotbah.find((k) => k.tanggal === rec.tanggal);
    if (!day?.khotib || !day?.muadzin) out.push("Khotib/muadzin Jumat ini belum diisi di JadwalKhotbah");
  }
  return out;
}

/** Who gets a private message when the week is approved. */
export function recipientsOf(data: PiketData, rec: PiketRecord): { nama: string; peran: Attendance["peran"] }[] {
  if (rec.jenis === "jumat") {
    const day = data.khotbah.find((k) => k.tanggal === rec.tanggal);
    return [
      ...rec.anggota.map((nama) => ({ nama, peran: "piket" as const })),
      ...(day?.khotib ? [{ nama: canonicalName(data.people, day.khotib), peran: "khotib" as const }] : []),
      ...(day?.muadzin ? [{ nama: canonicalName(data.people, day.muadzin), peran: "muadzin" as const }] : []),
    ];
  }
  if (rec.jenis === "bersih") return rec.anggota.map((nama, i) => ({ nama, peran: i === 0 ? ("leader" as const) : ("anggota" as const) }));
  const month = monthKey(rec.tanggal);
  const out: { nama: string; peran: Attendance["peran"] }[] = [];
  for (const k of data.khotbah.filter((x) => monthKey(x.tanggal) === month)) {
    for (const [typed, peran] of [
      [k.khotib, "khotib"],
      [k.muadzin, "muadzin"],
    ] as const) {
      if (typed && !out.some((o) => sameName(o.nama, canonicalName(data.people, typed)))) out.push({ nama: canonicalName(data.people, typed), peran });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Drafts

export function findRecord(data: PiketData, jenis: PiketRecord["jenis"], tanggal: DateStr): PiketRecord | undefined {
  return data.records.find((r) => r.jenis === jenis && r.tanggal === tanggal && r.status !== "batal");
}

/** The draft for a Friday, from the queue. */
export function jumatDraft(data: PiketData, friday: DateStr): PiketDraft {
  const w = planJumatFor(data, friday);
  return {
    jenis: "jumat",
    tanggal: friday,
    grup: w.grup,
    anggota: w.team,
    posisi_awal: formatCursor(w.cursorBefore),
    ditunda_awal: w.deferredBefore,
    posisi_akhir: formatCursor(w.cursorAfter),
    ditunda_akhir: w.deferredAfter,
    dilewati: w.skipped,
    ditandai: [],
    status: "menunggu",
    diberitahu_pada: "",
    diingatkan_pada: "",
    dikirim_pada: "",
    catatan: "",
  };
}

/** The draft for a weekend: the next cleanup group. Null without groups. */
export function bersihDraft(data: PiketData, saturday: DateStr): PiketDraft | null {
  const g = bersihGroupFor(data.bersihGroups, data.records, data.settings, saturday);
  if (!g) return null;
  const members = bersihMembers(g);
  // People in the Berhalangan tab that weekend are marked absent from the start (the owner can undo).
  const away = new Set([...awayOn(data.away, data.people, saturday), ...awayOn(data.away, data.people, addDays(saturday, 1))]);
  return {
    jenis: "bersih",
    tanggal: saturday,
    grup: String(g.grup),
    anggota: members,
    posisi_awal: "",
    ditunda_awal: [],
    posisi_akhir: "",
    ditunda_akhir: [],
    dilewati: [],
    ditandai: members.filter((m) => away.has(nameKey(canonicalName(data.people, m)))),
    status: "menunggu",
    diberitahu_pada: "",
    diingatkan_pada: "",
    dikirim_pada: "",
    catatan: "",
  };
}

/** The draft for a month of khotbah ("2026-12"). */
export function khotbahDraft(month: string): PiketDraft {
  return {
    jenis: "khotbah",
    tanggal: `${month}-01`,
    grup: "",
    anggota: [],
    posisi_awal: "",
    ditunda_awal: [],
    posisi_akhir: "",
    ditunda_akhir: [],
    dilewati: [],
    ditandai: [],
    status: "menunggu",
    diberitahu_pada: "",
    diingatkan_pada: "",
    dikirim_pada: "",
    catatan: "",
  };
}

/** Mark someone unavailable for a waiting week (or undo it): what changes, with the next in the queue stepping in on Jumat. */
export function unavailableChange(
  data: PiketData,
  rec: PiketRecord,
  name: string,
  unavailable: boolean,
): { ok: true; message: string; patch: Partial<PiketRecord> } | { ok: false; message: string } {
  if (rec.status !== "menunggu") return { ok: false, message: `Pesan ${recordLabel(rec)} sudah dikirim, tidak bisa diubah lagi.` };
  const nama = canonicalName(data.people, name);
  const ditandai = unavailable
    ? rec.ditandai.some((m) => sameName(m, nama))
      ? rec.ditandai
      : [...rec.ditandai, nama]
    : rec.ditandai.filter((m) => !sameName(m, nama));
  let patch: Partial<PiketRecord> = { ditandai };

  if (rec.jenis === "jumat") {
    const later = data.records.find((r) => r.jenis === "jumat" && r.status !== "batal" && r.tanggal > rec.tanggal);
    if (later) return { ok: false, message: `Jadwal ${recordLabel(later)} sudah dibuat dari urutan minggu ini, jadi minggu ini tidak bisa diubah lagi.` };
    const cursor = parseCursor(rec.posisi_awal);
    const state = cursor ? { cursor, deferred: rec.ditunda_awal } : undefined;
    const w = planJumatFor(data, rec.tanggal, ditandai, state);
    patch = {
      ...patch,
      anggota: w.team,
      grup: w.grup,
      posisi_akhir: formatCursor(w.cursorAfter),
      ditunda_akhir: w.deferredAfter,
      dilewati: w.skipped,
    };
  } else if (rec.jenis === "bersih") {
    if (!rec.anggota.some((m) => sameName(m, nama))) return { ok: false, message: `${dn(data, nama)} tidak ada di grup minggu ini.` };
  } else {
    return { ok: false, message: "Jadwal khotbah bulanan diubah lewat tab JadwalKhotbah." };
  }

  return { ok: true, message: unavailable ? `${dn(data, nama)} ditandai berhalangan.` : `${dn(data, nama)} batal berhalangan.`, patch };
}
