"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { frequencyChangeEffectiveDate, immediateFrequencyChange, oldDebtStatus } from "@/lib/billing/engine";
import { invalidateFromAction } from "@/lib/db/cached";
import { parseMoney } from "@/lib/db/schema";
import {
  addRenter,
  addRoom,
  ensureSchema,
  readSnapshot,
  updatePayment,
  updateRenter,
  updateRoom,
} from "@/lib/db/store";
import { isDateStr, nextMondayOnOrAfter, todaySydney } from "@/lib/dates";
import { formatMoney } from "@/lib/format";
import { approvePayment, recordApprovedPayment, rejectPayment, resendPaymentNotices, sendPaymentInfo, setPaymentPurpose } from "@/lib/payments";
import { env } from "@/lib/env";
import { normalizePhone } from "@/lib/phone";
import { regenerateRekap } from "@/lib/rekap";
import { runReminderJob, sendOldDebtReminderNow, sendReminderNow } from "@/lib/reminders";
import { createMissingTemplates, syncTemplateTexts } from "@/lib/whatsapp/templates";
import { FREQUENCIES, FREQUENCY_LABEL, HOUSES, PAYMENT_PURPOSES, PAYMENT_PURPOSE_LABEL, type PaymentPurpose, type Renter } from "@/lib/types";

export interface ActionState {
  ok: boolean;
  message: string;
}

const fail = (message: string): ActionState => ({ ok: false, message });
const done = (message: string): ActionState => ({ ok: true, message });

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

const money = z
  .string()
  .transform((s, ctx) => {
    const n = parseMoney(s);
    if (n === null) {
      ctx.addIssue({ code: "custom", message: "Jumlah harus berupa angka" });
      return z.NEVER;
    }
    return n;
  });
const date = z.string().refine((s) => isDateStr(s), "Tanggal tidak valid");
const optDate = z
  .string()
  .optional()
  .transform((s) => (s ? s : null))
  .refine((s) => s === null || isDateStr(s), "Tanggal tidak valid");

function fd(formData: FormData) {
  return Object.fromEntries([...formData.entries()].map(([k, v]) => [k, typeof v === "string" ? v.trim() : v]));
}

function firstIssue(e: z.ZodError): string {
  const i = e.issues[0];
  return `${i.path.join(".") || "Input"}: ${i.message}`;
}

function parsePurpose(v: FormDataEntryValue | null): PaymentPurpose | undefined {
  const s = String(v ?? "");
  return (PAYMENT_PURPOSES as readonly string[]).includes(s) ? (s as PaymentPurpose) : undefined;
}

/** Remaining old debt for a renter, or null if they have none. */
async function oldDebtRemaining(renterId: string): Promise<number | null> {
  const snap = await readSnapshot();
  const renter = snap.renters.find((r) => r.id === renterId);
  if (!renter) return null;
  return oldDebtStatus(renter, snap.payments)?.remaining ?? null;
}

// ---------------- Approval queue ----------------

export async function approveAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const rawAmount = String(formData.get("jumlah") ?? "").trim();
  const amount = rawAmount ? parseMoney(rawAmount) : undefined;
  if (rawAmount && (amount === null || amount === undefined || amount <= 0)) return fail("Jumlah tidak valid");
  const rawPart = String(formData.get("utang") ?? "").trim();
  const part = rawPart ? parseMoney(rawPart) : undefined;
  if (rawPart && (part === null || part === undefined || part < 0)) return fail("Bagian tunggakan lama tidak valid");
  try {
    const r = await approvePayment(id, amount ?? undefined, part ?? undefined);
    invalidateFromAction();
    const what =
      r.oldDebtPart <= 0
        ? formatMoney(r.payment.jumlah)
        : r.payment.untuk === "utang_lama"
          ? `${formatMoney(r.payment.jumlah)} (tunggakan lama)`
          : `${formatMoney(r.payment.jumlah)} sewa + ${formatMoney(r.oldDebtPart)} tunggakan lama`;
    return done(`Disetujui: ${what} dari ${r.renter.nama}. ${r.receiptSent ? "Kuitansi terkirim." : "Kuitansi tidak terkirim."}`);
  } catch (err) {
    return fail(errorMessage(err));
  }
}

export async function rejectAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  try {
    const r = await rejectPayment(id, String(formData.get("catatan") ?? "") || undefined);
    invalidateFromAction();
    return done(`Ditolak. ${r.renter.nama} sudah diberi tahu untuk menghubungi pengurus.`);
  } catch (err) {
    return fail(errorMessage(err));
  }
}

// ---------------- Record payment ----------------

const paymentSchema = z.object({
  penyewa_id: z.string().min(1, "Pilih penyewa"),
  jumlah: money.refine((n) => n > 0, "Jumlah harus lebih dari 0"),
  tanggal_bayar: date,
  metode: z.enum(["tunai", "transfer"]),
  catatan: z.string().optional().default(""),
  kirim_kuitansi: z.string().optional(),
  untuk: z.enum(PAYMENT_PURPOSES).optional().default("sewa"),
});

export async function recordPaymentAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const parsed = paymentSchema.safeParse(fd(formData));
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const v = parsed.data;
  if (v.untuk === "utang_lama") {
    const remaining = await oldDebtRemaining(v.penyewa_id);
    if (!remaining) return fail("Penyewa ini tidak punya tunggakan lama. Isi dulu kolom Tunggakan lama di data penyewa.");
    if (v.jumlah > remaining) return fail(`Jumlah melebihi sisa tunggakan lama (${formatMoney(remaining)}).`);
  }
  try {
    const r = await recordApprovedPayment({
      purpose: v.untuk,
      renterId: v.penyewa_id,
      amount: v.jumlah,
      date: v.tanggal_bayar,
      method: v.metode,
      source: "web",
      note: v.catatan,
      sendReceipt: v.kirim_kuitansi === "on",
    });
    invalidateFromAction();
    return done(
      `Tercatat: ${formatMoney(v.jumlah)} (${v.metode}${v.untuk === "utang_lama" ? ", tunggakan lama" : ""}) dari ${r.renter.nama}.${v.kirim_kuitansi === "on" ? (r.receiptSent ? " Kuitansi terkirim." : " Kuitansi tidak terkirim.") : ""}`,
    );
  } catch (err) {
    return fail(errorMessage(err));
  }
}

/** Move an approved payment between rent and old debt. */
export async function setPaymentPurposeAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const purpose = parsePurpose(formData.get("untuk"));
  if (!purpose) return fail("Tujuan pembayaran tidak valid");
  try {
    const r = await setPaymentPurpose(id, purpose);
    invalidateFromAction();
    return done(`${formatMoney(r.payment.jumlah)} sekarang dihitung untuk ${PAYMENT_PURPOSE_LABEL[purpose].toLowerCase()}.`);
  } catch (err) {
    return fail(errorMessage(err));
  }
}

/** Re-send a payment's receipt (marked updated) to the renter and the notice to admins. */
export async function resendReceiptAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  try {
    const r = await resendPaymentNotices(String(formData.get("id") ?? ""));
    invalidateFromAction();
    return r.receiptSent
      ? done(`Kuitansi baru terkirim ke ${r.renter.nama}; pemberitahuan dikirim ulang ke pengurus.`)
      : fail(`Kuitansi ke ${r.renter.nama} tidak terkirim${r.renter.no_wa ? "" : " (tidak ada nomor WA)"}.`);
  } catch (err) {
    return fail(errorMessage(err));
  }
}

/** Send one payment's "Pembayaran diterima" notice to the ticked notify-only numbers. */
export async function sendPaymentInfoAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  try {
    const phones = formData.getAll("phone").map(String);
    const r = await sendPaymentInfo(String(formData.get("id") ?? ""), phones);
    const name = (p: string) => env.contactNames.get(p) ?? `+${p}`;
    const ok = r.sent.filter((x) => x.ok).map((x) => name(x.phone));
    const bad = r.sent.filter((x) => !x.ok).map((x) => name(x.phone));
    invalidateFromAction();
    return bad.length
      ? fail(`Gagal ke ${bad.join(", ")}${ok.length ? `; terkirim ke ${ok.join(", ")}` : ""}.`)
      : done(`Info pembayaran ${r.renter.nama} terkirim ke ${ok.join(", ")}.`);
  } catch (err) {
    return fail(errorMessage(err));
  }
}

/** Cancel a mistaken payment (kept in the sheet as "ditolak" for audit). */
export async function cancelPaymentAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const snap = await readSnapshot();
  const p = snap.payments.find((x) => x.id === id);
  if (!p) return fail("Pembayaran tidak ditemukan");
  await updatePayment(id, {
    status: "ditolak",
    catatan: [p.catatan, `dibatalkan admin ${todaySydney()}`].filter(Boolean).join(" | "),
  });
  await regenerateRekap().catch((e) => console.error(e));
  invalidateFromAction();
  return done(`Pembayaran ${formatMoney(p.jumlah)} tanggal ${p.tanggal_bayar} dibatalkan.`);
}

// ---------------- Rooms ----------------

const roomSchema = z.object({
  id: z.string().optional(),
  rumah: z.enum(HOUSES),
  nama_kamar: z.string().min(1, "Nama kamar wajib diisi"),
  tarif_mingguan: money.refine((n) => n >= 0, "Tarif tidak valid"),
  catatan: z.string().optional().default(""),
});

export async function saveRoomAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const parsed = roomSchema.safeParse(fd(formData));
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const { id, ...room } = parsed.data;
  if (id) {
    if (!(await updateRoom(id, room))) return fail("Kamar tidak ditemukan");
  } else {
    await addRoom(room);
  }
  invalidateFromAction();
  return done(id ? "Kamar diperbarui." : "Kamar ditambahkan.");
}

// ---------------- Renters ----------------

const renterSchema = z.object({
  id: z.string().optional(),
  nama: z.string().min(1, "Nama wajib diisi"),
  sapaan: z.string().min(1).default("Bapak"),
  no_wa: z
    .string()
    .transform((s) => normalizePhone(s))
    .refine((s) => s === "" || /^\d{8,15}$/.test(s), "Nomor WA tidak valid (contoh: 61412345678)"),
  kamar_id: z.string().min(1, "Pilih kamar"),
  tarif_mingguan: z.string().optional(),
  frekuensi: z.enum(FREQUENCIES),
  tanggal_masuk: date,
  mulai_tagih: optDate,
  saldo_awal: z.string().optional(),
  utang_lama: z.string().optional(),
  bahasa: z.enum(["id", "en"]).optional().default("id"),
  catatan: z.string().optional().default(""),
  frekuensi_segera: z.string().optional(),
});

export async function saveRenterAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const parsed = renterSchema.safeParse(fd(formData));
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const v = parsed.data;
  const snap = await readSnapshot();
  const room = snap.rooms.find((r) => r.id === v.kamar_id);
  if (!room) return fail("Kamar tidak ditemukan");

  const tarif = v.tarif_mingguan ? parseMoney(v.tarif_mingguan) : room.tarif_mingguan;
  if (tarif === null || tarif < 0) return fail("Tarif tidak valid");
  const saldo = v.saldo_awal ? parseMoney(v.saldo_awal) : 0;
  if (saldo === null) return fail("Saldo awal harus berupa angka (negatif = masih berutang)");
  const utangLama = v.utang_lama ? parseMoney(v.utang_lama) : 0;
  if (utangLama === null || utangLama < 0) return fail("Tunggakan lama harus berupa angka positif (contoh: 200)");

  const mulai = nextMondayOnOrAfter(v.mulai_tagih ?? v.tanggal_masuk);
  const dupPhone = v.no_wa && snap.renters.find((r) => r.no_wa === v.no_wa && r.id !== v.id && r.status === "aktif");

  if (v.id) {
    const existing = snap.renters.find((r) => r.id === v.id);
    if (!existing) return fail("Penyewa tidak ditemukan");
    const patch: Partial<Renter> = {
      nama: v.nama,
      sapaan: v.sapaan,
      no_wa: v.no_wa,
      kamar_id: v.kamar_id,
      tarif_mingguan: tarif,
      tanggal_masuk: v.tanggal_masuk,
      mulai_tagih: mulai,
      saldo_awal: saldo,
      utang_lama: utangLama,
      bahasa: v.bahasa,
      catatan: v.catatan,
    };
    let freqNote = "";
    if (v.frekuensi_segera === "1") {
      // §4.3 "berlaku segera": the current period is re-cut under the new frequency now.
      // Use the edited billing start so both changes are applied together.
      const change = immediateFrequencyChange({ ...existing, mulai_tagih: mulai }, v.frekuensi, todaySydney());
      if (change) {
        Object.assign(patch, change);
        freqNote = ` Frekuensi ${FREQUENCY_LABEL[v.frekuensi]} berlaku segera${change.frekuensi_berlaku_mulai ? ` (mulai ${change.frekuensi_berlaku_mulai})` : ""}.`;
      }
    } else if (v.frekuensi !== existing.frekuensi) {
      // §4.3: the current period finishes under the old frequency.
      const effective = frequencyChangeEffectiveDate(existing, todaySydney());
      patch.frekuensi = v.frekuensi;
      patch.frekuensi_sebelumnya = existing.frekuensi;
      patch.frekuensi_berlaku_mulai = effective;
      freqNote = ` Frekuensi baru berlaku mulai ${effective}.`;
    }
    await updateRenter(v.id, patch);
    await regenerateRekap().catch((e) => console.error(e));
    invalidateFromAction();
    return done(
      `Data ${v.nama} diperbarui.${freqNote}${dupPhone ? ` Perhatian: nomor WA sama dengan ${dupPhone.nama}.` : ""}`,
    );
  }

  await addRenter({
    nama: v.nama,
    sapaan: v.sapaan,
    no_wa: v.no_wa,
    kamar_id: v.kamar_id,
    tarif_mingguan: tarif,
    frekuensi: v.frekuensi,
    frekuensi_sebelumnya: null,
    frekuensi_berlaku_mulai: null,
    tanggal_masuk: v.tanggal_masuk,
    mulai_tagih: mulai,
    tanggal_keluar: null,
    saldo_awal: saldo,
    utang_lama: utangLama,
    bahasa: v.bahasa,
    status: "aktif",
    catatan: v.catatan,
  });
  await regenerateRekap().catch((e) => console.error(e));
  invalidateFromAction();
  return done(
    `${v.nama} ditambahkan. Mulai ditagih ${mulai}.${dupPhone ? ` Perhatian: nomor WA sama dengan ${dupPhone.nama}.` : ""}`,
  );
}

export async function moveOutAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const tanggal = String(formData.get("tanggal_keluar") ?? "");
  const undo = formData.get("batal") === "1";
  if (undo) {
    await updateRenter(id, { tanggal_keluar: null, status: "aktif" });
    await regenerateRekap().catch((e) => console.error(e));
    invalidateFromAction();
    return done("Status keluar dibatalkan. Penyewa aktif kembali.");
  }
  if (!isDateStr(tanggal)) return fail("Tanggal keluar tidak valid");
  // Status becomes "keluar" now if the date has passed; otherwise the engine
  // treats them as moved out automatically after that date.
  const status = tanggal <= todaySydney() ? "keluar" : "aktif";
  if (!(await updateRenter(id, { tanggal_keluar: tanggal, status }))) return fail("Penyewa tidak ditemukan");
  await regenerateRekap().catch((e) => console.error(e));
  invalidateFromAction();
  return done(`Tanggal keluar disimpan (${tanggal}). Tagihan berhenti setelah minggu tersebut.`);
}

export async function sendReminderAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  try {
    const r = await sendReminderNow(String(formData.get("id") ?? ""));
    invalidateFromAction();
    return r.ok ? done(r.message) : fail(r.message);
  } catch (err) {
    return fail(errorMessage(err));
  }
}

export async function sendOldDebtReminderAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  try {
    const r = await sendOldDebtReminderNow(String(formData.get("id") ?? ""));
    invalidateFromAction();
    return r.ok ? done(r.message) : fail(r.message);
  } catch (err) {
    return fail(errorMessage(err));
  }
}

// ---------------- Setup & maintenance ----------------

export async function setupSchemaAction(): Promise<ActionState> {
  await requireAdmin();
  try {
    const result = await ensureSchema();
    await regenerateRekap();
    invalidateFromAction();
    return done(result.length ? result.join("\n") : "Semua tab sudah sesuai. Rekap diperbarui.");
  } catch (err) {
    return fail(errorMessage(err));
  }
}

export async function createTemplatesAction(): Promise<ActionState> {
  await requireAdmin();
  try {
    const results = await createMissingTemplates();
    refresh();
    const failed = results.filter((r) => r.result.startsWith("gagal"));
    const summary = results.map((r) => `${r.name} (${r.language}): ${r.result}`).join("; ");
    return failed.length ? fail(summary) : done(summary || "Semua template sudah ada.");
  } catch (err) {
    return fail(errorMessage(err));
  }
}

export async function syncTemplatesAction(): Promise<ActionState> {
  await requireAdmin();
  try {
    const results = await syncTemplateTexts();
    refresh();
    const summary = results.map((r) => `${r.name} (${r.language}): ${r.result}`).join("; ");
    return results.some((r) => r.result.startsWith("gagal")) ? fail(summary) : done(summary || "Semua template sudah sama dengan teks dan link bot.");
  } catch (err) {
    return fail(errorMessage(err));
  }
}

export async function regenerateRekapAction(): Promise<ActionState> {
  await requireAdmin();
  try {
    await regenerateRekap();
    return done("Tab Rekap Mingguan diperbarui.");
  } catch (err) {
    return fail(errorMessage(err));
  }
}

export async function runRemindersAction(): Promise<ActionState> {
  await requireAdmin();
  try {
    const r = await runReminderJob({});
    invalidateFromAction();
    return done(
      [
        `Tanggal: ${r.date}`,
        `Terkirim: ${r.sent.length}`,
        `Gagal: ${r.failed.length}`,
        `Dilewati: ${r.skipped.length}`,
        `Ringkasan admin: ${r.digestSent ? "terkirim" : "tidak"}`,
        `Tunggakan lama (tanggal 1): ${r.oldDebt.sent.length} terkirim, ${r.oldDebt.failed.length} gagal`,
      ].join("\n"),
    );
  } catch (err) {
    return fail(errorMessage(err));
  }
}
