import { describe, expect, it } from "vitest";
import { linkRecipients } from "./link-announcement";
import { fxPayment, fxRenter } from "./test-fixtures";

const base = {
  payments: [],
  today: "2026-12-14",
  notify: [],
  sender: "Athif",
  listUrl: "https://x.test/sb-management",
  linkOf: (r: { id: string }) => `https://x.test/link-${r.id}`,
};

describe("linkRecipients", () => {
  it("gives every renter their own link and nobody else's", () => {
    const { list } = linkRecipients({
      ...base,
      renters: [fxRenter({ id: "a", nama: "Budi Satu", no_wa: "0412345678" }), fxRenter({ id: "b", nama: "Omar Two", sapaan: "Brother", bahasa: "en", no_wa: "0412345679" })],
    });
    expect(list.map((r) => [r.key, r.group])).toEqual([["penyewa:a", "id"], ["penyewa:b", "en"]]);
    expect(list[0].text).toContain("https://x.test/link-a\n");
    expect(list[0].text).not.toContain("link-b");
    expect(list[1].text).toContain("https://x.test/link-b\n");
    expect(list[1].text).toContain("Brother Omar");
  });

  it("sends both renters on a shared number their own link", () => {
    const { list } = linkRecipients({ ...base, renters: [fxRenter({ id: "a", no_wa: "0412345678" }), fxRenter({ id: "b", no_wa: "61412345678" })] });
    expect(list.map((r) => r.key)).toEqual(["penyewa:a", "penyewa:b"]);
  });

  it("skips moved-out renters who owe nothing, and names renters without a number", () => {
    const { list, missing } = linkRecipients({
      ...base,
      payments: [fxPayment("paid", 100, "2026-11-01", { untuk: "utang_lama" })],
      renters: [
        fxRenter({ id: "owes", status: "keluar", tanggal_keluar: "2026-11-09", mulai_tagih: "2026-11-09", utang_lama: 300 }),
        fxRenter({ id: "paid", status: "keluar", tanggal_masuk: "2026-10-05", tanggal_keluar: "2026-11-08", mulai_tagih: "2026-11-09", utang_lama: 100 }),
        fxRenter({ id: "none", nama: "Tanpa Nomor", no_wa: "" }),
      ],
    });
    expect(list.map((r) => r.key)).toEqual(["penyewa:owes"]);
    expect(missing).toEqual(["Tanpa Nomor"]);
  });

  it("tells the notification contacts about the password, without any renter's link", () => {
    const { list } = linkRecipients({ ...base, renters: [], notify: [{ phone: "61400000021", name: "Pak Harun" }, { phone: "0400000021", name: "Pak Harun" }] });
    expect(list).toHaveLength(1);
    expect(list[0].text).toContain("Pak Harun");
    expect(list[0].text).toContain("kata sandinya akan dikirim langsung oleh Athif");
    expect(list[0].text).not.toContain("/link-");
  });
});
