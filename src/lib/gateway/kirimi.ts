import "server-only";
import crypto from "node:crypto";
import { kirimiReceiver } from "./kirimi-parse";
import type { Gateway, GatewayGroup, GatewaySendResult, GatewayStatus } from "./types";

const API = "https://api.kirimi.id";

export interface KirimiConfig {
  userCode: string;
  secret: string;
  deviceId: string;
}

type Envelope = { success?: boolean; message?: string; data?: Record<string, unknown> | null; /** Set by `call`: the reply was Kirimi's JSON envelope. */ enveloped?: boolean };

/**
 * Kirimi (kirimi.id), an Indonesian WhatsApp gateway on a QR-linked number.
 * Every call is a JSON POST with `user_code` and `secret` in the body; replies
 * come in `{ success, data, message }` (check `success`, not the HTTP status).
 * Numbers are international digits without "+", e.g. 6281234567890.
 */
export function createKirimiGateway(cfg: KirimiConfig): Gateway {
  async function call(path: string, body: Record<string, unknown> = {}, timeoutMs = 25_000): Promise<Envelope> {
    const res = await fetch(`${API}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ user_code: cfg.userCode, secret: cfg.secret, ...body }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const data = (await res.json().catch(() => ({}))) as Envelope;
    data.enveloped = typeof data.success === "boolean";
    if (!res.ok && data.success === undefined) data.success = false;
    if (!res.ok && !data.message) data.message = `HTTP ${res.status}`;
    return data;
  }

  async function send(to: string, message: string, mediaUrl?: string): Promise<GatewaySendResult> {
    try {
      // clientMsgId makes the send safe to retry (Kirimi remembers it for 24 hours), and Kirimi echoes it
      // in message.sent / message.ack / message.failed, so it's the id we log the message under.
      const clientMsgId = `sb-${crypto.randomUUID()}`;
      const d = await call(
        "/v1/send-message",
        {
          device_id: cfg.deviceId,
          receiver: kirimiReceiver(to),
          message,
          ...(mediaUrl ? { media_url: mediaUrl } : {}),
          clientMsgId,
        },
        // Sends can take a while (typing effect, slow LIDs); stay inside the function limit.
        45_000,
      );
      if (d.success !== true) return { ok: false, error: d.message || "Kirimi error" };
      return { ok: true, id: clientMsgId };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  }

  async function sendFile(to: string, file: { bytes: Uint8Array; mime: string; filename?: string }, caption?: string): Promise<GatewaySendResult> {
    try {
      const ext = file.mime.split("/")[1]?.replace("jpeg", "jpg") ?? "bin";
      const name = file.filename ?? `bukti.${ext}`;
      const form = new FormData();
      form.append("user_code", cfg.userCode);
      form.append("secret", cfg.secret);
      form.append("device_id", cfg.deviceId);
      form.append("receiver", kirimiReceiver(to));
      form.append("file", new Blob([new Uint8Array(file.bytes)], { type: file.mime }), name);
      form.append("fileName", name);
      if (caption) form.append("caption", caption);
      const clientMsgId = `sb-${crypto.randomUUID()}`;
      form.append("clientMsgId", clientMsgId);
      const res = await fetch(`${API}/v1/send-message-file`, { method: "POST", body: form, signal: AbortSignal.timeout(45_000) });
      const d = (await res.json().catch(() => ({}))) as Envelope;
      if (d.success !== true) return { ok: false, error: d.message || `HTTP ${res.status}` };
      return { ok: true, id: clientMsgId };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  }

  return {
    name: "kirimi",
    live: true,
    sendText: (to, body) => send(to, body),
    sendMedia: (to, url, caption) => send(to, caption ?? "", url),
    sendFile,
    async broadcast(numbers, message, label): Promise<GatewaySendResult> {
      try {
        // Random 30–60 s gaps: a burst from a freshly linked number is the usual trigger for WhatsApp limits.
        const d = await call("/v1/broadcast-message", {
          device_id: cfg.deviceId,
          label: label.slice(0, 100),
          numbers: numbers.map(kirimiReceiver),
          message,
          delayMin: 30,
          delayMax: 60,
        });
        if (d.success !== true) return { ok: false, error: d.message || "Kirimi error" };
        return { ok: true, id: String(d.data?.broadcast_id ?? d.data?.id ?? "") || undefined };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    },
    async status(): Promise<GatewayStatus> {
      try {
        const d = await call("/v1/device-status", { device_id: cfg.deviceId }, 10_000);
        // No JSON envelope (e.g. a bare "404 page not found" on every route) means Kirimi itself is down.
        if (d.success !== true) return { connected: false, reachable: !!d.enveloped, detail: `Kirimi: ${d.message ?? "error"}` };
        const data = d.data ?? {};
        const state = String(data.status ?? data.state ?? data.connection ?? "").toLowerCase();
        const connected = data.connected === true || data.is_connected === true || /^(connected|open|online|terhubung)/.test(state);
        const phone = String(data.phone ?? data.phone_number ?? data.number ?? "");
        return {
          connected,
          reachable: true,
          number: phone.replace(/\D/g, "") || undefined,
          detail: `Kirimi: ${cfg.deviceId}${phone ? ` (${phone})` : ""}, ${connected ? "terhubung" : `status ${state || "?"}`}`,
          detailEn: `Kirimi: ${cfg.deviceId}${phone ? ` (${phone})` : ""}, ${connected ? "connected" : `status ${state || "?"}`}`,
        };
      } catch (err) {
        return { connected: false, reachable: false, detail: `Kirimi tidak bisa dihubungi: ${err instanceof Error ? err.message : String(err)}`, detailEn: `Kirimi can't be reached: ${err instanceof Error ? err.message : String(err)}` };
      }
    },
    async listGroups(): Promise<GatewayGroup[]> {
      // Kirimi's API has no group list; the ids are on the device's "Grup" tab in the dashboard.
      return [];
    },
  };
}
