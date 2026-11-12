import type { Payment, Renter, Room, Snapshot } from "./types";

export function fxRenter(overrides: Partial<Renter> = {}): Renter {
  return {
    id: "P1",
    nama: "Ahmad Fauzi",
    sapaan: "Bapak",
    no_wa: "61400000001",
    kamar_id: "K1",
    tarif_mingguan: 80,
    frekuensi: "mingguan",
    frekuensi_sebelumnya: null,
    frekuensi_berlaku_mulai: null,
    tanggal_masuk: "2026-11-05",
    mulai_tagih: "2026-11-09",
    tanggal_keluar: null,
    saldo_awal: 0,
    status: "aktif",
    catatan: "",
    utang_lama: 0,
    bahasa: "id",
    ...overrides,
  };
}

let seq = 0;
export function fxPayment(penyewa_id: string, jumlah: number, tanggal_bayar: string, overrides: Partial<Payment> = {}): Payment {
  seq += 1;
  return {
    id: `B${seq}`,
    penyewa_id,
    tanggal_bayar,
    jumlah,
    metode: "tunai",
    status: "disetujui",
    bukti_url: "",
    ai_jumlah: null,
    ai_tanggal: null,
    ai_keyakinan: null,
    sumber: "web",
    dibuat_pada: "",
    disetujui_pada: "",
    catatan: "",
    untuk: "sewa",
    ...overrides,
  };
}

export function fxRoom(overrides: Partial<Room> = {}): Room {
  return { id: "K1", rumah: "SB7", nama_kamar: "Kamar 1", tarif_mingguan: 80, catatan: "", ...overrides };
}

export function fxSnapshot(s: Partial<Snapshot>): Snapshot {
  return { rooms: [], renters: [], payments: [], warnings: [], ...s };
}
