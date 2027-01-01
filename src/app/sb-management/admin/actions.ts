"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { frequencyChangeEffectiveDate, immediateFrequencyChange, oldDebtStatus } from "@/lib/billing/engine";
import { cashHeld, sumMoney } from "@/lib/cash";
import { invalidateFromAction } from "@/lib/db/cached";
import { parseMoney } from "@/lib/db/schema";
import {
  addCashHandover,
  addOtherCash,
  addRenter,
  addRoom,
  cancelCashHandover,
  cancelOtherCash,
  ensureSchema,
  readCash,
  readSnapshot,
  updatePayment,
  updateRenter,
  updateRoom,
} from "@/lib/db/store";
import { isDateStr, nextMondayOnOrAfter, todaySydney } from "@/lib/dates";
import { formatDate, formatMoney } from "@/lib/format";
import { getT } from "@/lib/i18n/server";
import type { Translate } from "@/lib/i18n/shared";
import { checkKeys } from "@/lib/key-check";
import { approvePayment, recordApprovedPayment, rejectPayment, resendPaymentNotices, sendPaymentInfo, setPaymentPurpose } from "@/lib/payments";
import { env } from "@/lib/env";
import { normalizePhone } from "@/lib/phone";
import { regenerateRekap } from "@/lib/rekap";
import { runReminderJob, sendOldDebtReminderNow, sendReminderNow } from "@/lib/reminders";
import { createMissingTemplates, syncTemplateTexts } from "@/lib/whatsapp/templates";
import { FREQUENCIES, frequencyLabel, HOUSES, PAYMENT_PURPOSES, PAYMENT_PURPOSE_LABEL, type PaymentPurpose, type Renter } from "@/lib/types";

export interface ActionState {
  ok: boolean;
  message: string;
}

const fail = (message: string): ActionState => ({ ok: false, message });
const done = (message: string): ActionState => ({ ok: true, message });

/** English for the messages of the lib code shared with the bot (payments, reminders, templates, Sheet setup), which are written in Indonesian. */
const LIB_EN: [RegExp, string][] = [
  [/^Pilih minimal satu nomor pemberitahuan$/, "Tick at least one number"],
  [/^Pembayaran tidak ditemukan$/, "Payment not found"],
  [/^Penyewa tidak ditemukan$/, "Renter not found"],
  [/^Pembayaran (sudah )?disetujui$/, "This payment is already approved"],
  [/^Pembayaran (sudah )?ditolak$/, "This payment was already rejected or cancelled"],
  [/^Pembayaran menunggu$/, "This payment is still awaiting verification"],
  [/^Hanya pembayaran yang sudah disetujui yang bisa dipindah$/, "Only approved payments can be moved"],
  [/^Nomor WhatsApp penyewa kosong$/, "This renter has no WhatsApp number"],
  [/^Penyewa sudah keluar$/, "This renter has moved out"],
  [/^Tidak ada tunggakan, jadi tidak ada pengingat yang dikirim$/, "Nothing is overdue, so no reminder was sent"],
  [/^Tidak ada sisa tunggakan lama$/, "No old arrears left"],
  [/^Pengingat terkirim ke (.+)\.$/, "Reminder sent to $1."],
  [/^Pengingat tunggakan lama \((.+)\) terkirim ke (.+)\.$/, "Old arrears reminder ($1) sent to $2."],
  [/^Pengingat gagal terkirim: tanpa keterangan$/, "The reminder wasn't sent: no reason given"],
  [/^Pengingat gagal terkirim: /, "The reminder wasn't sent: "],
  [/^sudah ada \(/, "already there ("],
  [/^dikirim \(/, "submitted ("],
  [/^diubah, menunggu review Meta$/, "changed, awaiting Meta review"],
  [/^gagal: /, "failed: "],
  [/^Tab dibuat: /, "Tab created: "],
  [/^Kolom baru ditambahkan: /, "New columns added: "],
  [/^Header ditulis: /, "Header written: "],
  [
    /^PERINGATAN: header tab (.+) tidak sesuai urutan yang diharapkan \((.+)\)\. Tidak diubah — mohon periksa manual\.$/,
    "WARNING: the header of tab $1 isn't in the expected order ($2). Not changed. Please check it by hand.",
  ],
];

function libText(message: string, t: Translate): string {
  const [pattern, en] = LIB_EN.find(([p]) => p.test(message)) ?? [];
  return t(message, pattern && en ? message.replace(pattern, en) : message);
}

function errorMessage(err: unknown, t: Translate): string {
  return libText(err instanceof Error ? err.message : String(err), t);
}

const money = (t: Translate) => z
  .string()
  .transform((s, ctx) => {
    const n = parseMoney(s);
    if (n === null) {
      ctx.addIssue({ code: "custom", message: t("Jumlah harus berupa angka", "The amount must be a number") });
      return z.NEVER;
    }
    return n;
  });
const date = (t: Translate) => z.string().refine((s) => isDateStr(s), t("Tanggal tidak valid", "This date isn't valid"));
const optDate = (t: Translate) => z
  .string()
  .optional()
  .transform((s) => (s ? s : null))
  .refine((s) => s === null || isDateStr(s), t("Tanggal tidak valid", "This date isn't valid"));

function fd(formData: FormData) {
  return Object.fromEntries([...formData.entries()].map(([k, v]) => [k, typeof v === "string" ? v.trim() : v]));
}

/** The form fields (named after the Sheet's columns), in English. */
const FIELD_EN: Record<string, string> = {
  penyewa_id: "Renter",
  jumlah: "Amount",
  tanggal_bayar: "Payment date",
  tanggal: "Date",
  penerima: "Transferred to",
  metode: "Method",
  untuk: "For",
  rumah: "House",
  nama_kamar: "Room name",
  tarif_mingguan: "Weekly rate",
  nama: "Full name",
  sapaan: "Title",
  no_wa: "WhatsApp number",
  kamar_id: "Room",
  frekuensi: "Payment frequency",
  tanggal_masuk: "Move-in date",
  mulai_tagih: "Billing starts",
  bahasa: "Message language",
  catatan: "Notes",
};

function firstIssue(e: z.ZodError, t: Translate): string {
  const i = e.issues[0];
  const field = i.path.join(".") || "Input";
  return `${t(field, FIELD_EN[field] ?? field)}: ${i.message}`;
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
  const t = await getT();
  const id = String(formData.get("id") ?? "");
  const rawAmount = String(formData.get("jumlah") ?? "").trim();
  const amount = rawAmount ? parseMoney(rawAmount) : undefined;
  if (rawAmount && (amount === null || amount === undefined || amount <= 0)) return fail(t("Jumlah tidak valid", "This amount isn't valid"));
  const rawPart = String(formData.get("utang") ?? "").trim();
  const part = rawPart ? parseMoney(rawPart) : undefined;
  if (rawPart && (part === null || part === undefined || part < 0)) return fail(t("Bagian tunggakan lama tidak valid", "The part for old arrears isn't valid"));
  try {
    const r = await approvePayment(id, amount ?? undefined, part ?? undefined);
    invalidateFromAction();
    const what =
      r.oldDebtPart <= 0
        ? formatMoney(r.payment.jumlah)
        : r.payment.untuk === "utang_lama"
          ? t(`${formatMoney(r.payment.jumlah)} (tunggakan lama)`, `${formatMoney(r.payment.jumlah)} (old arrears)`)
          : t(
              `${formatMoney(r.payment.jumlah)} sewa + ${formatMoney(r.oldDebtPart)} tunggakan lama`,
              `${formatMoney(r.payment.jumlah)} rent + ${formatMoney(r.oldDebtPart)} old arrears`,
            );
    const receipt = r.receiptSent ? t("Kuitansi terkirim.", "Receipt sent.") : t("Kuitansi tidak terkirim.", "The receipt wasn't sent.");
    return done(t(`Disetujui: ${what} dari ${r.renter.nama}. ${receipt}`, `Approved: ${what} from ${r.renter.nama}. ${receipt}`));
  } catch (err) {
    return fail(errorMessage(err, t));
  }
}

export async function rejectAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const t = await getT();
  const id = String(formData.get("id") ?? "");
  try {
    const r = await rejectPayment(id, String(formData.get("catatan") ?? "") || undefined);
    invalidateFromAction();
    return done(
      t(`Ditolak. ${r.renter.nama} sudah diberi tahu untuk menghubungi pengurus.`, `Rejected. ${r.renter.nama} has been told to contact the committee.`),
    );
  } catch (err) {
    return fail(errorMessage(err, t));
  }
}

// ---------------- Record payment ----------------

const paymentSchema = (t: Translate) => z.object({
  penyewa_id: z.string().min(1, t("Pilih penyewa", "Choose a renter")),
  jumlah: money(t).refine((n) => n > 0, t("Jumlah harus lebih dari 0", "The amount must be more than 0")),
  tanggal_bayar: date(t),
  metode: z.enum(["tunai", "transfer"]),
  catatan: z.string().optional().default(""),
  kirim_kuitansi: z.string().optional(),
  untuk: z.enum(PAYMENT_PURPOSES).optional().default("sewa"),
});

export async function recordPaymentAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const t = await getT();
  const parsed = paymentSchema(t).safeParse(fd(formData));
  if (!parsed.success) return fail(firstIssue(parsed.error, t));
  const v = parsed.data;
  if (v.untuk === "utang_lama") {
    const remaining = await oldDebtRemaining(v.penyewa_id);
    if (!remaining) {
      return fail(
        t(
          "Penyewa ini tidak punya tunggakan lama. Isi dulu kolom Tunggakan lama di data penyewa.",
          "This renter has no old arrears. Fill in Old arrears in the renter's details first.",
        ),
      );
    }
    if (v.jumlah > remaining) {
      return fail(t(`Jumlah melebihi sisa tunggakan lama (${formatMoney(remaining)}).`, `The amount is more than the old arrears left (${formatMoney(remaining)}).`));
    }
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
    const receipt =
      v.kirim_kuitansi !== "on" ? "" : r.receiptSent ? t(" Kuitansi terkirim.", " Receipt sent.") : t(" Kuitansi tidak terkirim.", " The receipt wasn't sent.");
    return done(
      t(
        `Tercatat: ${formatMoney(v.jumlah)} (${v.metode}${v.untuk === "utang_lama" ? ", tunggakan lama" : ""}) dari ${r.renter.nama}.${receipt}`,
        `Recorded: ${formatMoney(v.jumlah)} (${v.metode === "tunai" ? "cash" : "transfer"}${v.untuk === "utang_lama" ? ", old arrears" : ""}) from ${r.renter.nama}.${receipt}`,
      ),
    );
  } catch (err) {
    return fail(errorMessage(err, t));
  }
}

/** Move an approved payment between rent and old debt. */
export async function setPaymentPurposeAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const t = await getT();
  const id = String(formData.get("id") ?? "");
  const purpose = parsePurpose(formData.get("untuk"));
  if (!purpose) return fail(t("Tujuan pembayaran tidak valid", "Choose what the payment is for"));
  try {
    const r = await setPaymentPurpose(id, purpose);
    invalidateFromAction();
    return done(
      t(
        `${formatMoney(r.payment.jumlah)} sekarang dihitung untuk ${PAYMENT_PURPOSE_LABEL[purpose].toLowerCase()}.`,
        `${formatMoney(r.payment.jumlah)} now counts towards ${purpose === "utang_lama" ? "old arrears" : "rent"}.`,
      ),
    );
  } catch (err) {
    return fail(errorMessage(err, t));
  }
}

/** Re-send a payment's receipt (marked updated) to the renter and the notice to admins. */
export async function resendReceiptAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const t = await getT();
  try {
    const r = await resendPaymentNotices(String(formData.get("id") ?? ""));
    invalidateFromAction();
    return r.receiptSent
      ? done(
          t(
            `Kuitansi baru terkirim ke ${r.renter.nama}; pemberitahuan dikirim ulang ke pengurus.`,
            `New receipt sent to ${r.renter.nama}; the notice was sent to the committee again.`,
          ),
        )
      : fail(
          t(
            `Kuitansi ke ${r.renter.nama} tidak terkirim${r.renter.no_wa ? "" : " (tidak ada nomor WA)"}.`,
            `The receipt to ${r.renter.nama} wasn't sent${r.renter.no_wa ? "" : " (no WhatsApp number)"}.`,
          ),
        );
  } catch (err) {
    return fail(errorMessage(err, t));
  }
}

/** Send one payment's "Pembayaran diterima" notice to the ticked notify-only numbers. */
export async function sendPaymentInfoAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const t = await getT();
  try {
    const phones = formData.getAll("phone").map(String);
    const r = await sendPaymentInfo(String(formData.get("id") ?? ""), phones);
    const name = (p: string) => env.contactNames.get(p) ?? `+${p}`;
    const ok = r.sent.filter((x) => x.ok).map((x) => name(x.phone));
    const bad = r.sent.filter((x) => !x.ok).map((x) => name(x.phone));
    invalidateFromAction();
    return bad.length
      ? fail(
          t(
            `Gagal ke ${bad.join(", ")}${ok.length ? `; terkirim ke ${ok.join(", ")}` : ""}.`,
            `Failed to reach ${bad.join(", ")}${ok.length ? `; sent to ${ok.join(", ")}` : ""}.`,
          ),
        )
      : done(t(`Info pembayaran ${r.renter.nama} terkirim ke ${ok.join(", ")}.`, `Payment notice for ${r.renter.nama} sent to ${ok.join(", ")}.`));
  } catch (err) {
    return fail(errorMessage(err, t));
  }
}

/** Cancel a mistaken payment (kept in the sheet as "ditolak" for audit). */
export async function cancelPaymentAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const t = await getT();
  const id = String(formData.get("id") ?? "");
  const snap = await readSnapshot();
  const p = snap.payments.find((x) => x.id === id);
  if (!p) return fail(t("Pembayaran tidak ditemukan", "Payment not found"));
  await updatePayment(id, {
    status: "ditolak",
    catatan: [p.catatan, `dibatalkan admin ${todaySydney()}`].filter(Boolean).join(" | "),
  });
  await regenerateRekap().catch((e) => console.error(e));
  invalidateFromAction();
  return done(
    t(
      `Pembayaran ${formatMoney(p.jumlah)} tanggal ${p.tanggal_bayar} dibatalkan.`,
      `Payment of ${formatMoney(p.jumlah)} on ${formatDate(p.tanggal_bayar, "en")} cancelled.`,
    ),
  );
}

// ---------------- Rooms ----------------

const roomSchema = (t: Translate) => z.object({
  id: z.string().optional(),
  rumah: z.enum(HOUSES),
  nama_kamar: z.string().min(1, t("Nama kamar wajib diisi", "Enter a room name")),
  tarif_mingguan: money(t).refine((n) => n >= 0, t("Tarif tidak valid", "This rate isn't valid")),
  catatan: z.string().optional().default(""),
});

export async function saveRoomAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const t = await getT();
  const parsed = roomSchema(t).safeParse(fd(formData));
  if (!parsed.success) return fail(firstIssue(parsed.error, t));
  const { id, ...room } = parsed.data;
  if (id) {
    if (!(await updateRoom(id, room))) return fail(t("Kamar tidak ditemukan", "Room not found"));
  } else {
    await addRoom(room);
  }
  invalidateFromAction();
  return done(id ? t("Kamar diperbarui.", "Room updated.") : t("Kamar ditambahkan.", "Room added."));
}

// ---------------- Renters ----------------

const renterSchema = (t: Translate) => z.object({
  id: z.string().optional(),
  nama: z.string().min(1, t("Nama wajib diisi", "Enter a name")),
  sapaan: z.string().min(1).default("Bapak"),
  no_wa: z
    .string()
    .transform((s) => normalizePhone(s))
    .refine((s) => s === "" || /^\d{8,15}$/.test(s), t("Nomor WA tidak valid (contoh: 61412345678)", "This number isn't valid (example: 61412345678)")),
  kamar_id: z.string().min(1, t("Pilih kamar", "Choose a room")),
  tarif_mingguan: z.string().optional(),
  frekuensi: z.enum(FREQUENCIES),
  tanggal_masuk: date(t),
  mulai_tagih: optDate(t),
  saldo_awal: z.string().optional(),
  utang_lama: z.string().optional(),
  bahasa: z.enum(["id", "en"]).optional().default("id"),
  catatan: z.string().optional().default(""),
  frekuensi_segera: z.string().optional(),
});

export async function saveRenterAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const t = await getT();
  const parsed = renterSchema(t).safeParse(fd(formData));
  if (!parsed.success) return fail(firstIssue(parsed.error, t));
  const v = parsed.data;
  const snap = await readSnapshot();
  const room = snap.rooms.find((r) => r.id === v.kamar_id);
  if (!room) return fail(t("Kamar tidak ditemukan", "Room not found"));

  const tarif = v.tarif_mingguan ? parseMoney(v.tarif_mingguan) : room.tarif_mingguan;
  if (tarif === null || tarif < 0) return fail(t("Tarif tidak valid", "This rate isn't valid"));
  const saldo = v.saldo_awal ? parseMoney(v.saldo_awal) : 0;
  if (saldo === null) return fail(t("Saldo awal harus berupa angka (negatif = masih berutang)", "The opening balance must be a number (negative = still owes)"));
  const utangLama = v.utang_lama ? parseMoney(v.utang_lama) : 0;
  if (utangLama === null || utangLama < 0) return fail(t("Tunggakan lama harus berupa angka positif (contoh: 200)", "Old arrears must be a positive number (example: 200)"));

  const mulai = nextMondayOnOrAfter(v.mulai_tagih ?? v.tanggal_masuk);
  const dupPhone = v.no_wa && snap.renters.find((r) => r.no_wa === v.no_wa && r.id !== v.id && r.status === "aktif");
  const dupNote = dupPhone ? t(` Perhatian: nomor WA sama dengan ${dupPhone.nama}.`, ` Note: ${dupPhone.nama} has the same WhatsApp number.`) : "";

  if (v.id) {
    const existing = snap.renters.find((r) => r.id === v.id);
    if (!existing) return fail(t("Penyewa tidak ditemukan", "Renter not found"));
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
        const from = change.frekuensi_berlaku_mulai;
        freqNote = t(
          ` Frekuensi ${frequencyLabel(v.frekuensi, "id")} berlaku segera${from ? ` (mulai ${from})` : ""}.`,
          ` ${frequencyLabel(v.frekuensi, "en")} payments apply right away${from ? ` (from ${formatDate(from, "en")})` : ""}.`,
        );
      }
    } else if (v.frekuensi !== existing.frekuensi) {
      // §4.3: the current period finishes under the old frequency.
      const effective = frequencyChangeEffectiveDate(existing, todaySydney());
      patch.frekuensi = v.frekuensi;
      patch.frekuensi_sebelumnya = existing.frekuensi;
      patch.frekuensi_berlaku_mulai = effective;
      freqNote = t(` Frekuensi baru berlaku mulai ${effective}.`, ` The new frequency applies from ${formatDate(effective, "en")}.`);
    }
    await updateRenter(v.id, patch);
    await regenerateRekap().catch((e) => console.error(e));
    invalidateFromAction();
    return done(t(`Data ${v.nama} diperbarui.${freqNote}${dupNote}`, `${v.nama}'s details updated.${freqNote}${dupNote}`));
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
    t(`${v.nama} ditambahkan. Mulai ditagih ${mulai}.${dupNote}`, `${v.nama} added. Billing starts ${formatDate(mulai, "en")}.${dupNote}`),
  );
}

export async function moveOutAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const t = await getT();
  const id = String(formData.get("id") ?? "");
  const tanggal = String(formData.get("tanggal_keluar") ?? "");
  const undo = formData.get("batal") === "1";
  if (undo) {
    await updateRenter(id, { tanggal_keluar: null, status: "aktif" });
    await regenerateRekap().catch((e) => console.error(e));
    invalidateFromAction();
    return done(t("Status keluar dibatalkan. Penyewa aktif kembali.", "Move-out undone. The renter is active again."));
  }
  if (!isDateStr(tanggal)) return fail(t("Tanggal keluar tidak valid", "The move-out date isn't valid"));
  // Status becomes "keluar" now if the date has passed; otherwise the engine
  // treats them as moved out automatically after that date.
  const status = tanggal <= todaySydney() ? "keluar" : "aktif";
  if (!(await updateRenter(id, { tanggal_keluar: tanggal, status }))) return fail(t("Penyewa tidak ditemukan", "Renter not found"));
  await regenerateRekap().catch((e) => console.error(e));
  invalidateFromAction();
  return done(
    t(
      `Tanggal keluar disimpan (${tanggal}). Tagihan berhenti setelah minggu tersebut.`,
      `Move-out date saved (${formatDate(tanggal, "en")}). Billing stops after that week.`,
    ),
  );
}

export async function sendReminderAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const t = await getT();
  try {
    const r = await sendReminderNow(String(formData.get("id") ?? ""));
    invalidateFromAction();
    return r.ok ? done(libText(r.message, t)) : fail(libText(r.message, t));
  } catch (err) {
    return fail(errorMessage(err, t));
  }
}

export async function sendOldDebtReminderAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const t = await getT();
  try {
    const r = await sendOldDebtReminderNow(String(formData.get("id") ?? ""));
    invalidateFromAction();
    return r.ok ? done(libText(r.message, t)) : fail(libText(r.message, t));
  } catch (err) {
    return fail(errorMessage(err, t));
  }
}

// ---------------- Setup & maintenance ----------------

export async function setupSchemaAction(): Promise<ActionState> {
  await requireAdmin();
  const t = await getT();
  try {
    const result = await ensureSchema();
    await regenerateRekap();
    invalidateFromAction();
    return done(
      result.length
        ? result.map((line) => libText(line, t)).join("\n")
        : t("Semua tab sudah sesuai. Rekap diperbarui.", "All tabs are in order. Weekly summary updated."),
    );
  } catch (err) {
    return fail(errorMessage(err, t));
  }
}

/** Pengaturan: does each service still accept its key? Nothing is saved or sent to anyone. */
export async function checkKeysAction(): Promise<ActionState> {
  await requireAdmin();
  const t = await getT();
  const results = await checkKeys();
  const word = {
    ok: t("berfungsi", "working"),
    bad: t("TIDAK berfungsi", "NOT working"),
    unsure: t("belum bisa dipastikan", "couldn't be checked"),
    off: t("belum diisi", "not set"),
  };
  const mark = { ok: "✓", bad: "✗", unsure: "?", off: "–" };
  return {
    ok: results.every((r) => r.state === "ok" || r.state === "off"),
    message: results.map((r) => `${mark[r.state]} ${r.name}: ${word[r.state]}${r.note ? `. ${t(...r.note)}` : ""}`).join("\n"),
  };
}

export async function createTemplatesAction(): Promise<ActionState> {
  await requireAdmin();
  const t = await getT();
  try {
    const results = await createMissingTemplates();
    refresh();
    const failed = results.filter((r) => r.result.startsWith("gagal"));
    const summary = results.map((r) => `${r.name} (${r.language}): ${libText(r.result, t)}`).join("; ");
    return failed.length ? fail(summary) : done(summary || t("Semua template sudah ada.", "All templates already exist."));
  } catch (err) {
    return fail(errorMessage(err, t));
  }
}

export async function syncTemplatesAction(): Promise<ActionState> {
  await requireAdmin();
  const t = await getT();
  try {
    const results = await syncTemplateTexts();
    refresh();
    const summary = results.map((r) => `${r.name} (${r.language}): ${libText(r.result, t)}`).join("; ");
    return results.some((r) => r.result.startsWith("gagal")) ? fail(summary) : done(summary || t("Semua template sudah sama dengan teks dan link bot.", "All templates already match the bot's texts and links."));
  } catch (err) {
    return fail(errorMessage(err, t));
  }
}

export async function regenerateRekapAction(): Promise<ActionState> {
  await requireAdmin();
  const t = await getT();
  try {
    await regenerateRekap();
    return done(t("Tab Rekap Mingguan diperbarui.", "The Rekap Mingguan tab is updated."));
  } catch (err) {
    return fail(errorMessage(err, t));
  }
}

export async function runRemindersAction(): Promise<ActionState> {
  await requireAdmin();
  const t = await getT();
  try {
    const r = await runReminderJob({});
    invalidateFromAction();
    return done(
      [
        t(`Tanggal: ${r.date}`, `Date: ${formatDate(r.date, "en")}`),
        t(`Terkirim: ${r.sent.length}`, `Sent: ${r.sent.length}`),
        t(`Gagal: ${r.failed.length}`, `Failed: ${r.failed.length}`),
        t(`Dilewati: ${r.skipped.length}`, `Skipped: ${r.skipped.length}`),
        t(`Ringkasan admin: ${r.digestSent ? "terkirim" : "tidak"}`, `Admin summary: ${r.digestSent ? "sent" : "not sent"}`),
        t(
          `Tunggakan lama (tanggal 1): ${r.oldDebt.sent.length} terkirim, ${r.oldDebt.failed.length} gagal`,
          `Old arrears (1st of the month): ${r.oldDebt.sent.length} sent, ${r.oldDebt.failed.length} failed`,
        ),
      ].join("\n"),
    );
  } catch (err) {
    return fail(errorMessage(err, t));
  }
}

// ---------------- Cash held and transferred (spec §7.5) ----------------

const handoverSchema = (t: Translate) => z.object({
  tanggal: date(t).refine((d) => d <= todaySydney(), t("Tanggal belum lewat", "This date is in the future")),
  penerima: z.string().min(1, t("Isi penerimanya", "Say who it went to")),
  catatan: z.string().optional().default(""),
  total: z.string(),
});

/** Mark the ticked cash as transferred. Amounts come from the Sheet, not the form. */
export async function recordCashHandoverAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const t = await getT();
  const parsed = handoverSchema(t).safeParse(fd(formData));
  if (!parsed.success) return fail(firstIssue(parsed.error, t));
  const v = parsed.data;
  const ids = new Set(formData.getAll("item").map(String));
  if (!ids.size) return fail(t("Centang minimal satu pembayaran", "Tick at least one payment"));
  try {
    const [snap, cash] = await Promise.all([readSnapshot(), readCash()]);
    // An unreadable row may be a transfer, so its cash could be marked twice.
    if (cash.warnings.length) return fail(t("Ada baris Sheet yang tidak terbaca. Perbaiki dulu di Google Sheet.", "Some Sheet rows can't be read. Fix them in the Google Sheet first."));
    const picked = cashHeld(snap.payments, cash.other, cash.handovers).items.filter((x) => ids.has(x.id));
    const total = sumMoney(picked.map((x) => x.remaining));
    // Transferred already in another tab, or a payment changed since the page was opened.
    if (picked.length !== ids.size || total !== Number(v.total)) {
      return fail(t("Datanya berubah sejak halaman ini dibuka. Muat ulang halaman, lalu periksa lagi.", "The data changed since this page was opened. Reload the page and check again."));
    }
    if (total <= 0) return fail(t("Jumlahnya harus lebih dari $0", "The total must be more than $0"));
    await addCashHandover({
      tanggal: v.tanggal,
      jumlah: total,
      penerima: v.penerima,
      rincian: picked.map((x) => ({ id: x.id, jumlah: x.remaining })),
      catatan: v.catatan,
    });
    invalidateFromAction();
    return done(t(`Tercatat: ${formatMoney(total)} ditransfer ke ${v.penerima}.`, `Recorded: ${formatMoney(total)} transferred to ${v.penerima}.`));
  } catch (err) {
    return fail(errorMessage(err, t));
  }
}

/** Undo a transfer marked by mistake: it stays in the history, its cash counts as held again. */
export async function cancelCashHandoverAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const t = await getT();
  try {
    const ok = await cancelCashHandover(String(formData.get("id") ?? ""));
    invalidateFromAction();
    return ok ? done(t("Dibatalkan.", "Undone.")) : fail(t("Transfer tidak ditemukan", "Transfer not found"));
  } catch (err) {
    return fail(errorMessage(err, t));
  }
}

const otherCashSchema = (t: Translate) => z.object({
  penyewa_id: z.string().min(1, t("Pilih penyewa", "Choose a renter")),
  jumlah: money(t).refine((n) => n > 0, t("Jumlah harus lebih dari 0", "The amount must be more than 0")),
  tanggal: date(t),
  catatan: z.string().optional().default(""),
});

/** Note cash received outside the app (e.g. before go-live). Never counts as rent. */
export async function addOtherCashAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const t = await getT();
  const parsed = otherCashSchema(t).safeParse(fd(formData));
  if (!parsed.success) return fail(firstIssue(parsed.error, t));
  try {
    const v = parsed.data;
    await addOtherCash({ penyewa_id: v.penyewa_id, jumlah: v.jumlah, tanggal: v.tanggal, catatan: v.catatan });
    invalidateFromAction();
    return done(t(`Ditambahkan: ${formatMoney(v.jumlah)}, ${formatDate(v.tanggal)}.`, `Added: ${formatMoney(v.jumlah)}, ${formatDate(v.tanggal, "en")}.`));
  } catch (err) {
    return fail(errorMessage(err, t));
  }
}

export async function removeOtherCashAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const t = await getT();
  try {
    const ok = await cancelOtherCash(String(formData.get("id") ?? ""));
    invalidateFromAction();
    return ok ? done(t("Dihapus dari daftar.", "Removed from the list.")) : fail(t("Catatan tidak ditemukan", "Entry not found"));
  } catch (err) {
    return fail(errorMessage(err, t));
  }
}
