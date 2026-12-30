import { type ComponentProps, createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { computeStatus } from "@/lib/billing/engine";
import type { Lang } from "@/lib/format";
import { RENTER_PAGE_TEXT } from "@/lib/renter-page-text";
import { fxPayment, fxRenter as renter } from "@/lib/test-fixtures";
import type { HistoryWeek, Payment } from "@/lib/types";
import { LangProvider } from "./Lang";
import { PaymentHistory, StatusBlock, WeekGrid } from "./RenterDetail";

const TODAY = "2026-12-29";
const payment = (overrides: Partial<Payment> = {}) => fxPayment("P1", 80, "2026-11-20", { metode: "transfer", ...overrides });
const HISTORY: HistoryWeek[] = [
  { penyewa_id: "P1", minggu: "2026-08-03", status: "lunas", tarif: 80, dibayar: 80, tanggal_bayar: "2026-08-05", catatan: "" },
  { penyewa_id: "P1", minggu: "2026-08-10", status: "dibebaskan", tarif: 0, dibayar: 0, tanggal_bayar: null, catatan: "" },
  { penyewa_id: "P1", minggu: "2026-08-17", status: "tidak_tinggal", tarif: 0, dibayar: 0, tanggal_bayar: null, catatan: "" },
];

/** The visible words and labels of a renter's page, tags stripped. */
function page(lang: Lang, r = renter(), payments = [payment()], history = HISTORY) {
  const status = computeStatus(r, payments, TODAY, 2);
  const html = renderToStaticMarkup(
    createElement(
      LangProvider,
      { lang } as ComponentProps<typeof LangProvider>,
      createElement(StatusBlock, { renter: r, status, room: "SB7 – 1", lang }),
      createElement(WeekGrid, { renter: r, status, history, lang }),
      createElement(PaymentHistory, { payments, lang }),
    ),
  );
  const labels = [...html.matchAll(/(?:aria-label|title)="([^"]*)"/g)].map((m) => m[1]);
  return [html.replace(/<[^>]+>/g, " "), ...labels].join(" ").replace(/\s+/g, " ");
}

const INDONESIAN =
  /\b(lunas|belum|sudah|minggu|mingguan|bulanan|bayar|dibayar|pembayaran|tunggakan|tagihan|berikutnya|sewa|kredit|cicilan|dicicil|sisa|dari|gratis|sebagian|periode|berjalan|dibebaskan|tidak|menunggu|terlambat|keluar|tanggal|tunai|dibatalkan|lihat|sembunyikan|Mei|Agu|Okt|Des|Agustus|Oktober|Desember)\b/i;

describe("a renter's page in their language", () => {
  const cases = {
    late: () => [renter(), [payment()]] as const,
    "late with old arrears": () => [renter({ utang_lama: 500 }), [payment(), payment({ id: "b", untuk: "utang_lama", metode: "tunai" })]] as const,
    "owes from before": () => [renter({ saldo_awal: -160 }), [payment({ status: "menunggu" })]] as const,
    "in credit": () => [renter(), [payment({ jumlah: 5000 })]] as const,
    "only old arrears": () => [renter({ utang_lama: 500 }), [payment({ jumlah: 5000 })]] as const,
    "moved out": () => [renter({ status: "keluar", tanggal_keluar: "2026-12-06" }), [payment({ jumlah: 5000 })]] as const,
    "moved out with old arrears": () => [renter({ status: "keluar", tanggal_keluar: "2026-12-06", utang_lama: 500 }), [payment({ jumlah: 5000 })]] as const,
    "cancelled payment": () => [renter(), [payment({ status: "ditolak", disetujui_pada: "2026-12-01T00:00:00Z" })]] as const,
    new: () => [renter({ tanggal_masuk: "2026-12-22", mulai_tagih: "2026-12-28", frekuensi: "2-mingguan" }), []] as const,
  };

  for (const [name, make] of Object.entries(cases)) {
    it(`has no Indonesian left in English: ${name}`, () => {
      const [r, p] = make();
      expect(page("en", r, [...p]).match(INDONESIAN)?.[0]).toBeUndefined();
      expect(page("id", r, [...p])).toMatch(INDONESIAN);
    });
  }

  it("reads right for a new fortnightly renter, in both languages", () => {
    const r = renter({ tanggal_masuk: "2026-12-22", mulai_tagih: "2026-12-28", frekuensi: "2-mingguan" });
    const en = page("en", r, [], []);
    for (const words of ["Pays fortnightly", "Paid up to 27 Dec 2026", "Nothing overdue", "Next bill", "28 Dec – 10 Jan 2027", "22 Dec – 27 Dec · Free", "0 payments", "No payments yet."])
      expect(en).toContain(words);
    const id = page("id", r, [], []);
    for (const words of ["Bayar 2 mingguan", "Lunas sampai 27 Des 2026", "Tidak ada tunggakan", "Tagihan berikutnya", "22 Des – 27 Des · Gratis", "0 pembayaran"])
      expect(id).toContain(words);
  });

  it("counts one week and one payment without an s", () => {
    expect(RENTER_PAGE_TEXT.en.weeks(1)).toBe("1 week");
    expect(RENTER_PAGE_TEXT.en.weeks(2)).toBe("2 weeks");
    expect(RENTER_PAGE_TEXT.en.paymentCount(1)).toBe("1 payment");
  });
});
