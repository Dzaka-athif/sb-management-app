"use client";

import { Door, Status } from "@/components/Doors";
import { DateTile } from "@/components/RenterDetail";
import { formatMoney } from "@/lib/format";
import { DEMO_GROUP, QUESTIONS } from "@/lib/demo/asisten";
import { DEMO } from "@/lib/demo/rent";
import { T, useLang } from "@/components/Lang";
import { nextPiket, nextPiketTeam } from "@/lib/piket/next";
import { buildOverview } from "@/lib/view";
import { useDemo } from "./DemoProvider";

/** The three demos, with their state as it is now (it changes with what the visitor did). */
export function DemoDoors() {
  const { rent, piket, today } = useDemo();
  const lang = useLang();
  const { rows, summaries } = buildOverview(rent.snap, today);
  const owed = Math.round((summaries[0].totalOverdue + rows.reduce((s, r) => s + r.oldDebt, 0)) * 100) / 100;
  const next = nextPiket(today);
  return (
    <ul className="mt-8 border-t-[1.5px] border-ink">
      <Door
        href={`${DEMO}/sb-management`}
        title="Rumah Sabilillah"
        description="Rent for two shared houses: who has paid, transfer receipts to approve, and the WhatsApp bot renters talk to."
        status={
          <Status
            tone={owed > 0 ? "late" : "ok"}
            label={
              <>
                <span className={`size-2 rounded-full ${owed > 0 ? "border-2 border-current" : "bg-current"}`} aria-hidden="true" />
                {owed > 0 ? "Unpaid, all renters" : "All paid"}
              </>
            }
            figure={formatMoney(owed)}
            note={
              <>
                <span className="tabular">{summaries[0].activeRenters}</span> active renters
              </>
            }
          />
        }
      />
      <Door
        href={`${DEMO}/announcements`}
        title={<T id="Pengingat" en="Reminders" />}
        description="The masjid’s duty roster: whose turn it is, who steps in, and the messages that tell them."
        status={
          <span className="mt-4 flex items-center gap-4 md:mt-0">
            <DateTile date={next.tanggal} lang={lang} />
            <span className="block min-w-0">
              <span className="block text-[0.85rem] font-medium text-muted">Next duty</span>
              <span className="mt-0.5 block text-[1.15rem] font-semibold text-balance text-ink">{next.jenis === "jumat" ? "Jumatan" : "Masjid cleaning"}</span>
              <span className="mt-0.5 block text-[0.88rem] text-pretty text-muted">{nextPiketTeam(piket, next)}</span>
            </span>
          </span>
        }
      />
      <Door
        href={`${DEMO}/asisten`}
        title={<T id="Asisten WhatsApp" en="WhatsApp assistant" />}
        description="An assistant inside a WhatsApp group that answers, writes announcements and draws calendars."
        status={
          <span className="mt-4 block md:mt-0">
            <span className="block text-[0.85rem] font-medium text-muted">Asked in the group “{DEMO_GROUP.nama}”</span>
            <span className="mt-0.5 block text-[1.15rem] font-semibold text-balance text-ink">“{QUESTIONS[0].english}”</span>
          </span>
        }
      />
    </ul>
  );
}
