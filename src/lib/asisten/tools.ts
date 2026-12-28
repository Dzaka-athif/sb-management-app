import "server-only";
import { betaZodTool } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { addDays, type DateStr, monthKey } from "../dates";
import { bulanTahun, tanggalPanjang, temaLine } from "../piket/messages";
import { khotbahMonthText } from "../piket/plan";
import { nextActivePiket, nextPiketTeam } from "../piket/next";
import { upcoming } from "../piket/pengingat";
import { displayName } from "../piket/people";
import { khotbahMonthStatus } from "../piket/rotation";
import type { AgreedChanges } from "../piket/apply";
import { readPiket } from "../piket/store";
import type { PiketData } from "../piket/types";
import { type CalendarEvent, calendarText, daysInMonth, WARNA_NAMES } from "./calendar";
import { renderCalendarPng } from "./calendar-image";
import { loadMedia, mediaBlock, pagesNote, PDF_HALAMAN, PDF_TYPE } from "./media";
import { addNote, deleteNote, readArchive, readCalendar, saveCalendar } from "./store";
import type { AsistenGroup, AsistenNote, GroupInfo, HistoryMessage } from "./schema";
import { infoFor, infoText, isStandIn, namesOf } from "./group-info";
import { searchArchive, withMediaTag } from "./address";
import { type Contact, type Draft, type DraftItem, listJoin, matchByNames, matchContacts } from "./private-logic";
import { MAX_HARI, parsePengajar, pengajarText, spreadsheetId } from "./pengajar";
import { readPengajarSheet } from "./pengajar-sheet";
import { pengingatTools } from "./pengingat-tools";
import type { AgreedAbsen } from "./absensi";
import { absensiTools } from "./absensi-tools";
import type { AgreedSheet } from "./sheet-edit";
import type { AsistenSheet } from "./sheet-list";
import { sheetTools } from "./sheet-tools";
import { sydneyDate } from "../dates";
import { formatInTimeZone } from "./time";
import { MAX_HARI_SHOLAT, waktuSholatText } from "./waktu-sholat";

/**
 * What the assistant can do (spec §17). In a group every tool reads data or
 * keeps a note, and the reply goes to that group. In a private chat (§17.6)
 * the group tools take the group's name, it can read other groups, and
 * kirim_pesan prepares messages for groups or people, sent only after the
 * user answers "ya". Changes to Pengingat work the same way (./pengingat-tools.ts).
 */

export interface ToolContext {
  /** The group asked in, or the private chat ("pribadi:<digits>"). */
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
  /** Pictures and PDFs in the remembered chat; "[gambar N]" or "[PDF N]" is pictures[N - 1]. */
  pictures: HistoryMessage[];
  /** The listed Google Sheets the asker may see (spec §17.12), the teachers' schedule (§17.9) included. */
  sheets?: AsistenSheet[];
  /** Set in a private chat. */
  private?: PrivateToolContext;
  /** Set in a group that may read the others (spec §17.8): reading only, nothing is sent or saved elsewhere. */
  reads?: GroupReadContext;
}

/** Groups that can be read besides the one asked in. */
export interface GroupReadContext {
  /** Groups this chat may read. */
  groups: AsistenGroup[];
  /** Groups the assistant hasn't joined (spec §17.7): known from AsistenInfoGrup, maybe with an imported chat. Pengurus only. */
  standIns: AsistenGroup[];
  /** What each group is for: every row for pengurus, else only the rows of `groups`. */
  infos: GroupInfo[];
  /** Recent messages per group. */
  history: Map<string, { messages: HistoryMessage[] }>;
  /** Every note, so a group's notes can be shown with it. */
  allNotes: AsistenNote[];
}

export interface PrivateToolContext extends GroupReadContext {
  /** Pengurus read every group and may send; others read their own groups and can't send. */
  pengurus: boolean;
  /** The admin the Pengingat drafts go to (ADMIN_PHONES): the only one who may change Pengingat. */
  admin: boolean;
  /** The number the asker writes from. */
  nomor: string;
  /** People messages can go to; for the admin also the jamaah from the attendance sheet. */
  contacts: Contact[];
  /** The attendance sheet (spec §17.11); "" when it isn't listed. Only the admin gets its tools. */
  absensiId?: string;
  /** Whether it may be corrected, or only read. */
  absensiUbah?: boolean;
  /** Whether the jamaah in it could be read. */
  jamaahTerbaca?: boolean;
  /** Set by kirim_pesan: sent once the user answers "ya". */
  draft: Draft | null;
  /** Changes to Pengingat prepared in this answer: saved once the user answers "ya". */
  perubahan: AgreedChanges | null;
  /** Attendance corrections prepared in this answer: the same. */
  absensi: AgreedAbsen | null;
  /** Changes to other listed sheets prepared in this answer: the same. */
  sheet: AgreedSheet | null;
  /** Changes to Pengingat of the previous answer, still waiting. */
  pendingChanges: AgreedChanges | null;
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
const SEARCH_MAX_CHARS = 45_000;

const MONTH = z
  .string()
  .regex(/^\d{4}-\d{2}$/)
  .describe('Bulan dalam format YYYY-MM, mis. "2027-01".');

const GRUP = z.string().min(1).max(100).describe("Nama grup (lihat daftar_grup).");

export function buildTools(ctx: ToolContext) {
  let piket: Promise<PiketData> | null = null;
  const data = () => (piket ??= readPiket());
  // A group's whole chat can be 10,000 rows (2 to 3 s): read it once per answer, however many searches there are.
  const archives = new Map<string, ReturnType<typeof readArchive>>();
  const archive = (g: AsistenGroup) => {
    const read = archives.get(g.id) ?? readArchive(g);
    archives.set(g.id, read);
    read.catch(() => archives.delete(g.id));
    return read;
  };
  const mark = (name: string) => {
    if (!ctx.used.includes(name)) ctx.used.push(name);
  };
  const priv = ctx.private;
  const reads: GroupReadContext | undefined = priv ?? ctx.reads;

  /** In a private chat the group tools take the group's name as `grup`. */
  const shape = <T extends z.ZodRawShape>(s: T) => (priv ? z.object({ ...s, grup: GRUP.optional() }) : z.object(s));
  /** For tools that only read: also in a group that may read the others. */
  const readShape = <T extends z.ZodRawShape>(s: T) => (reads ? z.object({ ...s, grup: GRUP.optional() }) : z.object(s));
  const grupOf = (args: object) => (args as { grup?: string }).grup?.trim() || "";
  const inPrivate = (text: string, extra: string) => (priv ? `${text} ${extra}` : text);
  const groupName = (g: AsistenGroup) => g.nama || g.id;

  function findGroup(name: string, list: AsistenGroup[]): AsistenGroup | string {
    const byId = list.find((g) => g.id === name);
    if (byId) return byId;
    const found = matchByNames(name, list, (g) => namesOf(g, reads?.infos ?? []));
    if (found.length === 1) return found[0];
    const names = list.map(groupName).join("; ") || "(tidak ada)";
    if (!found.length) return `Grup "${name}" tidak ditemukan. Grup yang tersedia: ${names}.`;
    return `"${name}" cocok dengan beberapa grup: ${found.map(groupName).join("; ")}. Tanyakan yang mana.`;
  }

  /**
   * The group a tool works on: the group asked in, or in a private chat the
   * `grup` named (or, when `ownChat`, the private chat itself if none is named).
   */
  function scope(args: object, { ownChat = false, standIns = false, writes = false } = {}): { grupId: string; group?: AsistenGroup; label: string } | string {
    const name = grupOf(args);
    // From a group, notes and calendars are only ever saved for that group, whatever the call says.
    if (!reads || (!priv && (writes || !name))) return { grupId: ctx.grupId, group: ctx.group, label: "grup ini" };
    if (!name) return ownChat ? { grupId: ctx.grupId, label: "chat pribadi ini" } : `Sebutkan grupnya (parameter grup). Grup yang tersedia: ${reads.groups.map(groupName).join("; ") || "(tidak ada)"}.`;
    const g = findGroup(name, [...reads.groups, ...reads.standIns]);
    if (typeof g !== "string" && isStandIn(g.id) && !standIns) {
      if (!priv) return `Asisten belum ada di grup ${g.nama}, jadi belum ada kalender yang tersimpan untuk grup itu.`;
      return `Asisten belum ada di grup ${g.nama}, jadi catatan dan kalender untuk grup itu belum bisa disimpan. Keterangan grup itu diisi pengurus di tab AsistenInfoGrup; catatan lain bisa disimpan untuk chat pribadi ini (tanpa parameter grup).`;
    }
    return typeof g === "string" ? g : { grupId: g.id, group: g, label: `grup ${groupName(g)}` };
  }

  /** "[Sab 12 Des 14:03] Athif: …", numbering pictures into ctx.pictures for lihat_gambar. */
  const lineOf = (m: HistoryMessage, max = 600) => {
    let text = m.text.length > max ? `${m.text.slice(0, max)}…` : m.text;
    if (m.media) text = withMediaTag(m, ctx.pictures.push(m), text);
    const who = m.from === "bot" ? "Asisten" : m.name || m.from;
    return `[${m.at ? formatInTimeZone(m.at) : ""}] ${who}: ${text}`;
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
    description: "Piket dan pengingat berikutnya: Jumatan atau bersih masjid, dan pengingat lain dalam dua minggu ke depan, dengan tanggal dan siapa yang bertugas.",
    inputSchema: z.object({}),
    run: async () => {
      mark("piket_berikutnya");
      const d = await data();
      const next = nextActivePiket(d, ctx.today);
      const first = next ? `${next.label} (${tanggalPanjang(next.tanggal)}). Petugas: ${nextPiketTeam(d, next) ?? "belum diketahui"}.` : "Piket Jumatan dan bersih masjid sedang tidak berjalan.";
      // In a group, only what is announced to a group anyway.
      const others = d.pengingat
        .filter((p) => p.aktif === "ya" && (priv?.pengurus || p.langkah.includes("grup")))
        .flatMap((p) => upcoming(d, p, ctx.today, 1).filter((r) => r.tanggal <= addDays(ctx.today, 14)).map((r) => `${p.nama}, ${tanggalPanjang(r.tanggal)}. Petugas: ${r.anggota.map((n) => displayName(d.people, n)).join(", ") || "-"}.`));
      return [first, ...others].join("\n");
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

  const pengajarIds = (ctx.sheets ?? []).filter((s) => s.jenis === "jadwal_pengajar").map((s) => spreadsheetId(s.link)).filter(Boolean);
  let pengajar: Promise<ReturnType<typeof parsePengajar>> | null = null;
  const readPengajar = () => (pengajar ??= Promise.all(pengajarIds.map(readPengajarSheet)).then((s) => parsePengajar(s.flatMap((x) => x.tabs))));

  const jadwalPengajar = betaZodTool({
    name: "jadwal_pengajar",
    description: [
      "Jadwal pengajar kelas (Generus GP dan A-D, Cabe Rawit A-D, Balita, English Class, Saringan, dan materi kelompok) per tanggal, langsung dari Google Sheet jadwal pengajar yang diisi pengurus. Pakai untuk pertanyaan siapa yang mengajar, dan setiap kali membuat pengumuman pengajian atau sambung yang punya bagian kelas (\"Kelas belakang\").",
      "Untuk pengumuman: ikuti susunan pengumuman pengajian terakhir di grup. Bila tidak ada di percakapan terbaru, cari contohnya dengan cari_riwayat (kata \"kelas belakang\"). Kelas Generus, Cabe Rawit dan Balita yang belum diisi ditulis TBA; baris kelompok, Nasehat, Saringan dan English Class hanya disebut bila ada isinya.",
      "Tulis nama seperti di jadwal. Singkatan \"M\" bisa berarti Mas atau Mbak, dan \"T\" Tante: jangan ditebak, biarkan seperti di jadwal kecuali percakapan atau catatan menyebut sapaannya. Isi yang bukan nama orang (mis. \"teks\") juga dibiarkan; tanyakan bila perlu.",
      "Jadwal bisa berubah lewat chat: bila di percakapan ada penggantian pengajar yang lebih baru, pakai itu dan sebutkan bedanya dengan jadwal. Alat ini hanya membaca; perubahan jadwal dilakukan pengurus di sheetnya.",
    ].join(" "),
    inputSchema: z.object({
      dari: z.string().describe(`Tanggal pertama, YYYY-MM-DD.`),
      sampai: z.string().optional().describe(`Tanggal terakhir, YYYY-MM-DD, paling banyak ${MAX_HARI} hari. Kosong = hanya tanggal pertama.`),
      nama: z.string().max(60).optional().describe("Hanya kelas yang diajar orang ini, mis. \"Yunus\"."),
    }),
    run: async ({ dari, sampai, nama }) => {
      mark("jadwal_pengajar");
      try {
        return pengajarText(await readPengajar(), dari, sampai || dari, nama);
      } catch (err) {
        pengajar = null;
        console.error("Jadwal pengajar tidak terbaca", err);
        return "Sheet jadwal pengajar sedang tidak bisa dibuka. Katakan begitu dan jangan mengarang nama; pengurus bisa memeriksa linknya di halaman Pengaturan asisten.";
      }
    },
  });

  const simpanCatatan = betaZodTool({
    name: "simpan_catatan",
    description: inPrivate(
      "Simpan catatan jangka panjang untuk grup ini (mis. aturan, kebiasaan, informasi tetap) supaya diingat di percakapan berikutnya. Pakai hanya bila diminta mengingat sesuatu, atau bila informasinya jelas akan dibutuhkan lagi. Satu fakta per catatan, singkat.",
      "Di chat pribadi: isi grup untuk catatan sebuah grup; tanpa grup, catatan untuk chat pribadi ini.",
    ),
    inputSchema: shape({ isi: z.string().min(1).max(2000) }),
    run: async (args) => {
      mark("simpan_catatan");
      const sc = scope(args, { ownChat: true, writes: true });
      if (typeof sc === "string") return sc;
      const n = await addNote(sc.grupId, args.isi, ctx.sender);
      ctx.notes.push(n);
      priv?.allNotes.push(n);
      return `Tersimpan sebagai ${n.id} (${sc.label}).`;
    },
  });

  const hapusCatatan = betaZodTool({
    name: "hapus_catatan",
    description: "Hapus satu catatan grup ini, dengan id-nya (lihat daftar catatan di konteks). Pakai bila diminta melupakan sesuatu atau catatannya sudah tidak berlaku.",
    inputSchema: z.object({ id: z.string().min(1) }),
    run: async ({ id }) => {
      mark("hapus_catatan");
      // In a private chat: its own notes, or a note of a group it may read (shown by baca_grup).
      const mine = (n: AsistenNote) => n.grup_id === ctx.grupId || (!!priv && priv.groups.some((g) => g.id === n.grup_id));
      const note = [...ctx.notes, ...(priv?.allNotes ?? [])].find((n) => n.id === id && mine(n));
      if (!note) return `Catatan ${id} tidak ada di ${priv ? "chat ini atau grup yang bisa dibaca" : "grup ini"} (catatan umum hanya bisa dihapus dari website).`;
      await deleteNote(id);
      ctx.notes = ctx.notes.filter((n) => n.id !== id);
      return `Catatan ${id} dihapus.`;
    },
  });

  const lihatKalender = betaZodTool({
    name: "lihat_kalender",
    description: inPrivate(
      "Isi kalender bulanan grup ini yang sudah tersimpan (judul dan acara per tanggal, dengan warnanya). Pakai sebelum mengubah kalender yang sudah ada, supaya acara lain tidak hilang.",
      "Di chat pribadi: isi grup dengan nama grup pemilik kalender.",
    ),
    inputSchema: readShape({ bulan: MONTH }),
    run: async (args) => {
      mark("lihat_kalender");
      const sc = scope(args);
      if (typeof sc === "string") return sc;
      const cal = await readCalendar(sc.grupId, args.bulan);
      return cal ? calendarText(cal) : `Belum ada kalender ${args.bulan} untuk ${sc.label}.`;
    },
  });

  const buatKalender = betaZodTool({
    name: "buat_kalender",
    description: [
      "Buat (atau ganti) gambar kalender bulanan grup ini, seperti kalender kegiatan pengurus: tabel Senin-Minggu, tiap tanggal berisi acaranya, kotak tanggal diwarnai menurut warna acara pertama di hari itu.",
      priv
        ? "Di chat pribadi: isi grup dengan nama grup pemilik kalender. Kalender disimpan untuk grup itu dan gambarnya dikirim ke chat pribadi ini; ke grup hanya lewat kirim_pesan."
        : "Kalender disimpan, lalu gambarnya dikirim ke grup bersama jawabanmu.",
      "Isi SELURUH acara bulan itu setiap kali (alat ini mengganti kalender yang lama); untuk mengubah sebagian, panggil lihat_kalender dulu.",
      "Ambil acara dari permintaan, percakapan grup atau catatan. Tulis acara persis seperti yang diberikan (boleh dengan keterangan dalam kurung, mis. \"Sambung Kelompok Sydney 2 (Khotbah)\").",
      "Beberapa acara di hari yang sama ditulis sebagai entri terpisah, berurutan.",
      "Warna: pakai yang disebut pengguna; bila tidak disebut, beri warna yang sama untuk jenis acara yang sama (biru, hijau, merah, ungu, kuning, oranye, abu) dan konsisten dengan kalender sebelumnya.",
    ].join(" "),
    inputSchema: shape({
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
    run: async (args) => {
      mark("buat_kalender");
      const { bulan, judul, acara } = args;
      const sc = scope(args, { writes: true });
      if (typeof sc === "string") return sc;
      const n = daysInMonth(bulan);
      const bad = acara.filter((a) => a.tanggal > n).map((a) => a.tanggal);
      if (bad.length) return `Tanggal ${[...new Set(bad)].join(", ")} tidak ada di bulan ${bulan} (hanya 1-${n}). Perbaiki lalu panggil lagi.`;
      const events: CalendarEvent[] = acara.map((a) => ({
        tanggal: `${bulan}-${String(a.tanggal).padStart(2, "0")}` as DateStr,
        acara: a.acara.trim(),
        warna: (a.warna ?? "") as CalendarEvent["warna"],
      }));
      const cal = { grup_id: sc.grupId, bulan, judul: judul.trim(), acara: events };
      const png = await renderCalendarPng(cal);
      await saveCalendar(cal);
      // One picture per answer: a second call replaces the first.
      ctx.files = ctx.files.filter((f) => !f.filename.startsWith("kalender-"));
      ctx.files.push({ bytes: png, mime: "image/png", filename: `kalender-${bulan}.png`, label: `gambar kalender ${bulanTahun(bulan)} (${events.length} acara)` });
      const sent = priv
        ? `untuk ${sc.label}; gambarnya dikirim ke chat pribadi ini bersama jawabanmu (belum ke grup)`
        : "dan gambarnya akan dikirim bersama jawabanmu";
      return `Kalender ${bulanTahun(bulan)} tersimpan (${events.length} acara) ${sent}. Jawabanmu cukup satu-dua kalimat pengantar; jangan ulangi isi kalender.`;
    },
  });

  let opened = 0;
  const lihatGambar = betaZodTool({
    name: "lihat_gambar",
    description: `Buka gambar atau PDF dari percakapan, yang ditandai [gambar N] atau [PDF N] (mis. kalender desa, poster, atau surat yang dikirim sebelumnya). PDF dibaca paling banyak ${PDF_HALAMAN} halaman sekali buka.`,
    inputSchema: z.object({ nomor: z.number().int().min(1), dari_halaman: z.number().int().min(1).optional().describe("Hanya untuk PDF panjang: mulai dari halaman ini.") }),
    run: async ({ nomor, dari_halaman }) => {
      mark("lihat_gambar");
      const pic = ctx.pictures[nomor - 1];
      if (!pic?.media) return `Tidak ada gambar atau PDF nomor ${nomor} di percakapan (ada ${ctx.pictures.length}).`;
      const m = await loadMedia(pic.media, dari_halaman);
      if (typeof m === "string") return `Nomor ${nomor} tidak bisa dibuka: ${m}`;
      const who = pic.name || pic.from;
      // The attached file and the system prompt may hold a cache mark already; four is the most.
      return [mediaBlock(m, m.mime === PDF_TYPE && opened++ < 2), { type: "text" as const, text: `Nomor ${nomor} dari ${who}${pic.at ? `, ${formatInTimeZone(pic.at)}` : ""}${pic.text && pic.text !== "[lampiran]" ? `: "${pic.text}"` : ""}. ${pagesNote(m, nomor)}`.trim() }];
    },
  });

  const cariRiwayat = betaZodTool({
    name: "cari_riwayat",
    description: [
      "Cari di seluruh riwayat chat grup ini, termasuk pesan yang jauh lebih lama dari percakapan terbaru yang sudah kamu lihat.",
      ...(priv ? ["Di chat pribadi: isi grup dengan nama grupnya; untuk sekadar membaca pesan terbaru sebuah grup, pakai baca_grup."] : reads ? ["Isi grup hanya untuk mencari di grup lain (nama grupnya); tanpa grup = grup ini."] : []),
      "Pakai HANYA bila penanya meminta melihat, mencari atau mengecek pesan lama (mis. \"cek chat bulan lalu\", \"dulu siapa yang bilang …\"), atau jelas merujuk ke sesuatu yang tidak ada di percakapan terbaru.",
      "Isi kata dan/atau rentang tanggal. Hasilnya pesan yang cocok (paling baru di akhir); gambar di hasil diberi nomor dan bisa dibuka dengan lihat_gambar.",
      "Bila tidak ketemu, coba kata lain yang mirip sebelum menyerah.",
      "Untuk rentang panjang (berbulan-bulan), cari dengan kata yang khas dan jumlah 150, dan lakukan beberapa pencarian sekaligus.",
    ].join(" "),
    inputSchema: readShape({
      kata: z.string().max(100).optional().describe("Kata yang dicari; semua kata harus ada. Kosongkan untuk membaca semua pesan di rentang tanggal."),
      pengirim: z.string().max(60).optional().describe("Sebagian nama atau nomor pengirim."),
      dari_tanggal: DATE.optional(),
      sampai_tanggal: DATE.optional(),
      jumlah: z.number().int().min(1).max(150).optional().describe("Paling banyak pesan yang ditampilkan, yang terbaru (bawaan 60)."),
    }),
    run: async (args) => {
      mark("cari_riwayat");
      const { kata, pengirim, dari_tanggal, sampai_tanggal, jumlah } = args;
      const sc = scope(args, { standIns: true });
      if (typeof sc === "string") return sc;
      if (!sc.group) return "Riwayat grup tidak tersedia di sini.";
      const all = await archive(sc.group);
      if (!all.length) return `Riwayat lengkap ${sc.label} masih kosong (belum ada pesan tersimpan atau diimpor).`;
      const dayOf = (iso: string) => sydneyDate(new Date(iso));
      const { total, found } = searchArchive(all, { kata, pengirim, dari: dari_tanggal, sampai: sampai_tanggal, jumlah: jumlah ?? 60 }, dayOf);
      const span = `Riwayat tersimpan: ${all.length} pesan, ${dayOf(all[0].at)} s.d. ${dayOf(all.at(-1)!.at)}.`;
      if (!found.length) return `${span} Tidak ada pesan yang cocok.`;
      const lines: string[] = [];
      let size = 0;
      // Newest first until the budget is used, then back in order.
      for (let i = found.length - 1; i >= 0; i--) {
        const line = lineOf(found[i]);
        if (size + line.length > SEARCH_MAX_CHARS && lines.length) break;
        lines.push(line);
        size += line.length;
      }
      lines.reverse();
      const shown = lines.length < total ? ` Ditampilkan ${lines.length} yang terbaru; persempit dengan tanggal atau kata lain untuk yang lebih lama.` : "";
      return `${span} ${total} pesan cocok.${shown}\n\n${lines.join("\n")}`;
    },
  });

  const waktuSholat = betaZodTool({
    name: "waktu_sholat",
    description: "Waktu sholat di Sydney (Subuh, terbit matahari, Dzuhur, Ashar, Maghrib, Isya) untuk tanggal berapa pun, dan jam sekarang di Sydney. Jamnya sama dengan tabel \"prayer times sydney\" di Google (paling jauh selisih 1 menit).",
    inputSchema: z.object({
      dari: DATE.describe("Tanggal pertama, YYYY-MM-DD."),
      sampai: DATE.optional().describe(`Tanggal terakhir, YYYY-MM-DD, paling banyak ${MAX_HARI_SHOLAT} hari. Kosong = hanya tanggal pertama.`),
    }),
    run: async ({ dari, sampai }) => {
      mark("waktu_sholat");
      return waktuSholatText(dari, sampai || dari);
    },
  });

  const common = [waktuSholat, jadwalKhotbah, pengumumanKhotbah, piketBerikutnya, berhalangan, simpanCatatan, hapusCatatan, cariRiwayat, lihatGambar, lihatKalender, buatKalender];
  return [...common, ...(pengajarIds.length ? [jadwalPengajar] : []), ...sheetTools(ctx.sheets ?? [], priv, mark), ...(reads ? readTools(reads) : []), ...(priv ? [sendTool(priv), ...(priv.admin ? pengingatTools(priv, { today: ctx.today, mark, findGroup }) : []), ...(priv.admin && priv.absensiId ? absensiTools(priv, priv.absensiId, { today: ctx.today, ubah: !!priv.absensiUbah, mark }) : [])] : [])];

  // ---------- Other groups: in a private chat (spec §17.6), or a group that may read them all (§17.8) ----------

  function readTools(p: GroupReadContext) {
    const daftarGrup = betaZodTool({
      name: "daftar_grup",
      description: "Daftar grup WhatsApp yang bisa kamu baca dari sini, dengan jumlah pesan terbaru yang diingat dan kapan terakhir ada pesan.",
      inputSchema: z.object({}),
      run: async () => {
        mark("daftar_grup");
        if (!p.groups.length && !p.standIns.length) return "Tidak ada grup yang bisa dibaca dari chat ini.";
        return [...p.groups, ...p.standIns]
          .map((g) => {
            if (isStandIn(g.id)) return `- ${g.nama} (asisten belum ada di grup ini, tidak bisa dikirimi pesan): ${g.tab_chat ? "ada chat yang diimpor" : "hanya keterangannya, belum ada chat"}`;
            const h = p.history.get(g.id)?.messages ?? [];
            const last = h.at(-1)?.at;
            const notes = p.allNotes.filter((n) => n.grup_id === g.id).length;
            return `- ${groupName(g)}${g.aktif ? "" : " (asisten tidak aktif di grup ini)"}: ${h.length} pesan terbaru diingat${last ? `, terakhir ${formatInTimeZone(last)}` : ""}${notes ? `, ${notes} catatan` : ""}`;
          })
          .join("\n");
      },
    });

    const bacaGrup = betaZodTool({
      name: "baca_grup",
      description:
        "Baca percakapan terbaru sebuah grup, dengan petunjuk dan catatan grup itu. Pakai untuk merangkum, mengecek apa yang dibahas, atau mengambil konteks dari beberapa grup sekaligus (panggil sekali per grup). Untuk pesan yang lebih lama, pakai cari_riwayat.",
      inputSchema: z.object({ grup: GRUP, jumlah: z.number().int().min(1).max(100).optional().describe("Jumlah pesan terbaru (bawaan 40).") }),
      run: async ({ grup, jumlah }) => {
        mark("baca_grup");
        const g = findGroup(grup, [...p.groups, ...p.standIns]);
        if (typeof g === "string") return g;
        if (isStandIn(g.id)) {
          const about = p.infos.find((i) => i.nama === g.nama);
          const old = await archive(g);
          const last = old.at(-1);
          return [
            `Grup ${g.nama} (asisten belum ada di grup ini).`,
            about ? infoText(about) : "",
            last
              ? `Chat yang diimpor, sampai ${formatInTimeZone(last.at)}; pesan sesudahnya tidak diketahui (paling lama di atas):\n${old.slice(-(jumlah ?? 40)).map((m) => lineOf(m, 1500)).join("\n")}`
              : "Belum ada chat yang diimpor.",
          ]
            .filter(Boolean)
            .join("\n\n");
        }
        const about = infoFor(g, p.infos);
        const h = (p.history.get(g.id)?.messages ?? []).slice(-(jumlah ?? 40));
        const notes = p.allNotes.filter((n) => n.grup_id === g.id);
        return [
          `Grup ${groupName(g)}${g.aktif ? "" : " (asisten tidak aktif di grup ini; pesannya tidak diingat)"}.`,
          about ? `Tentang grup ini:\n${infoText(about)}` : "",
          g.instruksi ? `Petunjuk pengurus untuk grup ini:\n${g.instruksi}` : "",
          notes.length ? `Catatan grup ini:\n${notes.map((n) => `- [${n.id}] ${n.isi}`).join("\n")}` : "",
          h.length ? `Percakapan terbaru (${h.length} pesan, paling lama di atas):\n${h.map((m) => lineOf(m, 1500)).join("\n")}` : "Belum ada pesan terbaru yang diingat.",
        ]
          .filter(Boolean)
          .join("\n\n");
      },
    });

    return [daftarGrup, bacaGrup];
  }

  // ---------- Only in a private chat (spec §17.6) ----------

  function sendTool(p: PrivateToolContext) {
    return betaZodTool({
      name: "kirim_pesan",
      description: [
        "Siapkan pesan untuk dikirim dari nomor asisten ke satu atau beberapa grup, atau ke seseorang (penyewa, pengurus, pengguna asisten, jamaah) lewat chat pribadi.",
        "Pesan BELUM terkirim: sistem menampilkan teksnya dan tujuannya, lalu baru mengirim setelah penanya membalas \"ya\".",
        "Memanggil lagi mengganti draf sebelumnya; pakai ini juga untuk merevisi draf.",
        "Pakai hanya bila penanya jelas meminta mengirim / meneruskan / mengumumkan ke grup atau orang lain.",
      ].join(" "),
      inputSchema: z.object({
        tujuan: z.array(z.string().min(1).max(100)).min(1).max(10).describe('Nama grup atau nama orang, satu per tujuan. Bila namanya cocok dengan beberapa orang, tulis "Nama (peran)" atau nomornya.'),
        teks: z.string().min(1).max(4000).describe("Teks yang dikirim, persis seperti yang akan dibaca penerima."),
        kalender: z
          .object({ grup: GRUP.describe("Grup pemilik kalender."), bulan: MONTH })
          .optional()
          .describe("Lampirkan gambar kalender yang sudah tersimpan (buat dulu dengan buat_kalender)."),
      }),
      run: async ({ tujuan, teks, kalender }) => {
        mark("kirim_pesan");
        if (!p.pengurus) return "Hanya pengurus yang bisa mengirim pesan lewat asisten. Sampaikan bahwa teksnya bisa disalin dan dikirim sendiri.";
        let attach: DraftItem["kalender"];
        if (kalender) {
          const g = findGroup(kalender.grup, p.groups);
          if (typeof g === "string") return g;
          const cal = await readCalendar(g.id, kalender.bulan);
          if (!cal) return `Belum ada kalender ${kalender.bulan} untuk grup ${groupName(g)}. Buat dulu dengan buat_kalender.`;
          attach = { grup_id: g.id, bulan: kalender.bulan, label: `gambar kalender ${bulanTahun(kalender.bulan)}` };
        }
        const items: DraftItem[] = [];
        const problems: string[] = [];
        for (const t of tujuan) {
          const groups = p.groups.find((g) => g.id === t) ? [p.groups.find((g) => g.id === t)!] : matchByNames(t, p.groups, (g) => namesOf(g, p.infos));
          const notJoined = matchByNames(t, p.standIns, (g) => namesOf(g, p.infos));
          const people = matchContacts(t, p.contacts);
          if (groups.length === 1 && !people.length) {
            items.push({ to: groups[0].id, label: `Grup ${groupName(groups[0])}`, teks, ...(attach ? { kalender: attach } : {}) });
          } else if (people.length === 1 && !groups.length) {
            items.push({ to: people[0].no, label: `${people[0].nama} (${people[0].peran})`, teks, ...(attach ? { kalender: attach } : {}) });
          } else if (!groups.length && !people.length && notJoined.length) {
            problems.push(`Asisten belum ada di grup ${notJoined.map(groupName).join("; ")}, jadi tidak bisa mengirim ke sana; tulis teksnya di jawabanmu supaya penanya bisa menyalin dan mengirimnya sendiri.`);
          } else if (!groups.length && !people.length) {
            problems.push(`"${t}" tidak ditemukan sebagai grup atau kontak.`);
          } else {
            const options = [...groups.map((g) => `grup ${groupName(g)}`), ...people.map((c) => `${c.nama} (${c.peran})${p.admin && !c.no.includes("@") ? ` +${c.no}` : ""}`)];
            problems.push(`"${t}" cocok dengan beberapa tujuan: ${options.slice(0, 8).join("; ")}.`);
          }
        }
        if (problems.length) return `Draf belum dibuat. ${problems.join(" ")} Bila tujuannya tidak jelas, tanyakan. Grup yang bisa dikirimi: ${p.groups.map(groupName).join("; ")}.`;
        const seen = new Set<string>();
        p.draft = { items: items.filter((i) => !seen.has(i.to) && !!seen.add(i.to)), dibuat_pada: new Date().toISOString() };
        return `Draf ke ${listJoin(p.draft.items.map((i) => i.label))} siap. Sistem menampilkan teks lengkapnya di bawah jawabanmu dan menanyakan "ya/tidak", jadi jangan ulangi teksnya; cukup satu kalimat singkat.`;
      },
    });
  }
}

/** Next month as "YYYY-MM", for the context line ("bulan depan"). */
export function monthAfter(today: DateStr): string {
  const [y, m] = monthKey(today).split("-").map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
}

