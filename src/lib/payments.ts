import "server-only";
import { computeStatus, describeCoverage } from "./billing/engine";
import { nowIso, todaySydney, type DateStr } from "./dates";
import { addPayment, readSnapshot, updatePayment } from "./db/store";
import { receiptText, TEXT } from "./messages";
import { regenerateRekap } from "./rekap";
import type { Payment, PaymentMethod, PaymentSource, Renter } from "./types";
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
}

async function sendReceipt(renter: Renter, payment: Payment, allPayments: Payment[]) {
  const today = todaySydney();
  const before = allPayments.filter((p) => p.id !== payment.id && p.status === "disetujui");
  const coverage = describeCoverage(renter, before, payment.jumlah, today);
  const after = computeStatus(renter, [...before, { ...payment, status: "disetujui" }], today);
  const text = receiptText(renter, payment.jumlah, payment.metode, payment.tanggal_bayar, coverage, after);
  let sent = false;
  if (renter.no_wa) {
    const r = await sendNotice(renter.no_wa, text);
    sent = r.ok;
  }
  return { text, sent };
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
  });
  let receipt = { text: "", sent: false };
  if (input.sendReceipt !== false) receipt = await sendReceipt(renter, payment, snap.payments);
  await refreshRekap();
  return { payment, renter, receiptSent: receipt.sent, receiptText: receipt.text };
}

/** Approve a pending payment, optionally correcting the amount. */
export async function approvePayment(paymentId: string, amount?: number): Promise<PaymentOutcome> {
  const snap = await readSnapshot();
  const payment = snap.payments.find((p) => p.id === paymentId);
  if (!payment) throw new Error("Pembayaran tidak ditemukan");
  if (payment.status !== "menunggu") throw new Error(`Pembayaran sudah ${payment.status}`);
  const renter = snap.renters.find((r) => r.id === payment.penyewa_id);
  if (!renter) throw new Error("Penyewa tidak ditemukan");
  const approved: Payment = {
    ...payment,
    jumlah: amount ?? payment.jumlah,
    status: "disetujui",
    disetujui_pada: nowIso(),
  };
  await updatePayment(payment.id, {
    jumlah: approved.jumlah,
    status: "disetujui",
    disetujui_pada: approved.disetujui_pada,
  });
  const receipt = await sendReceipt(renter, approved, snap.payments);
  await refreshRekap();
  return { payment: approved, renter, receiptSent: receipt.sent, receiptText: receipt.text };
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
  const text = TEXT.rejected(renter);
  const r = renter.no_wa ? await sendNotice(renter.no_wa, text) : { ok: false };
  await refreshRekap();
  return { payment: { ...payment, status: "ditolak" }, renter, receiptSent: r.ok, receiptText: text };
}
