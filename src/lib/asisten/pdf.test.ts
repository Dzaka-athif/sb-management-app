import { PDFDocument, PDFName, PDFString } from "pdf-lib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgentInput } from "./agent";

/** PDFs for the assistant (spec §17.13): what is read of them, and what Claude gets. */
vi.mock("server-only", () => ({}));
const sent = vi.hoisted(() => ({ params: [] as Record<string, unknown>[] }));
vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    beta = {
      messages: {
        toolRunner: (params: Record<string, unknown>) => {
          sent.params.push(params);
          return (async function* () {
            yield { content: [{ type: "text", text: "Ringkasannya." }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } };
          })();
        },
      },
    };
  },
}));

async function pdf(pages: number, locked = false): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (let i = 1; i <= pages; i++) doc.addPage([200, 200 + i]);
  if (locked) doc.context.trailerInfo.Encrypt = doc.context.register(doc.context.obj({ Filter: PDFName.of("Standard"), O: PDFString.of("x") }));
  return doc.save({ useObjectStreams: false });
}
const heights = async (bytes: Uint8Array) => (await PDFDocument.load(bytes)).getPages().map((p) => p.getHeight() - 200);

describe("reading a PDF", () => {
  it("passes a short one on as it is", async () => {
    const { readPdf, pagesNote } = await import("./media");
    const bytes = await pdf(20);
    const r = await readPdf(bytes);
    if (typeof r === "string") throw new Error(r);
    expect(r).toMatchObject({ dari: 1, sampai: 20, total: 20 });
    expect(r.isi).toBe(bytes);
    expect(pagesNote(r, 3)).toBe("");
  });

  it("reads a long one 20 pages at a time", async () => {
    const { readPdf, pagesNote } = await import("./media");
    const bytes = await pdf(45);
    const [first, last] = [await readPdf(bytes), await readPdf(bytes, 41)];
    if (typeof first === "string" || typeof last === "string") throw new Error("not read");
    expect(await heights(first.isi)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    expect(pagesNote(first, 3)).toContain("Hanya halaman 1-20 dari 45");
    expect(pagesNote(first, 3)).toContain("lihat_gambar nomor 3, dari_halaman 21");
    expect(await heights(last.isi)).toEqual([41, 42, 43, 44, 45]);
    expect(pagesNote(last, 3)).not.toContain("Lanjutannya");
    expect(first.bytes).toBe(bytes);
    expect(await readPdf(bytes, 46)).toBe("PDF ini hanya 45 halaman.");
  });

  it("says why one can't be read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { MAX_PDF, readPdf } = await import("./media");
    expect(await readPdf(await pdf(2, true))).toContain("terkunci");
    expect(await readPdf(new Uint8Array(MAX_PDF + 1))).toContain("terlalu besar");
    expect(await readPdf(new TextEncoder().encode("%PDF-1.4\nrusak"))).toContain("tidak bisa dibuka");
  });
});

describe("a file from a gateway link", () => {
  afterEach(() => vi.unstubAllGlobals());
  const serve = (bytes: Uint8Array, type: string) => vi.stubGlobal("fetch", async () => new Response(Buffer.from(bytes), { headers: { "content-type": type } }));

  it("is recognised as a PDF by its content, whatever the gateway calls it", async () => {
    const { loadMediaId } = await import("./media");
    serve(await pdf(2), "application/octet-stream");
    expect(await loadMediaId("gw:https://kirimi.example/f")).toMatchObject({ mime: "application/pdf", total: 2 });
    serve(new TextEncoder().encode("PK.."), "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
    expect(await loadMediaId("gw:https://kirimi.example/f")).toContain("belum bisa dibaca");
    serve(new Uint8Array([1, 2]), "image/png");
    expect(await loadMediaId("gw:https://kirimi.example/f")).toMatchObject({ mime: "image/png" });
  });
});

describe("what Claude gets", () => {
  beforeEach(() => {
    sent.params = [];
    vi.stubEnv("ANTHROPIC_API_KEY", "uji");
  });
  afterEach(() => vi.unstubAllEnvs());
  const input = (over: Partial<AgentInput>): AgentInput => ({
    group: { id: "1@g.us", nama: "Grup Uji", aktif: true, siapa: "semua", riwayat: 40, instruksi: "", ditemukan_pada: "", diperbarui_pada: "", tab_chat: "", pribadi: false, baca_semua: false } as AgentInput["group"],
    history: [],
    notes: [],
    senderName: "Budi",
    senderId: "61400000001",
    request: "rangkum PDF ini",
    today: "2026-12-28",
    sheets: [],
    ...over,
  });
  type Block = { type: string; text?: string; cache_control?: unknown; source?: { media_type: string } };
  const content = () => (sent.params[0].messages as { content: Block[] }[])[0].content;

  it("a document in front of the request, cached for the next steps", async () => {
    const { runAgent } = await import("./agent");
    const { readPdf } = await import("./media");
    const file = await readPdf(await pdf(25));
    if (typeof file === "string") throw new Error(file);
    expect((await runAgent(input({ image: file, imageUrl: "https://x/surat.pdf" }))).text).toBe("Ringkasannya.");
    expect(content()[0]).toMatchObject({ type: "document", source: { media_type: "application/pdf" }, cache_control: { type: "ephemeral" } });
    expect(content()[1].text).toContain("(PDF di atas dikirim bersama permintaan ini. Hanya halaman 1-20 dari 25");
    expect(content()[1].text).toContain("lihat_gambar nomor 1, dari_halaman 21");
  });

  it("the reason when it can't be read, so nothing is guessed", async () => {
    const { runAgent } = await import("./agent");
    await runAgent(input({ imageError: "PDF-nya terkunci." }));
    expect(content()).toHaveLength(1);
    expect(content()[0].text).toContain("tidak terbaca: PDF-nya terkunci.");
  });
});

describe("PDFs in the remembered chat", () => {
  it("are numbered with the pictures, and an earlier one isn't attached by itself", async () => {
    const { recentImageFor, transcript } = await import("./address");
    const at = "2026-12-28T01:00:00Z";
    const history = [
      { at, from: "1", name: "Budi", text: "[lampiran]", media: "https://x/a.jpg" },
      { at, from: "1", name: "Budi", text: "Surat.pdf", media: "https://b.blob.vercel-storage.com/asisten/2026-12-28/x-AbC.pdf" },
    ];
    expect(transcript(history)).toContain("Budi: [gambar 1]");
    expect(transcript(history)).toContain("Budi: [PDF 2] Surat.pdf");
    expect(recentImageFor({ from: "1", at }, history)).toBe("https://x/a.jpg");
    expect(recentImageFor({ from: "1", at, media: "https://x/b.pdf" }, history)).toBe("https://x/b.pdf");
  });
});
