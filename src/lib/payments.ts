import "server-only";
import { computeStatus, describeCoverage, oldDebtStatus, type StatusResult } from "./billing/engine";
import { nowIso, todaySydney, type DateStr } from "./dates";
import { addPayment, readSnapshot, updatePayment } from "./db/store";
import { env } from "./env";
import { formatDate, formatMoney } from "./format";
import { langOf, oldDebtReceiptText, receiptTemplateParams, receiptText, renterText, statusSummaryLines } from "./messages";
import { regenerateRekap } from "./rekap";
import type { Payment, PaymentMethod, PaymentPurpose, PaymentSource, Renter, Room } from "./types";
import { sendNotice } from "./whatsapp/client";

/**
 * Payment workflows shared by the website admin and the WhatsApp bot.
 * Callers are responsible for cache invalidation (action vs route context).
 */

export interface PaymentOutcome {
  payment: Payment;
  renter: Renter;
  receiptSent: boolean;
  receiptText: string;
  /** Part that went to the old debt as a separate payment (0 if none). */
  oldDebtPart: number;
}

/** Marker in a pending payment's `catatan` with the AI's suggested old-debt part, e.g. "utang:40". */
export const OLD_DEBT_MARKER = "utang:";

export function suggestedOldDebtPart(p: Payment): number | null {
  const m = p.catatan.match(/(?:^|\| )utang:(\d+(?:\.\d+)?)/);
  return m ? Number(m[1]) : null;
}

async function sendReceipt(renter: Renter, payment: Payment, allPayments: Payment[], oldDebtPayment?: Payment) {
  const today = todaySydney();
  const before = allPayments.filter((p) => p.id !== payment.id && p.status === "disetujui");
  const after = computeStatus(
    renter,
    [...before, { ...payment, status: "disetujui" }, ...(oldDebtPayment ? [oldDebtPayment] : [])],
    today,
  );
  const text =
    payment.untuk === "utang_lama"
      ? oldDebtReceiptText(renter, payment.jumlah, payment.metode, payment.tanggal_bayar, after)
      : receiptText(
          renter,
          payment.jumlah,
          payment.metode,
          payment.tanggal_bayar,
          describeCoverage(renter, before, payment.jumlah, today),
          after,
          oldDebtPayment?.jumlah,
        );
  let sent = false;
  if (renter.no_wa) {
    const total = payment.jumlah + (oldDebtPayment?.jumlah ?? 0);
    const fallback = env.waTemplates.receipt
      ? {
          name: env.waTemplates.receipt,
          lang: langOf(renter),
          params: receiptTemplateParams(renter, total, payment.metode, payment.tanggal_bayar, after, payment.untuk === "utang_lama"),
        }
      : null;
    const r = await sendNotice(renter.no_wa, text, fallback);
    sent = r.ok;
  }
  return { text, sent };
}

/** Test renters ("… (uji coba)") never reach the notify-only numbers. */
export function isTestRenter(renter: Pick<Renter, "nama">): boolean {
  return /uji coba/i.test(renter.nama);
}

/**
 * Tell the notify-only numbers (PAYMENT_NOTIFY_PHONES) that a payment was
 * confirmed. Never throws: a failed notice must not undo an approval.
 */
async function notifyPaymentWatchers(renter: Renter, rooms: Room[], amount: number, payment: Payment, after: StatusResult) {
  if (isTestRenter(renter)) return;
  const phones = env.paymentNotifyPhones.filter((p) => !env.adminPhones.includes(p));
  if (!phones.length) return;
  const room = rooms.find((r) => r.id === renter.kamar_id);
  const who = `${renter.nama}${room ? ` (${room.rumah} – ${room.nama_kamar})` : ""}`;
  const how = `${formatMoney(amount)} (${payment.metode}${payment.untuk === "utang_lama" ? ", tunggakan lama" : ""})`;
  const status = statusSummaryLines(after).join("\n");
  const text = ["💰 *Pembayaran diterima*", `Penyewa: ${who}`, `Jumlah: ${how}`, `Tanggal: ${formatDate(payment.tanggal_bayar)}`, "", status].join("\n");
  const name = env.waTemplates.paymentInfo;
  await Promise.all(
    phones.map((p) =>
      sendNotice(p, text, name ? { name, lang: "id", params: [who, how, formatDate(payment.tanggal_bayar)] } : null).catch((err) =>
        console.error("payment notice failed", p, err),
      ),
    ),
  );
}

async function refreshRekap() {
  try {
    await regenerateRekap();
  } catch (err) {
    console.error("Rekap regeneration failed", err);
  }
}

/** Record an already-approved payment (cash command, or manual entry on the website). */
export async function recordApprovedPayment(input: {
  renterId: string;
  amount: number;
  date: DateStr;
  method: PaymentMethod;
  source: PaymentSource;
  note?: string;
  sendReceipt?: boolean;
  /** Rent (default) or the separate old debt. */
  purpose?: PaymentPurpose;
}): Promise<PaymentOutcome> {
  const snap = await readSnapshot();
  const renter = snap.renters.find((r) => r.id === input.renterId);
  if (!renter) throw new Error("Penyewa tidak ditemukan");
  const payment = await addPayment({
    penyewa_id: renter.id,
    tanggal_bayar: input.date,
    jumlah: input.amount,
    metode: input.method,
    status: "disetujui",
    bukti_url: "",
    ai_jumlah: null,
    ai_tanggal: null,
    ai_keyakinan: null,
    sumber: input.source,
    disetujui_pada: nowIso(),
    catatan: input.note ?? "",
    untuk: input.purpose ?? "sewa",
  });
  let receipt = { text: "", sent: false };
  if (input.sendReceipt !== false) receipt = await sendReceipt(renter, payment, snap.payments);
  await notifyPaymentWatchers(renter, snap.rooms, payment.jumlah, payment, computeStatus(renter, [...snap.payments, payment], todaySydney()));
  await refreshRekap();
  return { payment, renter, receiptSent: receipt.sent, receiptText: receipt.text, oldDebtPart: payment.untuk === "utang_lama" ? payment.jumlah : 0 };
}

/**
 * Approve a pending payment, optionally correcting the amount. `oldDebtPart`
 * (default: the AI's suggestion stored in `catatan`) goes to the separate old
 * debt: the whole payment if it covers the full amount, otherwise the payment
 * is split into a rent payment and a second, old-debt payment.
 */
export async function approvePayment(paymentId: string, amount?: number, oldDebtPart?: number): Promise<PaymentOutcome> {
  const snap = await readSnapshot();
  const payment = snap.payments.find((p) => p.id === paymentId);
  if (!payment) throw new Error("Pembayaran tidak ditemukan");
  if (payment.status !== "menunggu") throw new Error(`Pembayaran sudah ${payment.status}`);
  const renter = snap.renters.find((r) => r.id === payment.penyewa_id);
  if (!renter) throw new Error("Penyewa tidak ditemukan");

  const total = amount ?? payment.jumlah;
  const remaining = oldDebtStatus(renter, snap.payments)?.remaining ?? 0;
  const wanted = oldDebtPart ?? suggestedOldDebtPart(payment) ?? 0;
  const part = Math.round(Math.max(0, Math.min(wanted, total, remaining)) * 100) / 100;
  const approvedAt = nowIso();

  if (part >= total && part > 0) {
    // Everything pays the old debt.
    const approved: Payment = { ...payment, jumlah: total, status: "disetujui", disetujui_pada: approvedAt, untuk: "utang_lama" };
    await updatePayment(payment.id, { jumlah: total, status: "disetujui", disetujui_pada: approvedAt, untuk: "utang_lama" });
    const receipt = await sendReceipt(renter, approved, snap.payments);
    const others = snap.payments.filter((p) => p.id !== approved.id);
    await notifyPaymentWatchers(renter, snap.rooms, total, approved, computeStatus(renter, [...others, approved], todaySydney()));
    await refreshRekap();
    return { payment: approved, renter, receiptSent: receipt.sent, receiptText: receipt.text, oldDebtPart: total };
  }

  const rentAmount = Math.round((total - part) * 100) / 100;
  const approved: Payment = { ...payment, jumlah: rentAmount, status: "disetujui", disetujui_pada: approvedAt, untuk: "sewa" };
  await updatePayment(payment.id, {
    jumlah: rentAmount,
    status: "disetujui",
    disetujui_pada: approvedAt,
    untuk: "sewa",
    ...(part > 0 ? { catatan: [payment.catatan, `dibagi: ${total} = sewa ${rentAmount} + tunggakan lama ${part}`].filter(Boolean).join(" | ") } : {}),
  });
  let oldDebtPayment: Payment | undefined;
  if (part > 0) {
    oldDebtPayment = await addPayment({
      penyewa_id: renter.id,
      tanggal_bayar: payment.tanggal_bayar,
      jumlah: part,
      metode: payment.metode,
      status: "disetujui",
      bukti_url: payment.bukti_url,
      ai_jumlah: null,
      ai_tanggal: null,
      ai_keyakinan: null,
      sumber: payment.sumber,
      disetujui_pada: approvedAt,
      catatan: `bagian tunggakan lama dari ${payment.id}`,
      untuk: "utang_lama",
    });
  }
  const receipt = await sendReceipt(renter, approved, snap.payments, oldDebtPayment);
  const others = snap.payments.filter((p) => p.id !== approved.id);
  await notifyPaymentWatchers(
    renter,
    snap.rooms,
    total,
    approved,
    computeStatus(renter, [...others, approved, ...(oldDebtPayment ? [oldDebtPayment] : [])], todaySydney()),
  );
  await refreshRekap();
  return { payment: approved, renter, receiptSent: receipt.sent, receiptText: receipt.text, oldDebtPart: part };
}

export async function rejectPayment(paymentId: string, note?: string): Promise<PaymentOutcome> {
  const snap = await readSnapshot();
  const payment = snap.payments.find((p) => p.id === paymentId);
  if (!payment) throw new Error("Pembayaran tidak ditemukan");
  if (payment.status !== "menunggu") throw new Error(`Pembayaran sudah ${payment.status}`);
  const renter = snap.renters.find((r) => r.id === payment.penyewa_id);
  if (!renter) throw new Error("Penyewa tidak ditemukan");
  await updatePayment(payment.id, {
    status: "ditolak",
    catatan: [payment.catatan, note].filter(Boolean).join(" | "),
  });
  const text = renterText(renter).rejected();
  const r = renter.no_wa ? await sendNotice(renter.no_wa, text) : { ok: false };
  await refreshRekap();
  return { payment: { ...payment, status: "ditolak" }, renter, receiptSent: r.ok, receiptText: text, oldDebtPart: 0 };
}

/**
 * Move an approved payment between rent and old debt (e.g. a transfer approved
 * from WhatsApp that was meant for the old debt). No new receipt is sent.
 */
export async function setPaymentPurpose(paymentId: string, purpose: PaymentPurpose): Promise<{ payment: Payment; renter: Renter }> {
  const snap = await readSnapshot();
  const payment = snap.payments.find((p) => p.id === paymentId);
  if (!payment) throw new Error("Pembayaran tidak ditemukan");
  if (payment.status !== "disetujui") throw new Error("Hanya pembayaran yang sudah disetujui yang bisa dipindah");
  const renter = snap.renters.find((r) => r.id === payment.penyewa_id);
  if (!renter) throw new Error("Penyewa tidak ditemukan");
  await updatePayment(payment.id, { untuk: purpose });
  await refreshRekap();
  return { payment: { ...payment, untuk: purpose }, renter };
}
