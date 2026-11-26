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
  label: string;
  /** Who gets it. */
  to: string;
  /** When it goes out. */
  when: string;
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

const RENT: { name: TemplateName; label: string; to: string; when: string; examples: Partial<Record<"id" | "en", string[]>> }[] = [
  {
    name: "pengingat_sewa",
    label: "Pengingat sewa",
    to: "Penyewa yang terlambat",
    when: "Pagi hari sesuai jadwal pengingat",
    examples: { id: ["Bu Rina", "16–22 Nov 2026", "$80"], en: ["Mrs Rina", "16–22 Nov 2026", "$80"] },
  },
  {
    name: "kuitansi_pembayaran",
    label: "Kuitansi pembayaran",
    to: "Penyewa",
    when: "Setelah pembayaran tercatat",
    examples: {
      id: ["Bu Rina", "$80 (transfer)", "23 Nov 2026", "lunas s/d 22 Nov 2026"],
      en: ["Mrs Rina", "$80 (transfer)", "23 Nov 2026", "paid up to 22 Nov 2026"],
    },
  },
  {
    name: "pengingat_tunggakan_lama",
    label: "Pengingat tunggakan lama",
    to: "Penyewa yang masih punya tunggakan lama",
    when: "Tanggal 1 tiap bulan, atau tombol di halaman penyewa",
    examples: { id: ["Mas Bima", "$160", "$300"], en: ["Bima", "$160", "$300"] },
  },
  {
    name: "notifikasi_admin",
    label: "Pembayaran baru",
    to: "Pengurus",
    when: "Saat bukti bayar masuk, bila kartu persetujuan tidak bisa dikirim",
    examples: { id: ["Rina (SB7 Kamar Tamu 1)", "$80", "23 Nov 2026", "menunggu persetujuan"] },
  },
  {
    name: "info_pembayaran",
    label: "Info pembayaran diterima",
    to: "Penerima notifikasi bayar",
    when: "Setelah pembayaran disetujui",
    examples: { id: ["Rina (SB7 Kamar Tamu 1)", "$80", "23 Nov 2026", "lunas s/d 22 Nov 2026"] },
  },
  {
    name: "ringkasan_mingguan",
    label: "Ringkasan mingguan",
    to: "Pengurus",
    when: "Senin pagi",
    examples: { id: ["Senin, 23 Nov 2026", "2 orang", "$240", "1 pembayaran"] },
  },
];

const PIKET: { name: PiketTemplateName; label: string; to: string; when: string }[] = [
  { name: "piket_siap_admin", label: "Pengumuman siap dicek", to: "Pengurus", when: "Saat draf pengumuman dibuat" },
  { name: "piket_jumat_tugas", label: "Giliran piket Jumatan", to: "Petugas piket", when: "Setelah pengumuman Jumat disetujui" },
  { name: "khotbah_pengingat", label: "Pengingat khotib dan muadzin", to: "Khotib dan muadzin", when: "Minggu sebelum Jumat" },
  { name: "khotbah_jadwal", label: "Jadwal khotbah bulanan", to: "Khotib dan muadzin", when: "Saat jadwal sebulan lengkap" },
  { name: "piket_bersih_leader", label: "Leader bersih masjid", to: "Leader kelompok", when: "Setelah pengumuman bersih disetujui" },
  { name: "piket_bersih_anggota", label: "Giliran bersih masjid", to: "Anggota kelompok", when: "Setelah pengumuman bersih disetujui" },
  { name: "piket_cek", label: "Cek sudah atau belum", to: "Petugas", when: "Setelah waktu piket" },
  { name: "kafaroh_pengingat", label: "Pengingat kafaroh", to: "Yang belum bersih-bersih", when: "Mingguan sampai lunas" },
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
