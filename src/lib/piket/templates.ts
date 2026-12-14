/**
 * WhatsApp templates for the piket module (Utility, Indonesian). Created from
 * Admin › Pengaturan like the other app templates. The bot sends the same
 * text as a normal message when the person's 24-hour window is open.
 * Keep the {{n}} order in sync with the param builders in `./messages.ts`.
 */

export interface PiketTemplateDef {
  name: PiketTemplateName;
  body: string;
  /** Quick-reply button titles, in order (max 20 chars each). */
  quickReplies: string[];
  example: string[];
}

export type PiketTemplateName =
  | "piket_siap_admin"
  | "piket_jumat_tugas"
  | "khotbah_pengingat"
  | "khotbah_jadwal"
  | "piket_bersih_leader"
  | "piket_bersih_anggota"
  | "piket_cek"
  | "kafaroh_pengingat";

const CLOSING = "Alhamdulillahi jazakumullohu khoiro.";

export const PIKET_TEMPLATES: Record<PiketTemplateName, PiketTemplateDef> = {
  piket_siap_admin: {
    name: "piket_siap_admin",
    body: [
      "Assalamualaikum wr wb. Pengumuman {{1}} sudah siap dicek.",
      "",
      "Ketuk tombol di bawah untuk melihat teksnya, menandai yang berhalangan, lalu mengirim pesan pribadi ke para petugas.",
    ].join("\n"),
    quickReplies: ["Lihat pengumuman"],
    example: ["piket Jumat 20 November 2026"],
  },
  piket_jumat_tugas: {
    name: "piket_jumat_tugas",
    body: [
      "Assalamualaikum wr wb, {{1}}.",
      "",
      "Mengingatkan, antum mendapat giliran piket Jumatan pada Jumat, {{2}}, mulai jam {{3}}.",
      "",
      "Tugas piket: {{4}}",
      "",
      "Kerjakan karena Alloh, semoga Alloh paring sehat, lancar dan barokah.",
      "",
      CLOSING,
    ].join("\n"),
    quickReplies: [],
    example: ["Pak Basuki", "20 November 2026", "12.30 PM", "Menjaga Toilet; Mengatur parkir belakang SB; Menata Sandal/Sepatu"],
  },
  khotbah_pengingat: {
    name: "khotbah_pengingat",
    body: [
      "Assalamualaikum wr wb, {{1}}.",
      "",
      "Mengingatkan, antum dijadwalkan sebagai {{2}} pada Jumat, {{3}}, jam {{4}}.",
      "",
      "Tema khotbah: {{5}}",
      "",
      "Catatan: {{6}}",
      "",
      "Amal sholih dikerjakan karena Alloh, semoga Alloh paring aman, selamat, lancar dan barokah. " + CLOSING,
    ].join("\n"),
    quickReplies: [],
    example: [
      "Ustadz Hidayat",
      "khotib",
      "20 November 2026",
      "13:05",
      "Mendidik Anak, Jilid 3, Halaman 243",
      "Jazakumullohu khoiro atas kesediaannya menyampaikan khotbah.",
    ],
  },
  khotbah_jadwal: {
    name: "khotbah_jadwal",
    body: [
      "Assalamualaikum wr wb, {{1}}.",
      "",
      "Berikut jadwal antum bulan {{2}}: {{3}}",
      "",
      "Jadwal lengkapnya ada di grup. Amal sholih dikerjakan karena Alloh, semoga Alloh paring aman, selamat, lancar dan barokah. " + CLOSING,
    ].join("\n"),
    quickReplies: [],
    example: ["Ustadz Hidayat", "Desember 2026", "Khotbah Jumat 4 Desember (Berpegang Teguh QH dan Luzumul Jamaah, Jilid 1, Halaman 17)"],
  },
  piket_bersih_leader: {
    name: "piket_bersih_leader",
    body: [
      "Assalamualaikum wr wb, {{1}}.",
      "",
      "Antum menjadi leader piket bersih-bersih masjid untuk weekend {{2}}. Anggota: {{3}}.",
      "",
      "Mohon bagikan job 1-5 kepada anggota di grup piket bersih masjid, lalu cek job anggota setelah selesai. Piket bisa dikerjakan sampai Kamis, {{4}}.",
      "",
      CLOSING,
    ].join("\n"),
    quickReplies: [],
    example: ["Pak Karim", "21/22 November 2026", "Anwar, Teguh, Yahya, Imam", "26 November"],
  },
  piket_bersih_anggota: {
    name: "piket_bersih_anggota",
    body: [
      "Assalamualaikum wr wb, {{1}}.",
      "",
      "Mengingatkan, antum mendapat giliran piket bersih-bersih masjid untuk weekend {{2}}, dengan leader {{3}}. Pembagian job dari leader ada di grup piket bersih masjid. Piket bisa dikerjakan sampai Kamis, {{4}}.",
      "",
      "Bagi yang tidak melaksanakan, mohon membayar kafaroh {{5}}.",
      "",
      "Amal soleh dikerjakan sakpol kemampuan, semoga Alloh paring sehat, kuat, barokah. " + CLOSING,
    ].join("\n"),
    quickReplies: [],
    example: ["Pak Anwar", "21/22 November 2026", "Pak Karim", "26 November", "$50"],
  },
  piket_cek: {
    name: "piket_cek",
    body: ["Assalamualaikum wr wb, {{1}}.", "", "Apakah antum sudah melaksanakan {{2}}?", "", "Mohon jawab dengan tombol di bawah. Jazakumullohu khoiro."].join("\n"),
    quickReplies: ["Sudah", "Belum"],
    example: ["Pak Basuki", "piket Jumatan hari ini (20 November)"],
  },
  kafaroh_pengingat: {
    name: "kafaroh_pengingat",
    body: [
      "Assalamualaikum wr wb, {{1}}.",
      "",
      "Tercatat antum belum melaksanakan piket bersih masjid pada weekend {{2}}. Mohon membayar kafaroh {{3}} melalui shodaqoh bulanan.",
      "",
      "Apakah kafaroh sudah dibayar? Mohon jawab dengan tombol di bawah. Jazakumullohu khoiro.",
    ].join("\n"),
    quickReplies: ["Sudah", "Belum"],
    example: ["Pak Anwar", "21/22 November 2026", "$50"],
  },
};

/** The template's text with its {{n}} filled in. */
export function fillPiketTemplate(name: PiketTemplateName, params: string[]): string {
  return PIKET_TEMPLATES[name].body.replace(/\{\{(\d+)\}\}/g, (_, n: string) => params[Number(n) - 1] ?? "");
}
