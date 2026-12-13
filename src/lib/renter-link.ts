import "server-only";
import { env } from "./env";
import { findByCode, renterCode } from "./renter-code";
import type { Renter } from "./types";

/** The code for a renter's private link, also the {{1}} in the WhatsApp templates' link button. */
export function linkCode(renter: Pick<Renter, "id">): string {
  return renterCode(env.sessionSecret, renter.id);
}

/** A renter's private page, as a path on this site. */
export function renterPath(renter: Pick<Renter, "id">): string {
  return `/sb-management/penyewa/${linkCode(renter)}`;
}

export function renterByCode(code: string, renters: Renter[]): Renter | undefined {
  return findByCode(env.sessionSecret, code, renters);
}
