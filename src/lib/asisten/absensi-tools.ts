import "server-only";
import { betaZodTool } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { type DateStr, isDateStr, monthKey } from "../dates";
import { type AbsenChange, absensiText, mergeAbsen, STATUS } from "./absensi";
import { openAbsensi, previewAbsen } from "./absensi-sheet";
import { matchContacts } from "./private-logic";
import { idDigits } from "./schema";
import type { PrivateToolContext } from "./tools";

/**
 * Attendance and phone numbers of the jamaah in the private chat (spec §17.11),
 * only for the admin (ADMIN_PHONES). A correction is prepared here and saved
 * after "ya", like the changes to Pengingat.
 */

const TGL = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(isDateStr, "Tanggal tidak ada di kalender.").describe("Tanggal YYYY-MM-DD.");
/** Months in one answer. */
const MAX_MONTHS = 6;
const MAX_PREVIEW = 3300;
const AKU = /^(aku|saya|gue|gw|diriku)$/i;
const UNREADABLE = "Sheet absensi sedang tidak bisa dibuka. Katakan begitu dan jangan menebak isinya; link dan aksesnya bisa diperiksa di halaman Pengaturan asisten.";

export function absensiTools(p: PrivateToolContext, id: string, opts: { today: DateStr; ubah: boolean; mark: (name: string) => void }) {
  const sheet = openAbsensi(id);
  let queue: Promise<unknown> = Promise.resolve();
  const open = <A>(name: string, run: (args: A) => Promise<string>) => async (args: A) => {
    opts.mark(name);
    if (!p.admin) return "Absensi dan nomor jamaah hanya untuk admin.";
    try {
      return await run(args);
    } catch (err) {
      console.error("Absensi tidak terbaca", err);
      return UNREADABLE;
    }
  };
  /** "aku" is whoever has the asker's number. */
  const named = (nama: string) => (AKU.test(nama.trim()) ? (p.contacts.find((c) => c.no === idDigits(p.nomor))?.absen ?? null) : nama);
  const WHO_AM_I = "Nomor penanya tidak ada di tab Members, jadi \"aku\" tidak diketahui namanya. Tanyakan namanya di absensi.";

  const lihat = betaZodTool({
    name: "lihat_absensi",
    description:
      "Absensi pengajian kelompok langsung dari Google Sheet absensi: apakah seseorang hadir, siapa saja yang hadir, izin, alpa atau belum tercatat pada satu sesi, dan jumlahnya. Dengan nama: catatan orang itu per sesi. Tanpa nama dan satu tanggal: daftar semua orang. Tanpa tanggal: bulan ini (atau bulan terakhir yang ada sesinya).",
    inputSchema: z.object({
      dari: TGL.optional(),
      sampai: TGL.optional().describe(`Tanggal terakhir YYYY-MM-DD, paling banyak ${MAX_MONTHS} bulan. Kosong = hanya tanggal pertama.`),
      nama: z.string().min(1).max(60).optional().describe('Satu orang. Penanya sendiri: "aku".'),
    }),
    run: open("lihat_absensi", async ({ dari, sampai, nama }: { dari?: DateStr; sampai?: DateStr; nama?: string }) => {
      const who = nama === undefined ? undefined : named(nama);
      if (who === null) return WHO_AM_I;
      const known = await sheet.months();
      let first = dari ?? "";
      let last = sampai || dari || "";
      if (!first) {
        for (const m of known.filter((m) => m <= monthKey(opts.today)).slice(-2).reverse()) {
          if (!(await sheet.tabs([m]))[0]?.sessions.length) continue;
          first = `${m}-01`;
          last = `${m}-31`;
          break;
        }
        if (!first) return "Belum ada sesi yang tercatat bulan ini atau bulan lalu.";
      }
      if (last < first) return "Tanggal sampai lebih awal dari tanggal dari.";
      const months = known.filter((m) => m >= monthKey(first) && m <= monthKey(last));
      if (months.length > MAX_MONTHS) return `Paling banyak ${MAX_MONTHS} bulan sekaligus; persempit tanggalnya.`;
      if (!months.length) return `Belum ada tab absensi untuk tanggal itu. Tab yang ada: ${known[0]} s/d ${known.at(-1)}.`;
      return absensiText(await sheet.tabs(months), { dari: first, sampai: last, nama: who });
    }),
  });

  const ubah = betaZodTool({
    name: "ubah_absensi",
    description: [
      "Betulkan atau isi absensi pada satu sesi, untuk satu atau banyak orang sekaligus (mis. yang mengabari tidak lewat grup sehingga tidak tercatat bot absensi).",
      `Status: ${STATUS.join("; ")}; atau "kosong" untuk menghapus isinya. OT = tepat waktu, LT = terlambat, Alpa = tidak hadir tanpa kabar.`,
      'Belum tersimpan sampai penanya membalas "ya". Memanggil lagi menambah ke yang sudah disiapkan; orang yang sama pada sesi yang sama diganti.',
    ].join(" "),
    inputSchema: z.object({
      tanggal: TGL,
      daftar: z.array(z.object({ nama: z.string().min(1).max(60).describe('Nama seperti di absensi. Penanya sendiri: "aku".'), status: z.string().min(1).max(40) })).min(1).max(80),
      dari_awal: z.boolean().optional().describe("true = buang dulu absensi yang sudah kamu siapkan di jawaban ini."),
    }),
    run: open("ubah_absensi", async ({ tanggal, daftar, dari_awal }: { tanggal: DateStr; daftar: { nama: string; status: string }[]; dari_awal?: boolean }) => {
      const add: AbsenChange[] = [];
      for (const d of daftar) {
        const nama = named(d.nama);
        if (nama === null) return WHO_AM_I;
        add.push({ tanggal, nama, status: d.status });
      }
      // Tools called at the same moment: each adds to what the others prepared, so prepare one after the other.
      const turn = queue.then(async () => {
        const isi = mergeAbsen(dari_awal ? [] : (p.absensi?.isi ?? []), add);
        const plan = await previewAbsen(sheet, isi);
        if (!plan.ok) return `Absensi ini belum disiapkan: ${plan.message}`;
        if (plan.baris.join("\n").length > MAX_PREVIEW) return "Terlalu banyak untuk satu kali konfirmasi. Kerjakan sebagian dulu, minta penanya membalas ya, lalu lanjutkan sisanya.";
        p.absensi = { isi, baris: plan.baris };
        return `Disiapkan, BELUM disimpan. Sistem menampilkan daftar ini di bawah jawabanmu dan menanyakan "ya/tidak", jadi jangan mengulanginya; cukup satu kalimat, dan sebutkan bila ada yang kamu tebak.\n${plan.baris.join("\n")}`;
      });
      queue = turn.catch(() => {});
      return turn;
    }),
  });
  const nomor = betaZodTool({
    name: "cari_nomor",
    description: "Cari nomor WhatsApp seseorang di semua kontak yang dikenal bot: jamaah (tab Members di sheet absensi), penyewa, pengurus, pengguna asisten.",
    inputSchema: z.object({ nama: z.string().min(1).max(60) }),
    run: open("cari_nomor", async ({ nama }: { nama: string }) => {
      const found = matchContacts(nama, p.contacts);
      const gap = p.jamaahTerbaca ? "" : " Daftar jamaah di sheet absensi sedang tidak bisa dibuka, jadi ini belum lengkap.";
      if (!found.length) return `"${nama}" tidak ada di kontak, atau nomornya belum diisi.${gap}`;
      return found.slice(0, 15).map((c) => `- ${c.nama}${c.lain?.length ? ` (juga ditulis ${c.lain.join(", ")})` : ""}: ${/@/.test(c.no) ? "nomornya disembunyikan WhatsApp" : `+${c.no}`} (${c.peran})`).join("\n") + gap;
    }),
  });

  return opts.ubah ? [lihat, ubah, nomor] : [lihat, nomor];
}
