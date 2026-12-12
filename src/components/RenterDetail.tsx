import type { StatusResult, Week } from "@/lib/billing/engine";
import { addDays, nextMondayOnOrAfter, type DateStr } from "@/lib/dates";
import type { FilledHistoryWeek } from "@/lib/history";
import { formatDate, formatMoney, formatRange, monthName, monthNameLong } from "@/lib/format";
import { FREQUENCY_LABEL, type HistoryWeek, type Payment, type Renter } from "@/lib/types";
import Link from "next/link";
import type { ReactNode } from "react";
import { SectionTitle, StatusBadge } from "./ui";
import { STRIP_STYLE } from "./week-style";
import { WeekStrip } from "./WeekStrip";

/** Name, status and the one number that matters (after DoorLoop's "current balance due"). */
export function StatusBlock({
  renter,
  status,
  room,
  back,
  bleed = "column",
  actions,
}: {
  renter: Renter;
  status: StatusResult;
  room: string;
  /** Back link shown inside the cover band. */
  back?: { href: string; label: string };
  /**
   * "page": full-bleed band joined to the site header (public page).
   * "column": fills the admin content column, square, pulled up to the header on wide screens.
   */
  bleed?: "page" | "column";
  /** Admin actions, printed at the foot of the saldo slip. */
  actions?: ReactNode;
}) {
  const s = status;
  const owes = s.overdue > 0;
  // Old arrears are unpaid rent too: when there is nothing new overdue, they are the headline.
  const old = s.oldDebt?.remaining ?? 0;
  const oldHeadline = !owes && old > 0;
  const headLabel = owes ? (old > 0 ? "Belum dibayar (sewa berjalan)" : "Belum dibayar") : oldHeadline ? "Tunggakan lama" : s.status === "keluar" ? "Status" : "Lunas sampai";
  const headFigure = owes
    ? formatMoney(s.overdue)
    : oldHeadline
      ? formatMoney(old)
      : s.status === "keluar"
        ? "Sudah keluar"
        : s.paidUntil
          ? formatDate(s.paidUntil)
          : "–";
  const headNote = owes
    ? `${s.overdueWeeks} minggu${s.overdueRange ? ` · ${formatRange(s.overdueRange.start, s.overdueRange.end, true)}` : ""}`
    : oldHeadline
      ? s.status === "keluar"
        ? `Sudah keluar${renter.tanggal_keluar ? ` ${formatDate(renter.tanggal_keluar)}` : ""} · tidak ada tunggakan baru`
        : s.paidUntil
          ? `Sewa berjalan lunas s/d ${formatDate(s.paidUntil)} · tidak ada tunggakan baru`
          : "Tidak ada tunggakan baru"
      : s.credit > 0
        ? `Kredit ${formatMoney(s.credit)} untuk minggu berikutnya`
        : "Tidak ada tunggakan";
  const figureTone = owes || oldHeadline ? "text-late" : s.status === "keluar" ? "text-ink" : "text-ok";
  const lines = s.pendingCount > 0 || s.openingOutstanding > 0 || renter.tanggal_keluar || s.oldDebt || (owes && old > 0);

  const owedTone = owes || oldHeadline;
  void bleed;

  return (
    <section>
      {back ? (
        <Link href={back.href} className="-ml-1 mb-3 hidden min-h-10 items-center gap-1.5 sm:inline-flex text-[0.92rem] font-medium text-muted hover:text-ink">
          <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" className="size-4">
            <path fillRule="evenodd" d="M9.78 4.22a.75.75 0 0 1 0 1.06L7.06 8l2.72 2.72a.75.75 0 1 1-1.06 1.06L5.47 8.53a.75.75 0 0 1 0-1.06l3.25-3.25a.75.75 0 0 1 1.06 0Z" clipRule="evenodd" />
          </svg>
          {back.label}
        </Link>
      ) : null}

      {/* Who this is: the name as the page's heading, then the room, rate and rhythm. */}
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="display text-[2.6rem] text-balance sm:text-[3.4rem]">{renter.nama}</h1>
          <ul className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-[0.95rem] text-muted">
            <Fact icon="home">{room}</Fact>
            <Fact icon="money">
              <span>
                <span className="tabular text-ink-2">{formatMoney(renter.tarif_mingguan)}</span> / minggu
              </span>
            </Fact>
            <Fact icon="calendar">Bayar {FREQUENCY_LABEL[renter.frekuensi].toLowerCase()}</Fact>
          </ul>
        </div>
        <StatusBadge status={s.status} oldDebt={old > 0} />
      </div>

      {/* Where they stand: one calendar sheet, the figure under its label strip, the next bill as a date tile. */}
      <div className="slip-in mt-7 overflow-hidden rounded-[4px] border border-line">
        <div className="grid sm:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <div className="min-w-0">
            <div className={`label border-b px-5 py-2.5 sm:px-6 ${owedTone ? "border-late/20 bg-late-soft/60 text-late-ink" : "border-line bg-well/70 text-muted"}`}>
              {headLabel}
            </div>
            <div className="px-5 pt-5 pb-6 sm:px-6">
              <div className={`numeral text-[3.6rem] sm:text-[4.6rem] ${figureTone}`}>{headFigure}</div>
              <div className="mt-3 text-[0.95rem] text-ink-2">{headNote}</div>
            </div>
          </div>
          {s.nextDue && s.status !== "keluar" ? (
            <div className="min-w-0 border-t border-line sm:border-t-0 sm:border-l">
              <div className="label border-b border-line bg-well/70 px-5 py-2.5 text-muted sm:px-6">Tagihan berikutnya</div>
              <div className="flex items-center gap-4 px-5 pt-5 pb-6 sm:px-6">
                <DateTile date={s.nextDue.dueDate} />
                <div className="min-w-0">
                  <div className="numeral text-[1.9rem] text-ink">{s.nextDue.remaining > 0 ? formatMoney(s.nextDue.remaining) : "Sudah dibayar"}</div>
                  <div className="tabular mt-1.5 text-[0.88rem] text-muted">{formatRange(s.nextDue.start, s.nextDue.end, true)}</div>
                </div>
              </div>
            </div>
          ) : null}
        </div>
        {lines ? (
          <ul className="divide-y divide-line border-t border-line text-[0.95rem]">
            {owes && old > 0 ? (
              <li className="flex justify-between gap-3 bg-late-soft/40 px-5 py-3 sm:px-6">
                <span className="font-semibold">Total belum dibayar</span>
                <span className="tabular font-semibold text-late">{formatMoney(s.overdue + old)}</span>
              </li>
            ) : null}
            {s.pendingCount > 0 ? (
              <li className="flex justify-between gap-3 px-5 py-3 sm:px-6">
                <span className="inline-flex items-center gap-2 font-medium text-wait">
                  <span className="size-2.5 rounded-full border-[1.5px] border-dashed border-current" aria-hidden="true" />
                  Menunggu verifikasi
                </span>
                <span className="tabular font-semibold text-ink">{formatMoney(s.pendingAmount)}</span>
              </li>
            ) : null}
            {s.openingOutstanding > 0 ? (
              <li className="flex justify-between gap-3 px-5 py-3 sm:px-6">
                <span className="text-ink-2">Termasuk tunggakan sebelumnya</span>
                <span className="tabular font-semibold text-late">{formatMoney(s.openingOutstanding)}</span>
              </li>
            ) : null}
            {s.oldDebt ? (
              <li className="flex justify-between gap-3 px-5 py-3 sm:px-6">
                <span className="text-ink-2">
                  Tunggakan lama <span className="text-[0.88rem] text-muted">(dicicil terpisah)</span>
                </span>
                <span className="text-right">
                  {s.oldDebt.remaining > 0 ? (
                    <span className="font-semibold text-late">
                      sisa <span className="tabular">{formatMoney(s.oldDebt.remaining)}</span>
                    </span>
                  ) : (
                    <span className="font-semibold text-ok">lunas</span>
                  )}
                  <span className="block text-[0.85rem] text-muted">
                    dibayar <span className="tabular">{formatMoney(s.oldDebt.paid)}</span> dari <span className="tabular">{formatMoney(s.oldDebt.total)}</span>
                  </span>
                </span>
              </li>
            ) : null}
            {renter.tanggal_keluar ? (
              <li className="flex justify-between gap-3 px-5 py-3 sm:px-6">
                <span className="text-ink-2">Tanggal keluar</span>
                <span className="tabular font-semibold text-ink">{formatDate(renter.tanggal_keluar)}</span>
              </li>
            ) : null}
          </ul>
        ) : null}
        {actions ? <div className="space-y-3 border-t border-line bg-well/70 px-5 py-4 sm:px-6">{actions}</div> : null}
      </div>
    </section>
  );
}

/** A single calendar date tile: binding strip, the day as a big numeral, the month beneath. */
export function DateTile({ date, tone = "ink" }: { date: DateStr; tone?: "ink" | "late" }) {
  return (
    <span className="grid w-14 shrink-0 grid-rows-[5px_auto_auto] overflow-hidden rounded-[3px] border-[1.5px] border-ink text-center" aria-hidden="true">
      <span className="bg-late" />
      <span className={`numeral pt-1.5 text-[1.75rem] ${tone === "late" ? "text-late" : "text-ink"}`}>{Number(date.slice(8, 10))}</span>
      <span className="label pb-1.5 text-[0.58rem] text-muted">{monthName(Number(date.slice(5, 7)) - 1)}</span>
    </span>
  );
}

const ICONS = {
  home: "M2.5 7.5 8 3l5.5 4.5M4 6.5V13h8V6.5M6.75 13V9.75h2.5V13",
  money: "M2 4.5h12v7H2zM8 9.75a1.75 1.75 0 1 0 0-3.5 1.75 1.75 0 0 0 0 3.5ZM4.25 6.5v3M11.75 6.5v3",
  calendar: "M2.5 4h11v9.5h-11zM2.5 6.75h11M5.25 2.5V5M10.75 2.5V5",
} as const;

function Fact({ icon, children }: { icon: keyof typeof ICONS; children: ReactNode }) {
  return (
    <li className="flex items-center gap-2">
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" className="size-4 text-faint" aria-hidden="true">
        <path d={ICONS[icon]} />
      </svg>
      {children}
    </li>
  );
}

const WEEK_STYLE: Record<GridWeek["state"], { num: string; text: string; label: string }> = {
  lunas: { num: "text-ink", text: "text-ok", label: "Lunas" },
  sebagian: { num: "text-wait-ink", text: "text-wait", label: "Sebagian" },
  belum: { num: "text-late", text: "text-late", label: "Belum dibayar" },
  berjalan: { num: "text-ink", text: "text-ink-2", label: "Periode berjalan" },
  mendatang: { num: "text-faint", text: "text-muted", label: "Mendatang" },
  gratis: { num: "text-muted", text: "text-muted", label: "Gratis" },
  dibebaskan: { num: "text-ok-ink", text: "text-ok", label: "Dibebaskan" },
  tidak_tinggal: { num: "text-faint", text: "text-muted", label: "Tidak di SB" },
};

interface GridWeek {
  start: DateStr;
  end: DateStr;
  state: Week["state"] | "gratis" | "dibebaskan" | "tidak_tinggal";
  amount: number;
  paid: number;
  /** "dibayar 22 Agu 2025" and, on the admin page, the old sheet's note. */
  detail?: string;
  /** From the old sheet (RiwayatSewa), before the app's billing start. */
  fromSheet?: boolean;
}

/** Old-sheet weeks as grid weeks: only those before the app's own first billed week. */
function historyWeeks(history: (HistoryWeek | FilledHistoryWeek)[], firstBilled: DateStr, showNotes: boolean): GridWeek[] {
  return history
    .filter((h) => h.minggu < firstBilled)
    .map((h) => {
      const cicilan = "dibayar_cicilan" in h ? h.dibayar_cicilan : [];
      const paidText = cicilan.length
        ? `dicicil (tunggakan lama) ${cicilan.map((d) => formatDate(d)).join(", ")}`
        : h.tanggal_bayar
          ? `dibayar ${formatDate(h.tanggal_bayar)}`
          : "";
      const bits = [paidText, showNotes ? h.catatan : ""].filter(Boolean);
      return {
        start: h.minggu,
        end: addDays(h.minggu, 6),
        state: h.status,
        amount: h.tarif,
        paid: h.status === "lunas" ? h.tarif : h.dibayar,
        detail: bits.join(" · ") || undefined,
        fromSheet: true,
      };
    });
}

export function WeekGrid({
  renter,
  status,
  history = [],
  showNotes = false,
}: {
  renter: Renter;
  status: StatusResult;
  /** Old-sheet weeks (RiwayatSewa), shown before the app's billing start; pass them through `applyOldDebtPayments`. */
  history?: (HistoryWeek | FilledHistoryWeek)[];
  /** Show the old sheet's notes (admin only). */
  showNotes?: boolean;
}) {
  const weeks: GridWeek[] = status.weeks.map((w) => ({ ...w }));
  // Free days between move-in and the first billed Monday (§4.1). Not shown for
  // renters entered at go-live with an earlier move-in date (§9).
  if (renter.tanggal_masuk < renter.mulai_tagih && nextMondayOnOrAfter(renter.tanggal_masuk) === renter.mulai_tagih) {
    weeks.unshift({
      start: renter.tanggal_masuk,
      end: addDays(renter.mulai_tagih, -1),
      state: "gratis",
      amount: 0,
      paid: 0,
    });
  }

  const firstBilled = weeks[0]?.start ?? renter.mulai_tagih;
  const old = historyWeeks(history, firstBilled < renter.mulai_tagih ? firstBilled : renter.mulai_tagih, showNotes);
  weeks.unshift(...old);

  const byMonth = new Map<string, GridWeek[]>();
  for (const w of weeks) {
    const key = w.end.slice(0, 7); // month of the week's Sunday
    if (!byMonth.has(key)) byMonth.set(key, []);
    byMonth.get(key)!.push(w);
  }
  const months = [...byMonth.entries()].reverse(); // newest first

  const today = mondayToday(status);
  // About four months: the tiles stay a readable size; "Lihat semua minggu" has the rest.
  const strip = weeks.filter((w) => w.start <= today).slice(-16);

  return (
    <section>
      <SectionTitle
        sub={`Satu kotak = satu minggu (Senin – Minggu). Ketuk kotak untuk melihat detail.${
          old.length ? ` Minggu sebelum ${formatDate(renter.mulai_tagih)} dari catatan lama (sheet).` : ""
        }`}
      >
        Pembayaran per minggu
      </SectionTitle>
      <WeekStrip weeks={strip} />
      <details className="group mt-5 border-t border-line pt-2">
        <summary className="cursor-pointer list-none text-[0.92rem] font-semibold text-ink hover:underline [&::-webkit-details-marker]:hidden">
          <span className="inline-flex min-h-11 items-center gap-1.5">
            <span className="group-open:hidden">Lihat semua minggu</span>
            <span className="hidden group-open:inline">Sembunyikan</span>
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className="size-4 transition-transform group-open:rotate-180" aria-hidden="true">
              <path d="M4 6l4 4 4-4" />
            </svg>
          </span>
        </summary>
      <div className="mt-5 space-y-8">
        {months.map(([key, ws]) => {
          const [y, m] = key.split("-").map(Number);
          return (
            <div key={key}>
              <h3 className="display mb-3 flex items-baseline gap-2 border-b-[1.5px] border-ink pb-2 text-[1.3rem]">
                {monthNameLong(m - 1)} <span className="text-muted">{y}</span>
              </h3>
              <ul className="grid grid-cols-2 gap-px overflow-hidden rounded-[4px] border border-line bg-line sm:grid-cols-3 lg:grid-cols-4">
                {[...ws].reverse().map((w) => {
                  const st = WEEK_STYLE[w.state];
                  return (
                    <li key={w.start} className="bg-surface px-3 py-3">
                      <div className="flex items-start justify-between gap-2">
                        <span className={`numeral text-[1.6rem] ${st.num}`}>{Number(w.start.slice(8, 10))}</span>
                        <span className={`mt-1 size-3 shrink-0 rounded-[2px] ${STRIP_STYLE[w.state].block}`} aria-hidden="true" />
                      </div>
                      <div className="tabular mt-1 text-[0.78rem] text-muted">{formatRange(w.start, w.end)}</div>
                      <div className={`mt-1.5 text-[0.85rem] font-semibold ${st.text}`}>{st.label}</div>
                      {w.state === "sebagian" ? (
                        <div className="tabular text-[0.82rem] text-ink-2">
                          {formatMoney(w.paid)} dari {formatMoney(w.amount)}
                        </div>
                      ) : w.state !== "gratis" && w.state !== "tidak_tinggal" ? (
                        <div className="tabular text-[0.82rem] text-ink-2">{formatMoney(w.amount)}</div>
                      ) : null}
                      {w.detail ? <div className="mt-1 text-[0.75rem] text-muted [overflow-wrap:anywhere]">{w.detail}</div> : null}
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
        {months.length === 0 ? <p className="text-muted">Belum ada minggu yang ditagih.</p> : null}
      </div>
      </details>
    </section>
  );
}

/** Monday of the current week, derived from the engine's weeks (the "berjalan" one, else the last past one). */
function mondayToday(status: StatusResult): DateStr {
  // The latest week that has started: a monthly period runs several weeks, all "berjalan".
  const past = status.weeks.filter((w) => w.state !== "mendatang");
  return past.length ? past[past.length - 1].start : (status.weeks[0]?.start ?? "9999-12-31");
}

/** Payment list (after Stripe's invoice rows): icon, what and when, amount on the right. */
/** Payments printed like passbook lines: date, what it was, amount. A cancelled payment stays, struck through. */
export function PaymentHistory({ payments, showStatus = true }: { payments: Payment[]; showStatus?: boolean }) {
  const cancelled = (p: Payment) => p.status === "ditolak" && !!p.disetujui_pada && !p.catatan.includes("digabung kembali");
  const list = payments
    .filter((p) => p.status !== "ditolak" || cancelled(p))
    .sort((a, b) => b.tanggal_bayar.localeCompare(a.tanggal_bayar) || b.dibuat_pada.localeCompare(a.dibuat_pada));
  const counted = list.filter((p) => p.status !== "ditolak").length;
  return (
    <section className="slip overflow-hidden">
      <div className="flex items-baseline justify-between gap-3 border-b-[1.5px] border-ink px-5 pt-5 pb-3">
        <h2 className="display text-[1.45rem] text-ink">Buku pembayaran</h2>
        <span className="text-[0.85rem] text-muted">
          <span className="tabular">{counted}</span> pembayaran
        </span>
      </div>
      {list.length === 0 ? (
        <p className="px-5 py-6 text-muted">Belum ada pembayaran.</p>
      ) : (
        <ul className="divide-y divide-line">
          {list.map((p) => {
            const off = p.status === "ditolak";
            return (
              <li key={p.id} className={`flex items-center gap-4 px-5 py-3.5 ${off ? "text-muted" : ""}`}>
                <span className="grid w-11 shrink-0 place-items-center rounded-[3px] border border-line-strong py-1 text-center">
                  <span className={`numeral text-[1.3rem] ${off ? "text-muted" : "text-ink"}`}>{Number(p.tanggal_bayar.slice(8, 10))}</span>
                  <span className="label text-[0.55rem] text-muted" title={p.tanggal_bayar.slice(0, 4)}>
                    {monthName(Number(p.tanggal_bayar.slice(5, 7)) - 1)}
                  </span>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{p.untuk === "utang_lama" ? "Cicilan tunggakan lama" : "Sewa"}</span>
                  <span className="block text-[0.85rem] text-muted">
                    {p.metode === "tunai" ? "Tunai" : "Transfer"}
                    {off ? <span className="font-semibold text-late"> · Dibatalkan</span> : null}
                  </span>
                  {showStatus && p.status === "menunggu" ? (
                    <span className="mt-1 block">
                      <StatusBadge status="menunggu" />
                    </span>
                  ) : null}
                </span>
                <span className={`numeral shrink-0 text-[1.45rem] ${off ? "line-through" : p.status === "menunggu" ? "text-wait" : "text-ok"}`}>
                  {formatMoney(p.jumlah)}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
