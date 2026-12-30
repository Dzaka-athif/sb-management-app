"use client";

import Link from "next/link";
import { ActivityList } from "@/app/asisten/aktivitas/ActivityList";
import { NotesList } from "@/app/asisten/catatan/NotesList";
import { T, useLang, useT } from "@/components/Lang";
import { PageTitle, Panel, SectionTitle } from "@/components/ui";
import { DEMO_GROUP, demoGroupName, QUESTIONS } from "@/lib/demo/asisten";
import { DEMO } from "@/lib/demo/rent";
import { formatInTimeZone } from "@/lib/asisten/time";
import { bulanTahun } from "@/lib/piket/messages";
import { Bubble } from "./Bubble";
import { CalendarPicture } from "./CalendarPicture";
import { DemoNote } from "./DemoNote";
import { useDemo } from "./DemoProvider";
import { Thread } from "./Thread";
import { WaText } from "./WaText";

/** The group chat. Not a screen of the real site, where this happens in WhatsApp. */
export function DemoGroup() {
  const { asisten, askAsisten } = useDemo();
  const t = useT();
  return (
    <>
      <DemoNote>
        Pick a question to ask in the group. Here the answers are scripted, from the roster in the{" "}
        <Link href={`${DEMO}/announcements`} className="font-semibold text-ink underline">
          duty demo
        </Link>
        . The real assistant uses Claude, reads the chat and takes any question.
      </DemoNote>
      <PageTitle>{t("Asisten WhatsApp", "WhatsApp assistant")}</PageTitle>
      <section className="sheet overflow-hidden" aria-label={`${t("Grup", "Group")} ${DEMO_GROUP.nama}`}>
        <h2 className="border-b border-line px-4 py-3 font-semibold sm:px-6">{DEMO_GROUP.nama}</h2>
        <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_19rem]">
          <Thread count={asisten.lines.length} lang="id" label={t("Pesan", "Messages")}>
            {asisten.lines.map((l) => (
              <Bubble key={l.id} mine={l.from === "saya"} name={l.from === "saya" ? undefined : l.name} label={l.name}>
                <WaText>{l.text}</WaText>
                {l.calendar ? (
                  <span className="mt-2 block overflow-hidden rounded-[3px] border border-line">
                    <CalendarPicture cal={l.calendar} />
                  </span>
                ) : null}
              </Bubble>
            ))}
          </Thread>
          <ul className="border-t border-line sm:grid sm:grid-cols-2 lg:block lg:border-t-0 lg:border-l" aria-label={t("Pertanyaan", "Questions")}>
            {QUESTIONS.map((q) => (
              <li key={q.id} className="border-b border-line last:border-b-0 sm:odd:border-r lg:odd:border-r-0">
                <button
                  type="button"
                  onClick={() => askAsisten(q.id)}
                  className="block h-full w-full px-4 py-2.5 text-left transition-colors hover:bg-well/70 focus-visible:-outline-offset-2 active:bg-well sm:px-6 lg:px-5"
                >
                  <span lang="id" className="block text-[0.92rem] font-medium text-pretty text-ink">{q.ask}</span>
                  <span lang="en" className="mt-0.5 block text-[0.85rem] text-muted">
                    {q.english}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </>
  );
}

export function DemoCalendars() {
  const lang = useLang();
  const t = useT();
  const { asisten } = useDemo();
  const calendars = [...asisten.calendars].sort((a, b) => b.bulan.localeCompare(a.bulan));
  return (
    <>
      <DemoNote>
        Activity calendars the assistant drew for the group. Ask it for next month’s, or to change a day, in{" "}
        <Link href={`${DEMO}/asisten`} className="font-semibold text-ink underline">
          the chat
        </Link>
        .
      </DemoNote>
      <PageTitle>{t("Kalender", "Calendar")}</PageTitle>
      <div className="space-y-10">
        {calendars.map((cal) => (
          <section key={cal.bulan}>
            <SectionTitle>
              {bulanTahun(cal.bulan, lang)} · {DEMO_GROUP.nama}
            </SectionTitle>
            <Panel className="overflow-hidden">
              <CalendarPicture cal={cal} />
              <p className="border-t border-line px-4 py-3 text-sm text-muted sm:px-6">
                {cal.acara.length} {t("acara", cal.acara.length === 1 ? "event" : "events")}
                {cal.diperbarui_pada ? ` · ${t("diperbarui", "updated")} ${formatInTimeZone(cal.diperbarui_pada, lang)}` : ""}
              </p>
            </Panel>
          </section>
        ))}
      </div>
    </>
  );
}

export function DemoNotes() {
  const { asisten, forgetNote } = useDemo();
  const lang = useLang();
  return (
    <>
      <DemoNote>What the assistant was asked to remember. It reads these notes before every answer.</DemoNote>
      <PageTitle>
        <T id="Catatan" en="Notes" />
      </PageTitle>
      <div className="space-y-8">
        <NotesList notes={asisten.notes} name={(id) => demoGroupName(id, lang)} remove={forgetNote} />
      </div>
    </>
  );
}

export function DemoActivity() {
  const { asisten } = useDemo();
  const lang = useLang();
  return (
    <>
      <DemoNote>Every request with its answer, the tools it used and what it cost. Your own questions appear at the top.</DemoNote>
      <PageTitle>
        <T id="Aktivitas" en="Activity" />
      </PageTitle>
      <ActivityList all={asisten.logs} name={(id) => demoGroupName(id, lang)} />
    </>
  );
}
