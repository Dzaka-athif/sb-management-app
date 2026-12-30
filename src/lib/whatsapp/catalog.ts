import type { Pair } from "../i18n/shared";
import { TEMPLATE_LINKS, TEMPLATE_TEXT, type TemplateName } from "../messages";
import { PIKET_TEMPLATES, type PiketTemplateName } from "../piket/templates";

/**
 * Every automated message the bot sends, for the WhatsApp page's catalogue.
 * The rent messages are sent worded exactly like these texts (see
 * `reminderText` etc.); piket DMs are these texts filled in. Pure, for tests.
 */

export type CatalogSection = "sewa" | "piket";

/** A piece of a filled message: plain text, or an example value standing in for {{n}}. */
export type Segment = { text: string; value?: boolean };

export interface CatalogEntry {
  key: string;
  section: CatalogSection;
  label: Pair;
  /** Who gets it, for "Ke …" / "To …". */
  to: Pair;
  /** When it goes out. */
  when: Pair;
  /** Language versions, Indonesian first. */
  versions: { lang: "id" | "en"; segments: Segment[] }[];
  /** Buttons under the message (sent as a link or numbered replies through a gateway). */
  buttons: string[];
}

/** Split a {{n}} text into segments with the example values marked. */
export function fillSegments(body: string, params: string[]): Segment[] {
  const out: Segment[] = [];
  let last = 0;
  for (const m of body.matchAll(/\{\{(\d+)\}\}/g)) {
    if (m.index! > last) out.push({ text: body.slice(last, m.index) });
    out.push({ text: params[Number(m[1]) - 1] ?? `{{${m[1]}}}`, value: true });
    last = m.index! + m[0].length;
  }
  if (last < body.length) out.push({ text: body.slice(last) });
  return out;
}

const RENT: { name: TemplateName; label: Pair; to: Pair; when: Pair; examples: Partial<Record<"id" | "en", string[]>> }[] = [
  {
    name: "pengingat_sewa",
    label: ["Pengingat sewa", "Rent reminder"],
    to: ["Penyewa yang terlambat", "renters who are overdue"],
    when: ["Pagi hari sesuai jadwal pengingat", "In the morning, on the reminder schedule"],
    examples: { id: ["Bu Rina", "16–22 Nov 2026", "$80"], en: ["Mrs Rina", "16–22 Nov 2026", "$80"] },
  },
  {
    name: "kuitansi_pembayaran",
    label: ["Kuitansi pembayaran", "Payment receipt"],
    to: ["Penyewa", "the renter"],
    when: ["Setelah pembayaran tercatat", "After a payment is recorded"],
    examples: {
      id: ["Bu Rina", "$80 (transfer)", "23 Nov 2026", "lunas s/d 22 Nov 2026"],
      en: ["Mrs Rina", "$80 (transfer)", "23 Nov 2026", "paid up to 22 Nov 2026"],
    },
  },
  {
    name: "pengingat_tunggakan_lama",
    label: ["Pengingat tunggakan lama", "Old arrears reminder"],
    to: ["Penyewa yang masih punya tunggakan lama", "renters who still have old arrears"],
    when: ["Tanggal 1 tiap bulan, atau tombol di halaman penyewa", "On the 1st of each month, or from the button on the renter's page"],
    examples: { id: ["Mas Bima", "$160", "$300"], en: ["Bima", "$160", "$300"] },
  },
  {
    name: "notifikasi_admin",
    label: ["Pembayaran baru", "New payment"],
    to: ["Pengurus", "the committee"],
    when: ["Saat bukti bayar masuk, bila kartu persetujuan tidak bisa dikirim", "When a payment proof arrives, if the approval card can't be sent"],
    examples: { id: ["Rina (SB7 Kamar Tamu 1)", "$80", "23 Nov 2026", "menunggu persetujuan"] },
  },
  {
    name: "info_pembayaran",
    label: ["Info pembayaran diterima", "Payment received notice"],
    to: ["Penerima notifikasi bayar", "payment notification contacts"],
    when: ["Setelah pembayaran disetujui", "After a payment is approved"],
    examples: { id: ["Rina (SB7 Kamar Tamu 1)", "$80", "23 Nov 2026", "lunas s/d 22 Nov 2026"] },
  },
  {
    name: "ringkasan_mingguan",
    label: ["Ringkasan mingguan", "Weekly summary"],
    to: ["Pengurus", "the committee"],
    when: ["Senin pagi", "Monday morning"],
    examples: { id: ["Senin, 23 Nov 2026", "2 orang", "$240", "1 pembayaran"] },
  },
];

const PIKET: { name: PiketTemplateName; label: Pair; to: Pair; when: Pair }[] = [
  { name: "piket_siap_admin", label: ["Pengumuman siap dicek", "Announcement ready to check"], to: ["Pengurus", "the committee"], when: ["Saat draf pengumuman dibuat", "When a draft announcement is made"] },
  { name: "piket_jumat_tugas", label: ["Giliran piket Jumatan", "Friday duty turn"], to: ["Petugas piket", "people on duty"], when: ["Setelah pengumuman Jumat disetujui", "After the Friday announcement is approved"] },
  { name: "khotbah_pengingat", label: ["Pengingat khotib dan muadzin", "Khotib and muadzin reminder"], to: ["Khotib dan muadzin", "the khotib and muadzin"], when: ["Minggu sebelum Jumat", "The Sunday before Friday"] },
  { name: "khotbah_jadwal", label: ["Jadwal khotbah bulanan", "Monthly khotbah schedule"], to: ["Khotib dan muadzin", "the khotib and muadzin"], when: ["Saat jadwal sebulan lengkap", "When a month's schedule is complete"] },
  { name: "piket_bersih_leader", label: ["Leader bersih masjid", "Masjid cleaning leader"], to: ["Leader kelompok", "the group's leader"], when: ["Setelah pengumuman bersih disetujui", "After the cleaning announcement is approved"] },
  { name: "piket_bersih_anggota", label: ["Giliran bersih masjid", "Masjid cleaning turn"], to: ["Anggota kelompok", "the group's members"], when: ["Setelah pengumuman bersih disetujui", "After the cleaning announcement is approved"] },
  { name: "piket_cek", label: ["Cek sudah atau belum", "Done or not check"], to: ["Petugas", "people on duty"], when: ["Setelah waktu piket", "After the duty"] },
  { name: "kafaroh_pengingat", label: ["Pengingat kafaroh", "Kafaroh reminder"], to: ["Yang belum bersih-bersih", "those who missed the cleaning"], when: ["Mingguan sampai lunas", "Weekly until paid"] },
];

export function messageCatalog(): CatalogEntry[] {
  const rent = RENT.map((r): CatalogEntry => {
    const link = TEMPLATE_LINKS[r.name];
    return {
      key: r.name,
      section: "sewa",
      label: r.label,
      to: r.to,
      when: r.when,
      versions: (["id", "en"] as const)
        .filter((lang) => TEMPLATE_TEXT[r.name][lang] && r.examples[lang])
        .map((lang) => ({ lang, segments: fillSegments(TEMPLATE_TEXT[r.name][lang]!, r.examples[lang]!) })),
      buttons: link?.text.id ? [link.text.id] : [],
    };
  });
  const piket = PIKET.map((p): CatalogEntry => {
    const def = PIKET_TEMPLATES[p.name];
    return {
      key: p.name,
      section: "piket",
      label: p.label,
      to: p.to,
      when: p.when,
      versions: [{ lang: "id", segments: fillSegments(def.body, def.example) }],
      buttons: def.quickReplies,
    };
  });
  return [...rent, ...piket];
}
