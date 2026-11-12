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

export function statusSummaryLines(s: StatusResult): string[] {
  const lines: string[] = [];
  if (s.status === "keluar") lines.push("Status: sudah keluar.");
  lines.push(`Lunas s/d: ${s.paidUntil ? formatDate(s.paidUntil) : "belum ada"}`);
  if (s.overdue > 0) lines.push(`Tunggakan: ${formatMoney(s.overdue)} (${s.overdueWeeks} minggu)`);
  else lines.push("Tunggakan: tidak ada");
  if (s.credit > 0) lines.push(`Kredit: ${formatMoney(s.credit)}`);
  if (s.nextDue && s.nextDue.remaining > 0)
    lines.push(
      `Tagihan berikutnya: ${formatMoney(s.nextDue.remaining)} untuk ${formatRange(s.nextDue.start, s.nextDue.end)}, jatuh tempo ${formatDate(s.nextDue.dueDate)}`,
    );
  if (s.pendingCount > 0) lines.push(`Menunggu verifikasi: ${formatMoney(s.pendingAmount)}`);
  return lines;
}

export function receiptText(
  renter: Renter,
  amount: number,
  method: PaymentMethod,
  paidOn: string,
  coverage: Coverage,
  after: StatusResult,
): string {
  const parts: string[] = [];
  if (coverage.openingCovered > 0) parts.push(`tunggakan sebelumnya ${formatMoney(coverage.openingCovered)}`);
  for (const w of coverage.weeks) {
    parts.push(
      `${formatRange(w.start, w.end)} (${w.state === "lunas" ? "lunas" : `kurang ${formatMoney(w.remaining)}`})`,
    );
  }
  if (coverage.leftover > 0) parts.push(`sisa kredit ${formatMoney(coverage.leftover)}`);
  return [
    greeting(renter),
    `Alhamdulillah, pembayaran sewa sebesar ${formatMoney(amount)} (${method}) telah diterima pada ${formatDate(paidOn)}.`,
    parts.length ? `Pembayaran ini menutupi: ${parts.join(", ")}.` : "",
    `Status: ${after.paidUntil ? `lunas s/d ${formatDate(after.paidUntil)}` : "belum lunas"}${after.overdue > 0 ? `, tunggakan ${formatMoney(after.overdue)}` : ""}.`,
    "Jazakumullahu khairan.",
    SIGNATURE,
  ]
    .filter(Boolean)
    .join("\n");
}

export function reminderText(renter: Renter, s: StatusResult): string {
  const period = s.overdueRange ? formatRange(s.overdueRange.start, s.overdueRange.end, true) : null;
  const what = period
    ? `Pembayaran sewa untuk periode ${period} sebesar ${formatMoney(s.overdue)} belum tercatat.`
    : `Pembayaran sewa sebesar ${formatMoney(s.overdue)} belum tercatat.`;
  return [
    greeting(renter),
    "Ini adalah pengingat otomatis dari sistem Rumah Sabilillah.",
    what,
    s.openingOutstanding > 0 ? `(Termasuk tunggakan sebelumnya ${formatMoney(s.openingOutstanding)}.)` : "",
    "Jika sudah membayar, mohon kirimkan bukti transfer ke nomor ini, atau abaikan pesan ini apabila sudah membayar tunai kepada pengurus.",
    "Jazakumullahu khairan.",
    SIGNATURE,
  ]
    .filter(Boolean)
    .join("\n");
}

export function statusReplyText(renter: Renter, s: StatusResult, link: string): string {
  return [
    greeting(renter),
    `Status sewa ${renter.nama}:`,
    ...statusSummaryLines(s),
    `Detail: ${link}`,
    SIGNATURE,
  ].join("\n");
}

const FREQ_WORD: Record<Frequency, string> = {
  mingguan: "mingguan (setiap minggu)",
  "2-mingguan": "2 mingguan (setiap 2 minggu)",
  bulanan: "bulanan (setiap bulan)",
};

export function frequencyOptionsText(renter: Renter, current: Frequency): string {
  return [
    greeting(renter),
    `Frekuensi bayar saat ini: ${FREQ_WORD[current]}.`,
    "Untuk mengganti, ketik salah satu:",
    "• *frekuensi mingguan*",
    "• *frekuensi 2 mingguan*",
    "• *frekuensi bulanan*",
    "Perubahan berlaku segera, mulai dari periode yang sedang berjalan.",
    SIGNATURE,
  ].join("\n");
}

export function frequencyConfirmText(renter: Renter, from: Frequency, to: Frequency, after: StatusResult): string {
  return [
    greeting(renter),
    `Frekuensi bayar akan diganti dari ${FREQ_WORD[from]} menjadi ${FREQ_WORD[to]}, berlaku segera.`,
    "Setelah diganti:",
    ...statusSummaryLines(after).filter((l) => !l.startsWith("Lunas s/d")),
    "Balas *YA* untuk mengganti, atau *BATAL*.",
    SIGNATURE,
  ].join("\n");
}

export function frequencyChangedText(renter: Renter, to: Frequency, after: StatusResult, link: string): string {
  return [
    greeting(renter),
    `Alhamdulillah, frekuensi bayar sudah diganti menjadi ${FREQ_WORD[to]}.`,
    ...statusSummaryLines(after),
    `Detail: ${link}`,
    "Jazakumullahu khairan.",
    SIGNATURE,
  ].join("\n");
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
    "• *status* — ringkasan semua penyewa",
    "• *status <nama>* — status satu penyewa",
    "• *mode penyewa* — coba bot sebagai penyewa (jika nomor ini juga tercatat sebagai penyewa)",
    "• *bantuan* — daftar perintah",
  ].join("\n"),
};
