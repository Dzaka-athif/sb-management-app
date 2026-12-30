"use client";

import Link from "next/link";
import { AdminQueue } from "@/components/AdminQueue";
import { T, useLang } from "@/components/Lang";
import { ParentLink } from "@/components/NavLinks";
import { Overview } from "@/components/Overview";
import { PaymentHistory, StatusBlock, WeekGrid } from "@/components/RenterDetail";
import { selectCls } from "@/components/styles";
import { buttonCls, PageTitle } from "@/components/ui";
import { RecordForm } from "@/app/sb-management/admin/catat/RecordForm";
import { computeStatus } from "@/lib/billing/engine";
import { DEMO, demoRenterPath, nextTransfer } from "@/lib/demo/rent";
import { formatMoney } from "@/lib/format";
import { applyOldDebtPayments } from "@/lib/history";
import { langOf } from "@/lib/messages";
import { roomLabel } from "@/lib/view";
import { Bubble } from "./Bubble";
import { DemoNote } from "./DemoNote";
import { useDemo } from "./DemoProvider";
import { Slip } from "./Slip";
import { Thread } from "./Thread";
import { WaText } from "./WaText";

const RENT = `${DEMO}/sb-management`;
const inline = "font-semibold text-ink underline";

export function DemoOverview() {
  const { rent, today } = useDemo();
  return (
    <>
      <DemoNote>
        The manager’s list of renters. Press a figure to filter it, or open a renter to see every week. Then go to{" "}
        <Link href={`${RENT}/admin`} className={inline}>
          Admin
        </Link>
        , where a transfer is waiting to be checked.
      </DemoNote>
      <Overview snap={rent.snap} history={rent.history} today={today} hrefOf={demoRenterPath} />
    </>
  );
}

export function DemoRenter({ id }: { id: string }) {
  const lang = useLang();
  const { rent, today } = useDemo();
  const renter = rent.snap.renters.find((r) => r.id === id);
  if (!renter) return null;
  const status = computeStatus(renter, rent.snap.payments, today, 2);
  const payments = rent.snap.payments.filter((p) => p.penyewa_id === id);
  const history = applyOldDebtPayments(
    rent.history.filter((w) => w.penyewa_id === id),
    payments,
  );
  return (
    <>
      <DemoNote>The page a renter opens from their private WhatsApp link, with no password. Only they and the managers can see it.</DemoNote>
      <div className="space-y-12">
        <div>
          <div className="-mt-3 mb-4">
            <ParentLink parent={{ href: RENT, label: <T id="Ringkasan" en="Overview" /> }} />
          </div>
          <StatusBlock renter={renter} status={status} room={roomLabel(renter, rent.snap.rooms)} bleed="page" lang={lang} />
        </div>
        <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <WeekGrid renter={renter} status={status} history={history} lang={lang} />
          <PaymentHistory payments={payments} lang={lang} />
        </div>
      </div>
    </>
  );
}

export function DemoAdmin() {
  const { rent, today, rentActions } = useDemo();
  return (
    <>
      <DemoNote>
        Press <T id={<><span lang="id">Setujui</span> (approve)</>} en="Approve" /> on the waiting receipt, or <T id={<><span lang="id">Kirim pengingat</span> (send a reminder)</>} en="Send reminder" /> beside someone who is late. The
        message the renter would get appears at the bottom.
      </DemoNote>
      <PageTitle>Admin</PageTitle>
      <AdminQueue
        snap={rent.snap}
        today={today}
        renterHref={demoRenterPath}
        proof={(p, renter) => <Slip from={renter?.nama ?? ""} amount={p.ai_jumlah ?? p.jumlah} date={p.ai_tanggal ?? p.tanggal_bayar} className="shrink-0 self-start md:w-64" />}
        actions={rentActions}
      />
    </>
  );
}

export function DemoRecord() {
  const { rent, today, rentActions } = useDemo();
  return (
    <>
      <DemoNote>For cash. Choose a renter and an amount, and the form shows which weeks it will cover before you save.</DemoNote>
      <PageTitle>
        <T id="Catat pembayaran" en="Record a payment" />
      </PageTitle>
      <RecordForm snap={rent.snap} today={today} action={rentActions.record} />
    </>
  );
}

/** The renter's side: their chat with the bot. Not a screen of the real site, where this happens in WhatsApp. */
export function DemoChat() {
  const { rent, today, chatWith, openChat, say } = useDemo();
  const renter = rent.snap.renters.find((r) => r.id === chatWith)!;
  const lines = rent.chat.filter((l) => l.renterId === chatWith);
  const waiting = rent.snap.payments.some((p) => p.penyewa_id === chatWith && p.status === "menunggu");
  const en = langOf(renter) === "en";

  return (
    <>
      <DemoNote>
        Here you are the renter, on WhatsApp. Send a transfer receipt, approve it in{" "}
        <Link href={`${RENT}/admin`} className={inline}>
          Admin
        </Link>
        , then come back to find the bot’s receipt.
      </DemoNote>
      <div lang="en">
        <PageTitle>Chat with the bot</PageTitle>
        <label className="block max-w-sm">
          <span className="mb-1.5 block font-medium">You are</span>
          <select value={chatWith} onChange={(e) => openChat(e.target.value)} className={selectCls}>
            {rent.snap.renters
              .filter((r) => r.status === "aktif")
              .map((r) => (
                <option key={r.id} value={r.id}>
                  {r.nama} ({langOf(r) === "en" ? "messages in English" : "messages in Indonesian"})
                </option>
              ))}
          </select>
        </label>
      </div>

      <section className="sheet mt-6 max-w-3xl overflow-hidden" aria-label="Chat">
        <Thread key={chatWith} count={lines.length} lang={en ? "en" : "id"} label="Messages">
          {lines.length ? null : (
            <li lang="en" className="py-6 text-muted">
              No messages yet. Send one below.
            </li>
          )}
          {lines.map((l) => (
            <Bubble key={l.id} mine={l.from === "penyewa"} label={l.from === "penyewa" ? "You" : "Bot"}>
              {l.slip ? <Slip from={renter.nama} amount={l.slip.amount} date={l.slip.date} className="my-1 w-60 max-w-full" /> : null}
              {l.text ? <WaText>{l.text}</WaText> : null}
              {l.link ? (
                <Link href={l.link.url} className="mt-2 block border-t border-line pt-2 font-semibold text-ink underline">
                  {l.link.text}
                </Link>
              ) : null}
            </Bubble>
          ))}
        </Thread>
        <div lang="en" className="flex flex-wrap items-center gap-2 border-t border-line p-4 sm:px-6">
          {waiting ? (
            <Link href={`${RENT}/admin#antrian`} className={buttonCls("primary")}>
              Approve it as the manager
            </Link>
          ) : (
            <button type="button" onClick={() => say("bukti")} className={buttonCls("primary")}>
              Send a {formatMoney(nextTransfer(rent, renter, today))} receipt
            </button>
          )}
          <button type="button" onClick={() => say("status")} className={buttonCls("secondary")}>
            Write “status”
          </button>
          <button type="button" onClick={() => say("bantuan")} className={buttonCls("secondary")}>
            Write “{en ? "help" : "bantuan"}”
          </button>
        </div>
      </section>
    </>
  );
}
