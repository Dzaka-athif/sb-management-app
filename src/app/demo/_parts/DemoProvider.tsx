"use client";

import { usePathname } from "next/navigation";
import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import type { FormActionFn } from "@/components/ActionForm";
import { useLang } from "@/components/Lang";
import { type DateStr, nowIso } from "@/lib/dates";
import { ask, demoAsisten, type DemoAsisten, type QuestionId, removeNote } from "@/lib/demo/asisten";
import { approveWeek, demoPiket, draftKhotbah, draftWeek, markUnavailable, payKafaroh, type PiketChange, setAttendance } from "@/lib/demo/piket";
import { approvePayment, type ChatLine, DEMO_CHAT_RENTER, demoRent, type DemoRent, recordPayment, rejectPayment, type RentChange, renterSays, sendReminder } from "@/lib/demo/rent";
import type { Lang } from "@/lib/format";
import { translator } from "@/lib/i18n/shared";
import type { PiketData } from "@/lib/piket/types";
import { SentPanel } from "./SentPanel";

export interface SentMessage {
  to: string;
  text: string;
  link?: ChatLine["link"];
}

interface DemoState {
  rent: DemoRent;
  piket: PiketData;
  asisten: DemoAsisten;
  /** The renter whose chat is open. */
  chatWith: string;
  /** What the last button would have sent on WhatsApp, and the page it was pressed on. */
  sent: { messages: SentMessage[]; path: string; n: number; chat: boolean } | null;
  /** Goes up with "Start over", which also clears what the forms on the page remember. */
  round: number;
}

const fresh = (today: DateStr, round: number): DemoState => ({ rent: demoRent(today), piket: demoPiket(today), asisten: demoAsisten(today), chatWith: DEMO_CHAT_RENTER, sent: null, round });
const text = (fd: FormData, name: string) => String(fd.get(name) ?? "").trim();
/** A typed amount; undefined when left empty. */
const amount = (fd: FormData, name: string) => (text(fd, name) ? Number(text(fd, name).replace(",", ".")) : undefined);

/** The demo's data in memory, and the buttons that change it. Nothing here talks to a server. */
function createDemo(today: DateStr) {
  let state = fresh(today, 0);
  /** For what the buttons answer; the provider keeps it on the visitor's language. */
  let lang: Lang = "id";
  const listeners = new Set<() => void>();
  const update = (patch: Partial<DemoState>) => {
    state = { ...state, ...patch };
    listeners.forEach((l) => l());
  };
  const sent = (messages: SentMessage[], chat: boolean) => ({ messages, chat, path: window.location.pathname, n: (state.sent?.n ?? 0) + 1 });

  const rent =
    (change: (rent: DemoRent, fd: FormData) => RentChange): FormActionFn =>
    async (_prev, fd) => {
      const r = change(state.rent, fd);
      if (!r.ok) return r;
      const line = r.sent;
      const to = r.rent.snap.renters.find((x) => x.id === line?.renterId)?.nama ?? "";
      update({ rent: r.rent, ...(line ? { chatWith: line.renterId, sent: sent([{ to, text: line.text, link: line.link }], true) } : { sent: null }) });
      return { ok: true, message: r.message };
    };
  const piket =
    (change: (data: PiketData, fd: FormData) => PiketChange): FormActionFn =>
    async (_prev, fd) => {
      const r = change(state.piket, fd);
      if (!r.ok) return r;
      update({ piket: r.piket, sent: r.sent?.length ? sent(r.sent, false) : null });
      return { ok: true, message: r.message };
    };
  const forgetNote: FormActionFn = async (_prev, fd) => {
    update({ asisten: removeNote(state.asisten, text(fd, "id")) });
    return { ok: true, message: translator(lang)("Catatan dihapus.", "Note deleted.") };
  };

  return {
    today,
    get: () => state,
    setLang: (next: Lang) => {
      lang = next;
    },
    subscribe: (l: () => void) => {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
    rentActions: {
      approve: rent((d, fd) => approvePayment(d, text(fd, "id"), today, nowIso(), amount(fd, "jumlah"), amount(fd, "utang"), lang)),
      reject: rent((d, fd) => rejectPayment(d, text(fd, "id"), lang)),
      remind: rent((d, fd) => sendReminder(d, text(fd, "id"), today, lang)),
      record: rent((d, fd) =>
        recordPayment(
          d,
          {
            renterId: text(fd, "penyewa_id"),
            amount: amount(fd, "jumlah") ?? 0,
            date: text(fd, "tanggal_bayar"),
            method: text(fd, "metode") === "transfer" ? "transfer" : "tunai",
            purpose: text(fd, "untuk") === "utang_lama" ? "utang_lama" : "sewa",
            note: text(fd, "catatan"),
            sendReceipt: fd.has("kirim_kuitansi"),
          },
          today,
          nowIso(),
          lang,
        ),
      ),
    },
    piketActions: {
      approve: piket((d, fd) => approveWeek(d, text(fd, "id"), nowIso(), lang)),
      mark: piket((d, fd) => markUnavailable(d, text(fd, "id"), text(fd, "nama"), text(fd, "unavailable") !== "0", lang)),
      attendance: piket((d, fd) => setAttendance(d, text(fd, "id"), lang)),
      draft: piket((d, fd) => draftWeek(d, text(fd, "jenis"), text(fd, "tanggal"), nowIso(), lang)),
      khotbah: piket((d, fd) => draftKhotbah(d, text(fd, "bulan"), nowIso(), lang)),
      kafaroh: piket((d, fd) => payKafaroh(d, text(fd, "id"), today, lang)),
    },
    forgetNote,
    askAsisten: (q: QuestionId) => update({ asisten: ask(state.asisten, q, state.piket, today, nowIso()) }),
    say: (what: "status" | "bantuan" | "bukti") => update({ rent: renterSays(state.rent, state.chatWith, what, today, nowIso()) }),
    openChat: (chatWith: string) => update({ chatWith }),
    closeSent: () => update({ sent: null }),
    reset: () => update(fresh(today, state.round + 1)),
  };
}

type DemoStore = ReturnType<typeof createDemo>;

const DemoContext = createContext<DemoStore | null>(null);

/** The demo as it is now, and what its buttons do. */
export function useDemo(): DemoState & Omit<DemoStore, "get" | "subscribe" | "setLang"> {
  const demo = useContext(DemoContext);
  if (!demo) throw new Error("useDemo outside DemoProvider");
  return { ...demo, ...useSyncExternalStore(demo.subscribe, demo.get, demo.get) };
}

/**
 * Holds the whole demo in the visitor's browser. It sits in the layout, so what
 * they did carries over between the demo's pages, and a reload starts afresh.
 */
export function DemoProvider({ today, children }: { today: DateStr; children: ReactNode }) {
  const [demo] = useState(() => createDemo(today));
  const lang = useLang();
  useEffect(() => demo.setLang(lang), [demo, lang]);
  return (
    <DemoContext value={demo}>
      <Stage>{children}</Stage>
    </DemoContext>
  );
}

function Stage({ children }: { children: ReactNode }) {
  const { round, sent, closeSent } = useDemo();
  const pathname = usePathname();
  return (
    <>
      <div key={round}>{children}</div>
      {sent && sent.path === pathname ? <SentPanel key={sent.n} messages={sent.messages} chat={sent.chat} onClose={closeSent} /> : null}
    </>
  );
}
