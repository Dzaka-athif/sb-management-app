import { describe, expect, it } from "vitest";
import type { WaLog } from "./types";
import { groupWaLogs, nextDelivery } from "./wa-log-view";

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

describe("nextDelivery", () => {
  it("moves ticks forward only, even when Meta's updates arrive out of order", () => {
    expect(nextDelivery("", "sent")).toBe("sent");
    expect(nextDelivery("sent", "delivered")).toBe("delivered");
    expect(nextDelivery("", "read")).toBe("read");
    expect(nextDelivery("read", "delivered")).toBeNull();
    expect(nextDelivery("delivered", "sent")).toBeNull();
    expect(nextDelivery("delivered", "delivered")).toBeNull();
  });
  it("lets failed replace anything short of read, and ignores unknown states", () => {
    expect(nextDelivery("sent", "failed")).toBe("failed");
    expect(nextDelivery("read", "failed")).toBeNull();
    expect(nextDelivery("failed", "delivered")).toBeNull();
    expect(nextDelivery("", "deleted")).toBeNull();
  });
});
