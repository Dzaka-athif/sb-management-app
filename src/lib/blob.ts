import "server-only";
import fs from "node:fs/promises";
import path from "node:path";
import { get, put } from "@vercel/blob";
import { env } from "./env";

/**
 * Proof-of-payment screenshots (spec §5.4). WhatsApp media URLs expire, so
 * images are copied here. Stored PRIVATE: only admin pages can read them
 * (through an authenticated route that calls `readProof`).
 */

const LOCAL_PREFIX = "local:";

function extFor(mime: string): string {
  if (mime.includes("png")) return "png";
  if (mime.includes("webp")) return "webp";
  if (mime.includes("pdf")) return "pdf";
  return "jpg";
}

function localDir() {
  return path.join(process.cwd(), ".data", "bukti");
}

export async function storeProof(bytes: Uint8Array, mime: string, renterId: string): Promise<string> {
  const date = new Date().toISOString().slice(0, 10);
  const name = `${renterId}-${date}-${Math.random().toString(36).slice(2, 8)}.${extFor(mime)}`;
  if (!env.blobToken) {
    const dir = localDir();
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, name), bytes);
    return `${LOCAL_PREFIX}${name}`;
  }
  const res = await put(`bukti/${name}`, Buffer.from(bytes), {
    access: "private",
    contentType: mime,
    addRandomSuffix: true,
  });
  return res.url;
}

export async function readProof(
  buktiUrl: string,
): Promise<{ body: ReadableStream | Uint8Array; contentType: string } | null> {
  if (!buktiUrl) return null;
  if (buktiUrl.startsWith(LOCAL_PREFIX)) {
    const name = path.basename(buktiUrl.slice(LOCAL_PREFIX.length)); // no path traversal
    try {
      const data = await fs.readFile(path.join(localDir(), name));
      const ext = path.extname(name).slice(1);
      const contentType = ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : ext === "pdf" ? "application/pdf" : "image/jpeg";
      return { body: new Uint8Array(data), contentType };
    } catch {
      return null;
    }
  }
  if (!env.blobToken) return null;
  const res = await get(buktiUrl, { access: "private" });
  if (!res || res.statusCode !== 200) return null;
  return { body: res.stream, contentType: res.blob.contentType || "application/octet-stream" };
}
