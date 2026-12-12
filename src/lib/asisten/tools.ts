import "server-only";
import { betaZodTool } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { type DateStr, monthKey } from "../dates";
import { bulanTahun, tanggalPanjang, temaLine } from "../piket/messages";
import { khotbahMonthText } from "../piket/jobs";
import { nextPiket, nextPiketTeam } from "../piket/next";
import { displayName } from "../piket/people";
import { khotbahMonthStatus } from "../piket/rotation";
import { readPiket } from "../piket/store";
import type { PiketData } from "../piket/types";
import { type CalendarEvent, calendarText, daysInMonth, WARNA_NAMES } from "./calendar";
import { renderCalendarPng } from "./calendar-image";
import { imageBlock, loadImage } from "./media";
import { addNote, deleteNote, readArchive, readCalendar, saveCalendar } from "./store";
import type { AsistenGroup, AsistenNote, HistoryMessage } from "./schema";
import { searchArchive } from "./address";
import { sydneyDate } from "../dates";
import { formatInTimeZone } from "./time";

/**
 * What the assistant can do (spec §17). Every tool reads data or keeps a note;
 * none sends a message anywhere else. The reply itself goes to the group it was
 * asked in.
 */

export interface ToolContext {
  grupId: string;
  /** The group asked in; its full chat history is searched by cari_riwayat. */
  group?: AsistenGroup;
  /** Who asked, for notes. */
  sender: string;
  today: DateStr;
  /** Notes this group can see, so "hapus" can only remove those. */
  notes: AsistenNote[];
  /** Filled as tools run, for the activity log. */
  used: string[];
  /** Pictures to send with the answer (e.g. a calendar). */
  files: OutFile[];
  /** Pictures in the remembered chat; "[gambar N]" is pictures[N - 1]. */
  pictures: HistoryMessage[];
}

export interface OutFile {
  bytes: Uint8Array;
  mime: string;
  filename: string;
  /** What it is, for the group's memory and the log. */
  label: string;
}

const DATE = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .describe("Tanggal YYYY-MM-DD.");

/** Characters of found messages handed back at once (the rest are summarised by count). */
const SEARCH_MAX_CHARS = 24_000;

const MONTH = z
  .string()
  .regex(/^\d{4}-\d{2}$/)
  .describe('Bulan dalam format YYYY-MM, mis. "2027-01".');

export function buildTools(ctx: ToolContext) {
  let piket: Promise<PiketData> | null = null;
  const data = () => (piket ??= readPiket());
  const mark = (name: string) => {
    if (!ctx.used.includes(name)) ctx.used.push(name);
  };

  const jadwalKhotbah = betaZodTool({
    name: "jadwal_khotbah",
    description:
      "Jadwal khotbah Jumat satu bulan dari tab JadwalKhotbah: tiap Jumat dengan khotib, muadzin, jam dan tema, plus Jumat mana yang belum terisi dan apakah sudah diumumkan. Pakai untuk pertanyaan tentang jadwal khotbah, siapa khotib/muadzin, atau tema.",
    inputSchema: z.object({ bulan: MONTH }),
    run: async ({ bulan }) => {
      mark("jadwal_khotbah");
      const d = await data();
      const s = khotbahMonthStatus(d.khotbah, d.records, bulan);
      if (!s.fridays.length) return `Bulan ${bulan} tidak valid.`;
      const lines = s.fridays.map((f) => {
        const k = d.khotbah.find((x) => x.tanggal === f);
        if (!k) return `- ${tanggalPanjang(f, false)}: belum ada di jadwal`;
        const who = (n: string) => (n ? displayName(d.people, n) : "(belum diisi)");
        return `- ${tanggalPanjang(f, false)}${k.jam ? `, ${k.jam}` : ""}: khotib ${who(k.khotib)}, muadzin ${who(k.muadzin)}, tema ${temaLine(k.tema, k.jilid_halaman) || "-"}`;
      });
      const missing = s.fridays.length - s.filled.length;
      return [
        `Jadwal khotbah ${bulanTahun(bulan)}:`,
        ...lines,
        missing ? `${missing} Jumat belum lengkap (khotib dan muadzin).` : "Semua Jumat sudah lengkap.",
        s.announced ? "Pengumuman bulanan bulan ini sudah dibuat oleh bot piket." : "Pengumuman bulanan bulan ini belum dibuat.",
      ].join("\n");
    },
  });

  const pengumumanKhotbah = betaZodTool({
    name: "pengumuman_khotbah_bulanan",
    description:
      "Teks pengumuman bulanan jadwal Khotbah dan Muadzin, persis dalam format resmi yang biasa dikirim ke grup. Pakai ini setiap kali diminta membuat pengumuman bulanan / jadwal khotbah sebulan, lalu kirim teksnya apa adanya (boleh diberi satu baris catatan di bawahnya bila ada Jumat yang belum lengkap).",
    inputSchema: z.object({ bulan: MONTH }),
    run: async ({ bulan }) => {
      mark("pengumuman_khotbah_bulanan");
      const d = await data();
      const s = khotbahMonthStatus(d.khotbah, d.records, bulan);
      if (!s.fridays.length) return `Bulan ${bulan} tidak valid.`;
      const text = khotbahMonthText(d, bulan);
      const missing = s.fridays.filter((f) => !s.filled.includes(f)).map((f) => tanggalPanjang(f, false));
      return [
        "TEKS PENGUMUMAN (kirim apa adanya):",
        text,
        "",
        missing.length ? `CATATAN UNTUK ADMIN: belum lengkap untuk ${missing.join(", ")}.` : "CATATAN UNTUK ADMIN: semua Jumat lengkap.",
      ].join("\n");
    },
  });

  const piketBerikutnya = betaZodTool({
    name: "piket_berikutnya",
    description: "Piket berikutnya (Jumatan atau bersih masjid): tanggal dan siapa yang bertugas, menurut data piket.",
    inputSchema: z.object({}),
    run: async () => {
      mark("piket_berikutnya");
      const d = await data();
      const next = nextPiket(ctx.today);
      const team = nextPiketTeam(d, next);
      return `${next.label} (${tanggalPanjang(next.tanggal)}). Petugas: ${team ?? "belum diketahui"}.`;
    },
  });

  const berhalangan = betaZodTool({
    name: "berhalangan",
    description: "Siapa yang sedang atau akan berhalangan (tab Berhalangan), dengan tanggalnya.",
    inputSchema: z.object({}),
    run: async () => {
      mark("berhalangan");
      const d = await data();
      const list = d.away.filter((a) => a.sampai >= ctx.today).sort((a, b) => a.dari.localeCompare(b.dari));
      if (!list.length) return "Tidak ada yang tercatat berhalangan.";
      return list
        .map((a) => `- ${displayName(d.people, a.nama)}: ${tanggalPanjang(a.dari, false)} s/d ${tanggalPanjang(a.sampai)}${a.catatan ? ` (${a.catatan})` : ""}`)
        .join("\n");
    },
  });

  const simpanCatatan = betaZodTool({
    name: "simpan_catatan",
    description:
      "Simpan catatan jangka panjang untuk grup ini (mis. aturan, kebiasaan, informasi tetap) supaya diingat di percakapan berikutnya. Pakai hanya bila diminta mengingat sesuatu, atau bila informasinya jelas akan dibutuhkan lagi. Satu fakta per catatan, singkat.",
    inputSchema: z.object({ isi: z.string().min(1).max(2000) }),
    run: async ({ isi }) => {
      mark("simpan_catatan");
      const n = await addNote(ctx.grupId, isi, ctx.sender);
      ctx.notes.push(n);
      return `Tersimpan sebagai ${n.id}.`;
    },
  });

  const hapusCatatan = betaZodTool({
    name: "hapus_catatan",
    description: "Hapus satu catatan grup ini, dengan id-nya (lihat daftar catatan di konteks). Pakai bila diminta melupakan sesuatu atau catatannya sudah tidak berlaku.",
    inputSchema: z.object({ id: z.string().min(1) }),
    run: async ({ id }) => {
      mark("hapus_catatan");
      const note = ctx.notes.find((n) => n.id === id && n.grup_id === ctx.grupId);
      if (!note) return `Catatan ${id} tidak ada di grup ini (catatan umum hanya bisa dihapus dari website).`;
      await deleteNote(id);
      ctx.notes = ctx.notes.filter((n) => n.id !== id);
      return `Catatan ${id} dihapus.`;
    },
  });

  const lihatKalender = betaZodTool({
    name: "lihat_kalender",
    description:
      "Isi kalender bulanan grup ini yang sudah tersimpan (judul dan acara per tanggal, dengan warnanya). Pakai sebelum mengubah kalender yang sudah ada, supaya acara lain tidak hilang.",
    inputSchema: z.object({ bulan: MONTH }),
    run: async ({ bulan }) => {
      mark("lihat_kalender");
      const cal = await readCalendar(ctx.grupId, bulan);
      return cal ? calendarText(cal) : `Belum ada kalender ${bulan} untuk grup ini.`;
    },
  });

  const buatKalender = betaZodTool({
    name: "buat_kalender",
    description: [
      "Buat (atau ganti) gambar kalender bulanan grup ini, seperti kalender kegiatan pengurus: tabel Senin-Minggu, tiap tanggal berisi acaranya, kotak tanggal diwarnai menurut warna acara pertama di hari itu.",
      "Kalender disimpan, lalu gambarnya dikirim ke grup bersama jawabanmu.",
      "Isi SELURUH acara bulan itu setiap kali (alat ini mengganti kalender yang lama); untuk mengubah sebagian, panggil lihat_kalender dulu.",
      "Ambil acara dari permintaan, percakapan grup atau catatan. Tulis acara persis seperti yang diberikan (boleh dengan keterangan dalam kurung, mis. \"Sambung Kelompok Sydney 2 (Khotbah)\").",
      "Beberapa acara di hari yang sama ditulis sebagai entri terpisah, berurutan.",
      "Warna: pakai yang disebut pengguna; bila tidak disebut, beri warna yang sama untuk jenis acara yang sama (biru, hijau, merah, ungu, kuning, oranye, abu) dan konsisten dengan kalender sebelumnya.",
    ].join(" "),
    inputSchema: z.object({
      bulan: MONTH,
      judul: z.string().max(80).describe('Judul setelah nama bulan, mis. "Sydney 2 (Pengurus)". Pakai judul kalender sebelumnya bila ada.'),
      acara: z
        .array(
          z.object({
            tanggal: z.number().int().min(1).max(31).describe("Tanggal di bulan itu (1-31)."),
            acara: z.string().min(1).max(120),
            warna: z.enum(WARNA_NAMES as [string, ...string[]]).optional(),
          }),
        )
        .max(150),
    }),
    run: async ({ bulan, judul, acara }) => {
      mark("buat_kalender");
      const n = daysInMonth(bulan);
      const bad = acara.filter((a) => a.tanggal > n).map((a) => a.tanggal);
      if (bad.length) return `Tanggal ${[...new Set(bad)].join(", ")} tidak ada di bulan ${bulan} (hanya 1-${n}). Perbaiki lalu panggil lagi.`;
      const events: CalendarEvent[] = acara.map((a) => ({
        tanggal: `${bulan}-${String(a.tanggal).padStart(2, "0")}` as DateStr,
        acara: a.acara.trim(),
        warna: (a.warna ?? "") as CalendarEvent["warna"],
      }));
      const cal = { grup_id: ctx.grupId, bulan, judul: judul.trim(), acara: events };
      const png = await renderCalendarPng(cal);
      await saveCalendar(cal);
      // One picture per answer: a second call replaces the first.
      ctx.files = ctx.files.filter((f) => !f.filename.startsWith("kalender-"));
      ctx.files.push({ bytes: png, mime: "image/png", filename: `kalender-${bulan}.png`, label: `gambar kalender ${bulanTahun(bulan)} (${events.length} acara)` });
      return `Kalender ${bulanTahun(bulan)} tersimpan (${events.length} acara) dan gambarnya akan dikirim bersama jawabanmu. Jawabanmu cukup satu-dua kalimat pengantar; jangan ulangi isi kalender.`;
    },
  });

  const lihatGambar = betaZodTool({
    name: "lihat_gambar",
    description: "Buka gambar dari percakapan grup, yang ditandai [gambar N] (mis. kalender desa atau poster yang dikirim sebelumnya).",
    inputSchema: z.object({ nomor: z.number().int().min(1) }),
    run: async ({ nomor }) => {
      mark("lihat_gambar");
      const pic = ctx.pictures[nomor - 1];
      if (!pic?.media) return `Tidak ada [gambar ${nomor}] di percakapan (ada ${ctx.pictures.length} gambar).`;
      const img = await loadImage(pic.media);
      if (!img) return `[gambar ${nomor}] tidak bisa dibuka lagi (tautannya mungkin sudah kedaluwarsa, atau bukan gambar). Minta pengirimnya mengirim ulang.`;
      const who = pic.name || pic.from;
      return [imageBlock(img), { type: "text" as const, text: `[gambar ${nomor}] dari ${who}${pic.at ? `, ${formatInTimeZone(pic.at)}` : ""}${pic.text && pic.text !== "[lampiran]" ? `: "${pic.text}"` : ""}` }];
    },
  });

  const cariRiwayat = betaZodTool({
    name: "cari_riwayat",
    description: [
      "Cari di seluruh riwayat chat grup ini, termasuk pesan yang jauh lebih lama dari percakapan terbaru yang sudah kamu lihat.",
      "Pakai HANYA bila penanya meminta melihat, mencari atau mengecek pesan lama (mis. \"cek chat bulan lalu\", \"dulu siapa yang bilang …\"), atau jelas merujuk ke sesuatu yang tidak ada di percakapan terbaru.",
      "Isi kata dan/atau rentang tanggal. Hasilnya pesan yang cocok (paling baru di akhir); gambar di hasil diberi nomor dan bisa dibuka dengan lihat_gambar.",
      "Bila tidak ketemu, coba kata lain yang mirip sebelum menyerah.",
    ].join(" "),
    inputSchema: z.object({
      kata: z.string().max(100).optional().describe("Kata yang dicari; semua kata harus ada. Kosongkan untuk membaca semua pesan di rentang tanggal."),
      pengirim: z.string().max(60).optional().describe("Sebagian nama atau nomor pengirim."),
      dari_tanggal: DATE.optional(),
      sampai_tanggal: DATE.optional(),
      jumlah: z.number().int().min(1).max(150).optional().describe("Paling banyak pesan yang ditampilkan, yang terbaru (bawaan 60)."),
    }),
    run: async ({ kata, pengirim, dari_tanggal, sampai_tanggal, jumlah }) => {
      mark("cari_riwayat");
      if (!ctx.group) return "Riwayat grup tidak tersedia di sini.";
      const all = await readArchive(ctx.group);
      if (!all.length) return "Riwayat lengkap grup ini masih kosong (belum ada pesan tersimpan atau diimpor).";
      const dayOf = (iso: string) => sydneyDate(new Date(iso));
      const { total, found } = searchArchive(all, { kata, pengirim, dari: dari_tanggal, sampai: sampai_tanggal, jumlah: jumlah ?? 60 }, dayOf);
      const span = `Riwayat tersimpan: ${all.length} pesan, ${dayOf(all[0].at)} s.d. ${dayOf(all.at(-1)!.at)}.`;
      if (!found.length) return `${span} Tidak ada pesan yang cocok.`;
      const lines: string[] = [];
      let size = 0;
      // Newest first until the budget is used, then back in order.
      for (let i = found.length - 1; i >= 0; i--) {
        const m = found[i];
        let text = m.text.length > 600 ? `${m.text.slice(0, 600)}…` : m.text;
        if (m.media) {
          ctx.pictures.push(m);
          const tag = `[gambar ${ctx.pictures.length}]`;
          text = !text || text === "[lampiran]" ? tag : `${tag} ${text}`;
        }
        const who = m.from === "bot" ? "Asisten" : m.name || m.from;
        const line = `[${formatInTimeZone(m.at)}] ${who}: ${text}`;
        if (size + line.length > SEARCH_MAX_CHARS && lines.length) break;
        lines.push(line);
        size += line.length;
      }
      lines.reverse();
      const shown = lines.length < total ? ` Ditampilkan ${lines.length} yang terbaru; persempit dengan tanggal atau kata lain untuk yang lebih lama.` : "";
      return `${span} ${total} pesan cocok.${shown}\n\n${lines.join("\n")}`;
    },
  });

  return [
    jadwalKhotbah,
    pengumumanKhotbah,
    piketBerikutnya,
    berhalangan,
    simpanCatatan,
    hapusCatatan,
    cariRiwayat,
    lihatGambar,
    lihatKalender,
    buatKalender,
  ];
}

/** Next month as "YYYY-MM", for the context line ("bulan depan"). */
export function monthAfter(today: DateStr): string {
  const [y, m] = monthKey(today).split("-").map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
}

