/**
 * All message texts (spec §5.3, §6), Indonesian and, for renters with
 * `bahasa = "en"`, English. Tone: polite, respectful,
 * religiously appropriate, clearly an automatic message. Final wording: Q6.
 */
import type { Coverage, StatusResult } from "./billing/engine";
import { formatDate, formatMoney, formatRange, type Lang } from "./format";
import type { Frequency, PaymentMethod, Renter } from "./types";

export const SIGNATURE = "— Sistem Rumah Sabilillah (pesan otomatis)";
const SIGNATURE_EN = "— Rumah Sabilillah system (automated message)";

/** Renters whose `bahasa` is "en" get English messages; everyone else Indonesian. */
export function langOf(r: Pick<Renter, "bahasa"> | null | undefined): Lang {
  return r?.bahasa === "en" ? "en" : "id";
}

function signature(lang: Lang): string {
  return lang === "en" ? SIGNATURE_EN : SIGNATURE;
}

/** "Brother"/"Sister" for English, from the Indonesian sapaan. */
function englishTitle(sapaan: string): string {
  const s = sapaan.toLowerCase();
  if (["ibu", "mbak", "saudari", "sister"].includes(s)) return "Sister";
  if (["bapak", "mas", "saudara", "brother"].includes(s)) return "Brother";
  return "";
}

function greeting(r: Pick<Renter, "sapaan" | "nama" | "bahasa">): string {
  const first = r.nama.split(/\s+/)[0];
  if (langOf(r) === "en") {
    const title = englishTitle(r.sapaan);
    return `Assalamualaikum wr wb, ${title ? `${title} ` : ""}${first},`;
  }
  return `Assalamualaikum wr wb, ${r.sapaan} ${first},`;
}

/** Bullet line for WhatsApp messages. */
function bullet(text: string): string {
  return `• ${text}`;
}

const STATUS_WORDS = {
  id: {
    movedOut: "Status: sudah keluar",
    paidUntil: "Lunas s/d",
    notPaid: "belum lunas",
    overdue: "Tunggakan",
    overdueNew: "Tunggakan baru",
    none: "tidak ada",
    weeks: (n: number) => `${n} minggu`,
    credit: "Kredit",
    next: (amt: string, range: string, due: string) => `Tagihan berikutnya: ${amt} untuk ${range}, jatuh tempo ${due}`,
    pending: "Menunggu verifikasi",
    old: (amt: string) => `Tunggakan lama: *${amt}* (dicicil terpisah)`,
    total: "Total belum dibayar",
  },
  en: {
    movedOut: "Status: moved out",
    paidUntil: "Paid up to",
    notPaid: "not yet paid",
    overdue: "Overdue",
    overdueNew: "New overdue",
    none: "none",
    weeks: (n: number) => `${n} week${n === 1 ? "" : "s"}`,
    credit: "Credit",
    next: (amt: string, range: string, due: string) => `Next bill: ${amt} for ${range}, due ${due}`,
    pending: "Awaiting verification",
    old: (amt: string) => `Old arrears: *${amt}* (paid off separately)`,
    total: "Total unpaid",
  },
} as const;

/** Status as bullet points: paid-up-to, overdue, credit, next bill, pending, old arrears. */
export function statusSummaryLines(s: StatusResult, lang: Lang = "id"): string[] {
  const w = STATUS_WORDS[lang];
  const lines: string[] = [];
  if (s.status === "keluar") lines.push(bullet(w.movedOut));
  const old = s.oldDebt?.remaining ?? 0;
  // With old arrears, current overdue is "new" so "none" doesn't read as "nothing owed".
  const label = old > 0 ? w.overdueNew : w.overdue;
  lines.push(bullet(`${w.paidUntil}: ${s.paidUntil ? formatDate(s.paidUntil, lang) : w.notPaid}`));
  if (s.overdue > 0) lines.push(bullet(`${label}: *${formatMoney(s.overdue)}* (${w.weeks(s.overdueWeeks)})`));
  else lines.push(bullet(`${label}: ${w.none}`));
  if (s.credit > 0) lines.push(bullet(`${w.credit}: ${formatMoney(s.credit)}`));
  if (s.nextDue && s.nextDue.remaining > 0)
    lines.push(
      bullet(
        w.next(
          formatMoney(s.nextDue.remaining),
          formatRange(s.nextDue.start, s.nextDue.end, false, lang),
          formatDate(s.nextDue.dueDate, lang),
        ),
      ),
    );
  if (s.pendingCount > 0) lines.push(bullet(`${w.pending}: ${formatMoney(s.pendingAmount)}`));
  if (old > 0) {
    lines.push(bullet(w.old(formatMoney(old))));
    if (s.overdue > 0) lines.push(bullet(`${w.total}: ${formatMoney(s.overdue + old)}`));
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

function methodWord(method: PaymentMethod, lang: Lang): string {
  if (lang === "en") return method === "tunai" ? "cash" : "transfer";
  return method;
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
  const lang = langOf(renter);
  const en = lang === "en";
  const m = methodWord(method, lang);
  const date = formatDate(paidOn, lang);
  const covered: string[] = [];
  if (coverage.openingCovered > 0)
    covered.push(bullet(`${en ? "Earlier arrears" : "Tunggakan sebelumnya"}: ${formatMoney(coverage.openingCovered)}`));
  for (const w of coverage.weeks) {
    const state = w.state === "lunas" ? (en ? "paid" : "lunas") : `${en ? "short by" : "kurang"} ${formatMoney(w.remaining)}`;
    covered.push(bullet(`${formatRange(w.start, w.end, false, lang)}: ${state}`));
  }
  if (coverage.leftover > 0) covered.push(bullet(`${en ? "Credit left" : "Sisa kredit"}: ${formatMoney(coverage.leftover)}`));
  const hasOld = !!after.oldDebt && after.oldDebt.remaining > 0;
  const intro = oldDebtPart
    ? en
      ? `Your payment of *${formatMoney(amount + oldDebtPart)}* (${m}) was received on ${date}: ${formatMoney(amount)} for rent and ${formatMoney(oldDebtPart)} for old arrears.`
      : `Pembayaran sebesar *${formatMoney(amount + oldDebtPart)}* (${m}) telah diterima pada ${date}: ${formatMoney(amount)} untuk sewa dan ${formatMoney(oldDebtPart)} untuk tunggakan lama.`
    : en
      ? `Your rent payment of *${formatMoney(amount)}* (${m}) was received on ${date}.`
      : `Pembayaran sewa sebesar *${formatMoney(amount)}* (${m}) telah diterima pada ${date}.`;
  return blocks(
    greeting(renter),
    intro,
    covered.length ? [en ? "This rent payment covers:" : "Pembayaran sewa ini menutupi:", ...covered] : null,
    [
      en ? "Status now:" : "Status sekarang:",
      bullet(
        after.paidUntil
          ? `${en ? "Paid up to" : "Lunas s/d"}: ${formatDate(after.paidUntil, lang)}`
          : en
            ? "Not yet paid"
            : "Belum lunas",
      ),
      after.overdue > 0
        ? bullet(`${hasOld ? (en ? "New overdue" : "Tunggakan baru") : en ? "Overdue" : "Tunggakan"}: ${formatMoney(after.overdue)}`)
        : "",
      after.oldDebt
        ? bullet(
            hasOld
              ? `${en ? "Old arrears left" : "Sisa tunggakan lama"}: ${formatMoney(after.oldDebt.remaining)}`
              : en
                ? "Old arrears: paid off"
                : "Tunggakan lama: lunas",
          )
        : "",
    ],
    ["Alhamdulillahi jazakumullohu khoiro.", signature(lang)],
  );
}

/**
 * Mark a receipt as a corrected re-send: a line right after the greeting says
 * it replaces the earlier receipt.
 */
export function markReceiptUpdated(text: string, lang: Lang): string {
  const note =
    lang === "en"
      ? "_Updated receipt: this replaces the previous one._"
      : "_Kuitansi diperbarui: menggantikan kuitansi sebelumnya._";
  const cut = text.indexOf("\n\n");
  return cut < 0 ? `${note}\n\n${text}` : `${text.slice(0, cut)}\n\n${note}${text.slice(cut)}`;
}

/** Receipt for a payment towards the separate old arrears (not rent). */
export function oldDebtReceiptText(
  renter: Renter,
  amount: number,
  method: PaymentMethod,
  paidOn: string,
  after: StatusResult,
): string {
  const lang = langOf(renter);
  const en = lang === "en";
  const remaining = after.oldDebt?.remaining ?? 0;
  return blocks(
    greeting(renter),
    en
      ? `Your payment of *${formatMoney(amount)}* (${methodWord(method, lang)}) towards your old arrears was received on ${formatDate(paidOn, lang)}.`
      : `Pembayaran tunggakan lama sebesar *${formatMoney(amount)}* (${method}) telah diterima pada ${formatDate(paidOn)}.`,
    [
      en ? "Old arrears:" : "Tunggakan lama:",
      after.oldDebt ? bullet(`Total: ${formatMoney(after.oldDebt.total)}`) : "",
      after.oldDebt ? bullet(`${en ? "Paid so far" : "Sudah dibayar"}: ${formatMoney(after.oldDebt.paid)}`) : "",
      bullet(
        remaining > 0
          ? `${en ? "Remaining" : "Sisa"}: *${formatMoney(remaining)}*`
          : en
            ? "Paid off. Alhamdulillah."
            : "Lunas. Alhamdulillah.",
      ),
    ],
    en
      ? "This payment is for the old arrears and does not change your weekly rent bill."
      : "Pembayaran ini untuk tunggakan lama, tidak mengubah tagihan sewa mingguan.",
    ["Alhamdulillahi jazakumullohu khoiro.", signature(lang)],
  );
}

export function reminderText(renter: Renter, s: StatusResult): string {
  const lang = langOf(renter);
  const en = lang === "en";
  const period = s.overdueRange ? formatRange(s.overdueRange.start, s.overdueRange.end, true, lang) : null;
  return blocks(
    greeting(renter),
    en
      ? "This is an automated reminder from the Rumah Sabilillah system. The following rent payment has not been recorded yet:"
      : "Ini adalah pengingat otomatis dari sistem Rumah Sabilillah. Pembayaran sewa berikut belum tercatat:",
    [
      period ? bullet(`${en ? "Period" : "Periode"}: ${period}`) : "",
      bullet(`${en ? "Amount" : "Jumlah"}: *${formatMoney(s.overdue)}*`),
      s.openingOutstanding > 0
        ? bullet(`${en ? "Includes earlier arrears" : "Termasuk tunggakan sebelumnya"}: ${formatMoney(s.openingOutstanding)}`)
        : "",
    ],
    en
      ? "If you have already paid, please send the transfer screenshot to this number, or ignore this message if you paid the management in cash."
      : "Jika sudah membayar, mohon kirimkan bukti transfer ke nomor ini, atau abaikan pesan ini apabila sudah membayar tunai kepada pengurus.",
    ["Alhamdulillahi jazakumullohu khoiro.", signature(lang)],
  );
}

export function statusReplyText(renter: Renter, s: StatusResult, link: string): string {
  const lang = langOf(renter);
  return blocks(
    greeting(renter),
    [lang === "en" ? `Rent status for ${renter.nama}:` : `Status sewa ${renter.nama}:`, ...statusSummaryLines(s, lang)],
    `${lang === "en" ? "Details" : "Detail"}: ${link}`,
    signature(lang),
  );
}

const FREQ_WORD: Record<Lang, Record<Frequency, string>> = {
  id: {
    mingguan: "mingguan (setiap minggu)",
    "2-mingguan": "2 mingguan (setiap 2 minggu)",
    bulanan: "bulanan (setiap bulan)",
  },
  en: {
    mingguan: "weekly",
    "2-mingguan": "fortnightly (every 2 weeks)",
    bulanan: "monthly",
  },
};

export function frequencyOptionsText(renter: Renter, current: Frequency): string {
  const lang = langOf(renter);
  if (lang === "en")
    return blocks(
      greeting(renter),
      `Your current payment frequency: *${FREQ_WORD.en[current]}*.`,
      ["To change it, type one of:", bullet("*frequency weekly*"), bullet("*frequency fortnightly*"), bullet("*frequency monthly*")],
      "The change applies straight away, from the current period.",
      signature(lang),
    );
  return blocks(
    greeting(renter),
    `Frekuensi bayar saat ini: *${FREQ_WORD.id[current]}*.`,
    ["Untuk mengganti, ketik salah satu:", bullet("*frekuensi mingguan*"), bullet("*frekuensi 2 mingguan*"), bullet("*frekuensi bulanan*")],
    "Perubahan berlaku segera, mulai dari periode yang sedang berjalan.",
    signature(lang),
  );
}

export function frequencyConfirmText(renter: Renter, from: Frequency, to: Frequency, after: StatusResult): string {
  const lang = langOf(renter);
  const en = lang === "en";
  const paidUntilPrefix = bullet(STATUS_WORDS[lang].paidUntil);
  return blocks(
    greeting(renter),
    en
      ? `Your payment frequency will change from ${FREQ_WORD.en[from]} to *${FREQ_WORD.en[to]}*, starting now.`
      : `Frekuensi bayar akan diganti dari ${FREQ_WORD.id[from]} menjadi *${FREQ_WORD.id[to]}*, berlaku segera.`,
    [en ? "After the change:" : "Setelah diganti:", ...statusSummaryLines(after, lang).filter((l) => !l.startsWith(paidUntilPrefix))],
    en ? "Reply *YES* to change it, or *CANCEL*." : "Balas *YA* untuk mengganti, atau *BATAL*.",
    signature(lang),
  );
}

export function frequencyChangedText(renter: Renter, to: Frequency, after: StatusResult, link: string): string {
  const lang = langOf(renter);
  const en = lang === "en";
  return blocks(
    greeting(renter),
    en
      ? `Your payment frequency is now *${FREQ_WORD.en[to]}*.`
      : `Frekuensi bayar sudah diganti menjadi *${FREQ_WORD.id[to]}*.`,
    [en ? "Status now:" : "Status sekarang:", ...statusSummaryLines(after, lang)],
    `${en ? "Details" : "Detail"}: ${link}`,
    ["Alhamdulillahi jazakumullohu khoiro.", signature(lang)],
  );
}

/** Reply to "bahasa" / "language" without a choice: current language and how to switch. */
export function languageOptionsText(renter: Renter): string {
  const lang = langOf(renter);
  if (lang === "en")
    return blocks(
      greeting(renter),
      "Messages to you are currently in *English*.",
      ["To switch, type:", bullet("*language indonesian* (Bahasa Indonesia)"), bullet("*language english*")],
      signature(lang),
    );
  return blocks(
    greeting(renter),
    "Pesan untuk Anda saat ini dalam *Bahasa Indonesia*.",
    ["Untuk mengganti, ketik:", bullet("*bahasa inggris* (English)"), bullet("*bahasa indonesia*")],
    signature(lang),
  );
}

/** Confirmation after switching, written in the NEW language, followed by the help text. */
export function languageChangedText(renter: Renter): string {
  const lang = langOf(renter);
  return blocks(
    greeting(renter),
    lang === "en"
      ? "Done, messages to you will now be in *English*."
      : "Baik, pesan untuk Anda sekarang dalam *Bahasa Indonesia*.",
    renterText(renter).help,
    signature(lang),
  );
}

/** Short renter-facing texts in the renter's language. */
export function renterText(
  renter: Pick<Renter, "sapaan" | "nama" | "bahasa"> | null | undefined,
  cashRecipient = "Penerobos Sydney 2 (Athif)",
) {
  const lang = langOf(renter);
  if (lang === "en")
    return {
      frequencyUnknown:
        "Sorry, that frequency wasn't recognised. The options are *weekly*, *fortnightly* or *monthly* (e.g. frequency monthly).",
      frequencySame: (f: Frequency) => `Your payment frequency is already ${FREQ_WORD.en[f]}. Nothing was changed.`,
      frequencyCancelled: "OK, your payment frequency was not changed.",
      languageUnknown: "Sorry, that language isn't available. The options are *english* or *indonesian* (e.g. language indonesian).",
      languageSame: "Messages to you are already in English. Nothing was changed.",
      frequencyMovedOut: "Your tenancy is marked as moved out, so the payment frequency can't be changed. Please contact the management.",
      receivedProof: "Thank you, your proof of payment has been received and is being processed.",
      cashReported: (amount: string) =>
        `Thank you, your cash payment of ${amount} has been noted. It will be confirmed once ${cashRecipient} has checked it, and you'll get a receipt.`,
      cashHowTo: `To report a cash payment, hand the money to ${cashRecipient}, then send *cash* and the amount, e.g. *cash 120*.`,
      unreadableProof:
        "Sorry, that image couldn't be read as a transfer receipt. Please send a clearer photo/screenshot, or type the amount you transferred (e.g. 120).",
      help: [
        "Rumah Sabilillah automated service:",
        "• Paid by transfer? Send a photo/screenshot of the transfer to record it.",
        `• Paid in cash? Hand the money to ${cashRecipient}, then send *cash* and the amount (e.g. *cash 120*).`,
        "• Type *status* to see your payment status.",
        "• Type *frequency* to see or change how often you pay (weekly, fortnightly, monthly).",
        "• Type *language* to switch to Bahasa Indonesia.",
        "• Type *help* to see this message.",
        "For anything else, please contact the management.",
      ].join("\n"),
      rejected: () =>
        renter
          ? [
              greeting(renter),
              "Sorry, we couldn't verify the proof of payment you sent. Please contact the management for more information.",
              "Alhamdulillahi jazakumullohu khoiro.",
              SIGNATURE_EN,
            ].join("\n")
          : "",
      cancelled: (amount: string, date: string) =>
        renter
          ? [
              greeting(renter),
              `Sorry, the payment of ${amount} recorded on ${date} has been cancelled because we couldn't verify it.`,
              "Please send a clear photo/screenshot of the transfer again, or contact the management if you think this is a mistake.",
              "Alhamdulillahi jazakumullohu khoiro.",
              SIGNATURE_EN,
            ].join("\n")
          : "",
    };
  return {
    frequencyUnknown:
      "Mohon maaf, pilihan frekuensi tidak dikenali. Pilihan yang tersedia: *mingguan*, *2 mingguan*, atau *bulanan* (contoh: frekuensi bulanan).",
    frequencySame: (f: Frequency) => `Frekuensi bayar Anda sudah ${FREQ_WORD.id[f]}. Tidak ada yang diubah.`,
    frequencyCancelled: "Baik, frekuensi bayar tidak diubah.",
    languageUnknown: "Mohon maaf, bahasa tersebut tidak tersedia. Pilihannya *indonesia* atau *inggris* (contoh: bahasa inggris).",
    languageSame: "Pesan untuk Anda sudah dalam Bahasa Indonesia. Tidak ada yang diubah.",
    frequencyMovedOut: "Data sewa Anda sudah berstatus keluar, jadi frekuensi bayar tidak dapat diubah. Silakan hubungi pengurus.",
    receivedProof: "Terima kasih, bukti pembayaran sudah diterima dan sedang diproses.",
    cashReported: (amount: string) =>
      `Terima kasih, laporan pembayaran tunai ${amount} sudah dicatat. Pembayaran akan dikonfirmasi setelah dicek oleh ${cashRecipient}, lalu kuitansi akan dikirim.`,
    cashHowTo: `Untuk melaporkan pembayaran tunai, serahkan uangnya ke ${cashRecipient}, lalu kirim pesan *tunai* dan jumlahnya, contoh: *tunai 120*.`,
    unreadableProof:
      "Mohon maaf, gambar tersebut belum dapat dibaca sebagai bukti transfer. Mohon kirim ulang foto/screenshot yang lebih jelas, atau ketik jumlah yang ditransfer (contoh: 120).",
    help: [
      "Layanan otomatis Rumah Sabilillah:",
      "• Bayar transfer? Kirim foto/screenshot bukti transfer untuk mencatat pembayaran.",
      `• Bayar tunai? Serahkan uangnya ke ${cashRecipient}, lalu kirim pesan *tunai* dan jumlahnya (contoh: *tunai 120*).`,
      "• Ketik *status* untuk melihat status pembayaran.",
      "• Ketik *frekuensi* untuk melihat atau mengganti frekuensi bayar (mingguan, 2 mingguan, bulanan).",
      "• Ketik *bahasa* untuk mengganti bahasa pesan (Indonesia / English).",
      "• Ketik *bantuan* untuk melihat pesan ini.",
      "Untuk hal lain, silakan hubungi pengurus.",
    ].join("\n"),
    rejected: () =>
      renter
        ? [
            greeting(renter),
            "Mohon maaf, bukti pembayaran yang dikirim belum dapat kami verifikasi. Mohon hubungi pengurus untuk informasi lebih lanjut.",
            "Alhamdulillahi jazakumullohu khoiro.",
            SIGNATURE,
          ].join("\n")
        : "",
    cancelled: (amount: string, date: string) =>
      renter
        ? [
            greeting(renter),
            `Mohon maaf, pembayaran ${amount} yang tercatat pada ${date} dibatalkan karena belum dapat kami verifikasi.`,
            "Mohon kirim ulang foto/screenshot bukti transfer yang jelas, atau hubungi pengurus bila menurut Anda ini keliru.",
            "Alhamdulillahi jazakumullohu khoiro.",
            SIGNATURE,
          ].join("\n")
        : "",
  };
}

export const TEXT = {
  /** Unknown numbers get both languages: we don't know who they are. */
  unknownNumber:
    "Nomor ini belum terdaftar. Silakan hubungi pengurus.\n\nThis number is not registered. Please contact the management.",
  /** Notify-only numbers (other pengurus): read-only commands. */
  notifyIntro:
    "Assalamualaikum wr wb. Nomor ini terdaftar untuk menerima pemberitahuan setiap pembayaran sewa Rumah Sabilillah yang masuk. Pemeriksaan pembayaran dilakukan oleh admin.",
  notifyHelp: [
    "Perintah:",
    "• *status* — ringkasan semua penyewa",
    "• *status <nama>* — status satu penyewa (contoh: status Yoga)",
    "• *bantuan* — daftar perintah",
  ].join("\n"),
  adminHelp: [
    "Perintah admin:",
    "• *cash <nama> <jumlah>* — catat tunai hari ini (contoh: cash Ahmad 120)",
    "• *cash <nama> <jumlah> <tgl>* — dengan tanggal (contoh: cash Ahmad 120 3/11)",
    "• *cash <nama> <jumlah> utang* — bayar tunggakan lama (contoh: cash Ratna 50 utang)",
    "• *status* — ringkasan semua penyewa",
    "• *status <nama>* — status satu penyewa",
    "• *mode penyewa* — coba bot sebagai penyewa (jika nomor ini juga tercatat sebagai penyewa)",
    "• *mode admin2* — coba bot seperti nomor pengurus yang hanya menerima pemberitahuan",
    "• *bantuan* — daftar perintah",
  ].join("\n"),
};

// ---------------------------------------------------------------------------
// Values for the approved templates (sent when the 24-hour window is closed).
// Template texts live in WhatsApp Manager; keep the {{n}} order in sync.

/** "Mbak Ratna" / "Brother Omar": the {{1}} after the salam. */
export function greetingName(r: Pick<Renter, "sapaan" | "nama" | "bahasa">): string {
  const first = r.nama.split(/\s+/)[0];
  if (langOf(r) === "en") {
    const title = englishTitle(r.sapaan);
    return title ? `${title} ${first}` : first;
  }
  return `${r.sapaan} ${first}`;
}

/** pengingat_sewa: {{1}} name, {{2}} period, {{3}} amount. */
export function reminderTemplateParams(renter: Renter, s: StatusResult): string[] {
  const lang = langOf(renter);
  const period = s.overdueRange
    ? formatRange(s.overdueRange.start, s.overdueRange.end, true, lang)
    : lang === "en"
      ? "earlier arrears"
      : "tunggakan sebelumnya";
  return [greetingName(renter), period, formatMoney(s.overdue)];
}

/**
 * kuitansi_pembayaran: {{1}} name, {{2}} amount + method, {{3}} date,
 * {{4}} one-line status ("paid up to 22 Nov 2026" / "lunas s/d …, sisa tunggakan lama $160").
 */
export function receiptTemplateParams(
  renter: Renter,
  amount: number,
  method: PaymentMethod,
  paidOn: string,
  after: StatusResult,
  forOldDebt: boolean,
): string[] {
  const lang = langOf(renter);
  const en = lang === "en";
  const old = after.oldDebt?.remaining ?? 0;
  const parts: string[] = [];
  if (forOldDebt) {
    parts.push(old > 0 ? `${en ? "old arrears remaining" : "sisa tunggakan lama"} ${formatMoney(old)}` : en ? "old arrears paid off" : "tunggakan lama lunas");
  } else {
    parts.push(after.paidUntil ? `${en ? "paid up to" : "lunas s/d"} ${formatDate(after.paidUntil, lang)}` : en ? "not yet paid" : "belum lunas");
    if (after.overdue > 0) parts.push(`${en ? "overdue" : "tunggakan"} ${formatMoney(after.overdue)}`);
    if (old > 0) parts.push(`${en ? "old arrears" : "tunggakan lama"} ${formatMoney(old)}`);
  }
  const what = forOldDebt ? (en ? ", old arrears" : ", tunggakan lama") : "";
  return [greetingName(renter), `${formatMoney(amount)} (${methodWord(method, lang)}${what})`, formatDate(paidOn, lang), parts.join(", ")];
}
