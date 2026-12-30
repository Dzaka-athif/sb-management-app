import { describe, expect, it } from "vitest";
import { newNumberRecipients } from "./broadcast";
import { fxPayment, fxRenter } from "./test-fixtures";

describe("newNumberRecipients", () => {
  const admins = [{ phone: "61400000001", name: "Athif" }];

  it("takes admins, active renters and people still owing old debt, in their language", () => {
    const renters = [
      fxRenter({ id: "a", nama: "Aktif ID", no_wa: "081234567890", status: "aktif", bahasa: "id" }),
      fxRenter({ id: "b", nama: "Aktif EN", no_wa: "0412345678", status: "aktif", bahasa: "en" }),
      fxRenter({ id: "c", nama: "Keluar utang", no_wa: "6281111111111", status: "keluar", utang_lama: 300 }),
      fxRenter({ id: "d", nama: "Keluar lunas", no_wa: "6282222222222", status: "keluar", utang_lama: 100 }),
      fxRenter({ id: "e", nama: "Keluar bersih", no_wa: "6283333333333", status: "keluar" }),
      fxRenter({ id: "f", nama: "Tanpa nomor", no_wa: "", status: "aktif" }),
    ];
    const payments = [fxPayment("d", 100, "2026-11-01", { untuk: "utang_lama", status: "disetujui" })];
    const list = newNumberRecipients(renters, payments, admins);
    expect(list.map((r) => [r.name, r.phone, r.group])).toEqual([
      ["Athif", "61400000001", "admin"],
      ["Aktif ID", "6281234567890", "id"],
      ["Aktif EN", "61412345678", "en"],
      ["Keluar utang", "6281111111111", "id"],
    ]);
  });

  it("sends an admin who also rents only the admin version", () => {
    const list = newNumberRecipients([fxRenter({ no_wa: "61400000001", status: "aktif" })], [], admins);
    expect(list).toHaveLength(1);
    expect(list[0].group).toBe("admin");
  });
});

describe("newNumberRecipients with notify contacts", () => {
  it("adds payment-notification contacts to the admin group, once", () => {
    const list = newNumberRecipients([], [], [{ phone: "61400000001", name: "Athif" }], [
      { phone: "61400000021", name: "Pak Harun" },
      { phone: "61400000001", name: "Athif" },
    ]);
    expect(list.map((r) => [r.name, r.group, r.reason])).toEqual([
      ["Athif", "admin", ["admin", "admin"]],
      ["Pak Harun", "admin", ["notifikasi bayar", "payment notifications"]],
    ]);
  });
});
