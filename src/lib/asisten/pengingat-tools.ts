import "server-only";
import { betaZodTool } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { type DateStr, monthKey } from "../dates";
import { previewChanges } from "../piket/apply";
import { ALUR, BERHALANGAN, type Change, describePengingat, GRUP, KHOTBAH, KUNCI, MINGGU, nextUnplanned, ORANG, PENGATURAN, PENGINGAT, TANGGAL } from "../piket/changes";
import { hariTanggal, tanggalPanjang } from "../piket/messages";
import { displayName, findPerson } from "../piket/people";
import { upcoming } from "../piket/pengingat";
import { recordLabel } from "../piket/plan";
import { bersihGroupFor, bersihMembers, planJumatFor } from "../piket/rotation";
import { parsePiket, SETTING_ROWS } from "../piket/schema";
import { groupNameOf, KIND_NAME, LANGKAH_LABEL, LANGKAH_OF } from "../piket/steps";
import { readPiketRaw } from "../piket/store";
import { ISIAN, TEKS_BAWAAN } from "../piket/teks";
import { BUILTIN_KINDS, type Person, type PiketData } from "../piket/types";
import { env, isAdminPhone } from "../env";
import { type Contact, matchByNames, matchContacts } from "./private-logic";
import type { PrivateToolContext } from "./tools";
import { type AsistenGroup, idDigits } from "./schema";

/**
 * Changing Pengingat (piket, khotbah, reminders) by talking to the assistant
 * (spec §15.1): private chat, only the admin the drafts go to (ADMIN_PHONES). Every tool here only prepares a
 * change; it is saved after the person has read it and answered "ya".
 */

/** The preview goes out as one WhatsApp message (4,096 characters at most). */
const MAX_PREVIEW = 3300;

const NOT_ADMIN = "Pengingat hanya bisa dilihat isinya dan diubah oleh admin yang menerimanya. Sampaikan dengan sopan.";

const BAGIAN = ["ringkasan", "orang", "grup_jumat", "grup_bersih", "khotbah", "berhalangan", "pengaturan", "pengingat_lain"] as const;

export function pengingatTools(p: PrivateToolContext, opts: { today: DateStr; mark: (name: string) => void; findGroup: (name: string, list: AsistenGroup[]) => AsistenGroup | string }) {
  let raw: ReturnType<typeof readPiketRaw> | null = null;
  const read = () => (raw ??= readPiketRaw());

  async function propose(change: Change): Promise<string> {
    if (!p.admin) return NOT_ADMIN;
    const tabs = await read();
    // No waiting from here on: tools called at the same moment then add to the draft one after the other.
    const before = p.perubahan?.isi ?? [];
    const sofar = before.length ? previewChanges(before, tabs) : null;
    const people = parsePiket(sofar?.ok ? sofar.raw : tabs, opts.today).people;
    if (mentionsAsker(change.isi)) {
      const me = asker(people, p.nomor);
      if (!me) return `Perubahan ini belum disiapkan: nomor penanya (+${p.nomor}) belum ada di daftar orang. Pasangkan dulu dengan ubah_orang (no_wa: "${p.nomor}") pada namanya sendiri bila sudah ada di daftar, atau sebagai orang baru; tanyakan namanya hanya bila tidak jelas. Lalu ulangi dengan "aku". Penanya: ${env.contactNames.get(idDigits(p.nomor)) ?? "nama tidak diketahui"}.${likely(people, env.contactNames.get(idDigits(p.nomor)))}`;
      change = { ...change, isi: withAsker(change.isi, me.nama) } as Change;
    }
    const isi = [...before, change];
    const plan = previewChanges(isi, tabs);
    if (!plan.ok) return `Perubahan ini belum disiapkan (yang lain di draf tetap ada): ${plan.message}${knownContacts(change, people, p.contacts)}`;
    if (plan.lines.join("\n").length > MAX_PREVIEW) return "Terlalu banyak untuk satu kali konfirmasi. Kerjakan sebagian dulu, minta penanya membalas ya, lalu lanjutkan sisanya. Sampaikan bagian mana yang dikerjakan sekarang.";
    p.perubahan = { isi, baris: plan.lines };
    return `Disiapkan, BELUM disimpan. Sistem menampilkan daftar ini di bawah jawabanmu dan menanyakan "ya/tidak", jadi jangan mengulanginya; cukup satu-dua kalimat, dan sebutkan bila ada yang kamu ragukan atau tebak.\n${plan.lines.join("\n")}${knownContacts(change, parsePiket(plan.raw, opts.today).people, p.contacts)}`;
  }

  /** "Nama grup <id>" for a group the bot is in, or why not. */
  function target(name: string | undefined): { ke_grup?: string } | string {
    if (name === undefined) return {};
    if (!name.trim()) return { ke_grup: "" };
    const g = opts.findGroup(name.trim(), p.groups);
    if (typeof g === "string") return `${g} Pengumuman otomatis hanya bisa ke grup yang ada nomor asistennya; tanpa itu admin yang meneruskan.`;
    if (!g.id.endsWith("@g.us")) return `Grup ${g.nama || g.id} tidak bisa dikirimi.`;
    return { ke_grup: `${(g.nama || "Grup").replace(/[<>]/g, "")} <${g.id}>` };
  }

  const lihat = betaZodTool({
    name: "lihat_pengingat",
    description: [
      "Lihat isi Pengingat saat ini (piket Jumatan, piket bersih masjid, jadwal khotbah, dan pengingat lain): langkah alurnya, orang dan nomornya, grup, jadwal, pengaturan dan teksnya.",
      "Panggil sebelum mengubah sesuatu, supaya perubahanmu berangkat dari isi yang sekarang. Mulai dari ringkasan; bagian lain sesuai kebutuhan.",
    ].join(" "),
    inputSchema: z.object({ bagian: z.enum(BAGIAN), cari: z.string().max(60).optional().describe("Untuk orang: hanya nama yang memuat kata ini.") }),
    run: async ({ bagian, cari }) => {
      opts.mark("lihat_pengingat");
      if (!p.admin) return NOT_ADMIN;
      return overview(parsePiket(await read(), opts.today), bagian, opts.today, cari);
    },
  });

  const make = <S extends z.ZodType>(name: string, description: string, inputSchema: S, change: (args: z.infer<S>) => Change | string) =>
    betaZodTool({
      name,
      description: `${description} Belum tersimpan sampai penanya membalas "ya".`,
      inputSchema,
      run: async (args) => {
        opts.mark(name);
        const c = change(args as z.infer<S>);
        return typeof c === "string" ? c : propose(c);
      },
    });

  const menunggu = betaZodTool({
    name: "perubahan_menunggu",
    description:
      'Perubahan pengingat dari jawaban sebelumnya yang belum dijawab "ya" batal bila penanya menulis hal lain. "pakai_lagi": siapkan lagi semuanya, lalu tambah dengan alat lain bila perlu (mis. penanya menulis "sekalian juga …"). "kosongkan": buang yang sudah kamu siapkan di jawaban ini, untuk mengulang dari awal bila ada yang salah.',
    inputSchema: z.object({ cara: z.enum(["pakai_lagi", "kosongkan"]) }),
    run: async ({ cara }) => {
      opts.mark("perubahan_menunggu");
      if (cara === "kosongkan") {
        p.perubahan = null;
        return "Dikosongkan. Belum ada perubahan yang disiapkan.";
      }
      const old = p.pendingChanges;
      if (!old) return "Tidak ada perubahan yang menunggu.";
      const tabs = await read();
      const isi = [...old.isi, ...(p.perubahan?.isi ?? [])];
      const plan = previewChanges(isi, tabs);
      if (!plan.ok) return `Tidak bisa dipakai lagi: ${plan.message}`;
      p.perubahan = { isi, baris: plan.lines };
      return `Disiapkan lagi, BELUM disimpan:\n${plan.lines.join("\n")}`;
    },
  });

  return [
    lihat,
    make("ubah_orang", "Tambah, ubah atau hapus orang di daftar pengingat: nomor WhatsApp, panggilan, nama. Beberapa orang sekaligus dalam satu panggilan.", ORANG, (isi) => ({ ubah: "orang", isi })),
    make("ubah_grup_piket", "Ubah susunan grup giliran piket Jumatan atau bersih masjid. Tulis susunan lengkap grup yang berubah.", GRUP, (isi) => ({ ubah: "grup", isi })),
    make(
      "ubah_jadwal_khotbah",
      "Isi atau ubah jadwal khotbah Jumat (khotib, muadzin, tema, jilid/halaman), satu atau banyak Jumat sekaligus, mis. dari foto jadwal. Isi hanya bagian yang disebut; bagian lain tetap.",
      KHOTBAH,
      (isi) => ({ ubah: "khotbah", isi }),
    ),
    make("ubah_berhalangan", "Catat siapa yang berhalangan (pergi, sakit) pada tanggal tertentu, atau hapus catatannya. Giliran piketnya disesuaikan otomatis.", BERHALANGAN, (isi) => ({ ubah: "berhalangan", isi })),
    make(
      "ubah_minggu",
      "Ubah satu tanggal saja: petugasnya, siapa yang berhalangan, atau batalkan tanggal itu. Untuk perubahan tetap pakai ubah_grup_piket atau atur_pengingat.",
      MINGGU,
      (isi) => ({ ubah: "minggu", isi }),
    ),
    make(
      "ubah_alur",
      `Nyalakan atau matikan langkah alur, dan pilih grup WhatsApp tujuan pengumumannya. Langkah: ${Object.entries(LANGKAH_LABEL)
        .map(([k, v]) => `${k} (${v})`)
        .join("; ")}. "Tidak usah kirim pesan pribadi" = matikan pesan_pribadi. Mematikan otomatis = piketnya berhenti sampai dinyalakan lagi.`,
      ALUR,
      (isi) => {
        const t = target(isi.ke_grup);
        return typeof t === "string" ? t : { ubah: "alur", isi: { ...isi, ...t } };
      },
    ),
    make(
      "ubah_pengaturan_pengingat",
      `Ubah pengaturan dan teks bawaan. Isian teks: jumat_teks {${ISIAN.jumat.join("}, {")}}; bersih_teks {${ISIAN.bersih.join("}, {")}}; khotbah_teks {${ISIAN.khotbah.join("}, {")}}. Untuk mengubah sebagian teks, lihat dulu teksnya (lihat_pengingat bagian pengaturan) lalu kirim teks lengkap yang baru. mode_uji "tidak" berarti pesan mulai dikirim ke orang sungguhan: hanya bila penanya memintanya dengan jelas.`,
      PENGATURAN,
      (isi) => ({ ubah: "pengaturan", isi }),
    ),
    make(
      "atur_pengingat",
      `Buat, ubah, hentikan atau hapus pengingat lain dengan alurnya sendiri: piket baru (mis. piket dapur) atau pengingat rutin apa pun. Saat mengubah, isi hanya yang berubah. Penanya sendiri ditulis "aku".`,
      PENGINGAT,
      (isi) => {
        const t = target(isi.ke_grup);
        return typeof t === "string" ? t : { ubah: "pengingat", isi: { ...isi, ...t } };
      },
    ),
    make(
      "ubah_tanggal_pengingat",
      "Isi tanggal khusus sebuah pengingat lain (dari atur_pengingat): petugas atau keterangan tanggal itu, tanggal tambahan, atau libur. Banyak tanggal sekaligus, mis. dari foto jadwal.",
      TANGGAL,
      (isi) => ({ ubah: "tanggal", isi }),
    ),
    menunggu,
  ];
}

// ---------------------------------------------------------------------------
// "aku", and people the bot knows from elsewhere (renters, pengurus, users of the assistant)

const AKU = /^(aku|saya|gue|gw|diriku)$/i;
/** Fields that hold names, in every change. */
const NAME_FIELDS = new Set(["nama", "grup", "petugas", "anggota", "leader", "khotib", "muadzin", "berhalangan", "batal_berhalangan"]);

/** Change every name in a change. */
function mapNames(v: unknown, f: (name: string) => string, named = false): unknown {
  if (typeof v === "string") return named ? f(v) : v;
  if (Array.isArray(v)) return v.map((x) => mapNames(x, f, named));
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, mapNames(x, f, typeof x === "object" && !Array.isArray(x) ? false : NAME_FIELDS.has(k))]));
  return v;
}
function namesIn(isi: unknown): string[] {
  const out: string[] = [];
  mapNames(isi, (n) => (out.push(n), n));
  return [...new Set(out)];
}
const mentionsAsker = (isi: unknown) => namesIn(isi).some((n) => AKU.test(n.trim()));
const withAsker = (isi: unknown, nama: string) => mapNames(isi, (n) => (AKU.test(n.trim()) ? nama : n));

/** The asker in the list: by the number they write from, else by another of the admin's numbers. */
function asker(people: Person[], nomor: string): Person | undefined {
  const mine = people.filter((x) => x.no_wa === idDigits(nomor));
  const other = people.filter((x) => x.no_wa && isAdminPhone(x.no_wa));
  return mine.length === 1 ? mine[0] : !mine.length && other.length === 1 ? other[0] : undefined;
}

function likely(people: Person[], name = ""): string {
  const near = name ? matchByNames(name, people, (x) => [x.nama, x.panggilan]) : [];
  return near.length ? ` Di daftar ada: ${near.slice(0, 5).map((x) => `${x.nama}${x.no_wa ? ` (+${x.no_wa})` : " (belum ada nomor)"}`).join(", ")}.` : "";
}

/** Numbers the bot already has for people in this change who aren't in the list, or have none there. */
function knownContacts(change: Change, people: Person[], contacts: Contact[]): string {
  if (change.ubah !== "pengingat" && change.ubah !== "tanggal") return "";
  const found = namesIn(change.isi).flatMap((n) => {
    if (findPerson(people, n)?.no_wa) return [];
    const c = matchContacts(n, contacts).filter((x) => /^\d{8,15}$/.test(x.no));
    return c.length ? [`"${n}" mungkin ${c.slice(0, 4).map((x) => `${x.nama} +${x.no} (${x.peran})`).join(" atau ")}`] : [];
  });
  return found.length ? `\nKontak yang sudah dikenal bot: ${found.join("; ")}. Bila hanya satu yang cocok, pakai nomornya dengan ubah_orang dalam draf yang sama dan sebutkan; bila lebih dari satu, tanyakan.` : "";
}

function overview(d: PiketData, bagian: (typeof BAGIAN)[number], today: DateStr, cari?: string): string {
  const dn = (n: string) => displayName(d.people, n);
  const names = (l: string[]) => l.map(dn).join(", ") || "-";
  const others = d.pengingat.filter((p) => p.aktif !== "hapus");
  switch (bagian) {
    case "ringkasan": {
      const kinds = BUILTIN_KINDS.map((k) => {
        const off = d.settings.tanpa[k];
        return `*${KIND_NAME[k]}* (${k})\n  Langkah: ${LANGKAH_OF[k].map((l) => `${off.includes(l) ? "❌" : "✅"} ${l} (${LANGKAH_LABEL[l]})`).join("; ")}\n  Pengumuman ke grup: ${groupNameOf(d.settings.keGrup[k]) || "diteruskan admin"}`;
      });
      const waiting = d.records.filter((r) => r.status === "menunggu").map((r) => `- ${recordLabel(r, d)}: ${names(r.anggota)}`);
      return [
        `Mode uji: ${d.settings.modeUji ? "aktif (pesan pribadi ke admin)" : "mati (pesan ke petugas)"}. ${d.people.length} orang, ${d.people.filter((p) => !p.no_wa).length} belum punya nomor.`,
        `Jadwal bawaan: draf piket Jumatan ${d.settings.jumatHmin} hari sebelum Jumat jam 9; draf bersih masjid ${d.settings.bersihHmin} hari sebelum Sabtu jam 9; Sudah/Belum Jumat jam 15, bersih masjid Minggu dan Kamis jam 19; kafaroh Senin jam 9.`,
        ...kinds,
        others.length ? `*Pengingat lain*\n${others.map((p) => `- ${p.nama}${p.aktif === "ya" ? "" : " (berhenti sementara)"}`).join("\n")}` : "Belum ada pengingat lain.",
        waiting.length ? `*Draf menunggu dicek admin*\n${waiting.join("\n")}` : "Tidak ada draf yang menunggu.",
        d.warnings.length ? `*Masalah di Sheet*\n${d.warnings.slice(0, 10).map((w) => `- ${w.tab}${w.row ? ` baris ${w.row}` : ""}: ${w.message}`).join("\n")}` : "",
      ]
        .filter(Boolean)
        .join("\n\n");
    }
    case "orang": {
      const q = cari?.trim().toLowerCase() ?? "";
      const list = d.people.filter((p) => !q || `${p.nama} ${p.panggilan}`.toLowerCase().includes(q));
      return list.length ? list.map((p) => `- ${p.nama}${p.panggilan ? ` (${p.panggilan})` : ""}: ${p.no_wa ? `+${p.no_wa}` : "belum ada nomor"}${p.catatan ? `; ${p.catatan}` : ""}`).join("\n") : `Tidak ada orang yang cocok dengan "${cari}".`;
    }
    case "grup_jumat": {
      const next = planJumatFor(d, nextUnplanned(d, "jumat", today));
      return `Giliran berikutnya (${hariTanggal(nextUnplanned(d, "jumat", today))}): ${names(next.team)}\n${d.jumatGroups.map((g) => `${g.grup}. ${g.anggota.join(", ")}`).join("\n")}`;
    }
    case "grup_bersih": {
      const day = nextUnplanned(d, "bersih", today);
      const g = bersihGroupFor(d.bersihGroups, d.records, d.settings, day);
      return `Giliran berikutnya (${hariTanggal(day)}): ${g ? `grup ${g.grup}, ${names(bersihMembers(g))}` : "-"}\n${d.bersihGroups.map((x) => `${x.grup}. ${x.leader} (leader), ${x.anggota.join(", ")}`).join("\n")}`;
    }
    case "khotbah":
      return (
        d.khotbah
          .filter((k) => monthKey(k.tanggal) >= monthKey(today))
          .map((k) => `- ${tanggalPanjang(k.tanggal)}: khotib ${k.khotib || "-"}, muadzin ${k.muadzin || "-"}, tema ${k.tema || "-"}${k.jilid_halaman ? `, ${k.jilid_halaman}` : ""}${k.jam ? `, jam ${k.jam}` : ""}`)
          .join("\n") || "Belum ada jadwal khotbah untuk bulan ini dan sesudahnya."
      );
    case "berhalangan":
      return d.away.filter((a) => a.sampai >= today).map((a) => `- ${a.nama}: ${a.dari} s/d ${a.sampai}${a.catatan ? ` (${a.catatan})` : ""}`).join("\n") || "Tidak ada yang tercatat berhalangan.";
    case "pengaturan":
      return KUNCI.map((k) => {
        const v = SETTING_ROWS.find((s) => s.kunci === k)!.nilai(d.settings);
        if (!k.endsWith("_teks")) return `${k}: ${v}`;
        const kind = k.replace("_teks", "") as (typeof BUILTIN_KINDS)[number];
        return `${k} (${v ? "diubah" : "bawaan"}):\n———\n${v || TEKS_BAWAAN[kind]}\n———`;
      }).join("\n");
    case "pengingat_lain":
      return (
        others
          .map((p) => {
            const next = p.aktif === "ya" ? upcoming(d, p, today, 5) : [];
            const own = d.jadwalPengingat.filter((r) => r.pengingat === p.id && r.tanggal >= today);
            return [
              ...describePengingat(d, p).map(([k, v]) => `${k}: ${v}`),
              `Tanggal berikutnya: ${next.map((r) => `${hariTanggal(r.tanggal)} (${names(r.anggota)})`).join("; ") || "-"}`,
              own.length ? `Tanggal khusus: ${own.map((r) => `${r.tanggal} ${r.libur ? "libur" : [names(r.petugas), r.keterangan].filter(Boolean).join("; ")}`).join(" | ")}` : "",
            ]
              .filter(Boolean)
              .join("\n");
          })
          .join("\n\n") || "Belum ada pengingat lain. Buat dengan atur_pengingat."
      );
  }
}
