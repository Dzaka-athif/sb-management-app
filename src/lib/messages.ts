/**
 * All message texts (spec §5.3, §6), Indonesian and, for renters with
 * `bahasa = "en"`, English. Tone: polite, respectful,
 * religiously appropriate, clearly an automatic message. Final wording: Q6.
 */
import type { OldDebt, StatusResult } from "./billing/engine";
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

/** The reminder, worded exactly like the pengingat_sewa template. */
export function reminderText(renter: Renter, s: StatusResult): string {
  return fillTemplate("pengingat_sewa", langOf(renter), reminderTemplateParams(renter, s));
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
export function languageChangedText(renter: Renter, cashRecipient?: string): string {
  const lang = langOf(renter);
  return blocks(
    greeting(renter),
    lang === "en"
      ? "Done, messages to you will now be in *English*."
      : "Baik, pesan untuk Anda sekarang dalam *Bahasa Indonesia*.",
    renterText(renter, cashRecipient).help,
    signature(lang),
  );
}

/** Short renter-facing texts in the renter's language. */
export function renterText(
  renter: Pick<Renter, "sapaan" | "nama" | "bahasa"> | null | undefined,
  cashRecipient = "Bendahara SB",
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
    "• *status <nama>* — status satu penyewa (contoh: status Budi)",
    "• *bantuan* — daftar perintah",
  ].join("\n"),
  adminHelp: [
    "Perintah admin:",
    "• *cash <nama> <jumlah>* — catat tunai hari ini (contoh: cash Ahmad 120)",
    "• *cash <nama> <jumlah> <tgl>* — dengan tanggal (contoh: cash Ahmad 120 3/11)",
    "• *cash <nama> <jumlah> utang* — bayar tunggakan lama (contoh: cash Ratna 50 utang)",
    "• *transfer <nama> <jumlah> [tgl]* — catat transfer tanpa bukti di bot, sama seperti cash (contoh: transfer Salsa 320 21/11)",
    "• *status* — ringkasan semua penyewa",
    "• *status <nama>* — status satu penyewa",
    "• *mode penyewa* — coba bot sebagai penyewa (jika nomor ini juga tercatat sebagai penyewa)",
    "• *mode admin2* — coba bot seperti nomor pengurus yang hanya menerima pemberitahuan",
    "• *pengingat* (atau *piket*) — tampilkan pengumuman yang menunggu dicek",
    "• *khotbah* — status jadwal khotbah bulan ini dan depan (dan buat pengumumannya bila lengkap)",
    "• *bantuan* — daftar perintah",
    "",
    "Pesan lain dijawab *asisten* (AI): mis. \"rangkum grup Pengurus minggu ini\", \"buatkan pengumuman …\", \"kirim ke grup …\". Awali dengan *asisten* bila pesannya mirip perintah di atas. Pengingat dan piket juga diubah di sini: \"ganti nomor Ahmad jadi 0412…\", \"piket Jumatan tanpa pesan pribadi\", \"buat piket dapur tiap Sabtu\", atau kirim foto atau PDF jadwalnya. PDF juga bisa ditanyakan atau dirangkum. Waktu sholat Sydney: \"maghrib hari ini jam berapa?\". Absensi kelompok juga: \"siapa yang belum absen tadi malam?\", \"Ahmad kemarin hadir, tolong dibetulkan\". Pesan baru dikirim dan perubahan baru disimpan setelah Anda membalas *ya*.",
  ].join("\n"),
};

// ---------------------------------------------------------------------------
// Values for the approved templates (sent when the 24-hour window is closed).
// The bot sends the same text whether the 24-hour window is open (normal
// message with a link button) or closed (the approved template), so the
// renter sees one kind of message. TEMPLATE_TEXT must match the template
// bodies on Meta exactly (admin › Pengaturan warns when they differ).

export type TemplateName =
  | "pengingat_sewa"
  | "kuitansi_pembayaran"
  | "info_pembayaran"
  | "notifikasi_admin"
  | "ringkasan_mingguan"
  | "pengingat_tunggakan_lama";

export const TEMPLATE_TEXT: Record<TemplateName, Partial<Record<Lang, string>>> = {
  pengingat_sewa: {
    id: "Assalamualaikum wr wb, {{1}},\n\nIni pengingat otomatis dari Rumah Sabilillah. Pembayaran sewa untuk periode {{2}} sebesar {{3}} belum tercatat.\n\nJika sudah membayar, mohon kirim bukti transfer ke nomor ini, atau abaikan pesan ini apabila sudah membayar tunai kepada pengurus.\n\nAlhamdulillahi jazakumullohu khoiro.",
    en: "Assalamualaikum wr wb, {{1}},\n\nThis is an automated reminder from Rumah Sabilillah. The rent payment for {{2}} of {{3}} has not been recorded yet.\n\nIf you have already paid, please send the transfer screenshot to this number, or ignore this message if you paid the management in cash.\n\nAlhamdulillahi jazakumullohu khoiro.",
  },
  kuitansi_pembayaran: {
    id: "Assalamualaikum wr wb, {{1}},\n\nPembayaran sebesar {{2}} telah diterima pada {{3}}.\n\nStatus sekarang: {{4}}.\n\nAlhamdulillahi jazakumullohu khoiro.",
    en: "Assalamualaikum wr wb, {{1}},\n\nYour payment of {{2}} was received on {{3}}.\n\nStatus now: {{4}}.\n\nAlhamdulillahi jazakumullohu khoiro.",
  },
  info_pembayaran: {
    id: "Pembayaran sewa telah diterima dan dikonfirmasi.\n\nPenyewa: {{1}}\nJumlah: {{2}}\nTanggal bayar: {{3}}\nStatus: {{4}}\n\nPesan otomatis dari sistem Rumah Sabilillah.",
  },
  notifikasi_admin: {
    id: "Ada pembayaran sewa baru.\n\nPenyewa: {{1}}\nJumlah: {{2}}\nTanggal bayar: {{3}}\nStatus: {{4}}\n\nDetailnya bisa dilihat di chat ini atau di halaman admin Rumah Sabilillah.",
  },
  ringkasan_mingguan: {
    id: "Assalamualaikum wr wb. Ringkasan mingguan sewa Rumah Sabilillah, {{1}}.\n\nPenyewa dengan tunggakan: {{2}}\nTotal tunggakan: {{3}}\nMenunggu verifikasi: {{4}}\n\nBalas *status* untuk melihat rincian lengkap.",
  },
  pengingat_tunggakan_lama: {
    id: "Assalamualaikum wr wb, {{1}},\n\nIni pengingat bulanan dari Rumah Sabilillah. Sisa tunggakan lama yang belum dibayar sebesar {{2}} (dari total {{3}}).\n\nMinggu mana saja yang belum dibayar bisa dilihat di halaman status lewat tombol di bawah.\n\nCicilan bisa ditransfer kapan saja. Mohon kirim bukti transfer ke nomor ini agar tercatat, atau abaikan pesan ini apabila sudah membayar tunai kepada pengurus.\n\nAlhamdulillahi jazakumullohu khoiro.",
    en: "Assalamualaikum wr wb, {{1}},\n\nThis is a monthly reminder from Rumah Sabilillah. Your remaining old arrears are {{2}} (of {{3}} in total).\n\nYou can see which weeks are still unpaid on your status page with the button below.\n\nInstalments can be transferred at any time. Please send the transfer screenshot to this number so it is recorded, or ignore this message if you paid the management in cash.\n\nAlhamdulillahi jazakumullohu khoiro.",
  },
};

/** Each template's link button. `path` is under PUBLIC_BASE_URL; "{{1}}" is the renter's private link code (renter-link.ts). */
export const TEMPLATE_LINKS: Record<TemplateName, { text: Partial<Record<Lang, string>>; path: string }> = {
  pengingat_sewa: { text: { id: "Lihat status sewa", en: "View rent status" }, path: "/sb-management/penyewa/{{1}}" },
  kuitansi_pembayaran: { text: { id: "Lihat status sewa", en: "View rent status" }, path: "/sb-management/penyewa/{{1}}" },
  info_pembayaran: { text: { id: "Lihat status penyewa" }, path: "/sb-management/penyewa/{{1}}" },
  notifikasi_admin: { text: { id: "Buka halaman admin" }, path: "/sb-management/admin" },
  ringkasan_mingguan: { text: { id: "Lihat ringkasan" }, path: "/sb-management" },
  pengingat_tunggakan_lama: { text: { id: "Lihat status", en: "View status" }, path: "/sb-management/penyewa/{{1}}" },
};

/** The template's text with its {{n}} filled, as the renter would see it. */
export function fillTemplate(name: TemplateName, lang: Lang, params: string[]): string {
  const body = TEMPLATE_TEXT[name][lang] ?? TEMPLATE_TEXT[name].id ?? "";
  // A line whose value is missing (e.g. an older log row with fewer values) is left out.
  return body
    .split("\n")
    .filter((line) => [...line.matchAll(/\{\{(\d+)\}\}/g)].every((m) => params[Number(m[1]) - 1] !== undefined))
    .join("\n")
    .replace(/\{\{(\d+)\}\}/g, (_, n: string) => params[Number(n) - 1] ?? "");
}

/** The template's link button for sending as a normal message: label and full URL. */
export function templateLink(name: TemplateName, lang: Lang, baseUrl: string, urlParam?: string): { text: string; url: string } | null {
  const link = TEMPLATE_LINKS[name];
  const text = link.text[lang] ?? link.text.id;
  if (!text) return null;
  return { text, url: `${baseUrl}${link.path.replace("{{1}}", encodeURIComponent(urlParam ?? ""))}` };
}

/**
 * A payment notice with both links written out: the renter's page, and the
 * reader's own link to the renter list. These notices get forwarded, so the
 * second says it is theirs alone.
 */
export function paymentNoticeWithLinks(text: string, renter: { text: string; url: string }, reader: string, listUrl: string): string {
  return `${text}\n\n${renter.text}:\n${renter.url}\n\nDaftar semua penyewa (link khusus ${reader || "Anda"}, mohon jangan diteruskan):\n${listUrl}`;
}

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

/** pengingat_tunggakan_lama: {{1}} name, {{2}} old debt remaining, {{3}} old debt total. */
export function oldDebtReminderParams(renter: Renter, old: OldDebt): string[] {
  return [greetingName(renter), formatMoney(old.remaining), formatMoney(old.total)];
}

/** The monthly old-debt reminder, worded exactly like the pengingat_tunggakan_lama template. */
export function oldDebtReminderText(renter: Renter, old: OldDebt): string {
  return fillTemplate("pengingat_tunggakan_lama", langOf(renter), oldDebtReminderParams(renter, old));
}

/**
 * kuitansi_pembayaran: {{1}} name, {{2}} amount + method, {{3}} date,
 * {{4}} one-line status ("paid up to 22 Nov 2026" / "lunas s/d …, sisa tunggakan lama $160").
 */
/**
 * One-line status after a payment: "lunas s/d 15 Nov 2026, tunggakan $80",
 * or for an old-debt payment "sisa tunggakan lama $160".
 */
export function statusLine(after: StatusResult, lang: Lang, forOldDebt: boolean): string {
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
  return parts.join(", ");
}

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
  const what = forOldDebt ? (en ? ", old arrears" : ", tunggakan lama") : "";
  return [greetingName(renter), `${formatMoney(amount)} (${methodWord(method, lang)}${what})`, formatDate(paidOn, lang), statusLine(after, lang, forOldDebt)];
}
