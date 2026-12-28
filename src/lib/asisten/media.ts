import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import { isStoredGroupPhoto, readGroupPhoto } from "../blob";
import { downloadMedia } from "../whatsapp/client";

/** Pictures and PDFs for Claude (spec §17, §17.13). */

/** Image types Claude reads. */
export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp"] as const;
export type ImageType = (typeof IMAGE_TYPES)[number];
export const PDF_TYPE = "application/pdf";

/** Pages read at once: each costs some 3,000 to 4,500 tokens. */
export const PDF_HALAMAN = 20;
const MAX_IMAGE = 5 * 1024 * 1024;
export const MAX_PDF = 15 * 1024 * 1024;

export interface LoadedImage {
  bytes: Uint8Array;
  mime: ImageType;
}

export interface LoadedPdf {
  /** The whole file. */
  bytes: Uint8Array;
  mime: typeof PDF_TYPE;
  /** The pages Claude gets: `bytes` itself, or a part of a long file. */
  isi: Uint8Array;
  dari: number;
  sampai: number;
  total: number;
}

export type LoadedMedia = LoadedImage | LoadedPdf;

/** Gateways don't always name the type, so a PDF is recognised by how it starts. */
export const isPdf = (bytes: Uint8Array) => Buffer.from(bytes.subarray(0, 1024)).includes("%PDF-");

/** Pages `dari`.. of a PDF, at most PDF_HALAMAN, or why it can't be read. */
export async function readPdf(bytes: Uint8Array, dari = 1): Promise<LoadedPdf | string> {
  if (bytes.length > MAX_PDF) return `PDF-nya terlalu besar (${Math.ceil(bytes.length / 1024 / 1024)} MB, paling banyak ${MAX_PDF / 1024 / 1024} MB).`;
  const { PDFDocument } = await import("pdf-lib");
  try {
    const doc = await PDFDocument.load(bytes, { updateMetadata: false });
    const total = doc.getPageCount();
    if (!total) return "PDF-nya kosong.";
    if (dari > total) return `PDF ini hanya ${total} halaman.`;
    const sampai = Math.min(total, dari + PDF_HALAMAN - 1);
    if (dari === 1 && sampai === total) return { bytes, mime: PDF_TYPE, isi: bytes, dari, sampai, total };
    const part = await PDFDocument.create();
    const pages = await part.copyPages(doc, Array.from({ length: sampai - dari + 1 }, (_, i) => dari - 1 + i));
    for (const p of pages) part.addPage(p);
    return { bytes, mime: PDF_TYPE, isi: await part.save(), dari, sampai, total };
  } catch (err) {
    // Its EncryptedPDFError isn't recognisable with instanceof (compiled to ES5), only by its message.
    if (err instanceof Error && /encrypted/i.test(err.message)) return "PDF-nya terkunci dengan kata sandi atau pembatasan. Kirim versi yang tidak terkunci, atau screenshot halamannya.";
    console.error("[asisten] PDF not readable", err);
    return "PDF-nya tidak bisa dibuka (mungkin rusak). Coba kirim ulang, atau screenshot halamannya.";
  }
}

async function prepare(file: { bytes: Uint8Array; mime: string } | null, dari?: number): Promise<LoadedMedia | string> {
  if (!file) return "Berkasnya tidak bisa diambil lagi (tautannya mungkin sudah kedaluwarsa). Minta dikirim ulang.";
  if (isPdf(file.bytes)) return readPdf(file.bytes, dari);
  const mime = IMAGE_TYPES.find((t) => t === file.mime);
  if (!mime) return "Berkas jenis ini belum bisa dibaca. Yang bisa: foto (JPG, PNG) dan PDF.";
  if (file.bytes.length > MAX_IMAGE) return `Gambarnya terlalu besar (paling banyak ${MAX_IMAGE / 1024 / 1024} MB).`;
  return { bytes: file.bytes, mime };
}

/** A picture or PDF from a remembered message: our stored copy, or the gateway URL. A string says why it can't be read. */
export async function loadMedia(url: string, dari?: number): Promise<LoadedMedia | string> {
  return prepare(isStoredGroupPhoto(url) ? await readGroupPhoto(url) : await downloadMedia(url.startsWith("gw:") ? url : `gw:${url}`), dari);
}

/** The same, sent to the bot in a private chat: a Meta media id or a gateway "gw:<url>". */
export async function loadMediaId(mediaId: string): Promise<LoadedMedia | string> {
  return prepare(await downloadMedia(mediaId).catch(() => null));
}

/**
 * For Claude. `simpan`: cache it, so the next steps of the same answer don't
 * pay for every page again. Only for a file attached to the request: the API
 * refuses such a mark inside a tool's result.
 */
export function mediaBlock(m: LoadedMedia, simpan = false): Anthropic.Beta.BetaImageBlockParam | Anthropic.Beta.BetaRequestDocumentBlock {
  const cache = simpan ? { cache_control: { type: "ephemeral" as const } } : {};
  if (m.mime === PDF_TYPE) return { type: "document", source: { type: "base64", media_type: PDF_TYPE, data: Buffer.from(m.isi).toString("base64") }, ...cache };
  return { type: "image", source: { type: "base64", media_type: m.mime, data: Buffer.from(m.bytes).toString("base64") }, ...cache };
}

/** Which pages of a long PDF these are; "" when it's all of it, or a picture. `nomor`: its number for lihat_gambar. */
export function pagesNote(m: LoadedMedia, nomor?: number): string {
  if (m.mime !== PDF_TYPE || (m.dari === 1 && m.sampai === m.total)) return "";
  const next = nomor && m.sampai < m.total ? ` Lanjutannya: lihat_gambar nomor ${nomor}, dari_halaman ${m.sampai + 1}.` : "";
  return `Hanya halaman ${m.dari}-${m.sampai} dari ${m.total}: katakan itu bila jawabanmu belum mencakup semuanya.${next}`;
}
