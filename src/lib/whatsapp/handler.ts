import "server-only";
import { handlePiketButton, handlePiketCommand, isPiketPayload } from "../piket/replies";
import crypto from "node:crypto";
import { readReceipt, type ReceiptReading } from "../ai/receipt";
import { computeStatus, currentFrequency, immediateFrequencyChange, oldDebtStatus, type StatusResult } from "../billing/engine";
import { storeProof } from "../blob";
import { todaySydney, type DateStr } from "../dates";
import { addPayment, clearBotSession, getBotSession, readSnapshot, readWaLogs, setBotSession, updateRenter } from "../db/store";
import { env, isAdminPhone } from "../env";
import { formatDate, formatMoney } from "../format";
import { matchRenters } from "../fuzzy";
import {
  frequencyChangedText,
  frequencyConfirmText,
  frequencyOptionsText,
  statusReplyText,
  statusSummaryLines,
  languageChangedText,
  languageOptionsText,
  langOf,
  renterText,
  statusLine,
  TEXT,
} from "../messages";
import {
  approvePayment,
  correctApprovedAmount,
  recordApprovedPayment,
  rejectPayment,
  resplitPayment,
  type PaymentOutcome,
} from "../payments";
import { OLD_DEBT_MARKER } from "../old-debt-part";
import { normalizePhone, samePhone } from "../phone";
import { regenerateRekap } from "../rekap";
import { renterPath } from "../renter-link";
import { mentionsOldDebt, movedOutOldDebtPart, oldDebtPartFromMessage, recentSplittablePayment, recentTexts } from "../split";
import { FREQUENCY_LABEL, type Frequency, type Payment, type PaymentMethod, type Renter, type Room, type Snapshot } from "../types";
import { loadMediaId } from "../asisten/media";
import { answerDraft, handlePrivateMessage, pendingDraft, readPrivateAccess } from "../asisten/private";
import type { PrivateAccess } from "../asisten/private-logic";
import { parseAmount, parseAsistenPrefix, parseCommand, parseModeSwitch, parseRenterCash, type Command } from "./commands";
import { downloadMedia, insideWindow, isOutsideWindow, markRead, sendButtons, sendNotice, sendTemplate, sendText, uploadMedia } from "./client";

/** Subset of the Cloud API webhook message object that the bot uses. */
export interface IncomingMessage {
  id: string;
  from: string;
  type: string;
  timestamp?: string;
  text?: { body: string };
  image?: { id: string; mime_type?: string; sha256?: string; caption?: string };
  document?: { id: string; mime_type?: string; sha256?: string; caption?: string; filename?: string };
  interactive?: {
    type: string;
    button_reply?: { id: string; title: string };
    list_reply?: { id: string; title: string };
  };
  button?: { payload?: string; text?: string };
}

type AdminSession =
  // `method` is missing on sessions saved before the transfer command existed: those are cash.
  | { kind: "cash_pick"; candidates: string[]; amount: number; date: DateStr | null; oldDebt?: boolean; method?: PaymentMethod }
  | { kind: "cash_confirm"; renterId: string; amount: number; date: DateStr | null; oldDebt?: boolean; method?: PaymentMethod }
  | { kind: "edit_amount"; paymentId: string };

type RenterSession =
  | { kind: "awaiting_amount"; buktiUrl: string; hash: string }
  | { kind: "frequency_confirm"; next: Frequency };

type UnknownSession = { kind: "unknown_notified" };

/**
 * Stored under `<phone>#mode` when an admin number is acting as its renter
 * record ("penyewa") or as a notify-only number ("admin2", to try what the
 * other pengurus see).
 */
type ModeSession = { mode: "penyewa" | "admin2" };

/** How long "mode penyewa" / "mode admin2" lasts before the number falls back to admin. */
const RENTER_MODE_MINUTES = 7 * 24 * 60;

function modeKey(phone: string): string {
  return `${phone}#mode`;
}

/** Short summary of a message for the incoming log. */
export function describeIncoming(msg: IncomingMessage): string {
  if (msg.text) return msg.text.body;
  if (msg.image) return `[gambar]${msg.image.caption ? ` ${msg.image.caption}` : ""}`;
  if (msg.document) return `[dokumen ${msg.document.mime_type ?? ""}]${msg.document.caption ? ` ${msg.document.caption}` : ""}`;
  if (msg.interactive?.button_reply) return `[tombol] ${msg.interactive.button_reply.id}`;
  if (msg.interactive?.list_reply) return `[daftar] ${msg.interactive.list_reply.id}`;
  if (msg.button) return `[tombol] ${msg.button.payload ?? msg.button.text ?? ""}`;
  return `[${msg.type}]`;
}

/** Process one incoming WhatsApp message. Throws on unexpected errors (the route logs them). */
export async function handleIncoming(msg: IncomingMessage): Promise<void> {
  void markRead(msg.id);
  const from = msg.from;
  // Piket buttons come from anyone on a roster (renters, the owner, other jamaah), so route them first.
  const piketPayload = msg.interactive?.button_reply?.id ?? msg.interactive?.list_reply?.id ?? msg.button?.payload;
  if (isPiketPayload(piketPayload)) return handlePiketButton(from, piketPayload);
  if (isAdminPhone(from)) return handleAdminNumber(msg);
  if (env.paymentNotifyPhones.includes(normalizePhone(from))) return handleNotifyOnly(msg);

  const snap = await readSnapshot();
  const renter = findRenterByPhone(snap, from);
  // People on the assistant's permit list (spec §17.6): everything goes to the assistant, except that a
  // renter keeps the renter flows and reaches the assistant by starting with "asisten".
  if (!renter) return (await tryAsisten(msg)) ? undefined : handleUnknown(msg);
  if (asistenCalled(msg) !== null && (await tryAsisten(msg, { name: renter.nama }))) return;
  return handleRenter(msg, renter, snap);
}

// ---------------------------------------------------------------------------
// The assistant in a private chat (spec §17.6)

const PENGURUS: PrivateAccess = { allowed: true, pengurus: true, groups: [] };

/** The request when a message starts with "asisten" (text, or a picture's or PDF's caption), else null. */
function asistenCalled(msg: IncomingMessage): string | null {
  const text = textOf(msg) ?? fileOf(msg)?.caption ?? "";
  return parseAsistenPrefix(text);
}

interface AsistenOpts {
  request?: string;
  name?: string;
  /** What the admin program already tried with this message, for the assistant to know. */
  note?: string;
}

/** `status <nama>` found no renter: it may be a question ("cek jadwal khotbah bulan depan") or a typo in a name. */
const noRenterNote = (name: string) =>
  `Program admin sudah mencari penyewa dengan nama "${name}" dan tidak menemukannya. Bila ini pertanyaan lain, jawab seperti biasa; bila tampaknya memang nama penyewa, katakan penyewa itu tidak ditemukan dan sarankan mengetik "status" untuk melihat daftar nama.`;

/** Hand a private message to the assistant. `request` defaults to the whole text, minus a leading "asisten". */
async function toAsisten(msg: IncomingMessage, access: PrivateAccess, opts: AsistenOpts = {}): Promise<void> {
  const file = fileOf(msg);
  const raw = textOf(msg) ?? file?.caption ?? "";
  const request = opts.request ?? parseAsistenPrefix(raw) ?? raw.trim();
  // "ya" / "tidak" answers a draft the assistant is waiting on.
  if (!file) {
    const cmd = parseCommand(request, todaySydney());
    if ((cmd.type === "yes" || cmd.type === "no") && (await pendingDraft(msg.from))) return answerDraft(msg.from, cmd.type === "yes", msg.id);
  }
  const loaded = file ? await loadMediaId(file.id) : null;
  if (typeof loaded === "string" && !request) {
    await sendText(msg.from, loaded);
    return;
  }
  await handlePrivateMessage(
    { from: msg.from, id: msg.id, name: opts.name, text: request, ...(typeof loaded === "string" ? { imageError: loaded } : { image: loaded }), filename: msg.document?.filename, note: opts.note },
    access,
  );
}

/** For numbers that aren't admins: use the assistant if they're on its permit list. */
async function tryAsisten(msg: IncomingMessage, opts: AsistenOpts = {}): Promise<boolean> {
  if (msg.interactive || msg.button) return false;
  if (!textOf(msg) && !fileOf(msg)) return false;
  const access = await readPrivateAccess(msg.from).catch((err) => {
    console.error("asisten: permit check failed", err);
    return null;
  });
  if (!access?.allowed) return false;
  await toAsisten(msg, access, opts);
  return true;
}

/**
 * Notify-only numbers (other pengurus) can read the status but can't approve
 * payments or run other commands.
 */
async function handleNotifyOnly(msg: IncomingMessage): Promise<void> {
  const text = textOf(msg);
  const today = todaySydney();
  const cmd = text ? parseCommand(text, today) : null;
  if (cmd?.type === "status") {
    if (await adminStatus(msg.from, cmd.name, today)) return;
    if (await tryAsisten(msg, { note: noRenterNote(cmd.name ?? "") })) return;
    await sendText(msg.from, `Penyewa "${cmd.name}" tidak ditemukan.`);
    return;
  }
  if (cmd?.type === "help") {
    await sendText(msg.from, TEXT.notifyHelp);
    return;
  }
  if (await tryAsisten(msg)) return;
  await sendText(msg.from, `${TEXT.notifyIntro}\n\n${TEXT.notifyHelp}`);
}

/**
 * An admin number normally gets the admin menu. If the same number is also a
 * renter's `no_wa`, "mode penyewa" switches it to the renter flows (useful for
 * testing, or an admin who also rents a room) until "mode admin". Approval
 * buttons always go to the admin side, so a proof sent in renter mode can be
 * approved from the same phone.
 */
async function handleAdminNumber(msg: IncomingMessage): Promise<void> {
  const from = msg.from;
  const text = textOf(msg);
  const wanted = text ? parseModeSwitch(text) : null;

  if (wanted === "admin") {
    await clearBotSession(modeKey(from));
    await clearBotSession(from);
    await sendText(from, `✅ Mode admin.\n\n${TEXT.adminHelp}`);
    return;
  }
  if (wanted === "admin2") {
    await setBotSession(modeKey(from), { mode: "admin2" } satisfies ModeSession, RENTER_MODE_MINUTES);
    await clearBotSession(from);
    const who = env.paymentNotifyContacts.map((c) => c.name).filter(Boolean).join(", ");
    await sendText(
      from,
      [
        `✅ Mode admin2: bot membalas nomor ini seperti nomor pengurus yang hanya menerima pemberitahuan${who ? ` (${who})` : ""}. Tombol di kartu pembayaran tetap berfungsi. Ketik *mode admin* untuk kembali.`,
        "",
        TEXT.notifyHelp,
      ].join("\n"),
    );
    return;
  }
  if (wanted === "penyewa") {
    const renter = findRenterByPhone(await readSnapshot(), from);
    if (!renter) {
      await sendText(from, "Nomor ini belum tercatat sebagai penyewa. Tambahkan nomor ini ke data penyewa di website dulu.");
      return;
    }
    await setBotSession(modeKey(from), { mode: "penyewa" } satisfies ModeSession, RENTER_MODE_MINUTES);
    await clearBotSession(from);
    await sendText(from, `✅ Mode penyewa (${renter.nama}). Ketik *mode admin* untuk kembali.\n\n${renterText(renter, env.cashRecipient).help}`);
    return;
  }

  const isButton = !!(msg.interactive || msg.button);
  if (!isButton) {
    // "asisten …" reaches the assistant in every mode.
    if (asistenCalled(msg) !== null) return toAsisten(msg, PENGURUS);
    const mode = await getBotSession<ModeSession>(modeKey(from));
    if (mode?.mode === "admin2") return handleNotifyOnly(msg);
    if (mode?.mode === "penyewa") {
      const snap = await readSnapshot();
      const renter = findRenterByPhone(snap, from);
      if (renter) return handleRenter(msg, renter, snap);
    }
  }
  return handleAdmin(msg);
}

// ---------------------------------------------------------------------------
// Helpers

function findRenterByPhone(snap: Snapshot, phone: string): Renter | null {
  const matches = snap.renters.filter((r) => r.no_wa && samePhone(r.no_wa, phone));
  if (!matches.length) return null;
  return matches.find((r) => r.status === "aktif") ?? matches[matches.length - 1];
}

function roomLabel(snap: Snapshot, renter: Renter): string {
  const room: Room | undefined = snap.rooms.find((k) => k.id === renter.kamar_id);
  return room ? `${room.rumah} – ${room.nama_kamar}` : "kamar ?";
}

function renterLink(renter: Renter): string {
  return `${env.publicBaseUrl}${renterPath(renter)}`;
}

async function notifyAdmins(text: string): Promise<void> {
  await Promise.all(env.adminPhones.map((p) => sendNotice(p, text)));
}

/**
 * WhatsApp reported that a bot message couldn't be delivered: tell the admins
 * once per message. Not for messages to admins themselves (they wouldn't get
 * the alert either, and it would loop).
 */
export async function alertFailedSend(to: string, waMessageId: string, error: string): Promise<void> {
  if (isAdminPhone(to)) return;
  const key = `failed#${waMessageId}`;
  if (await getBotSession(key)) return;
  await setBotSession(key, { kind: "failed_alerted" }, 24 * 60);
  const renter = findRenterByPhone(await readSnapshot(), to);
  const name = env.contactNames.get(normalizePhone(to)) ?? renter?.nama;
  await notifyAdmins(
    `⚠️ Pesan bot ke ${name ? `${name} (+${to})` : `+${to}`} gagal terkirim${error ? ` (${error})` : ""}. Detail: ${env.publicBaseUrl}/sb-management/admin/log`,
  );
}

function imageOf(msg: IncomingMessage): { id: string; mime: string; caption?: string } | null {
  if (msg.image) return { id: msg.image.id, mime: msg.image.mime_type ?? "image/jpeg", caption: msg.image.caption };
  if (msg.document && (msg.document.mime_type ?? "").startsWith("image/"))
    return { id: msg.document.id, mime: msg.document.mime_type!, caption: msg.document.caption };
  return null;
}

/** What the assistant can open: a picture, or a PDF. Renters' payment proofs stay pictures only (`imageOf`). */
function fileOf(msg: IncomingMessage): { id: string; caption?: string } | null {
  const d = msg.document;
  return imageOf(msg) ?? (d && (d.mime_type === "application/pdf" || /\.pdf$/i.test(d.filename ?? "")) ? { id: d.id, caption: d.caption } : null);
}

function textOf(msg: IncomingMessage): string | null {
  if (msg.text?.body) return msg.text.body;
  return null;
}

// ---------------------------------------------------------------------------
// Unknown numbers (§5.1 C)

async function handleUnknown(msg: IncomingMessage): Promise<void> {
  await sendText(msg.from, TEXT.unknownNumber);
  // Notify admins at most once a day per number, to avoid spam.
  const already = await getBotSession<UnknownSession>(msg.from);
  if (already?.kind === "unknown_notified") return;
  await setBotSession(msg.from, { kind: "unknown_notified" } satisfies UnknownSession, 24 * 60);
  await notifyAdmins(`ℹ️ Pesan dari nomor yang belum terdaftar (+${msg.from}): ${describeIncoming(msg).slice(0, 300)}`);
}

// ---------------------------------------------------------------------------
// Renter flows (§5.1)

async function handleRenter(msg: IncomingMessage, renter: Renter, snap: Snapshot): Promise<void> {
  const today = todaySydney();
  const image = imageOf(msg);
  if (image) return handleProofImage(msg, renter, snap, image, today);

  if (msg.document) {
    // PDFs etc. can't be read by the bot; ask for a screenshot or the amount.
    await sendText(msg.from, renterText(renter, env.cashRecipient).unreadableProof);
    return;
  }

  const text = textOf(msg);
  if (!text) {
    await sendText(msg.from, renterText(renter, env.cashRecipient).help);
    return;
  }

  // "tunai 120" / "cash 120": the renter reports a cash payment handed to the management.
  const cash = parseRenterCash(text);
  if (cash) {
    if (cash.amount === null) {
      await sendText(msg.from, renterText(renter, env.cashRecipient).cashHowTo);
      return;
    }
    const { outcome } = await createPendingPayment({
      renter,
      snap,
      amount: cash.amount,
      date: today,
      buktiUrl: "",
      hash: "",
      reading: null,
      adminImage: null,
      note: cash.oldDebt ? `${OLD_DEBT_MARKER}${cash.amount}` : "",
      method: "tunai",
    });
    // Recorded straight away → the receipt already went out.
    if (!outcome) await sendText(msg.from, renterText(renter, env.cashRecipient).cashReported(formatMoney(cash.amount)));
    return;
  }

  // "100 sewa 100 nyicil" written right after the screenshot: re-split that payment
  // (the renter gets an updated receipt). Already split like that: nothing to say.
  if (mentionsOldDebt(text)) {
    const recent = recentSplittablePayment(snap.payments, renter.id, Date.now());
    if (recent) {
      const child = snap.payments.find((p) => p.status === "disetujui" && p.catatan === `bagian tunggakan lama dari ${recent.id}`);
      const part = oldDebtPartFromMessage(text, recent.jumlah + (child?.jumlah ?? 0));
      if (part !== null) {
        await resplitPayment(recent.id, part, "pesan penyewa");
        return;
      }
    }
  }

  const cmd = parseCommand(text, today);
  const session = await getBotSession<RenterSession>(msg.from);

  if ((cmd.type === "number" || cmd.type === "amount") && session?.kind === "awaiting_amount") {
    await clearBotSession(msg.from);
    const { outcome } = await createPendingPayment({
      renter,
      snap,
      amount: cmd.value,
      date: today,
      buktiUrl: session.buktiUrl,
      hash: session.hash,
      reading: null,
      adminImage: null,
      note: "jumlah diketik penyewa",
    });
    if (!outcome) await sendText(msg.from, renterText(renter, env.cashRecipient).receivedProof);
    return;
  }

  if (session?.kind === "frequency_confirm" && (cmd.type === "yes" || cmd.type === "no")) {
    await clearBotSession(msg.from);
    if (cmd.type === "no") {
      await sendText(msg.from, renterText(renter, env.cashRecipient).frequencyCancelled);
      return;
    }
    return applyRenterFrequency(msg.from, renter, snap, session.next, today);
  }

  if (cmd.type === "frequency") return startRenterFrequency(msg.from, renter, snap, cmd.value, cmd.given, today);

  if (cmd.type === "language") return changeRenterLanguage(msg.from, renter, cmd.value, cmd.given);

  if (cmd.type === "status") {
    const status = computeStatus(renter, snap.payments, today);
    await sendText(msg.from, statusReplyText(renter, status, renterLink(renter)));
    return;
  }

  await sendText(msg.from, renterText(renter, env.cashRecipient).help);
}

/** "bahasa" / "language": show the current language, or switch right away (no confirmation needed). */
async function changeRenterLanguage(from: string, renter: Renter, next: "id" | "en" | null, given: string): Promise<void> {
  if (!given) {
    await sendText(from, languageOptionsText(renter));
    return;
  }
  if (!next) {
    await sendText(from, renterText(renter, env.cashRecipient).languageUnknown);
    return;
  }
  if (langOf(renter) === next) {
    await sendText(from, renterText(renter, env.cashRecipient).languageSame);
    return;
  }
  await updateRenter(renter.id, { bahasa: next });
  await sendText(from, languageChangedText({ ...renter, bahasa: next }, env.cashRecipient));
}

// Renter-initiated frequency change (§4.3, berlaku segera): show options, confirm, apply.

async function startRenterFrequency(
  from: string,
  renter: Renter,
  snap: Snapshot,
  next: Frequency | null,
  given: string,
  today: DateStr,
): Promise<void> {
  if (computeStatus(renter, snap.payments, today).movedOut) {
    await sendText(from, renterText(renter, env.cashRecipient).frequencyMovedOut);
    return;
  }
  const current = currentFrequency(renter, today);
  if (!given) {
    await sendText(from, frequencyOptionsText(renter, current));
    return;
  }
  if (!next) {
    await sendText(from, renterText(renter, env.cashRecipient).frequencyUnknown);
    return;
  }
  const patch = immediateFrequencyChange(renter, next, today);
  if (!patch) {
    await sendText(from, renterText(renter, env.cashRecipient).frequencySame(current));
    return;
  }
  const after = computeStatus({ ...renter, ...patch }, snap.payments, today);
  await setBotSession(from, { kind: "frequency_confirm", next } satisfies RenterSession);
  await sendText(from, frequencyConfirmText(renter, current, next, after));
}

async function applyRenterFrequency(
  from: string,
  renter: Renter,
  snap: Snapshot,
  next: Frequency,
  today: DateStr,
): Promise<void> {
  const current = currentFrequency(renter, today);
  const patch = immediateFrequencyChange(renter, next, today);
  if (!patch) {
    await sendText(from, renterText(renter, env.cashRecipient).frequencySame(current));
    return;
  }
  await updateRenter(renter.id, patch);
  const updated = { ...renter, ...patch };
  const after = computeStatus(updated, snap.payments, today);
  try {
    await regenerateRekap();
  } catch (err) {
    console.error("Rekap regeneration failed", err);
  }
  await sendText(from, frequencyChangedText(updated, next, after, renterLink(updated)));
  await notifyAdmins(
    `ℹ️ ${renter.nama} (${roomLabel(snap, renter)}) mengganti frekuensi bayar: ${FREQUENCY_LABEL[current]} → ${FREQUENCY_LABEL[next]}` +
      `${patch.frekuensi_berlaku_mulai ? `, berlaku mulai ${formatDate(patch.frekuensi_berlaku_mulai)}` : ""}.\n` +
      statusSummaryLines(after).join("\n"),
  );
}

async function handleProofImage(
  msg: IncomingMessage,
  renter: Renter,
  snap: Snapshot,
  image: { id: string; mime: string; caption?: string },
  today: DateStr,
): Promise<void> {
  await sendText(msg.from, renterText(renter, env.cashRecipient).receivedProof);

  const media = await downloadMedia(image.id);
  if (!media) {
    if (!env.waEnabled) {
      // Demo mode: no media to fetch. Record the proof as unreadable so the admin can still act.
      await setBotSession(msg.from, { kind: "awaiting_amount", buktiUrl: "", hash: image.id } satisfies RenterSession);
    }
    await sendText(msg.from, renterText(renter, env.cashRecipient).unreadableProof);
    return;
  }

  const hash = crypto.createHash("sha256").update(media.bytes).digest("hex").slice(0, 16);
  const buktiUrl = await storeProof(media.bytes, media.mime, renter.id);
  // With old debt, the AI also suggests how much of the transfer pays it (admin confirms).
  const st = computeStatus(renter, snap.payments, today);
  // The renter's words: the image caption plus texts sent in the 10 minutes before it
  // ("100 sewa 100 nyicil" sent first, then the screenshot).
  const earlier = st.oldDebt && st.oldDebt.remaining > 0 ? recentTexts(await readWaLogs(), samePhone, msg.from, Date.now()) : [];
  const words = [...earlier, image.caption ?? ""].filter(Boolean).join(" / ");
  const split =
    st.oldDebt && st.oldDebt.remaining > 0
      ? {
          caption: words,
          oldDebtRemaining: st.oldDebt.remaining,
          rentOverdue: st.overdue,
          nextRent: st.nextDue?.remaining ?? 0,
        }
      : undefined;
  let reading = await readReceipt(media.bytes, media.mime, today, split);

  const captionAmount = image.caption ? firstAmount(image.caption) : null;
  const amount = reading.amount ?? captionAmount;
  // No AI suggestion (no API key or an AI error): read the renter's words ourselves.
  if (split && reading.oldDebtPart === null && amount) {
    const part = oldDebtPartFromMessage(words, amount);
    if (part !== null) reading = { ...reading, oldDebtPart: Math.min(part, split.oldDebtRemaining), splitReason: "menurut pesan penyewa" };
  }

  if (!reading.isReceipt || (amount === null && reading.confidence > 0)) {
    // Not a receipt, or a receipt the AI couldn't read: ask the renter to resend or type the amount.
    await setBotSession(msg.from, { kind: "awaiting_amount", buktiUrl, hash } satisfies RenterSession);
    await sendText(msg.from, renterText(renter, env.cashRecipient).unreadableProof);
    return;
  }

  await createPendingPayment({
    renter,
    snap,
    amount: amount ?? 0,
    date: reading.date ?? today,
    buktiUrl,
    hash,
    reading,
    adminImage: media,
    note: [image.caption ? `caption: ${image.caption}` : "", earlier.length ? `pesan: ${earlier.join(" / ").slice(0, 200)}` : ""].filter(Boolean).join(" | "),
  });
}

function firstAmount(text: string): number | null {
  for (const token of text.split(/\s+/)) {
    const n = parseAmount(token);
    if (n !== null) return n;
  }
  return null;
}

/** Find an earlier non-rejected payment that looks like the same transfer. */
function findDuplicate(
  snap: Snapshot,
  renterId: string,
  hash: string,
  amount: number,
  date: DateStr,
  reference: string | null,
): Payment | null {
  for (const p of snap.payments) {
    if (p.penyewa_id !== renterId || p.status === "ditolak") continue;
    if (hash && p.catatan.includes(`hash:${hash}`)) return p;
    if (
      reference &&
      amount > 0 &&
      p.jumlah === amount &&
      (p.ai_tanggal ?? p.tanggal_bayar) === date &&
      p.catatan.includes(`ref:${reference}`)
    )
      return p;
  }
  return null;
}

/** Admin-facing line for the AI's rent / old-debt suggestion. */
function splitLine(amount: number, reading: ReceiptReading | null): string {
  if (!reading || reading.oldDebtPart === null) return "";
  const part = reading.oldDebtPart;
  const why = reading.splitReason ? ` (${reading.splitReason})` : "";
  if (part <= 0) return `🤖 Saran AI: semua untuk sewa${why}. Penyewa ini punya tunggakan lama; ubah pembagian di website bila perlu.`;
  if (part >= amount) return `🤖 Saran AI: semua ${formatMoney(amount)} untuk *tunggakan lama*${why}. *Setujui* = ikuti saran.`;
  return `🤖 Saran AI: ${formatMoney(amount - part)} sewa + ${formatMoney(part)} *tunggakan lama*${why}. *Setujui* = ikuti saran.`;
}

async function createPendingPayment(input: {
  renter: Renter;
  snap: Snapshot;
  amount: number;
  date: DateStr;
  buktiUrl: string;
  hash: string;
  reading: ReceiptReading | null;
  adminImage: { bytes: Uint8Array; mime: string } | null;
  note: string;
  /** "tunai" when the renter reports a cash payment (no screenshot). */
  method?: PaymentMethod;
}): Promise<{ payment: Payment; outcome: PaymentOutcome | null }> {
  const { renter, snap, amount, date, buktiUrl, hash, reading } = input;
  const reference = reading?.reference ?? null;
  const duplicate = findDuplicate(snap, renter.id, hash, amount, date, reference);
  // Moved out with no rent left: it can only be for the old debt.
  const forcedOldDebt = input.note.includes(OLD_DEBT_MARKER) ? null : movedOutOldDebtPart(computeStatus(renter, snap.payments, todaySydney()), amount);

  const notes = [
    hash ? `hash:${hash}` : "",
    reference ? `ref:${reference}` : "",
    reading?.senderName ? `pengirim:${reading.senderName}` : "",
    duplicate ? `kemungkinan duplikat dari ${duplicate.id}` : "",
    forcedOldDebt !== null
      ? `${OLD_DEBT_MARKER}${forcedOldDebt}`
      : reading?.oldDebtPart
        ? `${OLD_DEBT_MARKER}${reading.oldDebtPart}`
        : "",
    input.note,
  ].filter(Boolean);

  const payment = await addPayment({
    penyewa_id: renter.id,
    tanggal_bayar: date,
    jumlah: amount,
    metode: input.method ?? "transfer",
    status: "menunggu",
    bukti_url: buktiUrl,
    ai_jumlah: reading?.amount ?? null,
    ai_tanggal: reading?.date ?? null,
    ai_keyakinan: reading ? reading.confidence : null,
    sumber: "wa",
    disetujui_pada: "",
    catatan: notes.join(" | "),
    untuk: "sewa",
  });

  // Payments are recorded right away so the renter gets a receipt; the admin
  // can still change the amount or cancel. Only unknown amounts and likely
  // duplicates wait for the admin.
  let outcome: PaymentOutcome | null = null;
  if (amount > 0 && !duplicate) {
    try {
      outcome = await approvePayment(payment.id);
    } catch (err) {
      console.error("auto-approve failed", err);
    }
  }

  // "lunas s/d …" after this payment; while it waits for approval, the status without it.
  const adminStatus = outcome
    ? statusLine(outcome.after, "id", false)
    : `${statusLine(computeStatus(renter, snap.payments, todaySydney()), "id", false)} (belum termasuk pembayaran ini)`;
  const lines = [
    outcome
      ? input.method === "tunai"
        ? "💵 *Bayar tunai, otomatis dicatat*"
        : "🧾 *Bukti transfer, otomatis dicatat*"
      : input.method === "tunai"
        ? "💵 *Laporan bayar tunai*"
        : "🧾 *Bukti transfer baru*",
    `Penyewa: ${renter.nama} (${roomLabel(snap, renter)})`,
    reading
      ? `Jumlah (AI): ${reading.amount !== null ? formatMoney(reading.amount) : "tidak terbaca"}${reading.amount !== null ? ` (keyakinan ${Math.round(reading.confidence * 100)}%)` : ""}`
      : `Jumlah (diketik penyewa): ${formatMoney(amount)}`,
    input.method === "tunai"
      ? outcome
        ? "Penyewa melaporkan sudah menyerahkan uang tunai. Tekan *Batalkan* jika uangnya belum diterima."
        : "Penyewa melaporkan sudah menyerahkan uang tunai. *Setujui* hanya jika uangnya sudah diterima."
      : "",
    input.method === "tunai" && input.note.startsWith(OLD_DEBT_MARKER) ? "Menurut penyewa: untuk *tunggakan lama*." : "",
    reading?.date ? `Tanggal (AI): ${formatDate(reading.date)}` : `Tanggal: ${formatDate(date)}`,
    reading?.senderName ? `Pengirim: ${reading.senderName}` : "",
    reading?.recipientName ? `Penerima: ${reading.recipientName}` : "",
    reference ? `Referensi: ${reference}` : "",
    duplicate ? `⚠️ Kemungkinan duplikat dari pembayaran ${duplicate.id} (${formatMoney(duplicate.jumlah)}, ${duplicate.status})` : "",
    outcome
      ? `✅ Dicatat: ${approvedSummary(outcome)}${
          forcedOldDebt !== null
            ? " (sudah keluar dan tidak ada sewa, jadi untuk tunggakan lama)"
            : outcome.oldDebtPart > 0 && reading?.splitReason
              ? ` (saran AI: ${reading.splitReason})`
              : ""
        }. ${outcome.receiptSent ? "Kwitansi sudah dikirim ke penyewa." : "⚠️ Kwitansi gagal dikirim ke penyewa."}`
      : amount <= 0
        ? "Jumlah belum diketahui — pilih *Ubah jumlah*."
        : `Dicatat: ${formatMoney(amount)}`,
    outcome ? "Salah? Tekan *Ubah jumlah* atau *Batalkan* (penyewa diminta kirim ulang bukti)." : splitLine(amount, reading),
    `Status: ${adminStatus}`,
    `ID: ${payment.id}`,
    input.adminImage || input.method === "tunai" ? "" : `Bukti: ${env.publicBaseUrl}/sb-management/admin`,
  ].filter(Boolean);

  let mediaId: string | null = null;
  if (input.adminImage) mediaId = await uploadMedia(input.adminImage.bytes, input.adminImage.mime, env.adminPhones);
  if (input.adminImage && !mediaId) lines.push(`Bukti: ${env.publicBaseUrl}/sb-management/admin`);

  const buttons = outcome
    ? [
        { id: `edit:${payment.id}`, title: "Ubah jumlah" },
        { id: `reject:${payment.id}`, title: "Batalkan" },
      ]
    : [
        { id: `approve:${payment.id}`, title: "Setujui" },
        { id: `edit:${payment.id}`, title: "Ubah jumlah" },
        { id: `reject:${payment.id}`, title: "Tolak" },
      ];
  await Promise.all(
    env.adminPhones.map(async (p) => {
      // Admin hasn't messaged the bot in 24 hours: send the approved alert template instead
      // (Meta would accept the buttons and then fail them silently).
      const open = !env.waTemplates.adminPayment || (await insideWindow(p));
      const r = open ? await sendButtons(p, lines.join("\n"), buttons, mediaId ?? undefined) : null;
      if ((!r || isOutsideWindow(r)) && env.waTemplates.adminPayment) {
        await sendTemplate(p, {
          name: env.waTemplates.adminPayment,
          lang: "id",
          params: [`${renter.nama} (${roomLabel(snap, renter)})`, amount > 0 ? formatMoney(amount) : "belum terbaca", formatDate(date), adminStatus],
        });
      }
    }),
  );
  return { payment, outcome };
}

// ---------------------------------------------------------------------------
// Admin flows (§5.2)

async function handleAdmin(msg: IncomingMessage): Promise<void> {
  const from = msg.from;
  const buttonId = msg.interactive?.button_reply?.id ?? msg.interactive?.list_reply?.id ?? msg.button?.payload;
  if (buttonId) return handleAdminButton(from, buttonId);

  const text = textOf(msg);
  // Pictures and PDFs go to the assistant (e.g. a calendar to copy); the admin program has no use for them.
  if (!text && fileOf(msg)) return toAsisten(msg, PENGURUS);
  if (!text) {
    await sendText(from, msg.document ? "Berkas jenis ini belum bisa dibaca. Kirim sebagai PDF atau foto." : TEXT.adminHelp);
    return;
  }

  if (await handlePiketCommand(from, text)) return;

  const today = todaySydney();
  const cmd = parseCommand(text, today);
  const session = await getBotSession<AdminSession>(from);

  if (session && (await continueAdminSession(from, session, cmd, today))) return;

  // What the admin program doesn't know goes to the assistant (spec §17.6), so admins just write to it.

  switch (cmd.type) {
    case "cash":
      return startCash(from, cmd.name, cmd.amount, cmd.date, today, cmd.oldDebt, cmd.method);
    case "cash_invalid": {
      const verb = cmd.method === "transfer" ? "transfer" : "cash";
      await sendText(
        from,
        cmd.reason === "date"
          ? `Tanggal tidak dikenali. Contoh: ${verb} Ahmad 120 3/11`
          : cmd.reason === "amount"
            ? `Jumlah tidak dikenali. Contoh: ${verb} Ahmad 120`
            : `Format: ${verb} <nama> <jumlah> [tgl]. Contoh: ${verb} Ahmad 120`,
      );
      return;
    }
    case "status":
      // "cek jadwal khotbah bulan depan" looks like a status check, but no renter has that name: a question for the assistant.
      if (await adminStatus(from, cmd.name, today)) return;
      return toAsisten(msg, PENGURUS, { note: noRenterNote(cmd.name ?? "") });
    case "help":
      await sendText(from, TEXT.adminHelp);
      return;
    case "yes":
    case "no":
    case "number":
    case "amount":
    case "unknown":
    case "frequency":
    case "language":
      return toAsisten(msg, PENGURUS);
  }
}

/** Returns true if the message was consumed by the pending conversation. */
async function continueAdminSession(from: string, session: AdminSession, cmd: Command, today: DateStr): Promise<boolean> {
  switch (session.kind) {
    case "cash_pick": {
      if (cmd.type === "no") {
        await clearBotSession(from);
        await sendText(from, "Dibatalkan.");
        return true;
      }
      if (cmd.type !== "number") break;
      const renterId = session.candidates[cmd.value - 1];
      if (!renterId) {
        await sendText(from, `Pilih nomor 1–${session.candidates.length}, atau balas BATAL.`);
        return true;
      }
      const snap = await readSnapshot();
      const renter = snap.renters.find((r) => r.id === renterId);
      if (!renter) break;
      await askCashConfirm(from, snap, renter, session.amount, session.date, today, !!session.oldDebt, session.method ?? "tunai");
      return true;
    }
    case "cash_confirm": {
      if (cmd.type === "yes") {
        await clearBotSession(from);
        const method = session.method ?? "tunai";
        const outcome = await recordApprovedPayment({
          renterId: session.renterId,
          amount: session.amount,
          date: session.date ?? today,
          method,
          source: "wa",
          purpose: session.oldDebt ? "utang_lama" : "sewa",
        });
        await sendText(
          from,
          `✅ Tercatat: ${method} ${formatMoney(outcome.payment.jumlah)}${session.oldDebt ? " (tunggakan lama)" : ""} dari ${outcome.renter.nama} (${formatDate(outcome.payment.tanggal_bayar)}). ` +
            (outcome.receiptSent ? "Kwitansi sudah dikirim ke penyewa." : "⚠️ Kwitansi gagal dikirim ke penyewa.") +
            `\nStatus: ${statusLine(outcome.after, "id", false)}`,
        );
        return true;
      }
      if (cmd.type === "no") {
        await clearBotSession(from);
        await sendText(from, "Dibatalkan, tidak ada yang dicatat.");
        return true;
      }
      break;
    }
    case "edit_amount": {
      if (cmd.type === "no") {
        await clearBotSession(from);
        await sendText(from, "Baik, jumlahnya tidak diubah.");
        return true;
      }
      if (cmd.type !== "number" && cmd.type !== "amount") break;
      await clearBotSession(from);
      const current = (await readSnapshot()).payments.find((x) => x.id === session.paymentId);
      if (current?.status === "disetujui") await doCorrect(from, session.paymentId, cmd.value);
      else await doApprove(from, session.paymentId, cmd.value);
      return true;
    }
  }
  // Anything else: drop the stale conversation and treat the message as a new command.
  await clearBotSession(from);
  return false;
}

async function startCash(
  from: string,
  name: string,
  amount: number,
  date: DateStr | null,
  today: DateStr,
  oldDebt = false,
  method: PaymentMethod = "tunai",
) {
  const snap = await readSnapshot();
  const matches = matchRenters(name, snap.renters);
  if (matches.length === 0) {
    await sendText(from, `Penyewa "${name}" tidak ditemukan. Ketik *status* untuk melihat daftar nama.`);
    return;
  }
  if (matches.length === 1) return askCashConfirm(from, snap, matches[0], amount, date, today, oldDebt, method);

  const list = matches.slice(0, 9);
  await setBotSession(from, {
    kind: "cash_pick",
    candidates: list.map((r) => r.id),
    amount,
    date,
    oldDebt,
    method,
  } satisfies AdminSession);
  await sendText(
    from,
    [`Ada beberapa penyewa yang cocok dengan "${name}":`, ...list.map((r, i) => `${i + 1}. ${r.nama} (${roomLabel(snap, r)})`), "Balas dengan nomornya."].join(
      "\n",
    ),
  );
}

async function askCashConfirm(
  from: string,
  snap: Snapshot,
  renter: Renter,
  amount: number,
  date: DateStr | null,
  today: DateStr,
  oldDebt = false,
  method: PaymentMethod = "tunai",
) {
  if (oldDebt) {
    const remaining = oldDebtStatus(renter, snap.payments)?.remaining ?? 0;
    if (remaining <= 0) {
      await sendText(from, `${renter.nama} tidak punya tunggakan lama. Isi dulu kolom Tunggakan lama di website, atau catat tanpa kata "utang".`);
      return;
    }
    if (amount > remaining) {
      await sendText(from, `Jumlah melebihi sisa tunggakan lama ${renter.nama} (${formatMoney(remaining)}).`);
      return;
    }
  }
  await setBotSession(from, { kind: "cash_confirm", renterId: renter.id, amount, date, oldDebt, method } satisfies AdminSession);
  const when = date && date !== today ? ` pada ${formatDate(date)}` : "";
  await sendText(
    from,
    `Catat ${method} ${formatMoney(amount)}${oldDebt ? " untuk *tunggakan lama*" : ""} dari ${renter.nama} (${roomLabel(snap, renter)})${when}? Balas YA.`,
  );
}

async function handleAdminButton(from: string, buttonId: string) {
  const [action, paymentId] = buttonId.split(":", 2);
  if (!paymentId) {
    await sendText(from, TEXT.adminHelp);
    return;
  }
  if (action === "approve") {
    const snap = await readSnapshot();
    const p = snap.payments.find((x) => x.id === paymentId);
    if (p && p.status === "menunggu" && p.jumlah <= 0) {
      await setBotSession(from, { kind: "edit_amount", paymentId } satisfies AdminSession);
      await sendText(from, `Jumlah untuk ${paymentId} belum diketahui. Balas dengan jumlah yang diterima (contoh: 120).`);
      return;
    }
    return doApprove(from, paymentId);
  }
  if (action === "edit") {
    await setBotSession(from, { kind: "edit_amount", paymentId } satisfies AdminSession);
    await sendText(from, `Balas dengan jumlah yang benar untuk ${paymentId} (contoh: 120), atau BATAL.`);
    return;
  }
  if (action === "reject") {
    try {
      const before = (await readSnapshot()).payments.find((x) => x.id === paymentId);
      const wasApproved = before?.status === "disetujui";
      const outcome = await rejectPayment(paymentId, wasApproved ? "dibatalkan via WhatsApp" : "ditolak via WhatsApp");
      await sendText(
        from,
        `❌ ${wasApproved ? "Dibatalkan" : "Ditolak"}: ${formatMoney(outcome.payment.jumlah)} dari ${outcome.renter.nama}. ` +
          (outcome.receiptSent
            ? wasApproved
              ? "Penyewa sudah diminta mengirim ulang bukti."
              : "Penyewa sudah diberi tahu."
            : "⚠️ Pemberitahuan ke penyewa gagal terkirim.") +
          `\nStatus sekarang: ${statusLine(outcome.after, "id", false)}`,
      );
    } catch (err) {
      await sendText(from, `Tidak bisa menolak ${paymentId}: ${(err as Error).message}`);
    }
    return;
  }
  await sendText(from, TEXT.adminHelp);
}

function approvedSummary(o: { payment: Payment; oldDebtPart: number }): string {
  if (o.oldDebtPart <= 0) return formatMoney(o.payment.jumlah);
  if (o.payment.untuk === "utang_lama") return `${formatMoney(o.payment.jumlah)} (tunggakan lama)`;
  return `${formatMoney(o.payment.jumlah)} sewa + ${formatMoney(o.oldDebtPart)} tunggakan lama`;
}

async function doApprove(from: string, paymentId: string, amount?: number) {
  try {
    const outcome = await approvePayment(paymentId, amount);
    await sendText(
      from,
      `✅ Disetujui: ${approvedSummary(outcome)} dari ${outcome.renter.nama}. ` +
        (outcome.receiptSent ? "Kwitansi sudah dikirim ke penyewa." : "⚠️ Kwitansi gagal dikirim ke penyewa.") +
        `\nStatus: ${statusLine(outcome.after, "id", false)}`,
    );
  } catch (err) {
    await sendText(from, `Tidak bisa menyetujui ${paymentId}: ${(err as Error).message}`);
  }
}

async function doCorrect(from: string, paymentId: string, amount: number) {
  try {
    const outcome = await correctApprovedAmount(paymentId, amount);
    await sendText(
      from,
      `✏️ Jumlah diubah: ${formatMoney(outcome.payment.jumlah)} dari ${outcome.renter.nama}. ` +
        (outcome.receiptSent ? "Kwitansi baru sudah dikirim ke penyewa." : "⚠️ Kwitansi baru gagal dikirim ke penyewa.") +
        `\nStatus: ${statusLine(outcome.after, "id", false)}`,
    );
  } catch (err) {
    await sendText(from, `Tidak bisa mengubah ${paymentId}: ${(err as Error).message}`);
  }
}

// ---------------------------------------------------------------------------
// Admin status (§5.2)

const BADGE: Record<StatusResult["status"], string> = {
  terlambat: "🔴",
  menunggu: "🟡",
  lunas: "🟢",
  keluar: "⚪",
};

/** Send the status of one renter or of everyone. False (nothing sent) when no renter matches `name`. */
async function adminStatus(from: string, name: string | null, today: DateStr): Promise<boolean> {
  const snap = await readSnapshot();

  if (name) {
    const matches = matchRenters(name, snap.renters).slice(0, 3);
    if (!matches.length) return false;
    const blocks = matches.map((r) => {
      const s = computeStatus(r, snap.payments, today);
      return [`${BADGE[s.status]} *${r.nama}* (${roomLabel(snap, r)})`, ...statusSummaryLines(s), renterLink(r)].join("\n");
    });
    await sendText(from, [...blocks, ringkasanLink()].join("\n\n"));
    return true;
  }

  const rows = snap.renters
    .map((r) => ({ r, s: computeStatus(r, snap.payments, today) }))
    .filter(({ s }) => s.status !== "keluar" || s.overdue > 0 || (s.oldDebt?.remaining ?? 0) > 0);
  const order: Record<StatusResult["status"], number> = { terlambat: 0, menunggu: 1, lunas: 2, keluar: 3 };
  rows.sort((a, b) => order[a.s.status] - order[b.s.status] || b.s.overdue - a.s.overdue || a.r.nama.localeCompare(b.r.nama));

  const totalOverdue = rows.reduce((sum, x) => sum + x.s.overdue, 0);
  const lateCount = rows.filter((x) => x.s.overdue > 0 && !x.s.movedOut).length;
  const totalOld = rows.reduce((sum, x) => sum + (x.s.oldDebt?.remaining ?? 0), 0);
  const lines = rows.map(({ r, s }) => {
    const house = snap.rooms.find((k) => k.id === r.kamar_id)?.rumah ?? "?";
    let detail: string;
    if (s.status === "terlambat") detail = `terlambat ${formatMoney(s.overdue)} (${s.overdueWeeks} mgg)`;
    else if (s.status === "menunggu")
      detail = `menunggu verifikasi ${formatMoney(s.pendingAmount)}${s.overdue > 0 ? `, tunggakan ${formatMoney(s.overdue)}` : ""}`;
    else if (s.status === "keluar") detail = s.overdue > 0 ? `keluar, sisa ${formatMoney(s.overdue)}` : "keluar";
    else detail = `lunas s/d ${s.paidUntil ? formatDate(s.paidUntil) : "-"}`;
    const old = s.oldDebt?.remaining ?? 0;
    if (old > 0) detail += `, tunggakan lama ${formatMoney(old)}`;
    const badge = s.status === "lunas" && old > 0 ? "🟠" : BADGE[s.status];
    return `${badge} ${r.nama} (${house}) — ${detail}`;
  });

  const body = [
    `*Ringkasan ${formatDate(today)}*`,
    `Terlambat: ${lateCount} orang, total ${formatMoney(totalOverdue)}`,
    totalOld > 0 ? `Tunggakan lama: ${formatMoney(totalOld)}` : "",
    "",
    ...lines,
  ]
    .filter((l, i, arr) => l !== "" || (i > 0 && arr[i - 1] !== ""))
    .join("\n");
  // Trim the list, never the link, if the message gets too long for WhatsApp.
  const footer = `\n\n${ringkasanLink()}`;
  await sendText(from, body.slice(0, 4000 - footer.length) + footer);
  return true;
}

function ringkasanLink(): string {
  return `🔗 Ringkasan lengkap: ${env.publicBaseUrl}/sb-management`;
}
