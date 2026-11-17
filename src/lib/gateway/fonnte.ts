import "server-only";
import { fonnteTarget } from "./fonnte-parse";
import type { Gateway, GatewayGroup, GatewaySendResult, GatewayStatus } from "./types";

const API = "https://api.fonnte.com";

/**
 * Fonnte (fonnte.com), an Indonesian WhatsApp gateway. Auth is the raw device
 * token in the `Authorization` header (no "Bearer"). Requests are form fields;
 * `target` and `countryCode` must be strings. countryCode "0" means targets
 * are already full international numbers (we send 61… and 62… alike).
 */
export function createFonnteGateway(token: string): Gateway {
  async function call(path: string, fields: Record<string, string> = {}): Promise<Record<string, unknown>> {
    const form = new FormData();
    for (const [k, v] of Object.entries(fields)) form.append(k, v);
    const res = await fetch(`${API}${path}`, { method: "POST", headers: { Authorization: token }, body: form });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok && data.status === undefined) data.status = false;
    if (!res.ok && !data.reason) data.reason = `HTTP ${res.status}`;
    return data;
  }

  // Fonnte has used both "status" and "Status" in failure responses.
  const okOf = (d: Record<string, unknown>) => d.status === true || d.Status === true;
  const errOf = (d: Record<string, unknown>) => String(d.reason ?? d.detail ?? "Fonnte error");

  async function send(fields: Record<string, string>): Promise<GatewaySendResult> {
    try {
      const d = await call("/send", { countryCode: "0", connectOnly: "true", preview: "false", ...fields });
      if (!okOf(d)) return { ok: false, error: errOf(d) };
      const ids = d.id as unknown;
      return { ok: true, id: Array.isArray(ids) ? String(ids[0] ?? "") : String(ids ?? d.requestid ?? "") };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  }

  return {
    name: "fonnte",
    live: true,
    sendText: (to, body) => send({ target: fonnteTarget(to), message: body }),
    // TODO(v2): `url` needs a public file URL and a super/advanced/ultra package.
    sendMedia: (to, url, caption) => send({ target: fonnteTarget(to), url, message: caption ?? "" }),
    async status(): Promise<GatewayStatus> {
      try {
        const d = await call("/device");
        if (!okOf(d)) return { connected: false, detail: `Fonnte: ${errOf(d)}` };
        const connected = d.device_status === "connect";
        return {
          connected,
          detail: `Fonnte: ${d.device ?? "?"} (${connected ? "terhubung" : "terputus"}), paket ${d.package ?? "?"}, kuota ${d.quota ?? "?"}, aktif s.d. ${d.expired ?? "?"}`,
        };
      } catch (err) {
        return { connected: false, detail: `Fonnte tidak bisa dihubungi: ${err instanceof Error ? err.message : String(err)}` };
      }
    },
    async listGroups(): Promise<GatewayGroup[]> {
      // Fonnte returns nothing until /fetch-group has run once; call that sparingly (ban risk).
      const d = await call("/get-whatsapp-group");
      if (!okOf(d)) return [];
      return ((d.data as { id?: string; name?: string }[] | undefined) ?? [])
        .filter((g) => g.id)
        .map((g) => ({ id: String(g.id), name: String(g.name ?? g.id) }));
    },
  };
}
