/**
 * Which steps of a workflow are on (pure). The built-in kinds start with every
 * step on, except sending without a check; a pengingat made in chat lists the ones it uses.
 */
import type { BuiltinKind, Langkah, Pengingat, PiketData, PiketRecord } from "./types";

export const LANGKAH_LABEL: Record<Langkah, string> = {
  otomatis: "jadwal dan draf dibuat otomatis",
  persetujuan: "menunggu dicek admin sebelum dikirim",
  ingat_admin: "ingatkan admin sekali bila draf belum dicek",
  pesan_pribadi: "pesan pribadi ke petugas",
  pesan_khotib: "pesan pribadi ke khotib dan muadzin",
  grup: "pengumuman untuk grup",
  cek: "tanya Sudah/Belum ke petugas",
  kafaroh: "catat dan ingatkan kafaroh",
};

/** Steps each kind has. The rest don't apply to it. */
export const LANGKAH_OF: Record<BuiltinKind | "lain", readonly Langkah[]> = {
  jumat: ["otomatis", "persetujuan", "ingat_admin", "pesan_pribadi", "pesan_khotib", "grup", "cek"],
  bersih: ["otomatis", "persetujuan", "ingat_admin", "pesan_pribadi", "grup", "cek", "kafaroh"],
  khotbah: ["otomatis", "persetujuan", "pesan_pribadi", "grup"],
  lain: ["persetujuan", "ingat_admin", "pesan_pribadi", "grup", "cek"],
};

export const KIND_NAME: Record<BuiltinKind, string> = {
  jumat: "Piket Jumatan",
  bersih: "Piket bersih masjid",
  khotbah: "Jadwal khotbah bulanan",
};

export function pengingatOf(data: PiketData, rec: Pick<PiketRecord, "pengingat">): Pengingat | undefined {
  return data.pengingat.find((p) => p.id === rec.pengingat);
}

/** Do this week's messages go to the admin instead? Test mode, unless this pengingat is meant to reach its people right away. */
export function inTest(data: PiketData, rec: Pick<PiketRecord, "jenis" | "pengingat">): boolean {
  return data.settings.modeUji && !(rec.jenis === "lain" && pengingatOf(data, rec)?.sungguhan);
}

/** Is this step on for a built-in kind? */
export function kindStep(data: Pick<PiketData, "settings">, kind: BuiltinKind, step: Langkah): boolean {
  return LANGKAH_OF[kind].includes(step) && !data.settings.tanpa[kind].includes(step);
}

/** Is this step on for the week (or date) in `rec`? */
export function stepOn(data: PiketData, rec: Pick<PiketRecord, "jenis" | "pengingat">, step: Langkah): boolean {
  if (rec.jenis !== "lain") return kindStep(data, rec.jenis, step);
  return LANGKAH_OF.lain.includes(step) && !!pengingatOf(data, rec)?.langkah.includes(step);
}

/** Does approving this send anyone a private message? */
export function sendsPrivately(data: PiketData, rec: Pick<PiketRecord, "jenis" | "pengingat">): boolean {
  return stepOn(data, rec, "pesan_pribadi") || stepOn(data, rec, "pesan_khotib");
}

/** The WhatsApp group id in "Nama grup <id@g.us>". */
export function groupIdOf(keGrup: string): string {
  return /<([^<>\s]+@g\.us)>/.exec(keGrup)?.[1] ?? "";
}

export function groupNameOf(keGrup: string): string {
  return keGrup.replace(/\s*<[^<>]*>\s*$/, "").trim();
}

/** Where the announcement goes: the group set for this kind or pengingat, "" when none is. */
export function targetGroup(data: PiketData, rec: Pick<PiketRecord, "jenis" | "pengingat">): string {
  return rec.jenis === "lain" ? (pengingatOf(data, rec)?.ke_grup ?? "") : data.settings.keGrup[rec.jenis];
}
