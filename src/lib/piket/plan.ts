/**
 * A week's draft, its announcement text and who it goes to (pure, no I/O).
 * Used by the jobs (./jobs.ts, which save and send) and by the public demo.
 */
import { addDays, type DateStr, monthKey } from "../dates";
import { bersihAnnouncement, bulanTahun, hariTanggal, jumatAnnouncement, khotbahMonthAnnouncement, lainAnnouncement, type LainAnnouncement, tanggalPanjang, weekendPanjang } from "./messages";
import type { Lang } from "../format";
import { translator } from "../i18n/shared";
import { awayOn, canonicalName, displayName, findPerson, nameKey, sameName } from "./people";
import { bersihGroupFor, bersihMembers, formatCursor, parseCursor, planJumatFor } from "./rotation";
import { kindStep, pengingatOf, stepOn } from "./steps";
import { TEKS_BERSIH_TANPA_KAFAROH } from "./teks";
import type { Attendance, PiketData, PiketRecord } from "./types";

export type PiketDraft = Omit<PiketRecord, "id" | "dibuat_pada">;

const dn = (data: PiketData, n: string) => displayName(data.people, n);

/** What a week is called. `data` gives a pengingat made in chat its name. */
export function recordLabel(rec: Pick<PiketRecord, "jenis" | "tanggal" | "pengingat">, data?: PiketData, lang: Lang = "id"): string {
  if (lang === "en") {
    if (rec.jenis === "lain") return `${(data && pengingatOf(data, rec)?.nama) || "reminder"} ${hariTanggal(rec.tanggal, lang)}`;
    if (rec.jenis === "jumat") return `Friday duty ${tanggalPanjang(rec.tanggal, true, lang)}`;
    if (rec.jenis === "bersih") return `masjid cleaning ${weekendPanjang(rec.tanggal, addDays(rec.tanggal, 1), lang)}`;
    return `khotbah schedule ${bulanTahun(monthKey(rec.tanggal), lang)}`;
  }
  if (rec.jenis === "lain") return `${(data && pengingatOf(data, rec)?.nama) || "pengingat"} ${hariTanggal(rec.tanggal)}`;
  if (rec.jenis === "jumat") return `piket Jumat ${tanggalPanjang(rec.tanggal)}`;
  if (rec.jenis === "bersih") return `piket bersih masjid ${weekendPanjang(rec.tanggal, addDays(rec.tanggal, 1))}`;
  return `jadwal khotbah ${bulanTahun(monthKey(rec.tanggal))}`;
}

/** The group announcement for a week (or month), in the owner's format. */
export function announcementFor(data: PiketData, rec: PiketRecord): string {
  const s = data.settings;
  if (rec.jenis === "lain") return lainAnnouncement(lainValues(data, rec), pengingatOf(data, rec)?.teks);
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
    }, s.teks.jumat);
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
    }, s.teks.bersih || (kindStep(data, "bersih", "kafaroh") ? "" : TEKS_BERSIH_TANPA_KAFAROH));
  }
  return khotbahMonthText(data, monthKey(rec.tanggal));
}

/** What a pengingat's texts are filled with on this date. */
export function lainValues(data: PiketData, rec: Pick<PiketRecord, "pengingat" | "tanggal" | "anggota" | "grup">): LainAnnouncement {
  const p = pengingatOf(data, rec);
  const row = data.jadwalPengingat.find((r) => r.pengingat === rec.pengingat && r.tanggal === rec.tanggal);
  return {
    nama: p?.nama ?? "Pengingat",
    tanggal: rec.tanggal,
    petugas: rec.anggota.map((n) => dn(data, n)),
    grup: rec.grup,
    keterangan: row?.keterangan || p?.keterangan || "",
    bergilir: (p?.grup.length ?? 0) > 1,
  };
}

/** The monthly khotbah announcement for `month` ("2026-12") from the JadwalKhotbah tab, in the owner's format. */
export function khotbahMonthText(data: PiketData, month: string): string {
  const days = data.khotbah
    .filter((k) => monthKey(k.tanggal) === month)
    .map((k) => ({ tanggal: k.tanggal, khotib: k.khotib ? dn(data, k.khotib) : "", tema: k.tema, jilidHalaman: k.jilid_halaman, muadzin: k.muadzin ? dn(data, k.muadzin) : "" }));
  return khotbahMonthAnnouncement(month, days, data.settings.teks.khotbah);
}

/** Problems the owner should see before sending: names without a phone, names not in Orang. */
export function recordWarnings(data: PiketData, rec: PiketRecord, lang: Lang = "id"): string[] {
  const t = translator(lang);
  const names = recipientsOf(data, rec).map((r) => r.nama);
  const out: string[] = [];
  const unknown = names.filter((n) => !findPerson(data.people, n));
  const noPhone = names.filter((n) => {
    const p = findPerson(data.people, n);
    return p && !p.no_wa;
  });
  if (unknown.length) out.push(t(`Belum ada di tab Orang: ${unknown.join(", ")}`, `Not in the Orang tab yet: ${unknown.join(", ")}`));
  const wantsPhone = noPhone.length > 0 && (stepOn(data, rec, "pesan_pribadi") || stepOn(data, rec, "cek"));
  if (wantsPhone) out.push(t(`Belum ada nomor WA: ${noPhone.map((n) => dn(data, n)).join(", ")}`, `No WhatsApp number yet: ${noPhone.map((n) => dn(data, n)).join(", ")}`));
  if (rec.jenis === "jumat") {
    const day = data.khotbah.find((k) => k.tanggal === rec.tanggal);
    if (!day?.khotib || !day?.muadzin) out.push(t("Khotib/muadzin Jumat ini belum diisi di JadwalKhotbah", "This Friday's khotib/muadzin isn't filled in on the JadwalKhotbah tab yet"));
  }
  return out;
}

/** Who is on duty in this week, and so gets its private messages (those that are switched on, see `messaged`). */
export function recipientsOf(data: PiketData, rec: PiketRecord): { nama: string; peran: Attendance["peran"] }[] {
  if (rec.jenis === "jumat") {
    const day = data.khotbah.find((k) => k.tanggal === rec.tanggal);
    return [
      ...rec.anggota.map((nama) => ({ nama, peran: "piket" as const })),
      ...(day?.khotib ? [{ nama: canonicalName(data.people, day.khotib), peran: "khotib" as const }] : []),
      ...(day?.muadzin ? [{ nama: canonicalName(data.people, day.muadzin), peran: "muadzin" as const }] : []),
    ];
  }
  if (rec.jenis === "lain") return rec.anggota.map((nama) => ({ nama, peran: "piket" as const }));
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

/** Is the private message to someone with this role switched on? */
export function messaged(data: PiketData, rec: PiketRecord, peran: Attendance["peran"]): boolean {
  const khotib = rec.jenis === "jumat" && (peran === "khotib" || peran === "muadzin");
  return stepOn(data, rec, khotib ? "pesan_khotib" : "pesan_pribadi");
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
    pengingat: "",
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
    pengingat: "",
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
    pengingat: "",
  };
}

/** A waiting Friday worked out again from its place in the queue: after someone was marked, or its khotib or muadzin changed. */
export function replanJumat(data: PiketData, rec: PiketRecord, ditandai = rec.ditandai, lang: Lang = "id"): { ok: true; patch: Partial<PiketRecord> } | { ok: false; message: string } {
  const later = data.records.find((r) => r.jenis === "jumat" && r.status !== "batal" && r.tanggal > rec.tanggal);
  if (later)
    return {
      ok: false,
      message: translator(lang)(
        `Jadwal ${recordLabel(later)} sudah dibuat dari urutan minggu ini, jadi minggu ini tidak bisa diubah lagi.`,
        `The ${recordLabel(later, undefined, "en")} roster already follows on from this week, so this week can't be changed any more.`,
      ),
    };
  const cursor = parseCursor(rec.posisi_awal);
  const state = cursor ? { cursor, deferred: rec.ditunda_awal } : undefined;
  const w = planJumatFor(data, rec.tanggal, ditandai, state);
  return {
    ok: true,
    patch: { ditandai, anggota: w.team, grup: w.grup, posisi_akhir: formatCursor(w.cursorAfter), ditunda_akhir: w.deferredAfter, dilewati: w.skipped },
  };
}

/** Mark someone unavailable for a waiting week (or undo it): what changes, with the next in the queue stepping in on Jumat. */
export function unavailableChange(
  data: PiketData,
  rec: PiketRecord,
  name: string,
  unavailable: boolean,
  lang: Lang = "id",
): { ok: true; message: string; patch: Partial<PiketRecord> } | { ok: false; message: string } {
  const t = translator(lang);
  if (rec.status !== "menunggu") return { ok: false, message: t(`Pesan ${recordLabel(rec, data)} sudah dikirim, tidak bisa diubah lagi.`, `The messages for ${recordLabel(rec, data, "en")} have been sent, so it can't be changed any more.`) };
  const nama = canonicalName(data.people, name);
  const ditandai = unavailable
    ? rec.ditandai.some((m) => sameName(m, nama))
      ? rec.ditandai
      : [...rec.ditandai, nama]
    : rec.ditandai.filter((m) => !sameName(m, nama));
  let patch: Partial<PiketRecord> = { ditandai };

  if (rec.jenis === "jumat") {
    const again = replanJumat(data, rec, ditandai, lang);
    if (!again.ok) return again;
    patch = again.patch;
  } else if (rec.jenis === "bersih") {
    if (!rec.anggota.some((m) => sameName(m, nama))) return { ok: false, message: t(`${dn(data, nama)} tidak ada di grup minggu ini.`, `${dn(data, nama)} isn't in this week's group.`) };
  } else if (rec.jenis === "lain") {
    const on = rec.anggota.some((m) => sameName(m, nama));
    const off = rec.ditandai.some((m) => sameName(m, nama));
    if (unavailable ? !on && !off : !off) return { ok: false, message: t(`${dn(data, nama)} tidak ada di ${recordLabel(rec, data)}.`, `${dn(data, nama)} isn't in ${recordLabel(rec, data, "en")}.`) };
    patch = { ...patch, anggota: unavailable ? rec.anggota.filter((m) => !sameName(m, nama)) : on ? rec.anggota : [...rec.anggota, nama] };
  } else {
    return { ok: false, message: t("Jadwal khotbah bulanan diubah lewat asisten atau tab JadwalKhotbah.", "Change the monthly khotbah schedule through the assistant or the JadwalKhotbah tab.") };
  }

  return { ok: true, message: unavailable
      ? t(`${dn(data, nama)} ditandai berhalangan.`, `${dn(data, nama)} marked as unavailable.`)
      : t(`${dn(data, nama)} batal berhalangan.`, `${dn(data, nama)} is available again.`),
     patch };
}
