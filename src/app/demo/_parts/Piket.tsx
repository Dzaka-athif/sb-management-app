"use client";

import { KafarohLists } from "@/app/announcements/kafaroh/KafarohLists";
import { PiketWeek } from "@/app/announcements/PiketWeek";
import { WeekCard } from "@/app/announcements/WeekCard";
import { T, useLang } from "@/components/Lang";
import { PageTitle } from "@/components/ui";
import { DEMO } from "@/lib/demo/rent";
import { DemoNote } from "./DemoNote";
import { useDemo } from "./DemoProvider";

export function DemoWeek() {
  const { piket, today, piketActions } = useDemo();
  const lang = useLang();
  return (
    <>
      <DemoNote>
        Press <T id={<><span lang="id">Berhalangan</span> (can’t come)</>} en="Can’t come" /> beside a name on the Friday team: the next person in the queue steps in and the announcement changes. Then send
        it, and see what each person would get.
      </DemoNote>
      <PiketWeek data={piket} today={today} base={`${DEMO}/announcements`} actions={piketActions} lang={lang} />
    </>
  );
}

export function DemoHistory() {
  const { piket, piketActions } = useDemo();
  const lang = useLang();
  const records = [...piket.records].sort((a, b) => b.tanggal.localeCompare(a.tanggal) || b.dibuat_pada.localeCompare(a.dibuat_pada));
  return (
    <>
      <DemoNote>Past weeks, with each person’s own answer: done or not done.</DemoNote>
      <PageTitle sub={
          <T
            id="Jadwal yang sudah dibuat, terbaru di atas, dengan jawaban sudah/belum dari petugas."
            en="Schedules already made, newest first, with the done / not done answers from the people on duty."
          />
        }><T id="Riwayat" en="History" /></PageTitle>
      <div className="space-y-4">
        {records.map((r) => (
          <WeekCard key={r.id} data={piket} rec={r} actions={piketActions} lang={lang} />
        ))}
      </div>
    </>
  );
}

export function DemoKafaroh() {
  const { piket, piketActions } = useDemo();
  const lang = useLang();
  return (
    <>
      <DemoNote>Whoever misses a cleaning duty gives a small donation instead (kafaroh). The bot reminds them until it is paid.</DemoNote>
      <PageTitle sub={
          <T
            id="Yang tidak melaksanakan piket bersih masjid. Mulai bulan berikutnya bot mengingatkan setiap Senin sampai mereka menjawab sudah bayar."
            en="Those who missed a masjid cleaning duty. From the next month the bot reminds them every Monday until they answer that they have paid."
          />
        }>Kafaroh</PageTitle>
      <KafarohLists data={piket} paid={piketActions.kafaroh} lang={lang} />
    </>
  );
}
