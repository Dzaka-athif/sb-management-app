import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import { kirimiReceiver, kirimiSender, parseKirimiWebhook, verifyKirimiSignature } from "./kirimi-parse";
import { toIncomingMessage } from "./render";

// The sample from dash.kirimi.id → device → Webhook → Contoh Payload (Pesan Masuk).
const sample = {
  event: "message",
  deviceId: "D-ABC123",
  msgId: "3EB0A1B2C3D4E5F60718",
  from: "6281234567890",
  name: "Budi",
  message: "Halo, saya mau tanya produk X",
  isFromGroup: false,
  isFromMe: false,
  messageType: "text",
  mediaUrl: "",
  addressingMode: "pn",
};

describe("parseKirimiWebhook", () => {
  it("reads Kirimi's sample text message", () => {
    const e = parseKirimiWebhook(sample);
    expect(e.kind).toBe("message");
    if (e.kind !== "message") return;
    expect(e.message).toMatchObject({ id: "kirimi:3EB0A1B2C3D4E5F60718", from: "6281234567890", name: "Budi", text: sample.message, groupId: undefined });
    expect(e.message.mediaUrl).toBeUndefined();
  });

  it("turns an incoming photo into an image the receipt reader can fetch", () => {
    const e = parseKirimiWebhook({ ...sample, message: "", messageType: "image", mediaUrl: "https://cdn.kirimi.id/m/abc.jpeg?x=1" });
    expect(e.kind).toBe("message");
    if (e.kind !== "message") return;
    expect(e.message.extension).toBe("jpeg");
    const { msg } = toIncomingMessage(e.message, null);
    expect(msg.type).toBe("image");
    expect(msg.image?.id).toBe("gw:https://cdn.kirimi.id/m/abc.jpeg?x=1");
    expect(msg.image?.mime_type).toBe("image/jpeg");
  });

  it("guesses jpg for an image URL without an extension", () => {
    const e = parseKirimiWebhook({ ...sample, message: "bukti", messageType: "image", mediaUrl: "https://cdn.kirimi.id/media/123" });
    expect(e.kind === "message" && e.message.extension).toBe("jpg");
    expect(e.kind === "message" && e.message.text).toBe("bukti");
  });

  it("uses the mapped number for LID senders, and keeps an unmapped LID for replies", () => {
    expect(kirimiSender({ from: "6281234567890", senderAlt: "6281234567890", originLid: "156204236030064", addressingMode: "lid" })).toBe("6281234567890");
    expect(kirimiSender({ from: "156204236030064@lid", addressingMode: "lid" })).toBe("156204236030064@lid");
    expect(kirimiReceiver("156204236030064@lid")).toBe("156204236030064@lid");
    expect(kirimiReceiver("+61 412 345 678")).toBe("61412345678");
    expect(kirimiReceiver("120363000000000000@g.us")).toBe("120363000000000000@g.us");
  });

  it("ignores our own messages, other events and empty messages", () => {
    expect(parseKirimiWebhook({ ...sample, isFromMe: true }).kind).toBe("ignored");
    expect(parseKirimiWebhook({ ...sample, event: "message.reaction" }).kind).toBe("ignored");
    expect(parseKirimiWebhook({ ...sample, message: "", mediaUrl: "" }).kind).toBe("ignored");
    expect(parseKirimiWebhook(null).kind).toBe("ignored");
  });

  it("reports connection events", () => {
    const e = parseKirimiWebhook({ event: "connection.disconnected", deviceId: "D-ABC123", status: "disconnected", message: "Device terputus: connection closed" });
    expect(e).toMatchObject({ kind: "device", event: "connection.disconnected", status: "disconnected" });
  });

  it("falls back to the X-Kirimi-Event header", () => {
    expect(parseKirimiWebhook({ ...sample, event: undefined }, "message").kind).toBe("message");
  });

  it("marks group messages", () => {
    const e = parseKirimiWebhook({ ...sample, isFromGroup: true, from: "120363000000000000@g.us", participant: "6281111111111" });
    expect(e.kind === "message" && e.message.groupId).toBe("120363000000000000@g.us");
    expect(e.kind === "message" && e.message.from).toBe("6281111111111");
  });
});

describe("verifyKirimiSignature", () => {
  const key = "test-key";
  const body = JSON.stringify(sample);
  const ts = "1745208000";
  const sig = crypto.createHmac("sha256", key).update(`${ts}.${body}`).digest("hex");

  it("accepts a correct signature, bare or sha256= prefixed", () => {
    expect(verifyKirimiSignature(body, ts, sig, key)).toBe(true);
    expect(verifyKirimiSignature(body, ts, `sha256=${sig}`, key)).toBe(true);
  });

  it("rejects a wrong body, timestamp, key or missing header", () => {
    expect(verifyKirimiSignature(`${body} `, ts, sig, key)).toBe(false);
    expect(verifyKirimiSignature(body, "1745208001", sig, key)).toBe(false);
    expect(verifyKirimiSignature(body, ts, sig, "other")).toBe(false);
    expect(verifyKirimiSignature(body, null, sig, key)).toBe(false);
  });
});

describe("kirimiSignatureMatch variants", () => {
  const key = "k";
  const body = '{"event":"test"}';
  const mac = (input: string) => crypto.createHmac("sha256", key).update(input);
  it("accepts base64 and body-only signatures", () => {
    expect(verifyKirimiSignature(body, "1", mac(`1.${body}`).digest("base64"), key)).toBe(true);
    expect(verifyKirimiSignature(body, null, mac(body).digest("hex"), key)).toBe(true);
    expect(verifyKirimiSignature(body, "1", `v1=${mac(`1.${body}`).digest("hex").toUpperCase()}`, key)).toBe(true);
  });
});

describe("Kirimi delivery statuses", () => {
  it("reads message.sent, message.ack and message.failed", () => {
    const sent = parseKirimiWebhook({ event: "message.sent", msgId: "3EB0", to: "6281234567890", clientMsgId: "sb-1", timestamp: 1745208000 });
    expect(sent).toMatchObject({ kind: "status", status: "sent", clientMsgId: "sb-1", msgId: "3EB0", to: "6281234567890", at: "2025-04-21T04:00:00.000Z" });
    const read = parseKirimiWebhook({ event: "message.ack", msgId: "3EB0", to: "6289876543210@s.whatsapp.net", status: "read", clientMsgId: "sb-1" });
    expect(read).toMatchObject({ kind: "status", status: "read", to: "6289876543210" });
    const delivered = parseKirimiWebhook({ event: "message.ack", to: "61412345678@s.whatsapp.net", status: "delivered" });
    expect(delivered).toMatchObject({ kind: "status", status: "delivered", clientMsgId: undefined });
    const failed = parseKirimiWebhook({ event: "message.failed", to: "6281234567890", error: "session is not connected" });
    expect(failed).toMatchObject({ kind: "status", status: "failed", error: "session is not connected" });
  });

  it("ignores ack values it doesn't know", () => {
    expect(parseKirimiWebhook({ event: "message.ack", to: "6281", status: "pending" }).kind).toBe("ignored");
  });
});
