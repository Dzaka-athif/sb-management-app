import { addDays, mondayOf, todaySydney } from "../dates";
import type { Cell } from "./schema";
import { COLUMNS, TABS, recordToRow } from "./schema";

/**
 * Fictional demo data (names and numbers are made up) shaped like the real
 * setup: SB3 with 3 rooms / 3 renters, SB7 with 6 rooms / 7 renters.
 */
export function buildDemoSeed(): Record<string, Cell[][]> {
  const today = todaySydney();
  const goLive = addDays(mondayOf(today), -7 * 8);
  const now = new Date().toISOString();

  const rooms = [
    { id: "K-SB3-1", rumah: "SB3", nama_kamar: "Kamar 1", tarif_mingguan: 100, catatan: "Kamar depan" },
    { id: "K-SB3-2", rumah: "SB3", nama_kamar: "Kamar 2", tarif_mingguan: 80, catatan: "" },
    { id: "K-SB3-3", rumah: "SB3", nama_kamar: "Kamar 3", tarif_mingguan: 60, catatan: "Kamar kecil" },
    { id: "K-SB7-1", rumah: "SB7", nama_kamar: "Kamar 1", tarif_mingguan: 100, catatan: "" },
    { id: "K-SB7-2", rumah: "SB7", nama_kamar: "Kamar 2", tarif_mingguan: 80, catatan: "Dihuni 2 orang" },
    { id: "K-SB7-3", rumah: "SB7", nama_kamar: "Kamar 3", tarif_mingguan: 80, catatan: "" },
    { id: "K-SB7-4", rumah: "SB7", nama_kamar: "Kamar 4", tarif_mingguan: 60, catatan: "" },
    { id: "K-SB7-5", rumah: "SB7", nama_kamar: "Kamar 5", tarif_mingguan: 60, catatan: "" },
    { id: "K-SB7-6", rumah: "SB7", nama_kamar: "Kamar 6", tarif_mingguan: 100, catatan: "" },
  ];

  const base = {
    frekuensi_sebelumnya: "",
    frekuensi_berlaku_mulai: "",
    tanggal_keluar: "",
    status: "aktif",
    catatan: "",
    tanggal_masuk: addDays(goLive, -60),
    mulai_tagih: goLive,
    saldo_awal: 0,
  };
  const renters = [
    { ...base, id: "P-001", nama: "Ahmad Fauzi", sapaan: "Bapak", no_wa: "61400000001", kamar_id: "K-SB7-2", tarif_mingguan: 80, frekuensi: "mingguan" },
    { ...base, id: "P-002", nama: "Siti Rahmawati", sapaan: "Ibu", no_wa: "61400000002", kamar_id: "K-SB3-1", tarif_mingguan: 100, frekuensi: "bulanan" },
    { ...base, id: "P-003", nama: "Budi Santoso", sapaan: "Bapak", no_wa: "61400000003", kamar_id: "K-SB3-2", tarif_mingguan: 80, frekuensi: "2-mingguan", saldo_awal: -160 },
    { ...base, id: "P-004", nama: "Dewi Lestari", sapaan: "Ibu", no_wa: "61400000004", kamar_id: "K-SB3-3", tarif_mingguan: 60, frekuensi: "mingguan" },
    { ...base, id: "P-005", nama: "Hasan Basri", sapaan: "Bapak", no_wa: "61400000005", kamar_id: "K-SB7-1", tarif_mingguan: 100, frekuensi: "2-mingguan" },
    { ...base, id: "P-006", nama: "Yusuf Hidayat", sapaan: "Bapak", no_wa: "61400000006", kamar_id: "K-SB7-2", tarif_mingguan: 80, frekuensi: "mingguan" },
    { ...base, id: "P-007", nama: "Nur Aini", sapaan: "Ibu", no_wa: "61400000007", kamar_id: "K-SB7-3", tarif_mingguan: 80, frekuensi: "bulanan", saldo_awal: 80 },
    { ...base, id: "P-008", nama: "Rudi Hartono", sapaan: "Bapak", no_wa: "61400000008", kamar_id: "K-SB7-4", tarif_mingguan: 60, frekuensi: "mingguan" },
    { ...base, id: "P-009", nama: "Fatimah Azzahra", sapaan: "Ibu", no_wa: "61400000009", kamar_id: "K-SB7-5", tarif_mingguan: 60, frekuensi: "mingguan", tanggal_masuk: addDays(goLive, 24), mulai_tagih: addDays(goLive, 28) },
    { ...base, id: "P-010", nama: "Agus Salim", sapaan: "Bapak", no_wa: "61400000010", kamar_id: "K-SB7-6", tarif_mingguan: 100, frekuensi: "mingguan", tanggal_keluar: addDays(goLive, 31), status: "keluar" },
  ];

  let n = 0;
  const pay = (penyewa_id: string, daysAfterGoLive: number, jumlah: number, metode: "tunai" | "transfer", status = "disetujui") => {
    n += 1;
    const tanggal = addDays(goLive, daysAfterGoLive);
    return {
      id: `B-DEMO-${String(n).padStart(3, "0")}`,
      penyewa_id,
      tanggal_bayar: tanggal,
      jumlah,
      metode,
      status,
      bukti_url: "",
      ai_jumlah: metode === "transfer" ? jumlah : "",
      ai_tanggal: metode === "transfer" ? tanggal : "",
      ai_keyakinan: metode === "transfer" ? 0.95 : "",
      sumber: metode === "transfer" ? "wa" : "web",
      dibuat_pada: now,
      disetujui_pada: status === "disetujui" ? now : "",
      catatan: "",
    };
  };

  const payments = [
    // Ahmad: weekly, fully paid through last week
    ...Array.from({ length: 8 }, (_, i) => pay("P-001", 7 * i + 7, 80, i % 2 ? "transfer" : "tunai")),
    // Siti: monthly, paid generously
    pay("P-002", 20, 400, "transfer"),
    pay("P-002", 50, 500, "transfer"),
    // Budi: fortnightly with opening debt, behind
    pay("P-003", 14, 160, "tunai"),
    pay("P-003", 30, 160, "tunai"),
    // Dewi: weekly, partial payment on the latest week
    ...Array.from({ length: 6 }, (_, i) => pay("P-004", 7 * i + 7, 60, "transfer")),
    pay("P-004", 50, 30, "tunai"),
    // Hasan: fortnightly, paid up
    pay("P-005", 14, 200, "transfer"),
    pay("P-005", 28, 200, "transfer"),
    pay("P-005", 42, 200, "transfer"),
    pay("P-005", 56, 200, "transfer"),
    // Yusuf: weekly, late (paid only half the time)
    pay("P-006", 7, 160, "tunai"),
    pay("P-006", 30, 80, "tunai"),
    // Nur: monthly with opening credit
    pay("P-007", 30, 320, "transfer"),
    // Rudi: weekly, has a transfer waiting for approval
    ...Array.from({ length: 6 }, (_, i) => pay("P-008", 7 * i + 7, 60, "tunai")),
    pay("P-008", 55, 120, "transfer", "menunggu"),
    // Fatimah: joined later, credit ahead
    pay("P-009", 28, 300, "transfer"),
    // Agus: moved out with $100 still owing
    pay("P-010", 14, 300, "tunai"),
  ];

  // Ahmad: 8 weeks from the old sheet before go-live (rate change, a waived week, a week away, one unpaid).
  const history = [
    [60, "lunas"],
    [60, "lunas"],
    [80, "lunas"],
    [80, "dibebaskan"],
    [0, "tidak_tinggal"],
    [80, "belum"],
    [80, "sebagian"],
    [80, "lunas"],
  ].map(([tarif, status], i) => ({
    penyewa_id: "P-001",
    minggu: addDays(goLive, -7 * (8 - i)),
    tarif,
    dibayar: status === "lunas" ? tarif : status === "sebagian" ? 20 : 0,
    status,
    tanggal_bayar: status === "lunas" ? addDays(goLive, -7 * (8 - i) + 6) : "",
    catatan: status === "tidak_tinggal" ? "(pulang)" : status === "sebagian" ? "60 belum" : "",
  }));

  return {
    [TABS.kamar]: rooms.map((r) => recordToRow(TABS.kamar, r)),
    [TABS.penyewa]: renters.map((r) => recordToRow(TABS.penyewa, r)),
    [TABS.pembayaran]: payments.map((p) => recordToRow(TABS.pembayaran, p)),
    [TABS.logPengingat]: [],
    [TABS.logWa]: [],
    [TABS.sesi]: [],
    [TABS.setoran]: [],
    [TABS.tunaiLain]: [],
    [TABS.riwayat]: history.map((h) => recordToRow(TABS.riwayat, h)),
  } satisfies Record<keyof typeof COLUMNS, Cell[][]>;
}
