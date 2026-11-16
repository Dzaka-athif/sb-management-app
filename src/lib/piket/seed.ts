import type { Cell } from "../db/schema";
import { DEFAULT_SETTINGS, PIKET_TABS, SETTING_ROWS, objectToRow } from "./schema";

/**
 * Starting data for the piket sheet, copied from the owner's roster
 * spreadsheet ("Piket Jumatan", "Piket Bersih Bersih Masjid"), the November
 * 2026 khotbah announcement and the "Jadwal Judul Khutbah" PDF (Nov–Dec 2026).
 * Phone numbers are left blank for the owner to fill in.
 */

export const SEED_JUMAT_GROUPS: string[][] = [
  ["Andra", "Bayu", "Cahyo"],
  ["Dimas", "Eko", "Fajar"],
  ["Gilang", "Hadi", "Indra"],
  ["Krisna", "Sigit", "Lutfi"],
  ["Nanda", "Oki", "Rangga"],
  ["Satria", "Tegar", "Vino"],
  ["Darto", "Wahyu", "Zaki"],
  ["Arya", "Bagas", "Candra"],
  ["Doni", "Erwin", "Athif"],
  ["Galih", "Ivan", "Jaka"],
  ["Kevin", "Lintang", "Mahesa"],
  ["Nugroho", "Panji", "Rafi"],
  ["Tirta", "Wisnu", "Yudha"],
  ["Zidan", "Cakra", "Endra"],
  ["Gani", "Haris", "Irfan"],
  ["Jefri", "Kemal", "Luki"],
  ["Miko", "Pandu", "Rizky"],
  ["Surya", "Tomi", "Usman"],
  ["Wawan", "Yanto", "Zulfan"],
  ["Ardi", "Benny", "Dedi"],
  ["Edo", "Ferry", "Guntur"],
  ["Hilman", "Ikhsan", "Johan", "Bima"],
];

/** [leader, ...members] */
export const SEED_BERSIH_GROUPS: string[][] = [
  ["Rangga", "Irfan", "Bima", "Yoga", "Ardi"],
  ["Erwin", "Vino", "Kurnia", "Wawan", "Nanda"],
  ["Luki", "Jefri", "Indra", "Lutfi", "Edo"],
  ["Doni", "Darto", "Lukas", "Mulyadi", "Arya"],
  ["Cakra", "Zaki", "Hilman", "Nizar", "Lintang"],
  ["Prasetyo", "Cahyo", "Fajar", "Bayu", "Satria"],
  ["Galih", "Ikhsan", "Andra", "Athif", "Bagas"],
  ["Johan", "Rendra", "Wahyu", "Yanto", "Taufan"],
  ["Udin", "Candra", "Valdi", "Miko", "Wahid"],
  ["Yusril", "Kevin", "Kemal", "Ivan", "Zidan"],
  ["Gilang", "Jaka", "Krisna", "Zainal", "Tirta"],
  ["Eko", "Aldi", "Danang", "Eben", "Benny"],
  ["Tomi", "Haris", "Usman", "Heru", "Jajang"],
  ["Mamat", "Panji", "Sigit", "Surya", "Nopri"],
  ["Hadi", "Okta", "Dedi", "Yudha", "Tegar"],
  ["Rizky", "Wisnu", "Mahesa", "Fikri", "Purnomo"],
];

/** Titles the owner used in their announcements. Everyone else: fill in later. */
export const SEED_PANGGILAN: Record<string, string> = {
  Jefri: "Mas Jefri",
  Kemal: "Pak Kemal",
  Luki: "Pak Luki",
  Gilang: "Pak Gilang",
  Jaka: "Pak Jaka",
  Krisna: "Mas Krisna",
  Zainal: "Mas Zainal",
  Tirta: "Mas Tirta",
  Fikri: "Mas Fikri",
  Ramli: "Pak Ramli",
  Yusril: "Pak Yusril",
  Tarno: "Om Tarno",
  Vino: "Mas Vino",
  Yudha: "Mas Yudha",
  Pandu: "Mas Pandu",
  Kevin: "Pak Kevin",
};

/** Khotib only (not on a piket roster). */
const EXTRA_PEOPLE = ["Ramli", "Tarno"];

export const SEED_KHOTBAH: { tanggal: string; khotib: string; muadzin: string; tema: string; jilid_halaman: string }[] = [
  { tanggal: "2026-11-06", khotib: "Fikri", muadzin: "Vino", tema: "Khutbah-nya Nabi SAW & Abu Bakar As-Siddiq", jilid_halaman: "Jilid 3, Halaman 258" },
  { tanggal: "2026-11-13", khotib: "Ramli", muadzin: "Yudha", tema: "Khutbah-nya Ali bin Abi Tholib & Abdullah bin Mas’ud", jilid_halaman: "Jilid 3, Halaman 266" },
  { tanggal: "2026-11-20", khotib: "Yusril", muadzin: "Pandu", tema: "Mendidik Anak", jilid_halaman: "Jilid 3, Halaman 243" },
  { tanggal: "2026-11-27", khotib: "Tarno", muadzin: "Kevin", tema: "Infaq fi Sabilillah", jilid_halaman: "Jilid 2, Halaman 159" },
  { tanggal: "2026-12-04", khotib: "", muadzin: "", tema: "Berpegang Teguh QH dan Luzumul Jamaah", jilid_halaman: "Jilid 1, Halaman 17" },
  { tanggal: "2026-12-11", khotib: "", muadzin: "", tema: "Menjauhi Syirik", jilid_halaman: "Jilid 1, Halaman 26" },
  { tanggal: "2026-12-18", khotib: "", muadzin: "", tema: "Dosa-Dosa Besar & Kecil", jilid_halaman: "Jilid 1, Halaman 35" },
  { tanggal: "2026-12-25", khotib: "", muadzin: "", tema: "Menjaga Solat 5 Waktu", jilid_halaman: "Jilid 1, Halaman 60" },
];

/** Every unique name, in roster order. */
export function seedNames(): string[] {
  const out: string[] = [];
  const add = (n: string) => {
    if (n && !out.some((x) => x.toLowerCase() === n.toLowerCase())) out.push(n);
  };
  SEED_JUMAT_GROUPS.flat().forEach(add);
  SEED_BERSIH_GROUPS.flat().forEach(add);
  EXTRA_PEOPLE.forEach(add);
  return out;
}

/**
 * Sheet rows for every tab. `withDemoPhones` gives everyone a made-up AU
 * number so the local demo can show the whole flow; the real sheet starts blank.
 */
export function buildPiketSeed(opts: { withDemoPhones?: boolean } = {}): Record<string, Cell[][]> {
  const names = seedNames();
  return {
    [PIKET_TABS.orang]: names.map((nama, i) =>
      objectToRow(PIKET_TABS.orang, {
        nama,
        panggilan: SEED_PANGGILAN[nama] ?? "",
        no_wa: opts.withDemoPhones ? `6149900${String(i + 1).padStart(4, "0")}` : "",
        catatan: "",
      }),
    ),
    [PIKET_TABS.grupJumat]: SEED_JUMAT_GROUPS.map((g, i) => [i + 1, ...g]),
    [PIKET_TABS.grupBersih]: SEED_BERSIH_GROUPS.map((g, i) => [i + 1, ...g]),
    [PIKET_TABS.khotbah]: SEED_KHOTBAH.map((k) => objectToRow(PIKET_TABS.khotbah, { ...k, jam: "" })),
    [PIKET_TABS.berhalangan]: [],
    [PIKET_TABS.piket]: [
      // November's schedule was already announced by hand.
      objectToRow(PIKET_TABS.piket, {
        id: "K-2026-11",
        jenis: "khotbah",
        tanggal: "2026-11-01",
        status: "terkirim",
        catatan: "Diumumkan manual sebelum bot dipakai",
      }),
    ],
    [PIKET_TABS.kehadiran]: [],
    [PIKET_TABS.pengaturan]: SETTING_ROWS.map((s) => [s.kunci, s.nilai(DEFAULT_SETTINGS), s.keterangan]),
  };
}
