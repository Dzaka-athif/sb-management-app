/**
 * All Indonesian message texts (spec §5.3, §6). Tone: polite, respectful,
 * religiously appropriate, clearly an automatic message. Final wording: Q6.
 */
import type { Coverage, StatusResult } from "./billing/engine";
import { formatDate, formatMoney, formatRange } from "./format";
import type { Frequency, PaymentMethod, Renter } from "./types";

export const SIGNATURE = "— Sistem Rumah Sabilillah (pesan otomatis)";

function greeting(r: Pick<Renter, "sapaan" | "nama">): string {
  const first = r.nama.split(/\s+/)[0];
  return `Assalamu'alaikum ${r.sapaan} ${first},`;
}

/** Bullet line for WhatsApp messages. */
function bullet(text: string): string {
  return `• ${text}`;
}

/** Status as bullet points: paid-up-to, overdue, credit, next bill, pending. */
export function statusSummaryLines(s: StatusResult): string[] {
  const lines: string[] = [];
  if (s.status === "keluar") lines.push(bullet("Status: sudah keluar"));
  const old = s.oldDebt?.remaining ?? 0;
  // With old arrears, current overdue is "baru" so "tidak ada" doesn't read as "nothing owed".
  const label = old > 0 ? "Tunggakan baru" : "Tunggakan";
  lines.push(bullet(`Lunas s/d: ${s.paidUntil ? formatDate(s.paidUntil) : "belum lunas"}`));
  if (s.overdue > 0) lines.push(bullet(`${label}: *${formatMoney(s.overdue)}* (${s.overdueWeeks} minggu)`));
  else lines.push(bullet(`${label}: tidak ada`));
  if (s.credit > 0) lines.push(bullet(`Kredit: ${formatMoney(s.credit)}`));
  if (s.nextDue && s.nextDue.remaining > 0)
    lines.push(
      bullet(
        `Tagihan berikutnya: ${formatMoney(s.nextDue.remaining)} untuk ${formatRange(s.nextDue.start, s.nextDue.end)}, jatuh tempo ${formatDate(s.nextDue.dueDate)}`,
      ),
    );
  if (s.pendingCount > 0) lines.push(bullet(`Menunggu verifikasi: ${formatMoney(s.pendingAmount)}`));
  if (old > 0) {
    lines.push(bullet(`Tunggakan lama: *${formatMoney(old)}* (dicicil terpisah)`));
    if (s.overdue > 0) lines.push(bullet(`Total belum dibayar: ${formatMoney(s.overdue + old)}`));
  }
  return lines;
}

/** Join message blocks with a blank line between them; empty blocks are dropped. */
function blocks(...parts: (string | string[] | false | null | undefined)[]): string {
  return parts
    .map((p) => (Array.isArray(p) ? p.filter(Boolean).join("\n") : p || ""))
    .filter(Boolean)
    .join("\n\n");
}

export function receiptText(
  renter: Renter,
  amount: number,
  method: PaymentMethod,
  paidOn: string,
  coverage: Coverage,
  after: StatusResult,
  /** Part of the same transfer that went to the separate old debt. */
  oldDebtPart?: number,
): string {
  const covered: string[] = [];
  if (coverage.openingCovered > 0) covered.push(bullet(`Tunggakan sebelumnya: ${formatMoney(coverage.openingCovered)}`));
  for (const w of coverage.weeks) {
    covered.push(bullet(`${formatRange(w.start, w.end)}: ${w.state === "lunas" ? "lunas" : `kurang ${formatMoney(w.remaining)}`}`));
  }
  if (coverage.leftover > 0) covered.push(bullet(`Sisa kredit: ${formatMoney(coverage.leftover)}`));
  return blocks(
    greeting(renter),
    oldDebtPart
      ? `Alhamdulillah, pembayaran sebesar *${formatMoney(amount + oldDebtPart)}* (${method}) telah diterima pada ${formatDate(paidOn)}: ${formatMoney(amount)} untuk sewa dan ${formatMoney(oldDebtPart)} untuk tunggakan lama.`
      : `Alhamdulillah, pembayaran sewa sebesar *${formatMoney(amount)}* (${method}) telah diterima pada ${formatDate(paidOn)}.`,
    covered.length ? ["Pembayaran sewa ini menutupi:", ...covered] : null,
    [
      "Status sekarang:",
      bullet(after.paidUntil ? `Lunas s/d: ${formatDate(after.paidUntil)}` : "Belum lunas"),
      after.overdue > 0 ? bullet(`${after.oldDebt && after.oldDebt.remaining > 0 ? "Tunggakan baru" : "Tunggakan"}: ${formatMoney(after.overdue)}`) : "",
      after.oldDebt ? bullet(after.oldDebt.remaining > 0 ? `Sisa tunggakan lama: ${formatMoney(after.oldDebt.remaining)}` : "Tunggakan lama: lunas") : "",
    ],
    ["Jazakumullahu khairan.", SIGNATURE],
  );
}

/** Receipt for a payment towards the separate old debt (not rent). */
export function oldDebtReceiptText(
  renter: Renter,
  amount: number,
  method: PaymentMethod,
  paidOn: string,
  after: StatusResult,
): string {
  const remaining = after.oldDebt?.remaining ?? 0;
  return blocks(
    greeting(renter),
    `Alhamdulillah, pembayaran tunggakan lama sebesar *${formatMoney(amount)}* (${method}) telah diterima pada ${formatDate(paidOn)}.`,
    [
      "Tunggakan lama:",
      after.oldDebt ? bullet(`Total: ${formatMoney(after.oldDebt.total)}`) : "",
      after.oldDebt ? bullet(`Sudah dibayar: ${formatMoney(after.oldDebt.paid)}`) : "",
      bullet(remaining > 0 ? `Sisa: *${formatMoney(remaining)}*` : "Lunas. Alhamdulillah."),
    ],
    "Pembayaran ini untuk tunggakan lama, tidak mengubah tagihan sewa mingguan.",
    ["Jazakumullahu khairan.", SIGNATURE],
  );
}

export function reminderText(renter: Renter, s: StatusResult): string {
  const period = s.overdueRange ? formatRange(s.overdueRange.start, s.overdueRange.end, true) : null;
  return blocks(
    greeting(renter),
    "Ini adalah pengingat otomatis dari sistem Rumah Sabilillah. Pembayaran sewa berikut belum tercatat:",
    [
      period ? bullet(`Periode: ${period}`) : "",
      bullet(`Jumlah: *${formatMoney(s.overdue)}*`),
      s.openingOutstanding > 0 ? bullet(`Termasuk tunggakan sebelumnya: ${formatMoney(s.openingOutstanding)}`) : "",
    ],
    "Jika sudah membayar, mohon kirimkan bukti transfer ke nomor ini, atau abaikan pesan ini apabila sudah membayar tunai kepada pengurus.",
    ["Jazakumullahu khairan.", SIGNATURE],
  );
}

export function statusReplyText(renter: Renter, s: StatusResult, link: string): string {
  return blocks(greeting(renter), [`Status sewa ${renter.nama}:`, ...statusSummaryLines(s)], `Detail: ${link}`, SIGNATURE);
}

const FREQ_WORD: Record<Frequency, string> = {
  mingguan: "mingguan (setiap minggu)",
  "2-mingguan": "2 mingguan (setiap 2 minggu)",
  bulanan: "bulanan (setiap bulan)",
};

export function frequencyOptionsText(renter: Renter, current: Frequency): string {
  return blocks(
    greeting(renter),
    `Frekuensi bayar saat ini: *${FREQ_WORD[current]}*.`,
    ["Untuk mengganti, ketik salah satu:", bullet("*frekuensi mingguan*"), bullet("*frekuensi 2 mingguan*"), bullet("*frekuensi bulanan*")],
    "Perubahan berlaku segera, mulai dari periode yang sedang berjalan.",
    SIGNATURE,
  );
}

export function frequencyConfirmText(renter: Renter, from: Frequency, to: Frequency, after: StatusResult): string {
  return blocks(
    greeting(renter),
    `Frekuensi bayar akan diganti dari ${FREQ_WORD[from]} menjadi *${FREQ_WORD[to]}*, berlaku segera.`,
    ["Setelah diganti:", ...statusSummaryLines(after).filter((l) => !l.startsWith(bullet("Lunas s/d")))],
    "Balas *YA* untuk mengganti, atau *BATAL*.",
    SIGNATURE,
  );
}

export function frequencyChangedText(renter: Renter, to: Frequency, after: StatusResult, link: string): string {
  return blocks(
    greeting(renter),
    `Alhamdulillah, frekuensi bayar sudah diganti menjadi *${FREQ_WORD[to]}*.`,
    ["Status sekarang:", ...statusSummaryLines(after)],
    `Detail: ${link}`,
    ["Jazakumullahu khairan.", SIGNATURE],
  );
}

export const TEXT = {
  frequencyUnknown: "Mohon maaf, pilihan frekuensi tidak dikenali. Pilihan yang tersedia: *mingguan*, *2 mingguan*, atau *bulanan* (contoh: frekuensi bulanan).",
  frequencySame: (f: Frequency) => `Frekuensi bayar Anda sudah ${FREQ_WORD[f]}. Tidak ada yang diubah.`,
  frequencyCancelled: "Baik, frekuensi bayar tidak diubah.",
  frequencyMovedOut: "Data sewa Anda sudah berstatus keluar, jadi frekuensi bayar tidak dapat diubah. Silakan hubungi pengurus.",
  receivedProof: "Terima kasih, bukti pembayaran sedang diperiksa. Kami akan mengabari setelah diverifikasi.",
  unreadableProof:
    "Mohon maaf, gambar tersebut belum dapat dibaca sebagai bukti transfer. Mohon kirim ulang foto/screenshot yang lebih jelas, atau ketik jumlah yang ditransfer (contoh: 120).",
  unknownNumber: "Nomor ini belum terdaftar. Silakan hubungi pengurus.",
  rejected: (r: Renter) =>
    [greeting(r), "Mohon maaf, bukti pembayaran yang dikirim belum dapat kami verifikasi. Mohon hubungi pengurus untuk informasi lebih lanjut.", "Jazakumullahu khairan.", SIGNATURE].join("\n"),
  renterHelp: [
    "Layanan otomatis Rumah Sabilillah:",
    "• Kirim foto/screenshot bukti transfer untuk mencatat pembayaran.",
    "• Ketik *status* untuk melihat status pembayaran.",
    "• Ketik *frekuensi* untuk melihat atau mengganti frekuensi bayar (mingguan, 2 mingguan, bulanan).",
    "• Ketik *bantuan* untuk melihat pesan ini.",
    "Untuk hal lain, silakan hubungi pengurus.",
  ].join("\n"),
  adminHelp: [
    "Perintah admin:",
    "• *cash <nama> <jumlah>* — catat tunai hari ini (contoh: cash Ahmad 120)",
    "• *cash <nama> <jumlah> <tgl>* — dengan tanggal (contoh: cash Ahmad 120 3/11)",
    "• *cash <nama> <jumlah> utang* — bayar tunggakan lama (contoh: cash Ratna 50 utang)",
    "• *status* — ringkasan semua penyewa",
    "• *status <nama>* — status satu penyewa",
    "• *mode penyewa* — coba bot sebagai penyewa (jika nomor ini juga tercatat sebagai penyewa)",
    "• *bantuan* — daftar perintah",
  ].join("\n"),
};
