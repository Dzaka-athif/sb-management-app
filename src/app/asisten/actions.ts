"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { recordGroupMembers, simulateGroupRequest } from "@/lib/asisten/handle";
import { IMAGE_TYPES, isPdf, type LoadedMedia, readPdf } from "@/lib/asisten/media";
import { parsePengajar, spreadsheetId } from "@/lib/asisten/pengajar";
import { readPengajarSheet, serviceAccountEmail } from "@/lib/asisten/pengajar-sheet";
import { openAbsensi, readMembers } from "@/lib/asisten/absensi-sheet";
import { checkAccess, checkAllSheets, isOwnSheet } from "@/lib/asisten/sheet-access";
import { type AsistenSheet, JENIS_LABEL, STATUS_LABEL } from "@/lib/asisten/sheet-list";
import { editUser, fold } from "@/lib/asisten/private-logic";
import { DEFAULT_RIWAYAT, MAX_RIWAYAT, findUser, idDigits, userKey } from "@/lib/asisten/schema";
import {
  addNote,
  clearHistory,
  deleteCalendar,
  deleteNote,
  deleteSheet,
  deleteUser,
  forgetGroup,
  linkGroupInfo,
  readAsisten,
  registerGroup,
  replaceUser,
  saveSettings,
  saveSheet,
  saveUsers,
  setupAsistenTabs,
  updateGroup,
} from "@/lib/asisten/store";
import { requireAdmin } from "@/lib/auth";
import { nowIso } from "@/lib/dates";
import { getBotSession, setBotSession } from "@/lib/db/store";
import { infoFor } from "@/lib/asisten/group-info";
import { bulanTahun, tanggalPanjang } from "@/lib/piket/messages";
import { currentGateway } from "@/lib/gateway";
import { createDemoGateway } from "@/lib/gateway/demo";
import { REFRESH_WAIT_MINUTES, type RefreshGuard, registerWithGateway } from "@/lib/gateway/register-group";

export interface ActionState {
  ok: boolean;
  message: string;
}

const fail = (message: string): ActionState => ({ ok: false, message });
const done = (message: string): ActionState => ({ ok: true, message });
const field = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const list = (s: string) =>
  s
    .split(/[,\n;]/)
    .map((x) => x.trim())
    .filter(Boolean);

async function run(fn: () => Promise<ActionState>): Promise<ActionState> {
  await requireAdmin();
  try {
    const r = await fn();
    refresh();
    return r;
  } catch (err) {
    return fail(err instanceof Error ? err.message : String(err));
  }
}

/** When Fonnte's group list was last updated, in the session tab so every server instance sees it. */
const REFRESH_KEY = "gateway#daftar-grup";
const refreshGuard: RefreshGuard = {
  last: async () => (await getBotSession<{ at: string }>(REFRESH_KEY))?.at ?? null,
  mark: (at) => setBotSession(REFRESH_KEY, { at }, REFRESH_WAIT_MINUTES),
};

export async function saveGroupAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const id = field(fd, "id");
    const riwayat = Number(field(fd, "riwayat") || DEFAULT_RIWAYAT);
    if (!Number.isFinite(riwayat) || riwayat < 0 || riwayat > MAX_RIWAYAT) return fail(`Jumlah pesan yang diingat harus 0 sampai ${MAX_RIWAYAT}.`);
    const pribadi = fd.get("pribadi") === "on";
    const data = await readAsisten({ withLogs: false });
    const before = data.groups.find((g) => g.id === id);
    const aktif = fd.get("aktif") === "on";
    let nama = field(fd, "nama");

    // An active group must be known to the gateway, or replies fail ("invalid group id"). Before saving, so the
    // group has its name when the first message links it to AsistenInfoGrup.
    const reg = aktif && before ? await registerWithGateway(await currentGateway(), id, refreshGuard) : null;
    const extra: string[] = [];
    let problem = "";
    if (reg) {
      const nameOf = (gid: string) => reg.groups.find((g) => g.id === gid && g.name && g.name !== gid)?.name ?? "";
      if (!nama && nameOf(id)) {
        nama = nameOf(id);
        extra.push(`Nama diambil dari WhatsApp: ${nama}.`);
      }
      // The list names every group the number is in: fill in the others still without one.
      for (const g of data.groups) if (g.id !== id && !g.nama && nameOf(g.id)) await updateGroup(g.id, { nama: nameOf(g.id) });
      if (reg.state === "registered") extra.push("Grup didaftarkan ke Fonnte.");
      const manual = "Asisten mengingat pesan di grup ini, tetapi mungkin belum bisa membalas. Perbarui daftar grup di dasbor Fonnte";
      if (reg.state === "wait") problem = `${manual}, atau simpan lagi ${reg.minutes} menit lagi (daftarnya baru saja diperbarui).`;
      if (reg.state === "failed") problem = `Pendaftaran grup ke gateway gagal: ${reg.error}. ${manual}, atau coba simpan lagi nanti.`;
      const info = infoFor({ id, nama }, data.infos);
      if (info && !before?.aktif) extra.push(`Terhubung dengan "${info.nama}" di AsistenInfoGrup.`);
    }

    const ok = await updateGroup(id, {
      nama,
      aktif,
      siapa: field(fd, "siapa") === "semua" ? "semua" : "admin",
      riwayat: Math.round(riwayat),
      instruksi: field(fd, "instruksi").slice(0, 2000),
      pribadi,
      baca_semua: fd.get("baca_semua") === "on",
    });
    if (!ok) return fail("Grup tidak ditemukan. Muat ulang halaman.");
    if (riwayat === 0) await clearHistory(id);
    // Switched on: everyone already seen writing in the group gets the permit now; the rest as they write.
    if (pribadi && !before?.pribadi) {
      const n = await recordGroupMembers(id);
      extra.push(`${n} anggota dari riwayat grup ini ditambahkan ke daftar Chat pribadi; anggota lain ditambahkan saat mereka menulis di grup.`);
    }
    const saved = ["Tersimpan.", ...extra].join(" ");
    return problem ? fail(`${saved}\n${problem}`) : done(saved);
  });
}

export async function addGroupAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const id = field(fd, "id");
    if (!/^[\d-]+@g\.us$/.test(id)) return fail('Id grup berakhiran "@g.us", mis. 120363012345678901@g.us.');
    const data = await readAsisten({ withLogs: false });
    if (data.groups.some((g) => g.id === id)) return fail("Grup ini sudah ada di daftar.");
    await registerGroup(id, field(fd, "nama"));
    return done("");
  }).then((r) => (r.ok ? redirect(`/asisten/grup/${encodeURIComponent(field(fd, "id"))}`) : r));
}

/** From the group's own page, which no longer exists afterwards: back to the list. */
export async function forgetGroupAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const r = await run(async () => {
    await forgetGroup(field(fd, "id"));
    return done("Grup dihapus dari daftar.");
  });
  return r.ok ? redirect("/asisten") : r;
}

/** Link a group with a chat imported before the assistant joined it. */
export async function linkInfoAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const id = field(fd, "id");
    const nama = field(fd, "info");
    if (!id || !nama) return fail("Pilih grup dan chat yang diimpor.");
    const r = await linkGroupInfo(id, nama);
    return r.ok ? done(`Tersambung: chat "${r.info.nama}" kini riwayat grup ${r.group.nama || "ini"}.`) : fail(r.message);
  });
}

export async function clearHistoryAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await clearHistory(field(fd, "id"));
    return done("Pesan terbaru dikosongkan. Riwayat lengkap di tab Chat tetap ada.");
  });
}

export async function addNoteAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const isi = field(fd, "isi");
    if (!isi) return fail("Isi catatan kosong.");
    await addNote(field(fd, "grup_id") || "*", isi, "website");
    return done("Catatan disimpan.");
  });
}

export async function deleteNoteAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => ((await deleteNote(field(fd, "id"))) ? done("Catatan dihapus.") : fail("Catatan tidak ditemukan.")));
}

/** What was found on saving: the real access, and whether a special layout is recognised. */
async function sheetReport(s: AsistenSheet, found: Awaited<ReturnType<typeof checkAccess>>): Promise<string> {
  const email = serviceAccountEmail() || "akun layanan Google situs ini";
  if (!found) return "Aksesnya belum bisa dicek sekarang. Coba “Cek akses” sebentar lagi.";
  if (found.status === "tidak") return `Sheetnya belum bisa dibuka. Periksa linknya dan bagikan ke ${email} sebagai ${s.akses === "ubah" ? "Editor" : "Viewer"}, lalu tekan “Cek akses”.`;
  const lines = [`"${found.judul}" ${STATUS_LABEL[found.status]}.`];
  if (s.akses === "ubah" && found.status === "baca") lines.push(`Supaya bisa diubah, bagikan ke ${email} sebagai Editor.`);
  const id = spreadsheetId(s.link);
  try {
    if (s.jenis === "jadwal_pengajar") {
      const days = [...parsePengajar((await readPengajarSheet(id)).tabs).keys()].sort();
      lines.push(days.length ? `Jadwalnya terbaca sampai ${tanggalPanjang(days[days.length - 1])}.` : "Susunannya tidak dikenali sebagai jadwal pengajar: tidak ada baris tanggal.");
    }
    if (s.jenis === "absensi") {
      const [months, members] = await Promise.all([openAbsensi(id).months(), readMembers(id)]);
      lines.push(months.length ? `Absensinya terbaca sampai ${bulanTahun(months[months.length - 1])}, dengan ${members.length} nomor jamaah.` : 'Susunannya tidak dikenali sebagai absensi: tidak ada tab bulanan seperti "Des 26".');
    }
  } catch (err) {
    console.error("Susunan sheet tidak terbaca", err);
    lines.push(`Isinya belum terbaca sebagai ${JENIS_LABEL[s.jenis]}. Periksa jenisnya.`);
  }
  return lines.join(" ");
}

/** Add a sheet, or change the one named in `sekarang`. */
export async function saveSheetAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const current = field(fd, "sekarang");
    const nama = field(fd, "nama").replace(/\s+/g, " ").slice(0, 80);
    const link = field(fd, "link");
    const jenis = (["jadwal_pengajar", "absensi"] as const).find((j) => j === field(fd, "jenis")) ?? "umum";
    if (!nama) return fail("Isi namanya.");
    if (!spreadsheetId(link)) return fail("Link tidak dikenali. Salin link Google Sheet-nya dari browser.");
    if (isOwnSheet(link)) return fail("Ini sheet milik aplikasi sendiri dan sudah otomatis ada di daftar. Datanya diatur lewat menunya masing-masing.");
    const others = (await readAsisten({ withLogs: false })).sheets.filter((s) => s.nama !== current);
    if (others.some((s) => fold(s.nama) === fold(nama))) return fail(`Nama "${nama}" sudah dipakai di daftar ini.`);
    const twin = others.find((s) => spreadsheetId(s.link) === spreadsheetId(link));
    if (twin) return fail(`Sheet ini sudah ada di daftar sebagai "${twin.nama}".`);
    if (jenis === "absensi" && others.some((s) => s.jenis === "absensi")) return fail("Sudah ada sheet absensi di daftar. Ubah yang itu, atau hapus dulu.");
    const siapa = jenis === "absensi" ? "admin" : ((["pengurus", "semua"] as const).find((x) => x === field(fd, "siapa")) ?? "admin");
    const found = await checkAccess(link);
    const sheet: AsistenSheet = {
      nama,
      link,
      untuk: field(fd, "untuk").slice(0, 300),
      siapa,
      akses: field(fd, "akses") === "ubah" ? "ubah" : "baca",
      jenis,
      status: found?.status ?? "",
      dicek_pada: found ? nowIso() : "",
    };
    if (!(await saveSheet(sheet, current))) return fail("Sheet tidak ditemukan di daftar. Muat ulang halaman.");
    return done(`Tersimpan. ${await sheetReport(sheet, found)}`);
  });
}

export async function deleteSheetAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => ((await deleteSheet(field(fd, "nama"))) ? done("Dihapus dari daftar.") : fail("Sheet tidak ditemukan di daftar.")));
}

export async function checkSheetsAction(): Promise<ActionState> {
  return run(async () => {
    const bad = (await checkAllSheets()).filter((s) => s.status !== "ubah" && (s.akses === "ubah" || s.jenis === "aplikasi" || s.status !== "baca"));
    return done(bad.length ? `Perlu diperiksa: ${bad.map((s) => s.nama).join(", ")}.` : "Semua sheet bisa dibuka sesuai izinnya.");
  });
}

export async function saveSettingsAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const batas = Number(field(fd, "batas_harian"));
    if (!Number.isFinite(batas) || batas < 1 || batas > 500) return fail("Batas harian harus 1 sampai 500.");
    const foto = Number(field(fd, "simpan_foto_hari"));
    if (!Number.isFinite(foto) || foto < 1 || foto > 3650) return fail("Simpan foto harus 1 sampai 3650 hari.");
    await saveSettings({
      identitas: list(field(fd, "identitas")).map(idDigits).filter(Boolean),
      kataPanggil: list(field(fd, "kata_panggil")).map((w) => w.toLowerCase().replace(/^@/, "")),
      pengirimTambahan: list(field(fd, "pengirim_tambahan")).map(idDigits).filter(Boolean),
      batasHarian: Math.round(batas),
      simpanFotoHari: Math.round(foto),
    });
    return done("Pengaturan disimpan.");
  });
}

export async function setupTabsAction(): Promise<ActionState> {
  return run(async () => {
    const r = await setupAsistenTabs();
    return done(r.length ? r.join("\n") : "Semua tab asisten sudah ada.");
  });
}

/** Ask the assistant from the website. The answer is shown here (demo outbox), not sent to WhatsApp. */
export async function simulateAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const teks = field(fd, "teks");
    if (!teks) return fail("Tulis permintaannya dulu.");
    const file = fd.get("gambar");
    let image: LoadedMedia | null = null;
    if (file instanceof File && file.size > 0) {
      if (file.size > 3.5 * 1024 * 1024) return fail("Berkas terlalu besar (maks. 3,5 MB).");
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (isPdf(bytes)) {
        const pdf = await readPdf(bytes);
        if (typeof pdf === "string") return fail(pdf);
        image = pdf;
      } else {
        const mime = IMAGE_TYPES.find((t) => t === file.type);
        if (!mime) return fail("Berkas harus PDF, JPG, PNG, WebP atau GIF.");
        image = { bytes, mime };
      }
    }
    const r = await simulateGroupRequest(createDemoGateway(), field(fd, "grup_id") || "percobaan@g.us", field(fd, "nama") || "Admin", teks, image);
    const pictures = r.files?.length ? `\n\n(${r.files.join("; ")}: lihat di menu Kalender.)` : "";
    return r.outcome === "answered" ? done((r.reply ?? "") + pictures) : fail(r.reply ?? "Gagal.");
  });
}

export async function deleteCalendarAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const removed = await deleteCalendar(field(fd, "grup_id"), field(fd, "bulan"));
    return removed ? done("Kalender dihapus.") : fail("Kalender tidak ditemukan.");
  });
}

// ---------- Private-chat permit list (spec §17.6) ----------

export async function addUserAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const id = userKey(field(fd, "nomor"));
    if (!id) return fail("Nomor tidak dikenali. Tulis dengan kode negara, mis. 61412345678 atau 6281234567890.");
    const nama = field(fd, "nama");
    if (!nama) return fail("Isi namanya, supaya asisten tahu siapa yang bertanya.");
    const known = findUser((await readAsisten({ withLogs: false })).users, id);
    await saveUsers([{ id: known?.id ?? id, nama, grup: known?.grup ?? [], izin: true, diperbarui_pada: "", id_wa: known?.id_wa ?? "" }]);
    return done(known ? `${nama} sudah ada di daftar; namanya diperbarui dan izinnya dinyalakan.` : `${nama} ditambahkan.`);
  });
}

/** Change a name or phone number; the hidden id from the group stays linked (spec §17.6). */
export async function editUserAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const id = field(fd, "id");
    const { users } = await readAsisten({ withLogs: false });
    const user = users.find((u) => u.id === id);
    if (!user) return fail("Tidak ditemukan. Muat ulang halaman.");
    const nama = field(fd, "nama");
    if (!nama) return fail("Isi namanya, supaya asisten tahu siapa yang bertanya.");
    const r = editUser(user, nama, field(fd, "nomor") || user.id, users);
    if ("error" in r) return fail(r.error);
    if (!(await replaceUser(r.row, r.save))) return fail("Tidak ditemukan. Muat ulang halaman.");
    if (r.remove) await deleteUser(r.remove);
    return done(`Tersimpan: ${nama}${r.save.id === user.id ? "" : `, +${r.save.id}`}.${r.remove ? " Digabung dengan baris yang sudah memakai nomor itu." : ""}`);
  });
}

export async function setUserPermitAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const id = field(fd, "id");
    const izin = field(fd, "izin") === "ya";
    const user = (await readAsisten({ withLogs: false })).users.find((u) => u.id === id);
    if (!user) return fail("Tidak ditemukan. Muat ulang halaman.");
    await saveUsers([{ ...user, izin }]);
    return done(izin ? "Izin dinyalakan." : "Izin dicabut. Grupnya tidak akan menambahkannya lagi.");
  });
}

export async function deleteUserAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => ((await deleteUser(field(fd, "id"))) ? done("Dihapus dari daftar.") : fail("Tidak ditemukan.")));
}

export async function recordMembersAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const n = await recordGroupMembers(field(fd, "grup_id"));
    return done(n ? `${n} orang ditambahkan atau diperbarui.` : "Tidak ada anggota baru di riwayat grup ini.");
  });
}
