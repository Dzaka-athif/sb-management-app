/**
 * All Indonesian message texts (spec §5.3, §6). Tone: polite, respectful,
 * religiously appropriate, clearly an automatic message. Final wording: Q6.
 */
import type { Coverage, StatusResult } from "./billing/engine";
import { formatDate, formatMoney, formatRange } from "./format";
import type { PaymentMethod, Renter } from "./types";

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

export const TEXT = {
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
    "• Ketik *bantuan* untuk melihat pesan ini.",
    "Untuk hal lain, silakan hubungi pengurus.",
  ].join("\n"),
  adminHelp: [
    "Perintah admin:",
    "• *cash <nama> <jumlah>* — catat tunai hari ini (contoh: cash Ahmad 120)",
    "• *cash <nama> <jumlah> <tgl>* — dengan tanggal (contoh: cash Ahmad 120 3/11)",
    "• *status* — ringkasan semua penyewa",
    "• *status <nama>* — status satu penyewa",
    "• *bantuan* — daftar perintah",
  ].join("\n"),
};
