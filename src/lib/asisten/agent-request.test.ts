import { PDFDocument } from "pdf-lib";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AgentInput } from "./agent";

/** What really goes to the AI, through the real SDK, when it opens files from earlier in the chat (spec §17.13). */
vi.mock("server-only", () => ({}));

type Block = { type: string; content?: Block[]; cache_control?: unknown };
interface Body {
  /** Only in the first step: the SDK sends just what is new after that. */
  system?: Block[];
  tools?: Block[];
  messages: { role: string; content: Block[] }[];
}

describe("opening earlier PDFs", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("sends cache marks only where the API takes them", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "uji");
    const doc = await PDFDocument.create();
    doc.addPage([200, 200]);
    const file = Buffer.from(await doc.save());
    const bodies: Body[] = [];
    const reply = (content: object[], stop_reason: string) =>
      Response.json({ id: "msg_1", type: "message", role: "assistant", model: "uji", content, stop_reason, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } });
    vi.stubGlobal("fetch", async (url: string | URL | Request, init?: RequestInit) => {
      if (!String(url instanceof Request ? url.url : url).includes("anthropic")) return new Response(file, { headers: { "content-type": "application/pdf" } });
      bodies.push(JSON.parse(String(init?.body)));
      return bodies.length === 1
        ? reply([1, 2].map((nomor) => ({ type: "tool_use", id: `toolu_${nomor}`, name: "lihat_gambar", input: { nomor } })), "tool_use")
        : reply([{ type: "text", text: "Sudah dibaca." }], "end_turn");
    });

    const { runAgent } = await import("./agent");
    const { readPdf } = await import("./media");
    const attached = await readPdf(new Uint8Array(file));
    if (typeof attached === "string") throw new Error(attached);
    const at = "2026-12-28T01:00:00Z";
    const result = await runAgent({
      group: { id: "1@g.us", nama: "Grup Uji" } as AgentInput["group"],
      history: [1, 2].map((n) => ({ at, from: "1", name: "Budi", text: "[lampiran]", media: `https://kirimi.example/${n}.pdf` })),
      notes: [],
      senderName: "Budi",
      senderId: "61400000001",
      request: "simpan semuanya",
      today: "2026-12-28",
      sheets: [],
      image: attached,
    });
    expect(result.text).toBe("Sudah dibaca.");

    expect(bodies).toHaveLength(2);
    const results = bodies[1].messages.flatMap((m) => m.content).filter((b) => b.type === "tool_result");
    expect(results.map((r) => r.content?.map((b) => b.type))).toEqual([["document", "text"], ["document", "text"]]);
    // "cache_control may not be specified within `tool_result.content`": the API refuses the whole request.
    expect(results.flatMap((r) => r.content ?? []).filter((b) => b.cache_control)).toEqual([]);
    const marked = bodies.flatMap((b) => [...(b.system ?? []), ...(b.tools ?? []), ...b.messages.flatMap((m) => m.content)]).filter((x) => x.cache_control);
    expect(marked.map((x) => x.type)).toEqual(["text", "document"]);
  });
});
