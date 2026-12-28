/**
 * Announcement texts with {placeholders} (pure). The standard texts are the
 * owner's own; each can be replaced in chat with the assistant.
 */
import type { BuiltinKind } from "./types";

export const TEKS_BAWAAN: Record<BuiltinKind, string> = {
  jumat: [
    "Assalamualaikum wr wb",
    "",
    "MENGINGATKAN…",
    "Jadwal khotbah dan muadzin",
    "",
    "Jumat, {tanggal}:",
    "Jam {jam_khotbah}",
    "",
    "Khotbah : {khotib}",
    "Tema : {tema}",
    "Muadzin : {muadzin}",
    "",
    "Amal sholih muadzin untuk datang 30 menit sebelum khotbah dimulai dan langsung adzan pertama.",
    "🤝🤝",
    "",
    "Untuk giliran piket jumatan, mulai jam {jam_piket}:",
    "",
    "{petugas}",
    "",
    "TUGAS-TUGAS PIKET :",
    "{tugas}",
    "",
    "Kerjakan karena Alloh, semoga Alloh paring sehat, lancar dan barokah.",
    "",
    "Alhamdulillahi jaza kumullohu khoiro 🤝",
  ].join("\n"),
  bersih: [
    "Assalamualaikum wr wb",
    "",
    "MENGINGATKAN.",
    "",
    "Giliran PIKET BERSIH2 MASJID",
    "Weekend, Tgl {tanggal}:",
    "",
    "{petugas}",
    "",
    "LEADER: {leader}",
    "",
    "TUGAS - TUGAS:",
    "",
    "{tugas}",
    "",
    "{catatan}",
    "",
    "NOTE :",
    "1. AMSOL THE LEADER MENGECEK JOB ANGGOTA2-nya.",
    "2. BAGI YANG TIDAK MELAKSANAKAN SUPAYA MEMBAYAR KAFAROH {kafaroh}.",
    "3. Semua job 1-5 HARUS ADA YANG MENGERJAKAN, walaupun ada yang bayar kafaroh.",
    "",
    "✅ Amal Soleh dikerjakan sakpol kemampuan, semoga Allah paring sehat, kuat, barokah ✅",
    "",
    "Alhamdulillah jaza kumullohu khoiro.",
  ].join("\n"),
  khotbah: [
    "Assalamualaikum wr wb",
    "",
    "Berikut adalah jadwal Khotbah dan Muadzin bulan {bulan}",
    "",
    "{jadwal}",
    "",
    "Amal sholih dikerjakan karena Alloh, semoga Alloh paring aman, selamat, lancar dan barokah.  Alhamdulillahi jazakumullohu khoiro",
  ].join("\n"),
};

/** The cleanup text while the kafaroh step is off. */
export const TEKS_BERSIH_TANPA_KAFAROH = TEKS_BAWAAN.bersih
  .replace("2. BAGI YANG TIDAK MELAKSANAKAN SUPAYA MEMBAYAR KAFAROH {kafaroh}.\n", "")
  .replace("3. Semua job 1-5 HARUS ADA YANG MENGERJAKAN, walaupun ada yang bayar kafaroh.", "2. Semua job 1-5 HARUS ADA YANG MENGERJAKAN.");

export const TEKS_LAIN = [
  "Assalamualaikum wr wb",
  "",
  "MENGINGATKAN…",
  "*{nama}*",
  "{tanggal}",
  "",
  "{petugas}",
  "",
  "{keterangan}",
  "",
  "Kerjakan karena Alloh, semoga Alloh paring sehat, lancar dan barokah.",
  "",
  "Alhamdulillahi jaza kumullohu khoiro",
].join("\n");

export const TEKS_LAIN_PRIBADI = [
  "Assalamualaikum wr wb, {panggilan}.",
  "",
  "Mengingatkan, antum mendapat giliran *{nama}* pada {tanggal}.",
  "",
  "{keterangan}",
  "",
  "Alhamdulillahi jazakumullohu khoiro.",
].join("\n");

/** The same when nobody takes turns: a plain reminder, not a duty. */
export const TEKS_INGATKAN_PRIBADI = [
  "Assalamualaikum wr wb, {panggilan}.",
  "",
  "Mengingatkan: *{nama}*",
  "{tanggal}",
  "",
  "{keterangan}",
  "",
  "Alhamdulillahi jazakumullohu khoiro.",
].join("\n");

/** What each text may contain. */
export const ISIAN = {
  jumat: ["tanggal", "jam_khotbah", "khotib", "tema", "muadzin", "jam_piket", "petugas", "tugas"],
  bersih: ["tanggal", "petugas", "leader", "tugas", "catatan", "kafaroh"],
  khotbah: ["bulan", "jadwal"],
  lain: ["nama", "tanggal", "petugas", "grup", "keterangan"],
  lain_pribadi: ["panggilan", "nama", "tanggal", "petugas", "grup", "keterangan"],
} as const;

const SLOT = /\{([a-z_]+)\}/g;

/** Placeholders in `teks` that this text doesn't know. */
export function unknownSlots(teks: string, allowed: readonly string[]): string[] {
  return [...new Set([...teks.matchAll(SLOT)].map((m) => m[1]).filter((k) => !allowed.includes(k)))];
}

/**
 * Fill the placeholders in one pass (a value with braces stays as it is). A
 * line that is only an empty placeholder disappears, with one blank line next to it.
 */
export function fillTeks(teks: string, values: Record<string, string>): string {
  const out: string[] = [];
  const lines = teks.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const only = /^\s*\{([a-z_]+)\}\s*$/.exec(lines[i]);
    if (only && values[only[1]] === "") {
      if ((out.length === 0 || out.at(-1)!.trim() === "") && lines[i + 1]?.trim() === "") i++;
      continue;
    }
    out.push(lines[i].replace(SLOT, (all, k: string) => values[k] ?? all));
  }
  return out.join("\n").trim();
}
