"use server";

import { refresh } from "next/cache";
import { simulateGroupRequest } from "@/lib/asisten/handle";
import { IMAGE_TYPES, type LoadedImage } from "@/lib/asisten/media";
import { DEFAULT_RIWAYAT, MAX_RIWAYAT, idDigits } from "@/lib/asisten/schema";
import {
  addNote,
  clearHistory,
  deleteCalendar,
  deleteNote,
  forgetGroup,
  readAsisten,
  registerGroup,
  saveSettings,
  setupAsistenTabs,
  updateGroup,
} from "@/lib/asisten/store";
import { requireAdmin } from "@/lib/auth";
import { createDemoGateway } from "@/lib/gateway/demo";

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

export async function saveGroupAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const id = field(fd, "id");
    const riwayat = Number(field(fd, "riwayat") || DEFAULT_RIWAYAT);
    if (!Number.isFinite(riwayat) || riwayat < 0 || riwayat > MAX_RIWAYAT) return fail(`Jumlah pesan yang diingat harus 0 sampai ${MAX_RIWAYAT}.`);
    const ok = await updateGroup(id, {
      nama: field(fd, "nama"),
      aktif: fd.get("aktif") === "on",
      siapa: field(fd, "siapa") === "semua" ? "semua" : "admin",
      riwayat: Math.round(riwayat),
      instruksi: field(fd, "instruksi").slice(0, 2000),
    });
    if (!ok) return fail("Grup tidak ditemukan. Muat ulang halaman.");
    if (riwayat === 0) await clearHistory(id);
    return done("Tersimpan.");
  });
}

export async function addGroupAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const id = field(fd, "id");
    if (!/^[\d-]+@g\.us$/.test(id)) return fail('Id grup berakhiran "@g.us", mis. 120363012345678901@g.us.');
    const data = await readAsisten({ withLogs: false });
    if (data.groups.some((g) => g.id === id)) return fail("Grup ini sudah ada di daftar.");
    await registerGroup(id, field(fd, "nama"));
    return done("Grup ditambahkan (belum aktif). Nyalakan di bawah bila sudah siap.");
  });
}

export async function forgetGroupAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await forgetGroup(field(fd, "id"));
    return done("Grup dihapus dari daftar.");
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
    let image: LoadedImage | null = null;
    if (file instanceof File && file.size > 0) {
      const mime = IMAGE_TYPES.find((t) => t === file.type);
      if (!mime) return fail("Gambar harus JPG, PNG, WebP atau GIF.");
      if (file.size > 3.5 * 1024 * 1024) return fail("Gambar terlalu besar (maks. 3,5 MB).");
      image = { bytes: new Uint8Array(await file.arrayBuffer()), mime };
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
