import { connection } from "next/server";
import { Suspense } from "react";
import { ActionForm } from "@/components/ActionForm";
import { T } from "@/components/Lang";
import { buttonCls, PageTitle, Panel, Skeleton } from "@/components/ui";
import { TextLink } from "../_parts/ui";
import { LAYOUT, layoutCalendar } from "@/lib/asisten/calendar";
import { bulanTahun } from "@/lib/piket/messages";
import { formatInTimeZone } from "@/lib/asisten/time";
import { readAsisten } from "@/lib/asisten/store";
import { requireAdmin } from "@/lib/auth";
import { monthNameLong } from "@/lib/format";
import { getLang, getT, pageTitle } from "@/lib/i18n/server";
import { deleteCalendarAction } from "../actions";

export const generateMetadata = () => pageTitle("Kalender", "Calendar");

export default function CalendarsPage() {
  return (
    <>
      <PageTitle
        sub={
          <T
            id="Kalender kegiatan bulanan yang dibuat asisten. Di grup, minta “asisten, buatkan kalender Desember: tgl 3 Sambung Kelompok, …”, lalu ubah dengan “asisten, tanggal 10 ganti jadi …”."
            en="Monthly activity calendars made by the assistant. In a group, ask “asisten, make the December calendar: 3rd Sambung Kelompok, …”, then change it with “asisten, change the 10th to …”."
          />
        }
      >
        <T id="Kalender" en="Calendar" />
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
  const lang = await getLang();
  const t = await getT();
  const data = await readAsisten({ withLogs: false });
  const name = (id: string) => data.groups.find((g) => g.id === id)?.nama || id;
  const calendars = [...data.calendars].sort((a, b) => b.bulan.localeCompare(a.bulan) || name(a.grup_id).localeCompare(name(b.grup_id)));
  if (!calendars.length)
    return (
      <Panel className="px-4 py-4 text-[0.95rem] text-muted sm:px-6">
        <T
          id={
            <>
              Belum ada kalender. Minta asisten membuatnya di grup, atau lewat <TextLink href="/asisten/coba">Coba asisten</TextLink>.
            </>
          }
          en={
            <>
              No calendars yet. Ask the assistant to make one in a group, or in <TextLink href="/asisten/coba">Try the assistant</TextLink>.
            </>
          }
        />
      </Panel>
    );

  return (
    <div className="space-y-3">
      {calendars.map((cal) => {
        const src = `/asisten/kalender/gambar?grup=${encodeURIComponent(cal.grup_id)}&bulan=${cal.bulan}`;
        return (
          <Panel key={`${cal.grup_id}|${cal.bulan}`} className="overflow-hidden">
            {/* Folded by default: the header opens the picture and its buttons. */}
            <details className="group">
              <summary className="flex min-h-11 cursor-pointer list-none items-start gap-3 px-4 py-4 hover:bg-well/50 sm:px-6 [&::-webkit-details-marker]:hidden">
                <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" className="mt-1.5 size-4 shrink-0 text-muted transition-transform group-open:rotate-90 motion-reduce:transition-none">
                  <path fillRule="evenodd" d="M6.22 4.22a.75.75 0 0 1 1.06 0l3.25 3.25a.75.75 0 0 1 0 1.06l-3.25 3.25a.75.75 0 0 1-1.06-1.06L8.94 8 6.22 5.28a.75.75 0 0 1 0-1.06Z" clipRule="evenodd" />
                </svg>
                <div className="min-w-0">
                  <h2 className="display text-[1.3rem] text-ink">{t(bulanTahun(cal.bulan), `${monthNameLong(Number(cal.bulan.slice(5, 7)) - 1, "en")} ${cal.bulan.slice(0, 4)}`)}</h2>
                  <span className="mt-0.5 block text-sm text-muted">
                    <span className="font-semibold text-ink-2">{name(cal.grup_id)}</span> · <span className="tabular">{cal.acara.length}</span> {t("acara", cal.acara.length === 1 ? "event" : "events")}
                    {cal.diperbarui_pada ? (
                      <>
                        {" "}
                        · {t("diperbarui", "updated")} <span className="tabular">{formatInTimeZone(cal.diperbarui_pada, lang)}</span>
                      </>
                    ) : null}
                  </span>
                </div>
              </summary>
              <div className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-3 sm:px-6">
                <a href={`${src}&unduh`} className={buttonCls("secondary")}>
                  {t("Unduh gambar", "Download picture")}
                </a>
                <ActionForm action={deleteCalendarAction} submitLabel={t("Hapus", "Delete")} pendingLabel={t("Menghapus…", "Deleting…")} variant="danger" layout="button" confirmText={t("Hapus kalender ini?", "Delete this calendar?")}>
                  <input type="hidden" name="grup_id" value={cal.grup_id} />
                  <input type="hidden" name="bulan" value={cal.bulan} />
                </ActionForm>
              </div>
              {/* A plain <img>: the PNG is drawn per request by the route above, behind the admin login. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt={t(`Kalender ${cal.judul || cal.bulan}`, `Calendar ${cal.judul || cal.bulan}`)} width={LAYOUT.width} height={layoutCalendar(cal).height} className="block h-auto w-full border-t border-line bg-well" loading="lazy" />
            </details>
          </Panel>
        );
      })}
    </div>
  );
}
