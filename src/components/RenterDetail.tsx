import type { StatusResult, Week } from "@/lib/billing/engine";
import { addDays, nextMondayOnOrAfter, type DateStr } from "@/lib/dates";
import type { FilledHistoryWeek } from "@/lib/history";
import { formatDate, formatMoney, formatRange, monthName } from "@/lib/format";
import { FREQUENCY_LABEL, type HistoryWeek, type Payment, type Renter } from "@/lib/types";
import Link from "next/link";
import type { ReactNode } from "react";
import { SectionTitle, StatusBadge } from "./ui";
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

  return (
    <section>
      {/* The passbook cover: who this is. Its stitched edge sits under the slip. */}
      <div
        className={`renter-cover stitch bg-sampul text-sampul-ink ${
          bleed === "page" ? "-mx-4 -mt-6 sm:-mt-9 sm:mx-[calc(50%-50vw)]" : "-mx-4 sm:mx-0 lg:-mt-9"
        }`}
      >
        <div className={`pt-3 pb-20 ${bleed === "page" ? "mx-auto max-w-6xl px-4" : "px-4 sm:px-6"}`}>
          {back ? (
            <Link href={back.href} className="mb-2 inline-flex min-h-11 items-center gap-1.5 font-medium text-sampul-muted hover:text-sampul-ink">
              <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" className="size-4">
                <path fillRule="evenodd" d="M9.78 4.22a.75.75 0 0 1 0 1.06L7.06 8l2.72 2.72a.75.75 0 1 1-1.06 1.06L5.47 8.53a.75.75 0 0 1 0-1.06l3.25-3.25a.75.75 0 0 1 1.06 0Z" clipRule="evenodd" />
              </svg>
              {back.label}
            </Link>
          ) : null}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <h1 className="text-[1.9rem] leading-tight font-bold tracking-tight sm:text-4xl">{renter.nama}</h1>
            <span className="rounded-[5px] bg-slip/95 p-0.5">
              <StatusBadge status={s.status} oldDebt={old > 0} />
            </span>
          </div>
          <ul className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1.5 text-[1.05rem] text-sampul-muted">
            <Fact icon="home">{room}</Fact>
            <Fact icon="money">
              <span>
                <span className="tabular">{formatMoney(renter.tarif_mingguan)}</span>/minggu
              </span>
            </Fact>
            <Fact icon="calendar">Bayar {FREQUENCY_LABEL[renter.frekuensi].toLowerCase()}</Fact>
          </ul>
        </div>
      </div>

      {/* The saldo slip, lifted off the cover's edge: where they stand. */}
      <div className="slip slip-in relative -mt-14 max-w-3xl sm:mx-6">
        <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-end sm:gap-10 sm:p-6">
          <div className="min-w-0">
            <div className="font-semibold text-ink-2">{headLabel}</div>
            <div className={`tabular mt-1 text-[2.6rem] leading-none font-bold sm:text-5xl ${figureTone}`}>{headFigure}</div>
            <div className="mt-2 text-[1.05rem] text-ink-2">{headNote}</div>
          </div>
          {s.nextDue && s.status !== "keluar" ? (
            <div className="border-t border-dashed border-line-strong pt-3 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-10">
              <div className="font-medium text-ink-2">Tagihan berikutnya</div>
              <div className="tabular text-lg font-bold text-figure">
                {s.nextDue.remaining > 0 ? `${formatMoney(s.nextDue.remaining)} · ${formatDate(s.nextDue.dueDate)}` : "Sudah dibayar"}
              </div>
              <div className="text-[0.95rem] text-muted">{formatRange(s.nextDue.start, s.nextDue.end, true)}</div>
            </div>
          ) : null}
        </div>
        {lines ? (
          <ul className="divide-y divide-line border-t border-line">
            {owes && old > 0 ? (
              <li className="flex justify-between gap-3 bg-late-soft/50 px-5 py-3 sm:px-6">
                <span className="font-semibold">Total belum dibayar</span>
                <span className="tabular font-bold text-late">{formatMoney(s.overdue + old)}</span>
              </li>
            ) : null}
            {s.pendingCount > 0 ? (
              <li className="flex justify-between gap-3 px-5 py-3 sm:px-6">
                <span className="font-medium text-wait-ink">Menunggu verifikasi</span>
                <span className="tabular font-semibold text-figure">{formatMoney(s.pendingAmount)}</span>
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
                  Tunggakan lama <span className="text-[0.95rem] text-muted">(dicicil terpisah)</span>
                </span>
                <span className="text-right">
                  {s.oldDebt.remaining > 0 ? (
                    <span className="font-semibold text-late">
                      sisa <span className="tabular font-bold">{formatMoney(s.oldDebt.remaining)}</span>
                    </span>
                  ) : (
                    <span className="font-semibold text-ok">lunas</span>
                  )}
                  <span className="block text-[0.95rem] text-muted">
                    dibayar <span className="tabular">{formatMoney(s.oldDebt.paid)}</span> dari <span className="tabular">{formatMoney(s.oldDebt.total)}</span>
                  </span>
                </span>
              </li>
            ) : null}
            {renter.tanggal_keluar ? (
              <li className="flex justify-between gap-3 px-5 py-3 sm:px-6">
                <span className="text-ink-2">Tanggal keluar</span>
                <span className="tabular font-semibold text-figure">{formatDate(renter.tanggal_keluar)}</span>
              </li>
            ) : null}
          </ul>
        ) : null}
        {actions ? <div className="space-y-3 border-t border-line-strong bg-paper px-5 py-4 sm:px-6">{actions}</div> : null}
      </div>
    </section>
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
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" className="size-4 opacity-80" aria-hidden="true">
        <path d={ICONS[icon]} />
      </svg>
      {children}
    </li>
  );
}

const WEEK_STYLE: Record<GridWeek["state"], { cls: string; dot: string; label: string }> = {
  lunas: { cls: "bg-ok-soft text-ok", dot: "bg-ok", label: "Lunas" },
  sebagian: { cls: "bg-wait-soft text-wait", dot: "bg-wait", label: "Sebagian" },
  belum: { cls: "bg-late-soft text-late", dot: "bg-late", label: "Belum dibayar" },
  berjalan: { cls: "bg-white text-ink ring-1 ring-inset ring-line-strong", dot: "bg-white ring-1 ring-line-strong", label: "Minggu berjalan" },
  mendatang: { cls: "bg-white text-muted ring-1 ring-inset ring-line", dot: "bg-white ring-1 ring-line", label: "Mendatang" },
  gratis: { cls: "bg-out-soft text-out", dot: "bg-out/40", label: "Gratis" },
  dibebaskan: { cls: "bg-ok-soft text-ok ring-1 ring-inset ring-ok-block", dot: "bg-ok", label: "Dibebaskan" },
  tidak_tinggal: { cls: "bg-paper text-muted ring-1 ring-inset ring-line", dot: "bg-paper ring-1 ring-line", label: "Tidak di SB" },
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
  const strip = weeks.filter((w) => w.start <= today).slice(-26);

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
      <details className="group mt-4 border-t border-line-strong pt-2">
        <summary className="cursor-pointer list-none font-semibold text-sampul hover:underline [&::-webkit-details-marker]:hidden">
          <span className="inline-flex min-h-11 items-center gap-1.5">
            <span className="group-open:hidden">Lihat semua minggu</span>
            <span className="hidden group-open:inline">Sembunyikan</span>
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className="size-4 transition-transform group-open:rotate-180" aria-hidden="true">
              <path d="M4 6l4 4 4-4" />
            </svg>
          </span>
        </summary>
      <div className="mt-5 space-y-6">
        {months.map(([key, ws]) => {
          const [y, m] = key.split("-").map(Number);
          return (
            <div key={key}>
              <h3 className="mb-2 text-sm font-medium tracking-wide text-muted uppercase">
                {monthName(m - 1)} {y}
              </h3>
              <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                {[...ws].reverse().map((w) => {
                  const st = WEEK_STYLE[w.state];
                  return (
                    <li key={w.start} className={`rounded-md px-3 py-2.5 ${st.cls}`}>
                      <div className="tabular text-sm font-bold text-ink">{formatRange(w.start, w.end)}</div>
                      <div className="text-sm font-medium">{st.label}</div>
                      {w.state === "sebagian" ? (
                        <div className="tabular text-sm">
                          {formatMoney(w.paid)} dari {formatMoney(w.amount)}
                        </div>
                      ) : w.state !== "gratis" && w.state !== "tidak_tinggal" ? (
                        <div className="tabular text-sm opacity-80">{formatMoney(w.amount)}</div>
                      ) : null}
                      {w.detail ? <div className="mt-0.5 text-xs text-ink-2 [overflow-wrap:anywhere]">{w.detail}</div> : null}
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
  const running = status.weeks.find((w) => w.state === "berjalan");
  if (running) return running.start;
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
      <div className="flex items-baseline justify-between gap-3 border-b border-line-strong px-5 py-4">
        <h2 className="text-lg font-bold text-sampul">Buku pembayaran</h2>
        <span className="text-[0.95rem] text-muted">{counted} pembayaran</span>
      </div>
      {list.length === 0 ? (
        <p className="px-5 py-6 text-ink-2">Belum ada pembayaran.</p>
      ) : (
        <table className="w-full text-left">
          <thead className="border-b border-line-strong bg-paper text-[0.8rem] tracking-wider text-muted uppercase">
            <tr>
              <th className="py-2 pr-2 pl-5 font-semibold">Tanggal</th>
              <th className="border-l border-line px-3 py-2 font-semibold">Keterangan</th>
              <th className="border-l border-line py-2 pr-5 pl-2 text-right font-semibold">Jumlah</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {list.map((p) => {
              const off = p.status === "ditolak";
              return (
                <tr key={p.id} className={off ? "text-muted" : undefined}>
                  <td className="tabular w-[6.5rem] py-3 pr-2 pl-5 align-top text-[0.95rem] whitespace-nowrap text-figure">
                    {formatDate(p.tanggal_bayar).replace(/ \d{4}$/, "")}
                    <span className="block text-[0.8rem] text-muted">{p.tanggal_bayar.slice(0, 4)}</span>
                  </td>
                  <td className="border-l border-line px-3 py-3 align-top">
                    <div className="font-medium">
                      {p.untuk === "utang_lama" ? "Cicilan tunggakan lama" : "Sewa"}
                      <span className="font-normal text-ink-2"> · {p.metode === "tunai" ? "tunai" : "transfer"}</span>
                    </div>
                    {off ? <div className="text-[0.95rem] font-semibold text-late">Dibatalkan</div> : null}
                    {showStatus && p.status === "menunggu" ? (
                      <div className="mt-1">
                        <StatusBadge status="menunggu" />
                      </div>
                    ) : null}
                  </td>
                  <td className={`tabular border-l border-line py-3 pr-5 pl-2 text-right align-top text-[1.05rem] font-bold ${off ? "line-through" : "text-figure"}`}>
                    {formatMoney(p.jumlah)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}
