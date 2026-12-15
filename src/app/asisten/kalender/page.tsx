import { connection } from "next/server";
import { Suspense } from "react";
import { ActionForm } from "@/components/ActionForm";
import { buttonCls, PageTitle, Panel, Skeleton } from "@/components/ui";
import { TextLink } from "../_parts/ui";
import { LAYOUT, layoutCalendar } from "@/lib/asisten/calendar";
import { bulanTahun } from "@/lib/piket/messages";
import { formatInTimeZone } from "@/lib/asisten/time";
import { readAsisten } from "@/lib/asisten/store";
import { requireAdmin } from "@/lib/auth";
import { deleteCalendarAction } from "../actions";

export const metadata = { title: "Kalender" };

export default function CalendarsPage() {
  return (
    <>
      <PageTitle sub="Kalender kegiatan bulanan yang dibuat asisten. Di grup, minta “asisten, buatkan kalender Desember: tgl 3 Sambung Kelompok, …”, lalu ubah dengan “asisten, tanggal 10 ganti jadi …”.">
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
  if (!calendars.length)
    return (
      <Panel className="px-4 py-4 text-[0.95rem] text-muted sm:px-6">
        Belum ada kalender. Minta asisten membuatnya di grup, atau lewat <TextLink href="/asisten/coba">Coba asisten</TextLink>.
      </Panel>
    );

  return (
    <div className="space-y-8">
      {calendars.map((cal) => {
        const src = `/asisten/kalender/gambar?grup=${encodeURIComponent(cal.grup_id)}&bulan=${cal.bulan}`;
        return (
          <Panel key={`${cal.grup_id}|${cal.bulan}`} className="overflow-hidden">
            <div className="flex flex-col gap-3 border-b border-line px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <div className="min-w-0">
                <h2 className="display text-[1.3rem] text-ink">
                  {bulanTahun(cal.bulan)}
                </h2>
                <p className="mt-0.5 text-sm text-muted">
                  <span className="font-semibold text-ink-2">{name(cal.grup_id)}</span> · <span className="tabular">{cal.acara.length}</span> acara
                  {cal.diperbarui_pada ? (
                    <>
                      {" "}
                      · diperbarui <span className="tabular">{formatInTimeZone(cal.diperbarui_pada)}</span>
                    </>
                  ) : null}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <a href={`${src}&unduh`} className={buttonCls("secondary")}>
                  Unduh gambar
                </a>
                <ActionForm action={deleteCalendarAction} submitLabel="Hapus" pendingLabel="Menghapus…" variant="danger" layout="button" confirmText="Hapus kalender ini?">
                  <input type="hidden" name="grup_id" value={cal.grup_id} />
                  <input type="hidden" name="bulan" value={cal.bulan} />
                </ActionForm>
              </div>
            </div>
            {/* A plain <img>: the PNG is drawn per request by the route above, behind the admin login. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src} alt={`Kalender ${cal.judul || cal.bulan}`} width={LAYOUT.width} height={layoutCalendar(cal).height} className="block h-auto w-full bg-well" loading="lazy" />
          </Panel>
        );
      })}
    </div>
  );
}
