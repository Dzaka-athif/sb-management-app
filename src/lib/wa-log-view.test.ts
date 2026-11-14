import { describe, expect, it } from "vitest";
import type { WaLog } from "./types";
import { displayText, deliveryCells, deliveryOf, groupWaLogs } from "./wa-log-view";

function log(no_wa: string, dibuat_pada: string, overrides: Partial<WaLog> = {}): WaLog {
  return {
    id: `W-${dibuat_pada}`,
    wa_message_id: "",
    arah: "masuk",
    no_wa,
    jenis: "text",
    isi: "status",
    status: "ok",
    catatan: "",
    dibuat_pada,
    status_wa: "",
    status_wa_pada: "",
    wa_diterima: "",
    wa_dibaca: "",
    ...overrides,
  };
}

describe("groupWaLogs", () => {
  const renters = [
    { nama: "Wulan", no_wa: "0400000025", status: "aktif" as const },
    { nama: "Dzaka (uji coba)", no_wa: "61400000023", status: "aktif" as const },
  ];

  it("groups by number, names the renter, newest thread first, messages oldest first", () => {
    const threads = groupWaLogs(
      [
        log("61400000025", "2026-11-12T01:00:00Z"),
        log("61400000023", "2026-11-12T02:00:00Z"),
        log("61400000025", "2026-11-12T03:00:00Z", { arah: "keluar", status: "error" }),
        log("61499999999", "2026-11-12T00:30:00Z"),
      ],
      renters,
      ["+61 400 000 023"],
    );
    expect(threads.map((t) => t.phone)).toEqual(["61400000025", "61400000023", "61499999999"]);
    expect(threads[0]).toMatchObject({ names: ["Wulan"], total: 2, errors: 1, isAdmin: false });
    expect(threads[0].messages.map((m) => m.dibuat_pada)).toEqual(["2026-11-12T01:00:00Z", "2026-11-12T03:00:00Z"]);
    expect(threads[1]).toMatchObject({ names: ["Dzaka (uji coba)"], isAdmin: true });
    expect(threads[2].names).toEqual([]);
  });

  it("keeps only the latest messages per thread", () => {
    const logs = Array.from({ length: 5 }, (_, i) => log("61400000025", `2026-11-12T0${i}:00:00Z`));
    const [t] = groupWaLogs(logs, renters, [], 3);
    expect(t.total).toBe(5);
    expect(t.messages.map((m) => m.dibuat_pada)).toEqual([
      "2026-11-12T02:00:00Z",
      "2026-11-12T03:00:00Z",
      "2026-11-12T04:00:00Z",
    ]);
  });
});

describe("delivery ticks", () => {
  const out = (o: Partial<WaLog> = {}) => log("61400000001", "2026-11-14T07:22:00Z", { arah: "keluar", ...o });
  /** Apply updates the way the sheet does: each one's cells, all read from the same starting row. */
  const applyTogether = (m: WaLog, statuses: string[]) =>
    statuses.reduce<WaLog>((acc, s, i) => ({ ...acc, ...deliveryCells(m, s, `t${i}`) }), m);

  it("each tick writes only its own cells, so simultaneous updates all survive in any order", () => {
    const m = out();
    for (const order of [["sent", "delivered", "read"], ["read", "delivered", "sent"], ["delivered", "read", "sent"]]) {
      const after = applyTogether(m, order);
      expect(deliveryOf(after)?.state).toBe("read");
      expect(after.status_wa).toBe("sent");
      expect(after.wa_diterima).not.toBe("");
    }
    const keys = ["sent", "delivered", "read"].map((s) => Object.keys(deliveryCells(m, s, "t")));
    expect(new Set(keys.flat()).size).toBe(keys.flat().length);
  });
  it("shows the furthest tick, keeps the first time, and ignores repeats", () => {
    expect(deliveryOf(out())).toBeNull();
    expect(deliveryOf(out({ status_wa: "sent", status_wa_pada: "a" }))).toEqual({ state: "sent", at: "a" });
    expect(deliveryOf(out({ status_wa: "sent", wa_diterima: "b" }))).toEqual({ state: "delivered", at: "b" });
    expect(deliveryOf(out({ wa_dibaca: "c", wa_diterima: "b" }))).toEqual({ state: "read", at: "c" });
    expect(deliveryCells(out({ wa_diterima: "b" }), "delivered", "z")).toEqual({});
    expect(deliveryCells(out(), "deleted", "z")).toEqual({});
    expect(deliveryOf(log("1", "2026-11-14T07:22:00Z", { wa_dibaca: "c" }))).toBeNull();
  });
  it("reads the first release's single-cell values", () => {
    expect(deliveryOf(out({ status_wa: "delivered", status_wa_pada: "b" }))).toEqual({ state: "delivered", at: "b" });
    expect(deliveryOf(out({ status_wa: "delivered", wa_dibaca: "c" }))?.state).toBe("read");
  });
  it("a failure marks the message as an error with the reason", () => {
    const failed = { ...out(), ...deliveryCells(out(), "failed", "z", "131026 Message undeliverable") };
    expect(failed.status).toBe("error");
    expect(failed.catatan).toBe("131026 Message undeliverable");
    expect(deliveryOf(failed)?.state).toBe("failed");
  });
});

describe("displayText", () => {
  const out = (o: Partial<WaLog> = {}) => log("61400000001", "2026-11-14T07:22:00Z", { arah: "keluar", ...o });
  it("fills old template rows that only kept the values", () => {
    const m = { ...out(), jenis: "template:info_pembayaran", isi: "Yoga Pratama (SB7 – Kamar Depan 2) | $80 (transfer) | 14 Nov 2026" };
    expect(displayText(m)).toBe(
      "Pembayaran sewa telah diterima dan dikonfirmasi.\n\nPenyewa: Yoga Pratama (SB7 – Kamar Depan 2)\nJumlah: $80 (transfer)\nTanggal bayar: 14 Nov 2026\n\nPesan otomatis dari sistem Rumah Sabilillah.",
    );
  });
  it("leaves normal and already-filled rows alone", () => {
    expect(displayText({ ...out(), jenis: "text", isi: "a | b" })).toBe("a | b");
    const filled = { ...out(), jenis: "template:info_pembayaran", isi: "Pembayaran sewa telah diterima.\n\nPenyewa: X" };
    expect(displayText(filled)).toBe(filled.isi);
  });
  it("uses English for English values", () => {
    const m = { ...out(), jenis: "template:kuitansi_pembayaran", isi: "Brother Omar | $80 (transfer) | 14 Nov 2026 | paid up to 15 Nov 2026" };
    expect(displayText(m)).toContain("Your payment of $80 (transfer) was received on 14 Nov 2026.");
  });
});
