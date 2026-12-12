import { invalidateFromRoute } from "@/lib/db/cached";
import { sydneyHour } from "@/lib/dates";
import { env } from "@/lib/env";
import { currentGateway, runWithGateway } from "@/lib/gateway";
import { regenerateRekap } from "@/lib/rekap";
import { runReminderJob } from "@/lib/reminders";

export const maxDuration = 60;

/**
 * Daily reminder job (spec §6). Vercel Cron calls this at 22:00 and 23:00 UTC;
 * only the run that lands in 09:xx Sydney time does the work, which covers
 * daylight saving. `?force=1` skips the hour check (e.g. an external scheduler
 * or a manual test); reminders are still deduplicated per renter per day.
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

  const force = url.searchParams.get("force") === "1";
  const hour = sydneyHour();
  if (!force && hour !== 9) {
    return Response.json({ skipped: "not 09:xx Sydney", sydneyHour: hour });
  }

  try {
    // v2 (spec §16): `?via=gateway` sends through the third-party gateway instead of Meta.
    const via = url.searchParams.get("via") === "gateway" ? await currentGateway() : null;
    if (via && !via.live && !env.demoMode) {
      return Response.json({ ok: false, error: "Gateway belum diatur (KIRIMI_* atau FONNTE_TOKEN): gateway demo tidak boleh dipakai dengan data asli" }, { status: 400 });
    }
    const summary = via ? await runWithGateway(via, () => runReminderJob()) : await runReminderJob();
    let rekap = "ok";
    try {
      await regenerateRekap();
    } catch (err) {
      rekap = err instanceof Error ? err.message : String(err);
      console.error("Rekap regeneration failed", err);
    }
    invalidateFromRoute();
    return Response.json({ ok: true, ...summary, rekap });
  } catch (err) {
    console.error("Reminder job failed", err);
    return Response.json({ ok: false, error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
}
