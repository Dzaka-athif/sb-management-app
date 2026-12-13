import { createHmac } from "node:crypto";

/**
 * The code in a renter's private link (/sb-management/penyewa/<code>, spec
 * §7.1). The page has no password, so the link itself is the key: the code is
 * made from the renter's id with the server's secret and can't be guessed from
 * the id. Nothing is stored; a new SESSION_SECRET gives everyone a new link.
 */

/** 24 hex digits (96 bits): letters and digits only, so WhatsApp never cuts or styles the link. */
const LENGTH = 24;

/** "" without a secret, so a misconfigured server makes no link that could be guessed. */
function makeCode(secret: string, purpose: "renter-link" | "viewer-link", id: string): string {
  if (!secret || !id) return "";
  return createHmac("sha256", secret).update(`${purpose}:${id}`).digest("hex").slice(0, LENGTH);
}

export function renterCode(secret: string, renterId: string): string {
  return makeCode(secret, "renter-link", renterId);
}

/**
 * The code in a pengurus' personal view-only link to the renter list
 * (/sb-management/lihat/<code>), made from their phone number. It works only
 * while the number is on the list it is checked against.
 */
export function viewerCode(secret: string, phone: string): string {
  return makeCode(secret, "viewer-link", phone);
}

export function findViewer<T extends { phone: string }>(secret: string, code: string, contacts: T[]): T | undefined {
  if (!secret || code.length !== LENGTH) return undefined;
  return contacts.find((c) => viewerCode(secret, c.phone) === code);
}

/** The renter whose link has this code. Old links carried the renter id itself; those match nobody. */
export function findByCode<T extends { id: string }>(secret: string, code: string, renters: T[]): T | undefined {
  if (!secret || code.length !== LENGTH) return undefined;
  return renters.find((r) => renterCode(secret, r.id) === code);
}
