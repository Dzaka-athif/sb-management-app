"use server";

import { requireAdmin } from "@/lib/auth";
import { isDateStr, nowIso, todaySydney } from "@/lib/dates";
import { invalidatePiketFromAction } from "@/lib/piket/cached";
import { approveRecord, createBersihDraft, createJumatDraft, createKhotbahDraft, createLainDraft, setUnavailable } from "@/lib/piket/jobs";
import { occurrences } from "@/lib/piket/pengingat";
import { readPiket, setupPiketSheet, updateAttendance, updateRecord } from "@/lib/piket/store";

export interface ActionState {
  ok: boolean;
  message: string;
}

const fail = (message: string): ActionState => ({ ok: false, message });
const done = (message: string): ActionState => ({ ok: true, message });
const errorMessage = (err: unknown) => (err instanceof Error ? err.message : String(err));
const field = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

async function run(fn: () => Promise<ActionState>): Promise<ActionState> {
  await requireAdmin();
  try {
    const r = await fn();
    invalidatePiketFromAction();
    return r;
  } catch (err) {
    return fail(errorMessage(err));
  }
}

/** Approve a week: send every private message. */
export async function approveAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const r = await approveRecord(field(fd, "id"));
    return r.ok ? done(!r.forward ? r.message : `${r.message}\n\nJangan lupa teruskan pengumumannya ke grup.`) : fail(r.message);
  });
}

/** Mark someone unavailable for a week (or undo with unavailable=0). */
export async function markAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const r = await setUnavailable(field(fd, "id"), field(fd, "nama"), field(fd, "unavailable") !== "0");
    return r.ok ? done(r.message) : fail(r.message);
  });
}

/** Create a week's draft now instead of waiting for the cron (no WhatsApp message to the admin). */
export async function createDraftAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const kind = field(fd, "jenis");
    const date = field(fd, "tanggal");
    if (!isDateStr(date)) return fail("Tanggal tidak valid.");
    const data = await readPiket();
    const p = kind === "lain" ? data.pengingat.find((x) => x.id === field(fd, "pengingat") && x.aktif === "ya") : undefined;
    if (kind === "lain" && (!p || !occurrences(p, data.jadwalPengingat, date, date).length)) return fail("Pengingat ini tidak jatuh pada tanggal itu.");
    const d = p ? await createLainDraft(data, p, date) : kind === "jumat" ? await createJumatDraft(data, date) : kind === "bersih" ? await createBersihDraft(data, date) : null;
    if (!d) return fail("Tanggal ini sebelum tanggal mulai di tab Pengaturan.");
    if (d.created) await updateRecord(d.rec.id, { diberitahu_pada: nowIso() });
    return done(d.created ? "Draf dibuat. Cek di bawah, lalu kirim." : "Draf sudah ada.");
  });
}

export async function createKhotbahAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const month = field(fd, "bulan");
    if (!/^\d{4}-\d{2}$/.test(month)) return fail("Bulan tidak valid.");
    const d = await createKhotbahDraft(await readPiket(), month);
    if (d.created) await updateRecord(d.rec.id, { diberitahu_pada: nowIso() });
    return done(d.created ? "Pengumuman bulanan dibuat. Cek di bawah, lalu kirim." : "Pengumuman bulan ini sudah ada.");
  });
}

export async function kafarohPaidAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const ok = await updateAttendance(field(fd, "id"), { kafaroh: "lunas", kafaroh_lunas_pada: todaySydney(), catatan: "ditandai lunas oleh admin" });
    return ok ? done("Kafaroh ditandai lunas.") : fail("Data tidak ditemukan.");
  });
}

/** Set an attendance answer by hand (e.g. someone replied in the group instead of the button). */
export async function setAttendanceAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const status = field(fd, "status");
    if (!["sudah", "belum", ""].includes(status)) return fail("Status tidak valid.");
    const ok = await updateAttendance(field(fd, "id"), { status: status as "sudah" | "belum" | "" });
    return ok ? done("Disimpan.") : fail("Data tidak ditemukan.");
  });
}

export async function setupPiketSheetAction(): Promise<ActionState> {
  return run(async () => {
    const r = await setupPiketSheet();
    return done(r.length ? r.join("\n") : "Semua tab sudah ada dan terisi.");
  });
}
