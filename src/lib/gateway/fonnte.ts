import "server-only";
import { normalizePhone } from "../phone";
import { fonnteTarget } from "./fonnte-parse";
import type { Gateway, GatewayGroup, GatewaySendResult, GatewayStatus } from "./types";

const API = "https://api.fonnte.com";

type Reply = Record<string, unknown> & { httpStatus?: number };

/**
 * Fonnte (fonnte.com), an Indonesian WhatsApp gateway, the backup to Kirimi
 * (switched on the WhatsApp page). Auth is the raw device token in the
 * `Authorization` header (no "Bearer"). Requests are form fields; `target`,
 * `countryCode` and `delay` must be strings. countryCode "0" means targets are
 * already full international numbers (we send 61… and 62… alike). Groups are
 * targets too ("…@g.us"). Files (`file`, `url`) need a Super/Advanced/Ultra package.
 */
export function createFonnteGateway(token: string): Gateway {
  async function call(path: string, form: FormData = new FormData(), timeoutMs = 25_000): Promise<Reply> {
    const res = await fetch(`${API}${path}`, { method: "POST", headers: { Authorization: token }, body: form, signal: AbortSignal.timeout(timeoutMs) });
    const data = (await res.json().catch(() => ({}))) as Reply;
    data.httpStatus = res.status;
    if (!res.ok && data.status === undefined) data.status = false;
    if (!res.ok && !data.reason) data.reason = `HTTP ${res.status}`;
    return data;
  }

  const formOf = (fields: Record<string, string>) => {
    const form = new FormData();
    for (const [k, v] of Object.entries(fields)) form.append(k, v);
    return form;
  };

  // Fonnte has used both "status" and "Status" in failure responses.
  const okOf = (d: Reply) => d.status === true || d.Status === true;
  const errOf = (d: Reply) => String(d.reason ?? d.detail ?? "Fonnte error");

  async function send(fields: Record<string, string>, file?: { bytes: Uint8Array; mime: string; filename: string }): Promise<GatewaySendResult> {
    try {
      // connectOnly: refuse (status false) while the number is logged out, instead of queueing silently.
      const form = formOf({ countryCode: "0", connectOnly: "true", preview: "false", ...fields });
      if (file) {
        form.append("file", new Blob([new Uint8Array(file.bytes)], { type: file.mime }), file.filename);
        form.append("filename", file.filename);
      }
      const d = await call("/send", form, 45_000);
      if (!okOf(d)) return { ok: false, error: `Fonnte: ${errOf(d)}` };
      const ids = d.id as unknown;
      return { ok: true, id: Array.isArray(ids) ? String(ids[0] ?? "") : String(ids ?? d.requestid ?? "") };
    } catch (err) {
      return { ok: false, error: `Fonnte: ${err instanceof Error ? err.message : String(err)}` };
    }
  }

  return {
    name: "fonnte",
    live: true,
    sendText: (to, body) => send({ target: fonnteTarget(to), message: body }),
    // `url` needs a public file URL and a Super/Advanced/Ultra package.
    sendMedia: (to, url, caption) => send({ target: fonnteTarget(to), url, message: caption ?? "" }),
    sendFile(to, file, caption) {
      const ext = file.mime.split("/")[1]?.replace("jpeg", "jpg") ?? "bin";
      return send({ target: fonnteTarget(to), message: caption ?? "" }, { ...file, filename: file.filename ?? `bukti.${ext}` });
    },
    // One request, Fonnte paces it: a random 30–60 s between numbers, like Kirimi's broadcast.
    broadcast: (numbers, message) => send({ target: numbers.map(fonnteTarget).join(","), message, delay: "30-60" }),
    async status(): Promise<GatewayStatus> {
      try {
        const d = await call("/device", undefined, 10_000);
        if (!okOf(d)) {
          // A rejected token is a setup problem; a 5xx or an HTML page is Fonnte itself being down.
          const reachable = !!d.httpStatus && d.httpStatus < 500 && (d.reason !== undefined || d.detail !== undefined);
          return { connected: false, reachable, detail: `Fonnte: ${errOf(d)}` };
        }
        const connected = d.device_status === "connect";
        const number = normalizePhone(String(d.device ?? "")) || undefined;
        return {
          connected,
          reachable: true,
          number,
          detail: `Fonnte: ${d.device ?? "?"} (${connected ? "terhubung" : "terputus"}), paket ${d.package ?? "?"}, kuota ${d.quota ?? "?"}, aktif s.d. ${d.expired ?? "?"}`,
          detailEn: `Fonnte: ${d.device ?? "?"} (${connected ? "connected" : "disconnected"}), package ${d.package ?? "?"}, quota ${d.quota ?? "?"}, active until ${d.expired ?? "?"}`,
        };
      } catch (err) {
        return { connected: false, reachable: false, detail: `Fonnte tidak bisa dihubungi: ${err instanceof Error ? err.message : String(err)}`, detailEn: `Fonnte can't be reached: ${err instanceof Error ? err.message : String(err)}` };
      }
    },
    async listGroups(): Promise<GatewayGroup[]> {
      // Fonnte returns nothing until its group list was updated once (dashboard, or refreshGroups below).
      const d = await call("/get-whatsapp-group");
      // An outage isn't an empty list.
      if (!d.httpStatus || d.httpStatus >= 500) throw new Error(`Fonnte: ${errOf(d)}`);
      if (!okOf(d)) return [];
      return ((d.data as { id?: string; name?: string }[] | undefined) ?? [])
        .filter((g) => g.id)
        .map((g) => ({ id: String(g.id), name: String(g.name ?? g.id) }));
    },
    async refreshGroups() {
      // Updates the list for every group the number is in. Fonnte: only after joining a group, overuse can get the number banned.
      const d = await call("/fetch-group", undefined, 45_000);
      return okOf(d) ? { ok: true } : { ok: false, error: `Fonnte: ${errOf(d)}` };
    },
  };
}
