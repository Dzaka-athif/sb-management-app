import "server-only";
import { todaySydney } from "@/lib/dates";
import { getBotSession, readSnapshot } from "@/lib/db/store";
import { env } from "@/lib/env";
import { LINK_ANNOUNCEMENT_KEY, linkRecipients, MIN_SECRET_LENGTH, type LinkAnnouncementState } from "@/lib/link-announcement";
import { renterPath } from "@/lib/renter-link";

/** Who gets the private-link announcement, who already had it, and what would stop it. For the page and the action alike. */
export async function readLinkAnnouncement() {
  const [snap, saved] = await Promise.all([readSnapshot(), getBotSession<LinkAnnouncementState>(LINK_ANNOUNCEMENT_KEY)]);
  const state: LinkAnnouncementState = { sent: {}, failed: {}, ...saved };
  const { list, missing } = linkRecipients({
    renters: snap.renters,
    payments: snap.payments,
    today: todaySydney(),
    notify: env.paymentNotifyContacts,
    sender: env.adminContacts[0]?.name || "admin",
    listUrl: `${env.publicBaseUrl}/sb-management`,
    linkOf: (r) => `${env.publicBaseUrl}${renterPath(r)}`,
  });
  const problem =
    env.sessionSecret.length < MIN_SECRET_LENGTH && !env.demoMode
      ? `SESSION_SECRET di Vercel terlalu pendek (minimal ${MIN_SECRET_LENGTH} karakter). Ganti dulu dan deploy ulang, karena menggantinya nanti mematikan semua link yang sudah dikirim.`
      : env.publicBaseUrl.includes("localhost") && !env.demoMode
        ? "PUBLIC_BASE_URL belum diatur, jadi link di pesan tidak bisa dibuka."
        : null;
  return { list, missing, state, waiting: list.filter((r) => !state.sent[r.key]), busy: !!state.busyUntil && state.busyUntil > new Date().toISOString(), problem };
}
