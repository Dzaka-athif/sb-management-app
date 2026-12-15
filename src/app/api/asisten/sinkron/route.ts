import { parseSyncPost, SYNC_LIMITS } from "@/lib/asisten/mac-sync";
import { authDevice, chosenGroups, ingest, SyncRefused } from "@/lib/asisten/sync-server";

/** A first sync of a big group writes thousands of rows. */
export const maxDuration = 60;

/**
 * Khusus Dzaka (spec §17.10): the WhatsApp Mac sync API. Every request needs
 * `Authorization: Bearer <device token>` (made on /asisten/pengaturan/whatsapp-mac).
 *
 *   GET  → { perangkat, grup: [{ nama, nama_lain, id_grup }] }: the chosen groups
 *   POST { grup, pesan: [{ id, at, from, name, text }], terbaru?, pertama? }
 *        → { ditambahkan, catatan? }: adds the new messages to that group's chat tab
 *
 * A token can do nothing else: no reading chats, no sending, no other groups.
 */
const unauthorized = () => Response.json({ error: "token tidak dikenal atau sudah dicabut" }, { status: 401 });

export async function GET(request: Request) {
  try {
    const device = await authDevice(request);
    if (!device) return unauthorized();
    return Response.json({ perangkat: device.nama, grup: await chosenGroups() });
  } catch (err) {
    console.error("sinkron GET failed", err);
    return Response.json({ error: "gagal membaca data" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const device = await authDevice(request);
    if (!device) return unauthorized();
    if (Number(request.headers.get("content-length") ?? 0) > SYNC_LIMITS.bytes) return Response.json({ error: "kiriman terlalu besar" }, { status: 413 });
    const raw = await request.text();
    if (raw.length > SYNC_LIMITS.bytes) return Response.json({ error: "kiriman terlalu besar" }, { status: 413 });
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return Response.json({ error: "body harus JSON" }, { status: 400 });
    }
    const parsed = parseSyncPost(body);
    if (!parsed.ok) return Response.json({ error: parsed.error }, { status: 400 });
    return Response.json(await ingest(device, parsed.post));
  } catch (err) {
    if (err instanceof SyncRefused) return Response.json({ error: err.message }, { status: 403 });
    console.error("sinkron POST failed", err);
    return Response.json({ error: "gagal menyimpan" }, { status: 500 });
  }
}
