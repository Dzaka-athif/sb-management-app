"use server";

import { requireAdmin } from "@/lib/auth";
import { isDateStr, nowIso, todaySydney } from "@/lib/dates";
import { getLang, getT } from "@/lib/i18n/server";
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
    const t = await getT();
    const r = await approveRecord(field(fd, "id"), await getLang());
    return r.ok ? done(!r.forward ? r.message : `${r.message}\n\n${t("Jangan lupa teruskan pengumumannya ke grup.", "Don't forget to forward the announcement to the group.")}`) : fail(r.message);
  });
}

/** Mark someone unavailable for a week (or undo with unavailable=0). */
export async function markAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const r = await setUnavailable(field(fd, "id"), field(fd, "nama"), field(fd, "unavailable") !== "0", await getLang());
    return r.ok ? done(r.message) : fail(r.message);
  });
}

/** Create a week's draft now instead of waiting for the cron (no WhatsApp message to the admin). */
export async function createDraftAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const t = await getT();
    const kind = field(fd, "jenis");
    const date = field(fd, "tanggal");
    if (!isDateStr(date)) return fail(t("Tanggal tidak valid.", "Not a valid date."));
    const data = await readPiket();
    const p = kind === "lain" ? data.pengingat.find((x) => x.id === field(fd, "pengingat") && x.aktif === "ya") : undefined;
    if (kind === "lain" && (!p || !occurrences(p, data.jadwalPengingat, date, date).length)) return fail(t("Pengingat ini tidak jatuh pada tanggal itu.", "This reminder doesn't fall on that date."));
    const d = p ? await createLainDraft(data, p, date) : kind === "jumat" ? await createJumatDraft(data, date) : kind === "bersih" ? await createBersihDraft(data, date) : null;
    if (!d) return fail(t("Tanggal ini sebelum tanggal mulai di tab Pengaturan.", "This date is before the start date on the Pengaturan tab."));
    if (d.created) await updateRecord(d.rec.id, { diberitahu_pada: nowIso() });
    return done(d.created ? t("Draf dibuat. Cek di bawah, lalu kirim.", "Draft made. Check it below, then send.") : t("Draf sudah ada.", "The draft already exists."));
  });
}

export async function createKhotbahAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const t = await getT();
    const month = field(fd, "bulan");
    if (!/^\d{4}-\d{2}$/.test(month)) return fail(t("Bulan tidak valid.", "Not a valid month."));
    const d = await createKhotbahDraft(await readPiket(), month);
    if (d.created) await updateRecord(d.rec.id, { diberitahu_pada: nowIso() });
    return done(d.created ? t("Pengumuman bulanan dibuat. Cek di bawah, lalu kirim.", "Monthly announcement made. Check it below, then send.") : t("Pengumuman bulan ini sudah ada.", "This month's announcement already exists."));
  });
}

export async function kafarohPaidAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const t = await getT();
    // i18n-ok: a note saved in the sheet.
    const ok = await updateAttendance(field(fd, "id"), { kafaroh: "lunas", kafaroh_lunas_pada: todaySydney(), catatan: "ditandai lunas oleh admin" });
    return ok ? done(t("Kafaroh ditandai lunas.", "Kafaroh marked as paid.")) : fail(t("Data tidak ditemukan.", "Not found."));
  });
}

/** Set an attendance answer by hand (e.g. someone replied in the group instead of the button). */
export async function setAttendanceAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const t = await getT();
    const status = field(fd, "status");
    if (!["sudah", "belum", ""].includes(status)) return fail(t("Status tidak valid.", "Not a valid status."));
    const ok = await updateAttendance(field(fd, "id"), { status: status as "sudah" | "belum" | "" });
    return ok ? done(t("Disimpan.", "Saved.")) : fail(t("Data tidak ditemukan.", "Not found."));
  });
}

export async function setupPiketSheetAction(): Promise<ActionState> {
  return run(async () => {
    const r = await setupPiketSheet();
    return done(r.length ? r.join("\n") : (await getT())("Semua tab sudah ada dan terisi.", "All tabs are there and filled in."));
  });
}
