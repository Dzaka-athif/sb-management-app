import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgentInput, AgentResult } from "../asisten/agent";

/**
 * The real handler on demo data in a temporary folder: which part of the bot
 * answers a private message, and what the assistant gets to see of the chat
 * (spec §17.6). Only the AI call is replaced.
 */
const runAgent = vi.hoisted(() => vi.fn<(input: AgentInput) => Promise<AgentResult>>());
vi.mock("server-only", () => ({}));
vi.mock("../asisten/agent", () => ({ runAgent }));

const ADMIN = "61400000099";
const NOTIFY = "61400000098";
const RENTER = "61400000001";

const home = process.cwd();
let dir = "";
let n = 0;

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "sb-private-chat-"));
  process.chdir(dir);
  // Demo mode whatever the machine's environment holds: nothing real is read or sent.
  for (const k of ["GOOGLE_SHEET_ID", "GOOGLE_SERVICE_ACCOUNT_JSON", "PIKET_SHEET_ID", "ASISTEN_SHEET_ID", "KIRIMI_USER_CODE", "KIRIMI_SECRET", "KIRIMI_DEVICE_ID", "FONNTE_TOKEN", "WA_ACCESS_TOKEN", "WA_PHONE_NUMBER_ID", "ANTHROPIC_API_KEY", "BLOB_READ_WRITE_TOKEN"]) vi.stubEnv(k, "");
  vi.stubEnv("ADMIN_PHONES", `Athif:${ADMIN}`);
  vi.stubEnv("PAYMENT_NOTIFY_PHONES", `Harun:${NOTIFY}`);
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterAll(() => {
  process.chdir(home);
  fs.rmSync(dir, { recursive: true, force: true });
  vi.unstubAllEnvs();
});
beforeEach(() => {
  runAgent.mockReset();
  runAgent.mockResolvedValue({ text: "Jawaban asisten.", tools: [], inputTokens: 0, outputTokens: 0, demo: false, files: [] });
});

/** One message to the bot; returns what the bot sent back to this person. */
async function say(from: string, text: string): Promise<string[]> {
  const { createDemoGateway, readOutbox } = await import("../gateway/demo");
  const { processGatewayIncoming } = await import("../gateway/inbound");
  const before = (await readOutbox()).length;
  const outcome = await processGatewayIncoming(createDemoGateway(), { id: `t:${++n}`, from, text });
  expect(outcome).toBe("handled");
  const all = await readOutbox();
  return all.slice(0, all.length - before).reverse().filter((e) => e.to === from).map((e) => e.text);
}
const seen = () => runAgent.mock.calls[0][0].history.map((m) => `${m.name ?? m.from}: ${m.text}`);

describe("an admin's private chat", () => {
  it("answers a status check on a renter without the assistant", async () => {
    const out = await say(ADMIN, "status Budi");
    expect(out.join()).toContain("Budi Santoso");
    expect(runAgent).not.toHaveBeenCalled();
  });

  it('gives "cek …" that names no renter to the assistant, with what was already tried', async () => {
    const out = await say(ADMIN, "cek jadwal khotbah bulan depan");
    expect(out).toEqual(["Jawaban asisten."]);
    const input = runAgent.mock.calls[0][0];
    expect(input.request).toBe("cek jadwal khotbah bulan depan");
    expect(input.private?.note).toContain('"jadwal khotbah bulan depan"');
  });

  it("lets the assistant see the program's messages and commands, in order, each message once", async () => {
    await say(ADMIN, "cash Dewi 60");
    await say(ADMIN, "tidak");
    runAgent.mockClear();
    await say(ADMIN, "tadi itu siapa?");
    const chat = seen();
    const at = (s: string) => chat.findIndex((l) => l.includes(s));
    expect(at("Program admin: Catat tunai")).toBeGreaterThan(at("cash Dewi 60"));
    expect(at("Program admin: Dibatalkan")).toBeGreaterThan(at("Program admin: Catat tunai"));
    // The assistant's own earlier exchange isn't repeated as the program's.
    expect(chat.filter((l) => l.includes("Jawaban asisten."))).toHaveLength(1);
    expect(chat.some((l) => l.startsWith("Program admin: Jawaban asisten."))).toBe(false);
    expect(chat.filter((l) => l.includes("cek jadwal khotbah bulan depan"))).toHaveLength(1);
    // The question itself is the request, not part of the earlier chat.
    expect(chat.some((l) => l.includes("tadi itu siapa?"))).toBe(false);
  });

  it("never shows one person's chat to another", async () => {
    await say(RENTER, "pesan rahasia penyewa");
    await say(ADMIN, "halo");
    expect(seen().some((l) => l.includes("pesan rahasia penyewa"))).toBe(false);
  });

  it("still answers when the log can't be read", async () => {
    const store = await import("../db/store");
    const broken = vi.spyOn(await store.getBackend(), "readTabs");
    const real = broken.getMockImplementation() ?? Object.getPrototypeOf(await store.getBackend()).readTabs.bind(await store.getBackend());
    vi.spyOn(console, "error").mockImplementation(() => {});
    runAgent.mockClear();
    const { handlePrivateMessage } = await import("../asisten/private");
    broken.mockImplementation(async (tabs: string[]) => {
      if (tabs.includes("LogWA")) throw new Error("quota");
      return real(tabs);
    });
    await handlePrivateMessage({ from: ADMIN, id: "t:broken", text: "halo lagi" }, { allowed: true, pengurus: true, groups: [] });
    broken.mockRestore();
    expect(runAgent).toHaveBeenCalledTimes(1);
  });
});

describe("a notify-only pengurus without a permit", () => {
  it("still gets the plain not-found reply", async () => {
    expect(await say(NOTIFY, "cek jadwal khotbah")).toEqual(['Penyewa "jadwal khotbah" tidak ditemukan.']);
    expect(runAgent).not.toHaveBeenCalled();
  });
});

describe("a PDF", () => {
  const send = async (from: string, { body, noMedia, ...m }: { text?: string; filename?: string; extension?: string; groupId?: string; body?: string; noMedia?: boolean }) => {
    const { PDFDocument } = await import("pdf-lib");
    const doc = await PDFDocument.create();
    doc.addPage();
    const bytes = body ? Buffer.from(body) : Buffer.from(await doc.save());
    const real = globalThis.fetch;
    vi.stubGlobal("fetch", async () => new Response(bytes, { headers: { "content-type": "application/octet-stream" } }));
    try {
      const { createDemoGateway, readOutbox } = await import("../gateway/demo");
      const { processGatewayIncoming } = await import("../gateway/inbound");
      const before = (await readOutbox()).length;
      await processGatewayIncoming(createDemoGateway(), { id: `t:${++n}`, from, ...(noMedia ? {} : { mediaUrl: "https://kirimi.example/f" }), ...m });
      const all = await readOutbox();
      return all.slice(0, all.length - before).reverse().filter((e) => e.to === (m.groupId ?? from)).map((e) => e.text);
    } finally {
      vi.stubGlobal("fetch", real);
    }
  };
  const input = () => runAgent.mock.calls[0][0];

  it("goes from an admin to the assistant with its caption, and can be asked about later", async () => {
    expect(await send(ADMIN, { text: "rangkum ini", filename: "Surat edaran.pdf", extension: "pdf" })).toEqual(["Jawaban asisten."]);
    expect(input().image).toMatchObject({ mime: "application/pdf", total: 1 });
    expect(input().request).toBe("rangkum ini");
    runAgent.mockClear();
    await send(ADMIN, { filename: "Jadwal.pdf", extension: "pdf" });
    runAgent.mockClear();
    await say(ADMIN, "siapa yang tertulis di PDF tadi?");
    expect(input().image).toBeNull();
    const kept = input().history.filter((m) => m.media?.endsWith(".pdf"));
    expect(kept.map((m) => m.text)).toEqual(["rangkum ini", "Jadwal.pdf"]);
    const { loadMedia } = await import("../asisten/media");
    expect(await loadMedia(kept[1].media!)).toMatchObject({ mime: "application/pdf", total: 1 });
  });

  it("of another kind gets a clear answer, not the command list", async () => {
    expect(await send(ADMIN, { filename: "Data.docx", extension: "docx" })).toEqual(["Berkas jenis ini belum bisa dibaca. Kirim sebagai PDF atau foto."]);
    expect(runAgent).not.toHaveBeenCalled();
  });

  it("from a renter is still not taken as payment proof", async () => {
    expect((await send(RENTER, { filename: "bukti.pdf", extension: "pdf" })).join()).toContain("belum dapat dibaca sebagai bukti transfer");
    expect(runAgent).not.toHaveBeenCalled();
  });

  it("in a group is attached when it comes with the question, and remembered by name otherwise", async () => {
    const { registerGroup, readAsisten } = await import("../asisten/store");
    const groupId = "120363000000000077@g.us";
    await registerGroup(groupId, "Grup Uji");
    const { MemoryBackend } = await import("../db/memory-backend");
    const b = new MemoryBackend({ store: "asisten", seed: () => ({}) });
    const rows = (await b.readTabs(["AsistenGrup"])).AsistenGrup;
    const i = rows.findIndex((r) => r[0] === groupId);
    const { ASISTEN_COLUMNS } = await import("../asisten/schema");
    await b.updateCells("AsistenGrup", i, [{ col: ASISTEN_COLUMNS.AsistenGrup.indexOf("aktif"), value: "ya" }, { col: ASISTEN_COLUMNS.AsistenGrup.indexOf("siapa"), value: "semua" }]);
    // A file called "asisten …" doesn't call the assistant.
    await send("61400000055", { groupId, filename: "asisten rapat.pdf", extension: "pdf" });
    expect(runAgent).not.toHaveBeenCalled();
    const kept = (await readAsisten()).history.get(groupId)!.messages.at(-1)!;
    expect(kept.text).toBe("asisten rapat.pdf");
    expect(kept.media).toMatch(/\.pdf$/);
    await send("61400000055", { groupId, text: "asisten, rangkum ini", filename: "x.pdf", extension: "pdf" });
    expect(input().image).toMatchObject({ mime: "application/pdf" });
    expect(input().imageUrl).toMatch(/\.pdf$/);
    // An unreadable file is only mentioned when it came with the question.
    runAgent.mockClear();
    await send("61400000056", { groupId, filename: "suara.ogg", extension: "ogg", body: "OggS" });
    await send("61400000056", { groupId, text: "asisten, siapa khotib Jumat ini?", noMedia: true });
    expect(input().imageError).toBeUndefined();
    runAgent.mockClear();
    await send("61400000056", { groupId, text: "asisten, rangkum ini", filename: "Data.docx", extension: "docx", body: "PK" });
    expect(input().imageError).toContain("belum bisa dibaca");
  });
});
