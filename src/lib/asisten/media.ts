import "server-only";
import { isStoredGroupPhoto, readGroupPhoto } from "../blob";
import { downloadMedia } from "../whatsapp/client";

/** Image types Claude reads. */
export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp"] as const;
export type ImageType = (typeof IMAGE_TYPES)[number];

export interface LoadedImage {
  bytes: Uint8Array;
  mime: ImageType;
}

/**
 * A picture from a group message: our stored copy, or the gateway URL. Null when it can't be
 * fetched (gateway links expire), isn't a supported image, or is over Claude's 5 MB.
 */
export async function loadImage(url: string): Promise<LoadedImage | null> {
  const file = isStoredGroupPhoto(url) ? await readGroupPhoto(url) : await downloadMedia(url.startsWith("gw:") ? url : `gw:${url}`);
  const mime = IMAGE_TYPES.find((t) => t === file?.mime);
  if (!file || !mime || file.bytes.length > 5 * 1024 * 1024) return null;
  return { bytes: file.bytes, mime };
}

/** A picture sent to the bot in a private chat: a Meta media id or a gateway "gw:<url>". */
export async function loadMediaId(mediaId: string): Promise<LoadedImage | null> {
  const file = await downloadMedia(mediaId);
  const mime = IMAGE_TYPES.find((t) => t === file?.mime);
  if (!file || !mime || file.bytes.length > 5 * 1024 * 1024) return null;
  return { bytes: file.bytes, mime };
}

export function imageBlock(img: LoadedImage) {
  return { type: "image" as const, source: { type: "base64" as const, media_type: img.mime, data: Buffer.from(img.bytes).toString("base64") } };
}
