import { isDateStr, sydneyHour } from "@/lib/dates";
import { env } from "@/lib/env";
import { currentGateway, runWithGateway } from "@/lib/gateway";
import { invalidatePiketFromRoute } from "@/lib/piket/cached";
import { runPiketJob } from "@/lib/piket/jobs";
import { PIKET_HOURS } from "@/lib/piket/schedule";
import { readAsisten } from "@/lib/asisten/store";
import { checkAllSheets } from "@/lib/asisten/sheet-access";
import { deleteOldGroupPhotos } from "@/lib/blob";

export const maxDuration = 60;

/**
 * Pengingat job. Vercel Cron calls this every hour (24 daily entries: the
 * Hobby plan takes only daily ones, and runs each some time within its hour).
 * The built-in piket acts at 09, 15 and 19 Sydney time; pengingat made in chat at their own hour. `?force=1` skips the hour check; `&date=YYYY-MM-DD&hour=H`
 * runs a chosen slot (for testing). Every step is recorded, so repeats send nothing twice.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const secret = env.cronSecret;
  if (secret) {
    const auth = request.headers.get("authorization");
    if (auth !== `Bearer ${secret}` && url.searchParams.get("secret") !== secret) {
      return Response.json({ error: "unauthorized" }, { status: 401 });
    }
  } else if (!env.demoMode) {
    return Response.json({ error: "CRON_SECRET belum diatur" }, { status: 401 });
  }

  // Production without its own piket Sheet would run on built-in demo rosters and message the admins about them.
  if (env.piketDemoMode && !env.demoMode) {
    return Response.json({ skipped: "PIKET_SHEET_ID belum diatur" });
  }

  const force = url.searchParams.get("force") === "1";
  const hour = force && url.searchParams.get("hour") ? Number(url.searchParams.get("hour")) : sydneyHour();
  const dateParam = url.searchParams.get("date");
  const date = force && dateParam && isDateStr(dateParam) ? dateParam : undefined;
  try {
    // v2 (spec §16): `?via=gateway` sends through the third-party gateway instead of Meta.
    const via = url.searchParams.get("via") === "gateway" ? await currentGateway() : null;
    if (via && !via.live && !env.demoMode) {
      return Response.json({ ok: false, error: "Gateway belum diatur (KIRIMI_* atau FONNTE_TOKEN): gateway demo tidak boleh dipakai dengan data asli" }, { status: 400 });
    }
    const summary = via ? await runWithGateway(via, () => runPiketJob({ date, hour })) : await runPiketJob({ date, hour });
    invalidatePiketFromRoute();
    // Once a day (the morning run): delete WhatsApp group photos past their retention (spec §17).
    const fotoDihapus = hour === PIKET_HOURS[0] ? await cleanGroupPhotos() : undefined;
    // And look again which of the assistant's Google Sheets can still be opened (§17.12).
    if (hour === PIKET_HOURS[0]) await checkAllSheets().catch((err) => console.error("Sheet access check failed", err));
    return Response.json({ ok: true, ...summary, ...(fotoDihapus !== undefined ? { fotoDihapus } : {}) });
  } catch (err) {
    console.error("Piket job failed", err);
    return Response.json({ ok: false, error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
}

async function cleanGroupPhotos(): Promise<number | string> {
  try {
    const { settings } = await readAsisten({ withLogs: false });
    return await deleteOldGroupPhotos(settings.simpanFotoHari);
  } catch (err) {
    console.error("Group photo cleanup failed", err);
    return `gagal: ${err instanceof Error ? err.message : String(err)}`;
  }
}
