import { connection } from "next/server";
import { Suspense } from "react";
import { ActionForm } from "@/components/ActionForm";
import { Notice, PageTitle, Panel, SectionTitle, Skeleton } from "@/components/ui";
import { MONTHS_EN } from "@/lib/asisten/calendar";
import { formatInTimeZone } from "@/lib/asisten/time";
import { readAsisten } from "@/lib/asisten/store";
import { requireAdmin } from "@/lib/auth";
import { deleteCalendarAction } from "../actions";

export const metadata = { title: "Kalender" };

export default function CalendarsPage() {
  return (
    <>
      <PageTitle sub='Gambar kalender kegiatan bulanan yang dibuat asisten. Di grup, minta mis. "asisten, buatkan kalender Desember: tgl 3 Sambung Kelompok (Khotbah), …", atau kirim foto kalender bulan lalu sebagai contoh. Untuk mengubah: "asisten, tanggal 10 ganti jadi …".'>
        Kalender
      </PageTitle>
      <Suspense fallback={<Skeleton rows={3} />}>
        <Calendars />
      </Suspense>
    </>
  );
}

async function Calendars() {
  await requireAdmin();
  await connection();
  const data = await readAsisten({ withLogs: false });
  const name = (id: string) => data.groups.find((g) => g.id === id)?.nama || id;
  const calendars = [...data.calendars].sort((a, b) => b.bulan.localeCompare(a.bulan) || name(a.grup_id).localeCompare(name(b.grup_id)));
  if (!calendars.length) return <Notice>Belum ada kalender. Minta asisten membuatnya di grup, atau coba lewat “Coba asisten” di halaman Grup.</Notice>;

  return (
    <div className="space-y-10">
      {calendars.map((cal) => {
        const src = `/asisten/kalender/gambar?grup=${encodeURIComponent(cal.grup_id)}&bulan=${cal.bulan}`;
        const month = MONTHS_EN[Number(cal.bulan.slice(5, 7)) - 1];
        return (
          <section key={`${cal.grup_id}|${cal.bulan}`}>
            <SectionTitle>
              {month.charAt(0)}
              {month.slice(1).toLowerCase()} {cal.bulan.slice(0, 4)} · {name(cal.grup_id)}
            </SectionTitle>
            <Panel className="overflow-hidden">
              {/* A plain <img>: the PNG is drawn per request by the route above, behind the admin login. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt={`Kalender ${cal.judul || cal.bulan}`} className="block h-auto w-full" loading="lazy" />
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3 sm:px-6">
                <p className="text-sm text-muted">
                  {cal.acara.length} acara{cal.judul ? ` · ${cal.judul}` : ""}
                  {cal.diperbarui_pada ? ` · diperbarui ${formatInTimeZone(cal.diperbarui_pada)}` : ""}
                </p>
                <div className="flex items-center gap-2">
                  <a href={`${src}&unduh`} className="rounded-md border border-line px-3 py-2 text-sm font-medium text-ink hover:bg-surface">
                    Unduh PNG
                  </a>
                  <ActionForm action={deleteCalendarAction} submitLabel="Hapus" pendingLabel="…" variant="secondary" layout="button" confirmText="Hapus kalender ini?">
                    <input type="hidden" name="grup_id" value={cal.grup_id} />
                    <input type="hidden" name="bulan" value={cal.bulan} />
                  </ActionForm>
                </div>
              </div>
            </Panel>
          </section>
        );
      })}
    </div>
  );
}
