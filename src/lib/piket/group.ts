import "server-only";
import { env } from "../env";
import { activeGateway, gatewayFromEnv } from "../gateway";

/**
 * v2 (spec §16): post an approved announcement straight into the WhatsApp
 * group, which Meta's API can't do. Runs only when PIKET_GROUP_ID is set and a
 * gateway is available (the active one, or Fonnte when FONNTE_TOKEN is set).
 * In test mode it goes to the admin numbers instead of the group.
 * Returns a line for the approval summary ("" when switched off) and whether it reached the group.
 */
export async function postAnnouncementToGroup(text: string, testMode: boolean): Promise<{ line: string; posted: boolean }> {
  const groupId = env.piketGroupId;
  const gw = groupGateway();
  if (!groupId || !gw) return { line: "", posted: false };

  const targets = testMode ? env.adminPhones : [groupId];
  if (!targets.length) return { line: "Grup: tidak dikirim (mode uji, tidak ada nomor admin).", posted: false };
  const results = await Promise.all(targets.map((t) => gw.sendText(t, text)));
  const failed = results.filter((r) => !r.ok);
  const where = testMode ? "admin (mode uji)" : "grup";
  if (!failed.length) return { line: `Pengumuman dikirim ke ${where} lewat ${gw.name}.`, posted: !testMode };
  return { line: `Pengumuman ke ${where} gagal: ${failed.map((r) => r.error ?? "?").join("; ")}`, posted: false };
}

/** The gateway that can post into the group, if group posting is set up. */
function groupGateway() {
  return activeGateway() ?? (env.fonnteToken ? gatewayFromEnv() : null);
}

/** True when approved announcements go into the group by themselves (no manual forward). */
export function groupPostingEnabled(): boolean {
  return !!env.piketGroupId && !!groupGateway();
}
