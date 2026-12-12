import "server-only";
import { handleGroupMessage } from "../asisten/handle";
import { addWaLog, waMessageSeen } from "../db/store";
import { describeIncoming, handleIncoming } from "../whatsapp/handler";
import { forgetChoices, pendingChoices, runWithGateway } from "./index";
import { toIncomingMessage } from "./render";
import type { Gateway, GatewayIncoming } from "./types";

/**
 * Handle one message that arrived through a gateway: deduplicate, log it,
 * turn it into the Cloud API shape and run the normal bot handler, with every
 * reply going back through the same gateway.
 */
export async function processGatewayIncoming(gateway: Gateway, m: GatewayIncoming): Promise<string> {
  // Group messages go to the group assistant (spec §17): remembered in active groups, answered when it is tagged.
  if (m.groupId) {
    try {
      const { outcome } = await handleGroupMessage(gateway, m);
      return `group: ${outcome}`;
    } catch (err) {
      console.error("gateway: group message failed", m.groupId, err);
      return "group: error";
    }
  }

  try {
    if (await waMessageSeen(m.id)) return "duplicate";
  } catch (err) {
    console.error("gateway: dedupe check failed", err);
  }

  const pending = /^\s*\d{1,2}\s*$/.test(m.text ?? "") ? await pendingChoices(m.from) : null;
  const { msg, usedChoice } = toIncomingMessage(m, pending);
  if (usedChoice) await forgetChoices(m.from);

  await addWaLog({
    wa_message_id: m.id,
    arah: "masuk",
    no_wa: m.from,
    jenis: msg.type,
    isi: describeIncoming(msg),
    status: "ok",
    catatan: `via ${gateway.name}`,
  }).catch((err) => console.error("gateway: failed to log incoming", err));

  try {
    // A live gateway answers the sender on the same number; messages for others (admins) follow the
    // normal routing (+62 → gateway, the rest → Meta). The demo gateway keeps everything in its outbox.
    await runWithGateway(gateway, () => handleIncoming(msg), gateway.live ? { onlyFor: m.from } : {});
    return "handled";
  } catch (err) {
    console.error("gateway: failed to process message", m.id, err);
    await addWaLog({
      wa_message_id: `${m.id}:error`,
      arah: "masuk",
      no_wa: m.from,
      jenis: msg.type,
      isi: describeIncoming(msg),
      status: "error",
      catatan: err instanceof Error ? err.message : String(err),
    }).catch(() => {});
    return "error";
  }
}
