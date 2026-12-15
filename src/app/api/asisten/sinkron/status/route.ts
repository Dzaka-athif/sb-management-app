import { parseStatusPost } from "@/lib/asisten/mac-sync";
import { authDevice, saveStatus } from "@/lib/asisten/sync-server";

/**
 * Khusus Dzaka (spec §17.10): a device reports how its run went, shown on
 * /asisten/pengaturan/whatsapp-mac. Same device token as /api/asisten/sinkron.
 *
 *   POST { error?, grup: [{ nama, ditambahkan, catatan? }] } → { ok: true }
 */
export async function POST(request: Request) {
  try {
    const device = await authDevice(request);
    if (!device) return Response.json({ error: "token tidak dikenal atau sudah dicabut" }, { status: 401 });
    const raw = await request.text();
    if (raw.length > 100_000) return Response.json({ error: "kiriman terlalu besar" }, { status: 413 });
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return Response.json({ error: "body harus JSON" }, { status: 400 });
    }
    const status = parseStatusPost(body);
    if (!status) return Response.json({ error: "status tidak sah" }, { status: 400 });
    await saveStatus(device, status);
    return Response.json({ ok: true });
  } catch (err) {
    console.error("sinkron status failed", err);
    return Response.json({ error: "gagal menyimpan" }, { status: 500 });
  }
}
