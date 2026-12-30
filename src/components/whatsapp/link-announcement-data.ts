import "server-only";
import { todaySydney } from "@/lib/dates";
import { getBotSession, readSnapshot } from "@/lib/db/store";
import { env } from "@/lib/env";
import { LINK_ANNOUNCEMENT_KEY, linkRecipients, MIN_SECRET_LENGTH, type LinkAnnouncementState } from "@/lib/link-announcement";
import type { Pair } from "@/lib/i18n/shared";
import { renterPath, viewerPath } from "@/lib/renter-link";

/** Who gets the private-link announcement, who already had it, and what would stop it. For the page and the action alike. */
export async function readLinkAnnouncement() {
  const [snap, saved] = await Promise.all([readSnapshot(), getBotSession<LinkAnnouncementState>(LINK_ANNOUNCEMENT_KEY)]);
  const state: LinkAnnouncementState = { sent: {}, failed: {}, ...saved };
  const { list, missing } = linkRecipients({
    renters: snap.renters,
    payments: snap.payments,
    today: todaySydney(),
    notify: env.paymentNotifyContacts,
    linkOf: (r) => `${env.publicBaseUrl}${renterPath(r)}`,
    viewerLinkOf: (c) => `${env.publicBaseUrl}${viewerPath(c)}`,
  });
  const problem: Pair | null =
    env.sessionSecret.length < MIN_SECRET_LENGTH && !env.demoMode
      ? [
          // i18n-ok: its English is the second of the pair.
          `SESSION_SECRET di Vercel terlalu pendek (minimal ${MIN_SECRET_LENGTH} karakter). Ganti dulu dan deploy ulang, karena menggantinya nanti mematikan semua link yang sudah dikirim.`,
          `SESSION_SECRET in Vercel is too short (at least ${MIN_SECRET_LENGTH} characters). Change it first and deploy again, because changing it later breaks every link already sent.`,
        ]
      : env.publicBaseUrl.includes("localhost") && !env.demoMode
        ? ["PUBLIC_BASE_URL belum diatur, jadi link di pesan tidak bisa dibuka.", "PUBLIC_BASE_URL isn't set, so the links in the messages can't be opened."]
        : null;
  return { list, missing, state, waiting: list.filter((r) => !state.sent[r.key]), busy: !!state.busyUntil && state.busyUntil > new Date().toISOString(), problem };
}
