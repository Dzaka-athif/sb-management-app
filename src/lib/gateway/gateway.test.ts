import { describe, expect, it } from "vitest";
import { fonnteTarget, parseFonnteWebhook } from "./fonnte-parse";
import { choicesFooter, renderPayload, toIncomingMessage } from "./render";

describe("parseFonnteWebhook", () => {
  it("reads a private text message", () => {
    const e = parseFonnteWebhook({ device: "61400000001", sender: "6281234567890", message: "status", name: "Budi", timestamp: 1700000000 });
    expect(e.kind).toBe("message");
    if (e.kind !== "message") return;
    expect(e.message).toMatchObject({ from: "6281234567890", text: "status", name: "Budi", groupId: undefined });
    expect(e.message.id).toMatch(/^fonnte:/);
  });

  it("uses inboxid as the id when present, and is stable", () => {
    const a = parseFonnteWebhook({ sender: "61400000003", message: "hi", inboxid: 42 });
    expect(a.kind === "message" && a.message.id).toBe("fonnte:42");
    const b = parseFonnteWebhook({ sender: "61400000003", message: "hi", timestamp: "1" });
    const c = parseFonnteWebhook({ sender: "61400000003", message: "hi", timestamp: "1" });
    expect(b.kind === "message" && c.kind === "message" && b.message.id === c.message.id).toBe(true);
  });

  it("normalises local Indonesian and Australian numbers", () => {
    const id = parseFonnteWebhook({ sender: "081234567890", message: "x" });
    const au = parseFonnteWebhook({ sender: "0412345678", message: "x" });
    expect(id.kind === "message" && id.message.from).toBe("6281234567890");
    expect(au.kind === "message" && au.message.from).toBe("61412345678");
  });

  it("marks group messages and takes the member as sender", () => {
    const e = parseFonnteWebhook({ sender: "120363000000000000@g.us", member: "6281111111111", message: "sudah" });
    expect(e.kind === "message" && e.message).toMatchObject({ from: "6281111111111", groupId: "120363000000000000@g.us" });
  });

  it("reads attachments", () => {
    const e = parseFonnteWebhook({ sender: "61400000003", message: "", url: "https://cdn.example/x.JPG", extension: ".JPG", filename: "x.JPG" });
    expect(e.kind === "message" && e.message).toMatchObject({ mediaUrl: "https://cdn.example/x.JPG", extension: "jpg" });
  });

  it("recognises device status and ignores junk / own messages", () => {
    expect(parseFonnteWebhook({ device: "61400000001", status: "disconnect", reason: "logout" })).toEqual({
      kind: "device",
      device: "61400000001",
      status: "disconnect",
      reason: "logout",
    });
    expect(parseFonnteWebhook({}).kind).toBe("ignored");
    expect(parseFonnteWebhook(null).kind).toBe("ignored");
    expect(parseFonnteWebhook({ sender: "61400000003" }).kind).toBe("ignored");
    expect(parseFonnteWebhook({ device: "61400000001", sender: "61400000001", message: "echo" }).kind).toBe("ignored");
  });
});

describe("fonnteTarget", () => {
  it("keeps group ids and normalises numbers", () => {
    expect(fonnteTarget("1203@g.us")).toBe("1203@g.us");
    expect(fonnteTarget("+62 812-3456-7890")).toBe("6281234567890");
  });
});

describe("renderPayload", () => {
  it("turns reply buttons into numbered options", () => {
    const r = renderPayload({
      to: "61400000003",
      type: "interactive",
      interactive: {
        type: "button",
        body: { text: "Bukti dari Budi" },
        action: { buttons: [{ type: "reply", reply: { id: "approve:B-1", title: "Setujui" } }, { type: "reply", reply: { id: "reject:B-1", title: "Tolak" } }] },
      },
    });
    expect(r?.choices).toEqual([
      { id: "approve:B-1", title: "Setujui" },
      { id: "reject:B-1", title: "Tolak" },
    ]);
    expect(r?.text).toContain("Bukti dari Budi");
    expect(r?.text).toContain("1. Setujui\n2. Tolak");
  });

  it("turns lists into numbered options with descriptions", () => {
    const r = renderPayload({
      type: "interactive",
      interactive: { type: "list", body: { text: "Pilih" }, action: { sections: [{ rows: [{ id: "a", title: "Ahmad", description: "Berhalangan" }] }] } },
    });
    expect(r?.choices).toEqual([{ id: "a", title: "Ahmad (Berhalangan)" }]);
  });

  it("writes link buttons out as text and skips read receipts", () => {
    const r = renderPayload({ type: "interactive", interactive: { type: "cta_url", body: { text: "Status" }, action: { parameters: { display_text: "Lihat", url: "https://x/y" } } } });
    expect(r?.text).toBe("Status\n\nLihat: https://x/y");
    expect(renderPayload({ status: "read", message_id: "m" })).toBeNull();
  });

  it("labels the footer by language", () => {
    expect(choicesFooter([{ id: "x", title: "Yes" }], "en")).toBe("Reply with a number:\n1. Yes");
    expect(choicesFooter([], "id")).toBe("");
  });
});

describe("toIncomingMessage", () => {
  const pending = [
    { id: "approve:B-1", title: "Setujui" },
    { id: "reject:B-1", title: "Tolak" },
  ];

  it("maps a number to the remembered button", () => {
    const { msg, usedChoice } = toIncomingMessage({ id: "1", from: "61400000001", text: " 2 " }, pending);
    expect(usedChoice).toBe(true);
    expect(msg.interactive?.button_reply).toEqual({ id: "reject:B-1", title: "Tolak" });
  });

  it("leaves numbers alone when nothing matches", () => {
    expect(toIncomingMessage({ id: "1", from: "6", text: "120" }, pending).msg.text?.body).toBe("120");
    expect(toIncomingMessage({ id: "1", from: "6", text: "3" }, pending).usedChoice).toBe(false);
    expect(toIncomingMessage({ id: "1", from: "6", text: "1" }, null).msg.type).toBe("text");
  });

  it("turns attachments into image / document messages with a gw: media id", () => {
    const img = toIncomingMessage({ id: "1", from: "6", mediaUrl: "https://x/b.png", extension: "png", text: "bayar" }, null).msg;
    expect(img).toMatchObject({ type: "image", image: { id: "gw:https://x/b.png", mime_type: "image/png", caption: "bayar" } });
    const pdf = toIncomingMessage({ id: "1", from: "6", mediaUrl: "https://x/b.pdf", filename: "b.pdf" }, null).msg;
    expect(pdf).toMatchObject({ type: "document", document: { id: "gw:https://x/b.pdf", mime_type: "application/pdf" } });
  });
});
