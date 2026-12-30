import "server-only";
import { env } from "../env";
import type { Pair } from "../i18n/shared";
import { activeGateway, anyGatewayConfigured, liveGateway } from "../gateway";

/**
 * v2 (spec §16): post an approved announcement straight into the WhatsApp
 * group, which Meta's API can't do. Runs only when the piket has a group of its
 * own (`groupId`, set in chat with the assistant) or PIKET_GROUP_ID is set, and a
 * gateway is available (the one forced for this request, else the provider picked on the WhatsApp page).
 * In test mode it goes to the admin numbers instead of the group.
 * Returns a line for the approval summary, in both languages (null when switched off) and whether it reached the group.
 */
export async function postAnnouncementToGroup(text: string, testMode: boolean, ownGroup = ""): Promise<{ line: Pair | null; posted: boolean }> {
  const groupId = ownGroup || env.piketGroupId;
  const gw = activeGateway() ?? (await liveGateway());
  if (!groupId || !gw) return { line: null, posted: false };

  const targets = testMode ? env.adminPhones : [groupId];
  if (!targets.length) return { line: ["Grup: tidak dikirim (mode uji, tidak ada nomor admin).", "Group: not sent (test mode, no admin number)."], posted: false };
  const results = await Promise.all(targets.map((t) => gw.sendText(t, text)));
  const failed = results.filter((r) => !r.ok);
  if (!failed.length) return {
      line: [
        `Pengumuman dikirim ke ${testMode ? "admin (mode uji)" : "grup"} lewat ${gw.name}.`,
        `Announcement sent to ${testMode ? "the admin (test mode)" : "the group"} through ${gw.name}.`,
      ],
      posted: !testMode,
    };
  const errors = failed.map((r) => r.error ?? "?").join("; ");
  return {
    line: [
      `Pengumuman ke ${testMode ? "admin (mode uji)" : "grup"} gagal: ${errors}`,
      `The announcement to ${testMode ? "the admin (test mode)" : "the group"} failed: ${errors}`,
    ],
    posted: false,
  };
}

/** True when approved announcements go into the group by themselves (no manual forward). */
export function groupPostingEnabled(ownGroup = ""): boolean {
  return !!(ownGroup || env.piketGroupId) && (!!activeGateway() || anyGatewayConfigured());
}
