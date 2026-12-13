import "server-only";
import { computeStatus, oldDebtStatus, type StatusResult } from "./billing/engine";
import { nowIso, todaySydney, type DateStr } from "./dates";
import { addPayment, readSnapshot, updatePayment } from "./db/store";
import { env } from "./env";
import { formatDate, formatMoney } from "./format";
import { fillTemplate, langOf, markReceiptUpdated, paymentNoticeWithLinks, receiptTemplateParams, renterText, statusLine, templateLink } from "./messages";
import { regenerateRekap } from "./rekap";
import { linkCode, viewerPath } from "./renter-link";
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
  /** The renter's status after this change (for "lunas s/d" in the admin messages). */
  after: StatusResult;
}

/** Marker in a pending payment's `catatan` with the AI's suggested old-debt part, e.g. "utang:40". */
export const OLD_DEBT_MARKER = "utang:";

export function suggestedOldDebtPart(p: Payment): number | null {
  const m = p.catatan.match(/(?:^|\| )utang:(\d+(?:\.\d+)?)/);
  return m ? Number(m[1]) : null;
}

async function sendReceipt(
  renter: Renter,
  payment: Payment,
  allPayments: Payment[],
  oldDebtPayment?: Payment,
  opts: { updated?: boolean } = {},
) {
  const today = todaySydney();
  const before = allPayments.filter((p) => p.id !== payment.id && p.id !== oldDebtPayment?.id && p.status === "disetujui");
  const after = computeStatus(
    renter,
    [...before, { ...payment, status: "disetujui" }, ...(oldDebtPayment ? [oldDebtPayment] : [])],
    today,
  );
  // Same words as the kuitansi_pembayaran template, so it looks alike inside or outside the 24-hour window.
  const lang = langOf(renter);
  const total = payment.jumlah + (oldDebtPayment?.jumlah ?? 0);
  const params = receiptTemplateParams(renter, total, payment.metode, payment.tanggal_bayar, after, payment.untuk === "utang_lama");
  let text = fillTemplate("kuitansi_pembayaran", lang, params);
  if (opts.updated) text = markReceiptUpdated(text, lang);
  let sent = false;
  if (renter.no_wa) {
    const fallback = env.waTemplates.receipt ? { name: env.waTemplates.receipt, lang, params, urlParam: linkCode(renter) } : null;
    const r = await sendNotice(renter.no_wa, text, fallback, templateLink("kuitansi_pembayaran", lang, env.publicBaseUrl, linkCode(renter)));
    sent = r.ok;
  }
  return { text, sent, after };
}

/** Tell the notify-only numbers a payment they heard about was cancelled. Never throws. */
async function notifyPaymentCancelled(renter: Renter, rooms: Room[], amount: number, payment: Payment) {
  if (isTestRenter(renter)) return;
  const phones = env.paymentNotifyPhones.filter((p) => !env.adminPhones.includes(p));
  if (!phones.length) return;
  const room = rooms.find((r) => r.id === renter.kamar_id);
  const text = [
    "⚠️ *Pembayaran dibatalkan*",
    `Penyewa: ${renter.nama}${room ? ` (${room.rumah} – ${room.nama_kamar})` : ""}`,
    `Jumlah: ${formatMoney(amount)} (${payment.metode})`,
    `Tanggal bayar: ${formatDate(payment.tanggal_bayar)}`,
    "Pembayaran ini sebelumnya diberitahukan, tetapi dibatalkan admin karena belum terverifikasi.",
  ].join("\n");
  await Promise.all(
    phones.map((p) => sendNotice(p, text).catch((err) => console.error("payment cancel notice failed", err))),
  );
}

/** Test renters ("… (uji coba)") never reach the notify-only numbers. */
export function isTestRenter(renter: Pick<Renter, "nama">): boolean {
  return /uji coba/i.test(renter.nama);
}

/** The "Pembayaran diterima" notice: same words as the info_pembayaran template. */
function paymentNotice(renter: Renter, rooms: Room[], amount: number, payment: Payment, after: StatusResult) {
  const room = rooms.find((r) => r.id === renter.kamar_id);
  const who = `${renter.nama}${room ? ` (${room.rumah} – ${room.nama_kamar})` : ""}`;
  const how = `${formatMoney(amount)} (${payment.metode}${payment.untuk === "utang_lama" ? ", tunggakan lama" : ""})`;
  const params = [who, how, formatDate(payment.tanggal_bayar), statusLine(after, "id", false)];
  const name = env.waTemplates.paymentInfo;
  return {
    body: fillTemplate("info_pembayaran", "id", params),
    fallback: name ? { name, lang: "id" as const, params, urlParam: linkCode(renter) } : null,
    link: templateLink("info_pembayaran", "id", env.publicBaseUrl, linkCode(renter)),
  };
}

/**
 * The notice to one number, with the renter's page. A notify contact also gets
 * their own view-only link to the renter list (§7.1), so each message is
 * theirs alone; admins sign in instead. (The Meta template, sent only without
 * a gateway and outside 24 hours, has room for the renter's page only.)
 */
function sendPaymentNotice(phone: string, text: string, n: ReturnType<typeof paymentNotice>) {
  const contact = env.paymentNotifyContacts.find((c) => c.phone === phone);
  if (!contact || !n.link) return sendNotice(phone, text, n.fallback, n.link);
  return sendNotice(phone, paymentNoticeWithLinks(text, n.link, contact.name, `${env.publicBaseUrl}${viewerPath(contact)}`), n.fallback);
}

/**
 * Tell the notify-only numbers (PAYMENT_NOTIFY_PHONES) that a payment was
 * confirmed. Never throws: a failed notice must not undo an approval.
 */
async function notifyPaymentWatchers(
  renter: Renter,
  rooms: Room[],
  amount: number,
  payment: Payment,
  after: StatusResult,
  opts: { updated?: boolean } = {},
) {
  if (isTestRenter(renter)) return;
  // A corrected re-send also goes to the admins, so they see what was sent.
  const phones = opts.updated
    ? [...new Set([...env.paymentNotifyPhones, ...env.adminPhones])]
    : env.paymentNotifyPhones.filter((p) => !env.adminPhones.includes(p));
  if (!phones.length) return;
  const n = paymentNotice(renter, rooms, amount, payment, after);
  const text = opts.updated ? `_Diperbarui: menggantikan pemberitahuan sebelumnya._\n\n${n.body}` : n.body;
  await Promise.all(
    phones.map((p) => sendPaymentNotice(p, text, n).catch((err) => console.error("payment notice failed", p, err))),
  );
}

/**
 * Send the "Pembayaran diterima" notice for one approved payment to chosen
 * notify-only numbers, e.g. one they missed. Nothing goes to the renter.
 */
export async function sendPaymentInfo(paymentId: string, phones: string[]): Promise<{ renter: Renter; sent: { phone: string; ok: boolean }[] }> {
  const allowed = phones.filter((p) => env.paymentNotifyPhones.includes(p));
  if (!allowed.length) throw new Error("Pilih minimal satu nomor pemberitahuan");
  const snap = await readSnapshot();
  const payment = snap.payments.find((p) => p.id === paymentId);
  if (!payment) throw new Error("Pembayaran tidak ditemukan");
  if (payment.status !== "disetujui") throw new Error(`Pembayaran ${payment.status}`);
  const renter = snap.renters.find((r) => r.id === payment.penyewa_id);
  if (!renter) throw new Error("Penyewa tidak ditemukan");
  const oldDebtPayment = snap.payments.find((p) => p.status === "disetujui" && p.catatan === `bagian tunggakan lama dari ${payment.id}`);
  const n = paymentNotice(
    renter,
    snap.rooms,
    payment.jumlah + (oldDebtPayment?.jumlah ?? 0),
    payment,
    computeStatus(renter, snap.payments, todaySydney()),
  );
  const sent = await Promise.all(
    allowed.map(async (phone) => ({ phone, ok: (await sendPaymentNotice(phone, n.body, n)).ok })),
  );
  return { renter, sent };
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
  const after = computeStatus(renter, [...snap.payments, payment], todaySydney());
  await notifyPaymentWatchers(renter, snap.rooms, payment.jumlah, payment, after);
  await refreshRekap();
  return { payment, renter, receiptSent: receipt.sent, receiptText: receipt.text, oldDebtPart: payment.untuk === "utang_lama" ? payment.jumlah : 0, after };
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
    return { payment: approved, renter, receiptSent: receipt.sent, receiptText: receipt.text, oldDebtPart: total, after: receipt.after };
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
  return { payment: approved, renter, receiptSent: receipt.sent, receiptText: receipt.text, oldDebtPart: part, after: receipt.after };
}

/**
 * Reject a pending payment, or cancel one that was already approved (payments
 * from WhatsApp are approved automatically; the admin can still cancel them).
 * Cancelling also cancels the old-debt part split off from it, tells the
 * renter to resend the proof, and corrects the notify-only numbers.
 */
export async function rejectPayment(paymentId: string, note?: string): Promise<PaymentOutcome> {
  const snap = await readSnapshot();
  const payment = snap.payments.find((p) => p.id === paymentId);
  if (!payment) throw new Error("Pembayaran tidak ditemukan");
  if (payment.status === "ditolak") throw new Error("Pembayaran sudah ditolak");
  const renter = snap.renters.find((r) => r.id === payment.penyewa_id);
  if (!renter) throw new Error("Penyewa tidak ditemukan");
  const wasApproved = payment.status === "disetujui";
  await updatePayment(payment.id, {
    status: "ditolak",
    catatan: [payment.catatan, note].filter(Boolean).join(" | "),
  });
  let total = payment.jumlah;
  const cancelled = new Set([payment.id]);
  if (wasApproved) {
    for (const part of snap.payments) {
      if (part.status !== "disetujui" || part.catatan !== `bagian tunggakan lama dari ${payment.id}`) continue;
      await updatePayment(part.id, { status: "ditolak", catatan: [part.catatan, note].filter(Boolean).join(" | ") });
      total += part.jumlah;
      cancelled.add(part.id);
    }
  }
  const after = computeStatus(renter, snap.payments.filter((p) => !cancelled.has(p.id)), todaySydney());
  const lang = langOf(renter);
  const text = wasApproved
    ? renterText(renter).cancelled(formatMoney(total), formatDate(payment.tanggal_bayar, lang))
    : renterText(renter).rejected();
  const r = renter.no_wa ? await sendNotice(renter.no_wa, text) : { ok: false };
  if (wasApproved) await notifyPaymentCancelled(renter, snap.rooms, total, payment);
  await refreshRekap();
  return { payment: { ...payment, status: "ditolak" }, renter, receiptSent: r.ok, receiptText: text, oldDebtPart: 0, after };
}

/**
 * Fix the amount of an approved payment and send the renter a corrected
 * receipt. Payments split into rent + old debt are changed on the website.
 */
export async function correctApprovedAmount(paymentId: string, amount: number): Promise<PaymentOutcome> {
  const snap = await readSnapshot();
  const payment = snap.payments.find((p) => p.id === paymentId);
  if (!payment) throw new Error("Pembayaran tidak ditemukan");
  if (payment.status !== "disetujui") throw new Error(`Pembayaran ${payment.status}`);
  if (snap.payments.some((p) => p.status === "disetujui" && p.catatan === `bagian tunggakan lama dari ${payment.id}`))
    throw new Error("pembayaran ini dibagi dengan tunggakan lama; ubah lewat website");
  const renter = snap.renters.find((r) => r.id === payment.penyewa_id);
  if (!renter) throw new Error("Penyewa tidak ditemukan");
  const fixed: Payment = { ...payment, jumlah: amount };
  await updatePayment(payment.id, {
    jumlah: amount,
    catatan: [payment.catatan, `jumlah diubah admin: ${payment.jumlah} → ${amount}`].filter(Boolean).join(" | "),
  });
  const receipt = await sendReceipt(renter, fixed, snap.payments);
  await refreshRekap();
  return { payment: fixed, renter, receiptSent: receipt.sent, receiptText: receipt.text, oldDebtPart: payment.untuk === "utang_lama" ? amount : 0, after: receipt.after };
}

/**
 * Re-send an approved payment's receipt (marked as updated) to the renter and
 * the "payment received" notice to the notify-only numbers and admins, using
 * the renter's current data. For after the admin corrects a renter's dates or
 * rate. Nothing in the sheet changes.
 */
export async function resendPaymentNotices(paymentId: string): Promise<PaymentOutcome> {
  const snap = await readSnapshot();
  const payment = snap.payments.find((p) => p.id === paymentId);
  if (!payment) throw new Error("Pembayaran tidak ditemukan");
  if (payment.status !== "disetujui") throw new Error(`Pembayaran ${payment.status}`);
  const renter = snap.renters.find((r) => r.id === payment.penyewa_id);
  if (!renter) throw new Error("Penyewa tidak ditemukan");
  const oldDebtPayment = snap.payments.find(
    (p) => p.status === "disetujui" && p.catatan === `bagian tunggakan lama dari ${payment.id}`,
  );
  const receipt = await sendReceipt(renter, payment, snap.payments, oldDebtPayment, { updated: true });
  const total = payment.jumlah + (oldDebtPayment?.jumlah ?? 0);
  await notifyPaymentWatchers(renter, snap.rooms, total, payment, computeStatus(renter, snap.payments, todaySydney()), {
    updated: true,
  });
  return { payment, renter, receiptSent: receipt.sent, receiptText: receipt.text, oldDebtPart: oldDebtPayment?.jumlah ?? 0, after: receipt.after };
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

/**
 * Change how an approved payment is shared between rent and the old debt
 * (e.g. the renter writes "100 sewa 100 nyicil" right after the screenshot).
 * `oldDebtPart` is the new old-debt share of the whole transfer. The renter
 * gets an updated receipt and staff an updated notice. Returns null if the
 * split is already like that.
 */
export async function resplitPayment(paymentId: string, oldDebtPart: number, reason: string): Promise<PaymentOutcome | null> {
  const snap = await readSnapshot();
  const payment = snap.payments.find((p) => p.id === paymentId);
  if (!payment) throw new Error("Pembayaran tidak ditemukan");
  if (payment.status !== "disetujui") throw new Error(`Pembayaran ${payment.status}`);
  const renter = snap.renters.find((r) => r.id === payment.penyewa_id);
  if (!renter) throw new Error("Penyewa tidak ditemukan");
  const child = snap.payments.find((p) => p.status === "disetujui" && p.catatan === `bagian tunggakan lama dari ${payment.id}`);

  const total = Math.round((payment.jumlah + (child?.jumlah ?? 0)) * 100) / 100;
  const currentPart = payment.untuk === "utang_lama" ? total : (child?.jumlah ?? 0);
  // What the old debt was before this transfer.
  const others = snap.payments.filter((p) => p.id !== payment.id && p.id !== child?.id);
  const remainingBefore = oldDebtStatus(renter, others)?.remaining ?? 0;
  const part = Math.round(Math.max(0, Math.min(oldDebtPart, total, remainingBefore)) * 100) / 100;
  if (part === currentPart) return null;

  const note = `dibagi ulang (${reason}): sewa ${Math.round((total - part) * 100) / 100} + tunggakan lama ${part}`;
  const catatan = [payment.catatan, note].filter(Boolean).join(" | ");
  let main: Payment;
  let newChild: Payment | undefined;
  if (part >= total || part === 0) {
    const untuk: PaymentPurpose = part >= total ? "utang_lama" : "sewa";
    main = { ...payment, jumlah: total, untuk, catatan };
    await updatePayment(payment.id, { jumlah: total, untuk, catatan });
    if (child) await updatePayment(child.id, { status: "ditolak", catatan: `${child.catatan} | digabung kembali (${reason})` });
  } else {
    main = { ...payment, jumlah: Math.round((total - part) * 100) / 100, untuk: "sewa", catatan };
    await updatePayment(payment.id, { jumlah: main.jumlah, untuk: "sewa", catatan });
    if (child) {
      newChild = { ...child, jumlah: part };
      await updatePayment(child.id, { jumlah: part });
    } else {
      newChild = await addPayment({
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
        disetujui_pada: nowIso(),
        catatan: `bagian tunggakan lama dari ${payment.id}`,
        untuk: "utang_lama",
      });
    }
  }
  const all = [...others, main, ...(newChild ? [newChild] : [])];
  const receipt = await sendReceipt(renter, main, all, newChild, { updated: true });
  await notifyPaymentWatchers(renter, snap.rooms, total, main, computeStatus(renter, all, todaySydney()), { updated: true });
  await refreshRekap();
  return { payment: main, renter, receiptSent: receipt.sent, receiptText: receipt.text, oldDebtPart: part, after: receipt.after };
}
