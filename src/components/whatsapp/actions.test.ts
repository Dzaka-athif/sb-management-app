import { beforeEach, describe, expect, it, vi } from "vitest";

const sendText = vi.fn();
const addWaLog = vi.fn();

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ refresh: vi.fn() }));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("@/lib/auth", () => ({ requireAdmin: vi.fn() }));
vi.mock("@/lib/i18n/server", () => ({ getLang: async () => "id" }));
vi.mock("@/lib/db/cached", () => ({ invalidateFromAction: vi.fn() }));
vi.mock("@/lib/db/store", () => ({ addWaLog, getBotSession: vi.fn(), readSnapshot: vi.fn(), setBotSession: vi.fn() }));
vi.mock("@/lib/gateway", () => ({ currentGateway: async () => ({ name: "fonnte", live: true, sendText }) }));
vi.mock("@/lib/gateway/demo", () => ({}));
vi.mock("@/lib/gateway/inbound", () => ({}));
vi.mock("@/lib/reminders", () => ({}));
vi.mock("./link-announcement-data", () => ({}));

const { testSendAction } = await import("./actions");

const PREV = { ok: true, message: "" };

function form(to: string, text: string) {
  const f = new FormData();
  f.set("to", to);
  f.set("text", text);
  return f;
}

describe("Tes kirim", () => {
  beforeEach(() => {
    sendText.mockReset().mockResolvedValue({ ok: true, id: "123" });
    addWaLog.mockReset().mockResolvedValue(undefined);
  });

  it("saves a sent message in the WhatsApp log", async () => {
    const r = await testSendAction(PREV, form("0400 000 001", "Halo"));
    expect(r).toEqual({ ok: true, message: "Terkirim lewat fonnte (id 123)." });
    expect(addWaLog).toHaveBeenCalledExactlyOnceWith({
      wa_message_id: "123",
      arah: "keluar",
      no_wa: "61400000001",
      jenis: "manual",
      isi: "Halo",
      status: "ok",
      catatan: "via fonnte",
    });
  });

  it("saves a failed message with the reason", async () => {
    sendText.mockRejectedValue(new Error("timeout"));
    const r = await testSendAction(PREV, form("61400000001", "Halo"));
    expect(r).toEqual({ ok: false, message: "Gagal: timeout" });
    expect(addWaLog).toHaveBeenCalledWith(expect.objectContaining({ status: "error", catatan: "timeout" }));
  });

  it("does not put group messages in the private chat log", async () => {
    await testSendAction(PREV, form("120363000000000001@g.us", "Halo"));
    expect(sendText).toHaveBeenCalledOnce();
    expect(addWaLog).not.toHaveBeenCalled();
  });

  it("still says the message was sent when the log can't be written", async () => {
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    addWaLog.mockRejectedValue(new Error("sheet down"));
    const r = await testSendAction(PREV, form("61400000001", "Halo"));
    expect(r.ok).toBe(true);
    expect(r.message).toContain("gagal dicatat di Log");
  });
});
