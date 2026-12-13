import "server-only";
import { env } from "./env";
import type { NamedPhone } from "./phone";
import { findByCode, findViewer, renterCode, viewerCode } from "./renter-code";
import type { Renter } from "./types";

/** The code for a renter's private link, also the {{1}} in the WhatsApp templates' link button. */
export function linkCode(renter: Pick<Renter, "id">): string {
  return renterCode(env.sessionSecret, renter.id);
}

/** A renter's private page, as a path on this site. */
export function renterPath(renter: Pick<Renter, "id">): string {
  return `/sb-management/penyewa/${linkCode(renter)}`;
}

/** A payment-notification contact's personal view-only link to the renter list, as a path on this site. */
export function viewerPath(contact: Pick<NamedPhone, "phone">): string {
  return `/sb-management/lihat/${viewerCode(env.sessionSecret, contact.phone)}`;
}

/** Whose view-only link has this code. Taking someone off PAYMENT_NOTIFY_PHONES ends their link. */
export function viewerByCode(code: string): NamedPhone | undefined {
  return findViewer(env.sessionSecret, code, env.paymentNotifyContacts);
}

export function renterByCode(code: string, renters: Renter[]): Renter | undefined {
  return findByCode(env.sessionSecret, code, renters);
}
