import "server-only";
import fs from "node:fs/promises";
import path from "node:path";
import type { Gateway, GatewaySendResult } from "./types";

/**
 * Demo gateway: nothing leaves the machine. Each message is printed to the
 * server log and kept in `.data/gateway-outbox.json` (last 200), which the
 * v2 console page shows, so the whole flow can be tried without a number.
 */

export interface OutboxEntry {
  at: string;
  to: string;
  text: string;
  mediaUrl?: string;
}

const MAX = 200;
const file = () => path.join(process.cwd(), ".data", "gateway-outbox.json");
/** Fallback when the file system is read-only (e.g. a Vercel deployment without a token). */
let memory: OutboxEntry[] = [];
let readOnly = false;

export async function readOutbox(): Promise<OutboxEntry[]> {
  if (readOnly) return memory;
  try {
    return JSON.parse(await fs.readFile(file(), "utf8")) as OutboxEntry[];
  } catch {
    return [];
  }
}

export async function clearOutbox(): Promise<void> {
  memory = [];
  await fs.rm(file(), { force: true }).catch(() => {});
}

async function push(e: OutboxEntry) {
  const list = [e, ...(await readOutbox())].slice(0, MAX);
  memory = list;
  try {
    await fs.mkdir(path.dirname(file()), { recursive: true });
    await fs.writeFile(file(), JSON.stringify(list, null, 2));
  } catch {
    readOnly = true; // read-only file system: keep it in memory only
  }
}

export function createDemoGateway(): Gateway {
  const send = async (to: string, text: string, mediaUrl?: string): Promise<GatewaySendResult> => {
    console.log(`[gateway:demo] → ${to}${mediaUrl ? ` (file ${mediaUrl})` : ""}\n${text}`);
    await push({ at: new Date().toISOString(), to, text, mediaUrl });
    return { ok: true, id: `demo-gw-${Date.now()}` };
  };
  return {
    name: "demo",
    live: false,
    sendText: (to, body) => send(to, body),
    sendMedia: (to, url, caption) => send(to, caption ?? "", url),
    // Files are kept next to the outbox, so the demo can show them.
    sendFile: async (to, f, caption) => {
      const name = `${Date.now()}-${(f.filename ?? "file").replace(/[^\w.-]/g, "_")}`;
      const dir = path.join(path.dirname(file()), "gateway-files");
      try {
        await fs.mkdir(dir, { recursive: true });
        await fs.writeFile(path.join(dir, name), f.bytes);
      } catch {
        // read-only file system: the outbox entry is enough
      }
      return send(to, caption ?? "", `local:${name}`);
    },
    status: async () => ({ connected: true, detail: "Mode demo: pesan tidak dikirim, hanya dicatat di outbox.", detailEn: "Demo mode: messages aren't sent, only kept in the outbox." }),
    listGroups: async () => [{ id: "120363000000000000@g.us", name: "Grup demo" }],
  };
}
