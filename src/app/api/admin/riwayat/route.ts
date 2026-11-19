import { z } from "zod";
import { isAdmin } from "@/lib/auth";
import { invalidateFromRoute } from "@/lib/db/cached";
import { readHistory, readSnapshot, replaceHistory } from "@/lib/db/store";
import { isDateStr, mondayOf } from "@/lib/dates";
import { HISTORY_STATES } from "@/lib/types";

/** Admin-only: how many old-sheet history weeks each renter has (RiwayatSewa). */
export async function GET() {
  if (!(await isAdmin())) return new Response("Unauthorized", { status: 401 });
  const [snap, history] = await Promise.all([readSnapshot(), readHistory()]);
  const counts = snap.renters.map((r) => {
    const mine = history.filter((h) => h.penyewa_id === r.id);
    return { id: r.id, nama: r.nama, minggu: mine.length, dari: mine[0]?.minggu ?? null, sampai: mine.at(-1)?.minggu ?? null };
  });
  return Response.json({ renters: counts });
}

const date = z.string().refine(isDateStr, "tanggal harus YYYY-MM-DD");
const body = z.object({
  renters: z
    .array(
      z.object({
        penyewa_id: z.string().min(1),
        weeks: z.array(
          z.object({
            minggu: date,
            tarif: z.number().min(0),
            dibayar: z.number().min(0),
            status: z.enum(HISTORY_STATES),
            tanggal_bayar: date.nullable().optional(),
            catatan: z.string().max(500).optional(),
          }),
        ),
      }),
    )
    .min(1),
});

/**
 * Admin-only: import old-sheet history for renters already in the app.
 * Each listed renter's history is replaced (safe to re-run). Weeks on or
 * after the renter's `mulai_tagih` are refused: those belong to live billing.
 */
export async function POST(request: Request) {
  if (!(await isAdmin())) return new Response("Unauthorized", { status: 401 });
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`) }, { status: 400 });

  const snap = await readSnapshot();
  const problems: string[] = [];
  for (const r of parsed.data.renters) {
    const renter = snap.renters.find((x) => x.id === r.penyewa_id);
    if (!renter) {
      problems.push(`${r.penyewa_id}: penyewa tidak ditemukan`);
      continue;
    }
    const late = r.weeks.filter((w) => mondayOf(w.minggu) >= renter.mulai_tagih);
    if (late.length) problems.push(`${renter.nama}: ${late.length} minggu mulai ${late[0].minggu} sudah masuk tagihan aplikasi (mulai ${renter.mulai_tagih})`);
    const seen = new Set<string>();
    for (const w of r.weeks) {
      const m = mondayOf(w.minggu);
      if (seen.has(m)) problems.push(`${renter.nama}: minggu ${m} ganda`);
      seen.add(m);
    }
  }
  if (problems.length) return Response.json({ error: problems }, { status: 400 });

  const result = [];
  for (const r of parsed.data.renters) {
    const weeks = r.weeks.map((w) => ({
      minggu: mondayOf(w.minggu),
      tarif: w.tarif,
      dibayar: w.dibayar,
      status: w.status,
      tanggal_bayar: w.tanggal_bayar ?? null,
      catatan: w.catatan ?? "",
    }));
    result.push({ penyewa_id: r.penyewa_id, ...(await replaceHistory(r.penyewa_id, weeks)) });
  }
  invalidateFromRoute();
  return Response.json({ ok: true, result });
}
