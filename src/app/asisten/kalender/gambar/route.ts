import { renderCalendarPng } from "@/lib/asisten/calendar-image";
import { isMonth } from "@/lib/asisten/calendar";
import { readCalendar } from "@/lib/asisten/store";
import { isAdmin } from "@/lib/auth";

/** The calendar picture for one group and month: `/asisten/kalender/gambar?grup=…&bulan=2026-11` (admin only). */
export async function GET(req: Request) {
  if (!(await isAdmin())) return new Response("Unauthorized", { status: 401 });
  const url = new URL(req.url);
  const grup = url.searchParams.get("grup") ?? "";
  const bulan = url.searchParams.get("bulan") ?? "";
  if (!grup || !isMonth(bulan)) return new Response("grup dan bulan wajib", { status: 400 });
  const cal = await readCalendar(grup, bulan);
  if (!cal) return new Response("Kalender tidak ditemukan", { status: 404 });
  const png = await renderCalendarPng(cal);
  const download = url.searchParams.has("unduh");
  return new Response(png as BodyInit, {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "private, no-store",
      ...(download ? { "Content-Disposition": `attachment; filename="kalender-${bulan}.png"` } : {}),
    },
  });
}
