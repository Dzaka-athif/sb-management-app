/**
 * The public demo's rent data: made-up people, rooms and payments, always
 * relative to today, and what its buttons do to them. Pure, no I/O: the demo
 * runs in the visitor's browser and never touches the real sheet or WhatsApp.
 */
import { computeStatus, oldDebtStatus } from "../billing/engine";
import { addDays, type DateStr, diffDays, mondayOf } from "../dates";
import { formatMoney, type Lang } from "../format";
import { translator } from "../i18n/shared";
import { fillTemplate, langOf, receiptTemplateParams, reminderText, renterText, statusReplyText, templateLink } from "../messages";
import { suggestedOldDebtPart } from "../old-debt-part";
import type { HistoryWeek, Payment, PaymentMethod, PaymentPurpose, Renter, Room, Snapshot } from "../types";

/** The demo lives under this path; links in its messages stay inside it. */
export const DEMO = "/demo";
export const demoRenterPath = (id: string) => `${DEMO}/sb-management/penyewa/${id}`;

/** One line of a renter's chat with the bot. */
export interface ChatLine {
  id: string;
  renterId: string;
  from: "penyewa" | "bot";
  text: string;
  link?: { text: string; url: string };
  /** A transfer slip sent as a picture. */
  slip?: { amount: number; date: DateStr };
}

export interface DemoRent {
  snap: Snapshot;
  history: HistoryWeek[];
  chat: ChatLine[];
}

/** A change to the demo, the bot message it would send, or why it can't be done. */
export type RentChange = { ok: true; rent: DemoRent; message: string; sent?: ChatLine } | { ok: false; message: string };

const WEEKS = 14;

const ROOMS: Room[] = [
  { id: "K-1", rumah: "SB3", nama_kamar: "Kamar 1", tarif_mingguan: 100, catatan: "" },
  { id: "K-2", rumah: "SB3", nama_kamar: "Kamar 2", tarif_mingguan: 80, catatan: "" },
  { id: "K-3", rumah: "SB3", nama_kamar: "Kamar 3", tarif_mingguan: 60, catatan: "" },
  { id: "K-4", rumah: "SB7", nama_kamar: "Kamar 1", tarif_mingguan: 100, catatan: "" },
  { id: "K-5", rumah: "SB7", nama_kamar: "Kamar 2", tarif_mingguan: 80, catatan: "" },
  { id: "K-6", rumah: "SB7", nama_kamar: "Kamar 3", tarif_mingguan: 80, catatan: "" },
  { id: "K-7", rumah: "SB7", nama_kamar: "Kamar 4", tarif_mingguan: 60, catatan: "" },
];

/** Ids of the demo's renters, so their pages can be built ahead. */
export const DEMO_RENTER_IDS = ["omar", "budi", "dewi", "rudi", "nur", "ahmad", "siti", "hasan", "fatimah", "agus"] as const;

/** The renter the chat opens on: gets English messages, and is behind, so every step has something to show. */
export const DEMO_CHAT_RENTER = "omar";

// A number from the range Australia keeps free for films and examples.
const FICTIONAL_PHONE = "61491570006";

export function demoRent(today: DateStr): DemoRent {
  const monday = mondayOf(today);
  const start = addDays(monday, -7 * WEEKS);
  const renter = (id: (typeof DEMO_RENTER_IDS)[number], nama: string, sapaan: string, kamar_id: string, frekuensi: Renter["frekuensi"], more: Partial<Renter> = {}): Renter => ({
    id,
    nama,
    sapaan,
    no_wa: FICTIONAL_PHONE,
    kamar_id,
    tarif_mingguan: ROOMS.find((r) => r.id === kamar_id)!.tarif_mingguan,
    frekuensi,
    frekuensi_sebelumnya: null,
    frekuensi_berlaku_mulai: null,
    tanggal_masuk: addDays(start, -200),
    mulai_tagih: start,
    tanggal_keluar: null,
    saldo_awal: 0,
    utang_lama: 0,
    bahasa: "id",
    status: "aktif",
    catatan: "",
    ...more,
  });
  const renters = [
    renter("omar", "Omar Siddiqui", "Bapak", "K-5", "mingguan", { bahasa: "en" }),
    renter("budi", "Budi Santoso", "Bapak", "K-2", "2-mingguan"),
    renter("dewi", "Dewi Lestari", "Ibu", "K-3", "mingguan"),
    renter("rudi", "Rudi Hartono", "Bapak", "K-7", "mingguan"),
    renter("nur", "Nur Aini", "Ibu", "K-6", "mingguan", { utang_lama: 640 }),
    renter("ahmad", "Ahmad Fauzi", "Bapak", "K-5", "mingguan"),
    renter("siti", "Siti Rahmawati", "Ibu", "K-1", "bulanan"),
    renter("hasan", "Hasan Basri", "Bapak", "K-4", "2-mingguan"),
    renter("fatimah", "Fatimah Azzahra", "Ibu", "K-7", "mingguan", { tanggal_masuk: addDays(start, 52), mulai_tagih: addDays(start, 56) }),
    renter("agus", "Agus Salim", "Bapak", "K-4", "mingguan", { tanggal_keluar: addDays(start, 41), status: "keluar" }),
  ];

  let n = 0;
  /** A payment `day` days after the first billed Monday, never in the future. */
  const pay = (penyewa_id: string, day: number, jumlah: number, metode: PaymentMethod, more: Partial<Payment> = {}): Payment => {
    n += 1;
    const wanted = addDays(start, day);
    const tanggal = wanted > today ? today : wanted;
    const photo = metode === "transfer";
    return {
      id: `B-${String(n).padStart(3, "0")}`,
      penyewa_id,
      tanggal_bayar: tanggal,
      jumlah,
      metode,
      status: "disetujui",
      bukti_url: photo ? "demo" : "",
      ai_jumlah: photo ? jumlah : null,
      ai_tanggal: photo ? tanggal : null,
      ai_keyakinan: photo ? 0.97 : null,
      sumber: photo ? "wa" : "web",
      dibuat_pada: `${tanggal}T0${n % 9}:00:00.000Z`,
      disetujui_pada: `${tanggal}T09:30:00.000Z`,
      catatan: "",
      untuk: "sewa",
      ...more,
    };
  };
  /** One payment per `every` weeks, on the Sunday that ends them, for the first `weeks` weeks. */
  const regular = (id: string, rate: number, weeks: number, method: PaymentMethod, every = 1, from = 0) =>
    Array.from({ length: Math.floor(weeks / every) }, (_, i) => pay(id, from + 7 * every * (i + 1) - 1, rate * every, method));

  const payments = [
    ...regular("omar", 80, WEEKS - 3, "transfer"),
    ...regular("budi", 80, WEEKS - 4, "tunai", 2),
    ...regular("dewi", 60, WEEKS - 1, "transfer"),
    pay("dewi", 7 * WEEKS - 1, 30, "tunai"),
    ...regular("rudi", 60, WEEKS - 2, "transfer"),
    pay("rudi", 7 * WEEKS, 120, "transfer", { status: "menunggu", disetujui_pada: "" }),
    ...regular("nur", 80, WEEKS, "transfer"),
    pay("nur", 33, 100, "tunai", { untuk: "utang_lama" }),
    pay("nur", 63, 100, "transfer", { untuk: "utang_lama" }),
    ...regular("ahmad", 80, WEEKS, "tunai"),
    ...regular("siti", 100, WEEKS, "transfer", 4),
    pay("siti", 7 * WEEKS - 4, 400, "transfer"),
    ...regular("hasan", 100, WEEKS, "transfer", 2),
    ...regular("fatimah", 60, WEEKS - 8, "transfer", 1, 56),
    pay("fatimah", 7 * WEEKS, 120, "transfer"),
    pay("agus", 20, 300, "tunai"),
    pay("agus", 41, 300, "tunai"),
  ];

  // Weeks from the old spreadsheet, before this app took over the billing.
  const old: [HistoryWeek["status"], number][] = [
    ["lunas", 80],
    ["lunas", 80],
    ["tidak_tinggal", 0],
    ["dibebaskan", 80],
    ["lunas", 80],
    ["lunas", 80],
  ];
  const history = ["ahmad", "omar"].flatMap((penyewa_id) =>
    old.map(([status, tarif], i): HistoryWeek => {
      const minggu = addDays(start, -7 * (old.length - i));
      return { penyewa_id, minggu, tarif, dibayar: status === "lunas" ? tarif : 0, status, tanggal_bayar: status === "lunas" ? addDays(minggu, 6) : null, catatan: "" };
    }),
  );

  // Those who are behind have had the bot's weekly reminder.
  let rent: DemoRent = { snap: { rooms: ROOMS, renters, payments, warnings: [] }, history, chat: [] };
  for (const r of renters) {
    const change = sendReminder(rent, r.id, today);
    if (change.ok) rent = change.rent;
  }
  return rent;
}

// ---------------------------------------------------------------------------
// What the buttons do

const find = (rent: DemoRent, id: string) => rent.snap.renters.find((r) => r.id === id);
const withPayments = (rent: DemoRent, payments: Payment[]): DemoRent => ({ ...rent, snap: { ...rent.snap, payments } });
const say = (rent: DemoRent, line: Omit<ChatLine, "id">): { rent: DemoRent; line: ChatLine } => {
  const full = { ...line, id: `c${rent.chat.length + 1}` };
  return { rent: { ...rent, chat: [...rent.chat, full] }, line: full };
};

/** What the bot writes back to a renter. */
function reply(rent: DemoRent, renter: Renter, text: string, link?: ChatLine["link"]) {
  return say(rent, { renterId: renter.id, from: "bot", text, link });
}

/** The receipt the site sends, word for word, for a payment that was just approved. */
function receipt(rent: DemoRent, renter: Renter, p: Payment, total: number, today: DateStr) {
  const after = computeStatus(renter, rent.snap.payments, today);
  const text = fillTemplate("kuitansi_pembayaran", langOf(renter), receiptTemplateParams(renter, total, p.metode, p.tanggal_bayar, after, p.untuk === "utang_lama"));
  return reply(rent, renter, text, templateLink("kuitansi_pembayaran", langOf(renter), DEMO, renter.id) ?? undefined);
}

const cents = (x: number) => Math.round(x * 100) / 100;
const validAmount = (x: number) => Number.isFinite(x) && x > 0 && x <= 10_000;

export function approvePayment(rent: DemoRent, id: string, today: DateStr, now: string, amount?: number, oldDebtPart?: number, lang: Lang = "id"): RentChange {
  const t = translator(lang);
  const p = rent.snap.payments.find((x) => x.id === id);
  const renter = p && find(rent, p.penyewa_id);
  if (!p || !renter) return { ok: false, message: t("Pembayaran tidak ditemukan", "Payment not found") };
  if (p.status !== "menunggu") return { ok: false, message: t(`Pembayaran sudah ${p.status}`, p.status === "ditolak" ? "Payment already rejected" : "Payment already approved") };
  const total = amount ?? p.jumlah;
  if (!validAmount(total)) return { ok: false, message: t("Jumlah harus lebih dari 0", "The amount must be more than 0") };
  const left = oldDebtStatus(renter, rent.snap.payments)?.remaining ?? 0;
  const part = cents(Math.max(0, Math.min(oldDebtPart ?? suggestedOldDebtPart(p) ?? 0, total, left)));
  const approved: Payment = { ...p, status: "disetujui", disetujui_pada: now, jumlah: part >= total ? total : cents(total - part), untuk: part >= total ? "utang_lama" : "sewa" };
  const rows = rent.snap.payments.map((x) => (x.id === id ? approved : x));
  if (part > 0 && part < total) rows.push({ ...approved, id: `${p.id}-L`, jumlah: part, untuk: "utang_lama", catatan: `bagian tunggakan lama dari ${p.id}` });
  const r = receipt(withPayments(rent, rows), renter, approved, total, today);
  return { ok: true, rent: r.rent, sent: r.line, message: t(`Disetujui: ${renter.nama} ${formatMoney(total)}. Kuitansi dikirim.`, `Approved: ${renter.nama} ${formatMoney(total)}. Receipt sent.`) };
}

export function rejectPayment(rent: DemoRent, id: string, lang: Lang = "id"): RentChange {
  const t = translator(lang);
  const p = rent.snap.payments.find((x) => x.id === id);
  const renter = p && find(rent, p.penyewa_id);
  if (!p || !renter) return { ok: false, message: t("Pembayaran tidak ditemukan", "Payment not found") };
  if (p.status !== "menunggu") return { ok: false, message: t(`Pembayaran sudah ${p.status}`, p.status === "ditolak" ? "Payment already rejected" : "Payment already approved") };
  const r = reply(withPayments(rent, rent.snap.payments.map((x) => (x.id === id ? { ...x, status: "ditolak" as const } : x))), renter, renterText(renter).rejected());
  return { ok: true, rent: r.rent, sent: r.line, message: t(`Ditolak. ${renter.nama} sudah diberi tahu untuk menghubungi pengurus.`, `Rejected. ${renter.nama} has been told to contact the committee.`) };
}

export interface NewPayment {
  renterId: string;
  amount: number;
  date: DateStr;
  method: PaymentMethod;
  purpose: PaymentPurpose;
  note: string;
  sendReceipt: boolean;
}

const newId = (rent: DemoRent) => `B-${String(rent.snap.payments.length + 1).padStart(3, "0")}`;

export function recordPayment(rent: DemoRent, input: NewPayment, today: DateStr, now: string, lang: Lang = "id"): RentChange {
  const t = translator(lang);
  const renter = find(rent, input.renterId);
  if (!renter) return { ok: false, message: t("Pilih penyewa", "Choose a renter") };
  if (!validAmount(input.amount)) return { ok: false, message: t("Jumlah harus lebih dari 0", "The amount must be more than 0") };
  if (!input.date || input.date > today || diffDays(input.date, today) > 366) return { ok: false, message: t("Tanggal bayar tidak valid", "Not a valid payment date") };
  if (input.purpose === "utang_lama") {
    const left = oldDebtStatus(renter, rent.snap.payments)?.remaining ?? 0;
    if (left <= 0) return { ok: false, message: t(`${renter.nama} tidak punya tunggakan lama.`, `${renter.nama} has no old arrears.`) };
    if (input.amount > left) return { ok: false, message: t(`Jumlah melebihi sisa tunggakan lama (${formatMoney(left)}).`, `The amount is more than the old arrears left (${formatMoney(left)}).`) };
  }
  const p: Payment = {
    id: newId(rent),
    penyewa_id: renter.id,
    tanggal_bayar: input.date,
    jumlah: cents(input.amount),
    metode: input.method,
    status: "disetujui",
    bukti_url: "",
    ai_jumlah: null,
    ai_tanggal: null,
    ai_keyakinan: null,
    sumber: "web",
    dibuat_pada: now,
    disetujui_pada: now,
    catatan: input.note,
    untuk: input.purpose,
  };
  const next = withPayments(rent, [...rent.snap.payments, p]);
  const done = t(`Tercatat: ${renter.nama} ${formatMoney(p.jumlah)}.`, `Recorded: ${renter.nama} ${formatMoney(p.jumlah)}.`);
  if (!input.sendReceipt) return { ok: true, rent: next, message: done };
  const r = receipt(next, renter, p, p.jumlah, today);
  return { ok: true, rent: r.rent, sent: r.line, message: `${done} ${t("Kuitansi dikirim.", "Receipt sent.")}` };
}

export function sendReminder(rent: DemoRent, renterId: string, today: DateStr, lang: Lang = "id"): RentChange {
  const t = translator(lang);
  const renter = find(rent, renterId);
  if (!renter) return { ok: false, message: t("Penyewa tidak ditemukan", "Renter not found") };
  const s = computeStatus(renter, rent.snap.payments, today);
  if (s.overdue <= 0) return { ok: false, message: t(`${renter.nama} tidak punya tunggakan.`, `${renter.nama} owes nothing.`) };
  const r = reply(rent, renter, reminderText(renter, s), templateLink("pengingat_sewa", langOf(renter), DEMO, renter.id) ?? undefined);
  return { ok: true, rent: r.rent, sent: r.line, message: t(`Pengingat dikirim ke ${renter.nama}.`, `Reminder sent to ${renter.nama}.`) };
}

/** What the renter would transfer now: all they owe, else one week. */
export function nextTransfer(rent: DemoRent, renter: Renter, today: DateStr): number {
  return computeStatus(renter, rent.snap.payments, today).overdue || renter.tarif_mingguan;
}

/** The renter writes to the bot: "status", "help", or a photo of a transfer. */
export function renterSays(rent: DemoRent, renterId: string, what: "status" | "bantuan" | "bukti", today: DateStr, now: string): DemoRent {
  const renter = find(rent, renterId);
  if (!renter) return rent;
  const en = langOf(renter) === "en";
  if (what === "bukti") {
    const amount = nextTransfer(rent, renter, today);
    const asked = say(rent, { renterId, from: "penyewa", text: "", slip: { amount, date: today } }).rent;
    const p: Payment = {
      id: newId(rent),
      penyewa_id: renterId,
      tanggal_bayar: today,
      jumlah: amount,
      metode: "transfer",
      status: "menunggu",
      bukti_url: "demo",
      ai_jumlah: amount,
      ai_tanggal: today,
      ai_keyakinan: 0.98,
      sumber: "wa",
      dibuat_pada: now,
      disetujui_pada: "",
      catatan: "",
      untuk: "sewa",
    };
    return reply(withPayments(asked, [...asked.snap.payments, p]), renter, renterText(renter).receivedProof).rent;
  }
  const asked = say(rent, { renterId, from: "penyewa", text: what === "bantuan" && en ? "help" : what }).rent;
  const text = what === "status" ? statusReplyText(renter, computeStatus(renter, rent.snap.payments, today), demoRenterPath(renterId)) : renterText(renter).help;
  return reply(asked, renter, text).rent;
}
