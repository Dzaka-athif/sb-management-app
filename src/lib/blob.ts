import "server-only";
import fs from "node:fs/promises";
import path from "node:path";
import { del, get, list, put } from "@vercel/blob";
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

// ---------- WhatsApp group photos (spec §17) ----------

/**
 * Photos from groups the assistant is in, copied before the gateway's link
 * expires. Private, under `asisten/<YYYY-MM-DD>/`; deleted after the retention
 * period by `deleteOldGroupPhotos` (deletes are free on Vercel Blob, listing is
 * one billed operation per 1,000 files).
 */
const GROUP_PREFIX = "asisten/";
const LOCAL_GROUP = "local:asisten/";

function localGroupDir() {
  return path.join(process.cwd(), ".data", "asisten-foto");
}

export async function storeGroupPhoto(bytes: Uint8Array, mime: string, grupId: string): Promise<string> {
  const date = new Date().toISOString().slice(0, 10);
  const name = `${grupId.replace(/\D/g, "").slice(-8)}-${Math.random().toString(36).slice(2, 10)}.${extFor(mime)}`;
  if (!env.blobToken) {
    const dir = localGroupDir();
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, `${date}-${name}`), bytes);
    return `${LOCAL_GROUP}${date}-${name}`;
  }
  const res = await put(`${GROUP_PREFIX}${date}/${name}`, Buffer.from(bytes), { access: "private", contentType: mime, addRandomSuffix: true });
  return res.url;
}

export function isStoredGroupPhoto(url: string): boolean {
  return url.startsWith(LOCAL_GROUP) || (/^https:\/\/[^/]+\.blob\.vercel-storage\.com\//.test(url) && url.includes(`/${GROUP_PREFIX}`));
}

export async function readGroupPhoto(url: string): Promise<{ bytes: Uint8Array; mime: string } | null> {
  if (url.startsWith(LOCAL_GROUP)) {
    const name = path.basename(url.slice(LOCAL_GROUP.length));
    try {
      const data = await fs.readFile(path.join(localGroupDir(), name));
      const ext = path.extname(name).slice(1);
      return { bytes: new Uint8Array(data), mime: ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : ext === "pdf" ? "application/pdf" : "image/jpeg" };
    } catch {
      return null;
    }
  }
  if (!env.blobToken) return null;
  try {
    const res = await get(url, { access: "private" });
    if (!res || res.statusCode !== 200) return null;
    return { bytes: new Uint8Array(await new Response(res.stream).arrayBuffer()), mime: res.blob.contentType || "application/octet-stream" };
  } catch {
    return null; // deleted after the retention period
  }
}

/** Delete group photos older than `days`. Returns how many were deleted. */
export async function deleteOldGroupPhotos(days: number): Promise<number> {
  const cutoff = Date.now() - days * 86_400_000;
  if (!env.blobToken) {
    const dir = localGroupDir();
    const names = await fs.readdir(dir).catch(() => [] as string[]);
    const old = names.filter((n) => Date.parse(n.slice(0, 10)) < cutoff);
    await Promise.all(old.map((n) => fs.rm(path.join(dir, n), { force: true })));
    return old.length;
  }
  let deleted = 0;
  let cursor: string | undefined;
  do {
    const page = await list({ prefix: GROUP_PREFIX, cursor, limit: 1000 });
    const old = page.blobs.filter((b) => new Date(b.uploadedAt).getTime() < cutoff).map((b) => b.url);
    if (old.length) await del(old);
    deleted += old.length;
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  return deleted;
}
