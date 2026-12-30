"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { recordGroupMembers, simulateGroupRequest } from "@/lib/asisten/handle";
import { IMAGE_TYPES, isPdf, type LoadedMedia, readPdf } from "@/lib/asisten/media";
import { parsePengajar, spreadsheetId } from "@/lib/asisten/pengajar";
import { readPengajarSheet, serviceAccountEmail } from "@/lib/asisten/pengajar-sheet";
import { openAbsensi, readMembers } from "@/lib/asisten/absensi-sheet";
import { checkAccess, checkAllSheets, isOwnSheet } from "@/lib/asisten/sheet-access";
import { type AsistenSheet, JENIS_LABEL, JENIS_LABEL_EN, STATUS_LABEL, STATUS_LABEL_EN } from "@/lib/asisten/sheet-list";
import { failureText, TooLongError } from "@/lib/asisten/long-answer";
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
import { formatDate, monthNameLong } from "@/lib/format";
import { getLang, getT } from "@/lib/i18n/server";
import type { Translate } from "@/lib/i18n/shared";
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

async function run(fn: (t: Translate) => Promise<ActionState>): Promise<ActionState> {
  await requireAdmin();
  try {
    const r = await fn(await getT());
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
  return run(async (t) => {
    const id = field(fd, "id");
    const riwayat = Number(field(fd, "riwayat") || DEFAULT_RIWAYAT);
    if (!Number.isFinite(riwayat) || riwayat < 0 || riwayat > MAX_RIWAYAT) return fail(t(`Jumlah pesan yang diingat harus 0 sampai ${MAX_RIWAYAT}.`, `The number of messages remembered must be 0 to ${MAX_RIWAYAT}.`));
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
        extra.push(t(`Nama diambil dari WhatsApp: ${nama}.`, `Name taken from WhatsApp: ${nama}.`));
      }
      // The list names every group the number is in: fill in the others still without one.
      for (const g of data.groups) if (g.id !== id && !g.nama && nameOf(g.id)) await updateGroup(g.id, { nama: nameOf(g.id) });
      if (reg.state === "registered") extra.push(t("Grup didaftarkan ke Fonnte.", "Group registered with Fonnte."));
      const manual = t(
        "Asisten mengingat pesan di grup ini, tetapi mungkin belum bisa membalas. Perbarui daftar grup di dasbor Fonnte",
        "The assistant remembers messages in this group, but may not be able to reply yet. Update the group list in the Fonnte dashboard",
      );
      if (reg.state === "wait")
        problem = t(
          `${manual}, atau simpan lagi ${reg.minutes} menit lagi (daftarnya baru saja diperbarui).`,
          `${manual}, or save again in ${reg.minutes} minute${reg.minutes === 1 ? "" : "s"} (the list was updated just now).`,
        );
      if (reg.state === "failed")
        problem = t(
          `Pendaftaran grup ke gateway gagal: ${reg.error}. ${manual}, atau coba simpan lagi nanti.`,
          `Registering the group with the gateway failed: ${reg.error.startsWith("grup ini tidak ada di daftar Fonnte") ? "the group isn't in the Fonnte list after updating it; check that the assistant's number is still in the group" : reg.error}. ${manual}, or try saving again later.`,
        );
      const info = infoFor({ id, nama }, data.infos);
      if (info && !before?.aktif) extra.push(t(`Terhubung dengan "${info.nama}" di AsistenInfoGrup.`, `Linked to "${info.nama}" in AsistenInfoGrup.`));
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
    if (!ok) return fail(t("Grup tidak ditemukan. Muat ulang halaman.", "Group not found. Reload the page."));
    if (riwayat === 0) await clearHistory(id);
    // Switched on: everyone already seen writing in the group gets the permit now; the rest as they write.
    if (pribadi && !before?.pribadi) {
      const n = await recordGroupMembers(id);
      extra.push(
        t(
          `${n} anggota dari riwayat grup ini ditambahkan ke daftar Chat pribadi; anggota lain ditambahkan saat mereka menulis di grup.`,
          `${n} member${n === 1 ? "" : "s"} from this group's history added to the Private chats list; others are added when they write in the group.`,
        ),
      );
    }
    const saved = [t("Tersimpan.", "Saved."), ...extra].join(" ");
    return problem ? fail(`${saved}\n${problem}`) : done(saved);
  });
}

export async function addGroupAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async (t) => {
    const id = field(fd, "id");
    if (!/^[\d-]+@g\.us$/.test(id)) return fail(t('Id grup berakhiran "@g.us", mis. 120363012345678901@g.us.', 'A group id ends in "@g.us", e.g. 120363012345678901@g.us.'));
    const data = await readAsisten({ withLogs: false });
    if (data.groups.some((g) => g.id === id)) return fail(t("Grup ini sudah ada di daftar.", "This group is already in the list."));
    await registerGroup(id, field(fd, "nama"));
    return done("");
  }).then((r) => (r.ok ? redirect(`/asisten/grup/${encodeURIComponent(field(fd, "id"))}`) : r));
}

/** From the group's own page, which no longer exists afterwards: back to the list. */
export async function forgetGroupAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const r = await run(async (t) => {
    await forgetGroup(field(fd, "id"));
    return done(t("Grup dihapus dari daftar.", "Group removed from the list."));
  });
  return r.ok ? redirect("/asisten") : r;
}

/** Link a group with a chat imported before the assistant joined it. */
export async function linkInfoAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async (t) => {
    const id = field(fd, "id");
    const nama = field(fd, "info");
    if (!id || !nama) return fail(t("Pilih grup dan chat yang diimpor.", "Choose a group and an imported chat."));
    const r = await linkGroupInfo(id, nama, await getLang());
    if (!r.ok) return fail(r.message);
    return done(
      t(
        `Tersambung: chat "${r.info.nama}" kini riwayat grup ${r.group.nama || "ini"}.`,
        `Linked: the chat "${r.info.nama}" is now the history of ${r.group.nama ? `the group ${r.group.nama}` : "this group"}.`,
      ),
    );
  });
}

export async function clearHistoryAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async (t) => {
    await clearHistory(field(fd, "id"));
    return done(t("Pesan terbaru dikosongkan. Riwayat lengkap di tab Chat tetap ada.", "Recent messages cleared. The full history in the Chat tab is still there."));
  });
}

export async function addNoteAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async (t) => {
    const isi = field(fd, "isi");
    if (!isi) return fail(t("Isi catatan kosong.", "The note is empty."));
    await addNote(field(fd, "grup_id") || "*", isi, "website");
    return done(t("Catatan disimpan.", "Note saved."));
  });
}

export async function deleteNoteAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async (t) => ((await deleteNote(field(fd, "id"))) ? done(t("Catatan dihapus.", "Note deleted.")) : fail(t("Catatan tidak ditemukan.", "Note not found."))));
}

/** What was found on saving: the real access, and whether a special layout is recognised. */
async function sheetReport(s: AsistenSheet, found: Awaited<ReturnType<typeof checkAccess>>, t: Translate): Promise<string> {
  const email = serviceAccountEmail() || t("akun layanan Google situs ini", "this site's Google service account");
  if (!found) return t("Aksesnya belum bisa dicek sekarang. Coba “Cek akses” sebentar lagi.", "Access can't be checked right now. Try “Check access” again shortly.");
  if (found.status === "tidak")
    return t(
      `Sheetnya belum bisa dibuka. Periksa linknya dan bagikan ke ${email} sebagai ${s.akses === "ubah" ? "Editor" : "Viewer"}, lalu tekan “Cek akses”.`,
      `The sheet can't be opened yet. Check the link and share it with ${email} as ${s.akses === "ubah" ? "Editor" : "Viewer"}, then press “Check access”.`,
    );
  const lines = [`"${found.judul}" ${t(STATUS_LABEL[found.status], STATUS_LABEL_EN[found.status])}.`];
  if (s.akses === "ubah" && found.status === "baca") lines.push(t(`Supaya bisa diubah, bagikan ke ${email} sebagai Editor.`, `To allow editing, share it with ${email} as Editor.`));
  const id = spreadsheetId(s.link);
  try {
    if (s.jenis === "jadwal_pengajar") {
      const days = [...parsePengajar((await readPengajarSheet(id)).tabs).keys()].sort();
      const last = days.at(-1);
      lines.push(
        last
          ? t(`Jadwalnya terbaca sampai ${tanggalPanjang(last)}.`, `The schedule was read up to ${formatDate(last, "en")}.`)
          : t("Susunannya tidak dikenali sebagai jadwal pengajar: tidak ada baris tanggal.", "The layout isn't recognised as a teachers' schedule: there are no date rows."),
      );
    }
    if (s.jenis === "absensi") {
      const [months, members] = await Promise.all([openAbsensi(id).months(), readMembers(id)]);
      const last = months.at(-1);
      lines.push(
        last
          ? t(
              `Absensinya terbaca sampai ${bulanTahun(last)}, dengan ${members.length} nomor jamaah.`,
              `Attendance was read up to ${monthNameLong(Number(last.slice(5, 7)) - 1, "en")} ${last.slice(0, 4)}, with ${members.length} jamaah number${members.length === 1 ? "" : "s"}.`,
            )
          : t(
              'Susunannya tidak dikenali sebagai absensi: tidak ada tab bulanan seperti "Des 26".',
              'The layout isn\'t recognised as an attendance list: there are no monthly tabs like "Des 26".',
            ),
      );
    }
  } catch (err) {
    console.error("Susunan sheet tidak terbaca", err);
    lines.push(t(`Isinya belum terbaca sebagai ${JENIS_LABEL[s.jenis]}. Periksa jenisnya.`, `The contents couldn't be read as this type: ${JENIS_LABEL_EN[s.jenis]}. Check the type.`));
  }
  return lines.join(" ");
}

/** Add a sheet, or change the one named in `sekarang`. */
export async function saveSheetAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async (t) => {
    const current = field(fd, "sekarang");
    const nama = field(fd, "nama").replace(/\s+/g, " ").slice(0, 80);
    const link = field(fd, "link");
    const jenis = (["jadwal_pengajar", "absensi"] as const).find((j) => j === field(fd, "jenis")) ?? "umum";
    if (!nama) return fail(t("Isi namanya.", "Enter a name."));
    if (!spreadsheetId(link)) return fail(t("Link tidak dikenali. Salin link Google Sheet-nya dari browser.", "Link not recognised. Copy the Google Sheet link from your browser."));
    if (isOwnSheet(link)) return fail(t("Ini sheet milik aplikasi sendiri dan sudah otomatis ada di daftar. Datanya diatur lewat menunya masing-masing.", "This is one of the app's own sheets and is already in the list. Its data is managed from its own pages."));
    const others = (await readAsisten({ withLogs: false })).sheets.filter((s) => s.nama !== current);
    if (others.some((s) => fold(s.nama) === fold(nama))) return fail(t(`Nama "${nama}" sudah dipakai di daftar ini.`, `The name "${nama}" is already used in this list.`));
    const twin = others.find((s) => spreadsheetId(s.link) === spreadsheetId(link));
    if (twin) return fail(t(`Sheet ini sudah ada di daftar sebagai "${twin.nama}".`, `This sheet is already in the list as "${twin.nama}".`));
    if (jenis === "absensi" && others.some((s) => s.jenis === "absensi")) return fail(t("Sudah ada sheet absensi di daftar. Ubah yang itu, atau hapus dulu.", "There is already an attendance sheet in the list. Edit that one, or remove it first."));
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
    if (!(await saveSheet(sheet, current))) return fail(t("Sheet tidak ditemukan di daftar. Muat ulang halaman.", "Sheet not found in the list. Reload the page."));
    return done(`${t("Tersimpan.", "Saved.")} ${await sheetReport(sheet, found, t)}`);
  });
}

export async function deleteSheetAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async (t) => ((await deleteSheet(field(fd, "nama"))) ? done(t("Dihapus dari daftar.", "Removed from the list.")) : fail(t("Sheet tidak ditemukan di daftar.", "Sheet not found in the list."))));
}

export async function checkSheetsAction(): Promise<ActionState> {
  return run(async (t) => {
    const bad = (await checkAllSheets()).filter((s) => s.status !== "ubah" && (s.akses === "ubah" || s.jenis === "aplikasi" || s.status !== "baca"));
    return done(
      bad.length
        ? t(`Perlu diperiksa: ${bad.map((s) => s.nama).join(", ")}.`, `Needs checking: ${bad.map((s) => s.nama).join(", ")}.`)
        : t("Semua sheet bisa dibuka sesuai izinnya.", "Every sheet can be opened with the access it needs."),
    );
  });
}

export async function saveSettingsAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async (t) => {
    const batas = Number(field(fd, "batas_harian"));
    if (!Number.isFinite(batas) || batas < 1 || batas > 500) return fail(t("Batas harian harus 1 sampai 500.", "The daily limit must be 1 to 500."));
    const foto = Number(field(fd, "simpan_foto_hari"));
    if (!Number.isFinite(foto) || foto < 1 || foto > 3650) return fail(t("Simpan foto harus 1 sampai 3650 hari.", "Photos must be kept for 1 to 3650 days."));
    await saveSettings({
      identitas: list(field(fd, "identitas")).map(idDigits).filter(Boolean),
      kataPanggil: list(field(fd, "kata_panggil")).map((w) => w.toLowerCase().replace(/^@/, "")),
      pengirimTambahan: list(field(fd, "pengirim_tambahan")).map(idDigits).filter(Boolean),
      batasHarian: Math.round(batas),
      simpanFotoHari: Math.round(foto),
    });
    return done(t("Pengaturan disimpan.", "Settings saved."));
  });
}

/** What `ensureSchema` did to a tab, in English. */
const setupLineEn = (line: string) =>
  line
    .replace(/^Tab dibuat: /, "Tab created: ")
    .replace(/^Kolom baru ditambahkan: /, "New columns added: ")
    .replace(/^Header ditulis: /, "Header written: ")
    .replace(/^PERINGATAN: header tab (.+?) tidak sesuai urutan yang diharapkan \((.+)\)\. .*$/, "WARNING: the header of tab $1 isn't in the expected order ($2). Not changed: please check it by hand.");

export async function setupTabsAction(): Promise<ActionState> {
  return run(async (t) => {
    const r = await setupAsistenTabs();
    return done(r.length ? r.map((line) => t(line, setupLineEn(line))).join("\n") : t("Semua tab asisten sudah ada.", "All assistant tabs are already there."));
  });
}

/** Why `readPdf` could not open a file, in English. */
const PDF_PROBLEM_EN: Record<string, string> = {
  "PDF-nya kosong.": "The PDF is empty.",
  "PDF-nya terkunci dengan kata sandi atau pembatasan. Kirim versi yang tidak terkunci, atau screenshot halamannya.": "The PDF is locked with a password or restrictions. Send an unlocked version, or screenshots of its pages.",
  "PDF-nya tidak bisa dibuka (mungkin rusak). Coba kirim ulang, atau screenshot halamannya.": "The PDF can't be opened (it may be damaged). Try sending it again, or send screenshots of its pages.",
};

/** Ask the assistant from the website. The answer is shown here (demo outbox), not sent to WhatsApp. */
export async function simulateAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async (t) => {
    const teks = field(fd, "teks");
    if (!teks) return fail(t("Tulis permintaannya dulu.", "Write your request first."));
    const file = fd.get("gambar");
    let image: LoadedMedia | null = null;
    if (file instanceof File && file.size > 0) {
      if (file.size > 3.5 * 1024 * 1024) return fail(t("Berkas terlalu besar (maks. 3,5 MB).", "The file is too big (max 3.5 MB)."));
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (isPdf(bytes)) {
        const pdf = await readPdf(bytes);
        if (typeof pdf === "string") return fail(t(pdf, PDF_PROBLEM_EN[pdf] ?? pdf));
        image = pdf;
      } else {
        const mime = IMAGE_TYPES.find((x) => x === file.type);
        if (!mime) return fail(t("Berkas harus PDF, JPG, PNG, WebP atau GIF.", "The file must be a PDF, JPG, PNG, WebP or GIF."));
        image = { bytes, mime };
      }
    }
    const r = await simulateGroupRequest(createDemoGateway(), field(fd, "grup_id") || "percobaan@g.us", field(fd, "nama") || "Admin", teks, image);
    const pictures = r.files?.length ? `\n\n(${r.files.join("; ")}: ${t("lihat di menu Kalender.", "see the Calendar page.")})` : "";
    if (r.outcome === "answered") return done((r.reply ?? "") + pictures);
    if (r.reply === failureText(null)) return fail(t(r.reply, "Sorry, the assistant is having trouble. Try again shortly."));
    if (r.reply === failureText(new TooLongError()))
      return fail(t(r.reply, 'Sorry, this request is too big for one answer. Try narrowing it, e.g. "the last 3 months" or just one group, then carry on with the next part.'));
    return fail(r.reply ?? t("Gagal.", "Failed."));
  });
}

export async function deleteCalendarAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async (t) => {
    const removed = await deleteCalendar(field(fd, "grup_id"), field(fd, "bulan"));
    return removed ? done(t("Kalender dihapus.", "Calendar deleted.")) : fail(t("Kalender tidak ditemukan.", "Calendar not found."));
  });
}

// ---------- Private-chat permit list (spec §17.6) ----------

export async function addUserAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async (t) => {
    const id = userKey(field(fd, "nomor"));
    if (!id) return fail(t("Nomor tidak dikenali. Tulis dengan kode negara, mis. 61412345678 atau 6281234567890.", "Number not recognised. Write it with the country code, e.g. 61412345678 or 6281234567890."));
    const nama = field(fd, "nama");
    if (!nama) return fail(t("Isi namanya, supaya asisten tahu siapa yang bertanya.", "Enter a name, so the assistant knows who is asking."));
    const known = findUser((await readAsisten({ withLogs: false })).users, id);
    await saveUsers([{ id: known?.id ?? id, nama, grup: known?.grup ?? [], izin: true, diperbarui_pada: "", id_wa: known?.id_wa ?? "" }]);
    return done(
      known
        ? t(`${nama} sudah ada di daftar; namanya diperbarui dan izinnya dinyalakan.`, `${nama} was already in the list; the name was updated and they are allowed again.`)
        : t(`${nama} ditambahkan.`, `${nama} added.`),
    );
  });
}

/** Change a name or phone number; the hidden id from the group stays linked (spec §17.6). */
export async function editUserAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async (t) => {
    const id = field(fd, "id");
    const { users } = await readAsisten({ withLogs: false });
    const user = users.find((u) => u.id === id);
    if (!user) return fail(t("Tidak ditemukan. Muat ulang halaman.", "Not found. Reload the page."));
    const nama = field(fd, "nama");
    if (!nama) return fail(t("Isi namanya, supaya asisten tahu siapa yang bertanya.", "Enter a name, so the assistant knows who is asking."));
    const r = editUser(user, nama, field(fd, "nomor") || user.id, users, await getLang());
    if ("error" in r) return fail(r.error);
    if (!(await replaceUser(r.row, r.save))) return fail(t("Tidak ditemukan. Muat ulang halaman.", "Not found. Reload the page."));
    if (r.remove) await deleteUser(r.remove);
    const saved = `${nama}${r.save.id === user.id ? "" : `, +${r.save.id}`}`;
    return done(
      t(
        `Tersimpan: ${saved}.${r.remove ? " Digabung dengan baris yang sudah memakai nomor itu." : ""}`,
        `Saved: ${saved}.${r.remove ? " Merged with the row that already had that number." : ""}`,
      ),
    );
  });
}

export async function setUserPermitAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async (t) => {
    const id = field(fd, "id");
    const izin = field(fd, "izin") === "ya";
    const user = (await readAsisten({ withLogs: false })).users.find((u) => u.id === id);
    if (!user) return fail(t("Tidak ditemukan. Muat ulang halaman.", "Not found. Reload the page."));
    await saveUsers([{ ...user, izin }]);
    return done(izin ? t("Izin dinyalakan.", "Access turned on.") : t("Izin dicabut. Grupnya tidak akan menambahkannya lagi.", "Access removed. The group won't add them again."));
  });
}

export async function deleteUserAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async (t) => ((await deleteUser(field(fd, "id"))) ? done(t("Dihapus dari daftar.", "Removed from the list.")) : fail(t("Tidak ditemukan.", "Not found."))));
}

export async function recordMembersAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async (t) => {
    const n = await recordGroupMembers(field(fd, "grup_id"));
    return done(
      n
        ? t(`${n} orang ditambahkan atau diperbarui.`, `${n} ${n === 1 ? "person" : "people"} added or updated.`)
        : t("Tidak ada anggota baru di riwayat grup ini.", "No new members in this group's history."),
    );
  });
}
