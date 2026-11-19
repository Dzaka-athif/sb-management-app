import type { StatusResult, Week } from "@/lib/billing/engine";
import { addDays, nextMondayOnOrAfter, type DateStr } from "@/lib/dates";
import type { FilledHistoryWeek } from "@/lib/history";
import { formatDate, formatMoney, formatRange, monthName } from "@/lib/format";
import { FREQUENCY_LABEL, type HistoryWeek, type Payment, type Renter } from "@/lib/types";
import type { ReactNode } from "react";
import { Card, SectionTitle, StatusBadge } from "./ui";
import { WeekStrip } from "./WeekStrip";

/** Name, status and the one number that matters (after DoorLoop's "current balance due"). */
export function StatusBlock({ renter, status, room }: { renter: Renter; status: StatusResult; room: string }) {
  const s = status;
  const owes = s.overdue > 0;
  // Old arrears are unpaid rent too: when there is nothing new overdue, they are the headline.
  const old = s.oldDebt?.remaining ?? 0;
  const oldHeadline = !owes && old > 0;
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{renter.nama}</h1>
        <StatusBadge status={s.status} oldDebt={old > 0} />
      </div>
      <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-ink-2">
        <Fact icon="home">{room}</Fact>
        <Fact icon="money">{formatMoney(renter.tarif_mingguan)}/minggu</Fact>
        <Fact icon="calendar">Bayar {FREQUENCY_LABEL[renter.frekuensi].toLowerCase()}</Fact>
      </ul>

      <div className="overflow-hidden rounded-xl border border-line bg-white">
        <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-end sm:justify-between sm:p-6">
          <div className="min-w-0">
            <div className="text-sm text-muted">
              {owes ? (old > 0 ? "Belum dibayar (sewa berjalan)" : "Belum dibayar") : oldHeadline ? "Tunggakan lama" : s.status === "keluar" ? "Status" : "Lunas sampai"}
            </div>
            <div className={`tabular mt-1 text-4xl font-semibold tracking-tight ${owes || oldHeadline ? "text-late" : "text-ink"}`}>
              {owes
                ? formatMoney(s.overdue)
                : oldHeadline
                  ? formatMoney(old)
                  : s.status === "keluar"
                    ? "Sudah keluar"
                    : s.paidUntil
                      ? formatDate(s.paidUntil)
                      : "–"}
            </div>
            <div className="mt-1 text-muted">
              {owes
                ? `${s.overdueWeeks} minggu${s.overdueRange ? ` · ${formatRange(s.overdueRange.start, s.overdueRange.end, true)}` : ""}`
                : oldHeadline
                  ? s.status === "keluar"
                    ? `Sudah keluar${renter.tanggal_keluar ? ` ${formatDate(renter.tanggal_keluar)}` : ""} · tidak ada tunggakan baru`
                    : s.paidUntil
                      ? `Sewa berjalan lunas s/d ${formatDate(s.paidUntil)} · tidak ada tunggakan baru`
                      : "Tidak ada tunggakan baru"
                  : s.credit > 0
                    ? `Kredit ${formatMoney(s.credit)} untuk minggu berikutnya`
                    : "Tidak ada tunggakan"}
            </div>
          </div>
          {s.nextDue && s.status !== "keluar" ? (
            <div className="rounded-lg bg-paper px-4 py-3 sm:text-right">
              <div className="text-sm text-muted">Tagihan berikutnya</div>
              <div className="tabular font-semibold">
                {s.nextDue.remaining > 0 ? `${formatMoney(s.nextDue.remaining)} · ${formatDate(s.nextDue.dueDate)}` : "Sudah dibayar"}
              </div>
              <div className="text-sm text-muted">{formatRange(s.nextDue.start, s.nextDue.end, true)}</div>
            </div>
          ) : null}
        </div>
        {s.pendingCount > 0 || s.openingOutstanding > 0 || renter.tanggal_keluar || s.oldDebt ? (
          <ul className="divide-y divide-line border-t border-line text-[0.95rem]">
            {owes && old > 0 ? (
              <li className="flex justify-between gap-3 bg-late-soft/40 px-5 py-2.5 sm:px-6">
                <span className="font-medium">Total belum dibayar</span>
                <span className="tabular font-semibold text-late">{formatMoney(s.overdue + old)}</span>
              </li>
            ) : null}
            {s.pendingCount > 0 ? (
              <li className="flex justify-between gap-3 px-5 py-2.5 sm:px-6">
                <span className="text-wait-ink">Menunggu verifikasi</span>
                <span className="tabular font-medium">{formatMoney(s.pendingAmount)}</span>
              </li>
            ) : null}
            {s.openingOutstanding > 0 ? (
              <li className="flex justify-between gap-3 px-5 py-2.5 sm:px-6">
                <span className="text-muted">Termasuk tunggakan sebelumnya</span>
                <span className="tabular font-medium text-late">{formatMoney(s.openingOutstanding)}</span>
              </li>
            ) : null}
            {s.oldDebt ? (
              <li className="flex justify-between gap-3 px-5 py-2.5 sm:px-6">
                <span className="text-muted">
                  Tunggakan lama <span className="text-sm">(dicicil terpisah)</span>
                </span>
                <span className="tabular text-right font-medium">
                  {s.oldDebt.remaining > 0 ? (
                    <span className="text-late">sisa {formatMoney(s.oldDebt.remaining)}</span>
                  ) : (
                    <span className="text-ok">lunas</span>
                  )}
                  <span className="block text-sm font-normal text-muted">
                    dibayar {formatMoney(s.oldDebt.paid)} dari {formatMoney(s.oldDebt.total)}
                  </span>
                </span>
              </li>
            ) : null}
            {renter.tanggal_keluar ? (
              <li className="flex justify-between gap-3 px-5 py-2.5 sm:px-6">
                <span className="text-muted">Tanggal keluar</span>
                <span className="font-medium">{formatDate(renter.tanggal_keluar)}</span>
              </li>
            ) : null}
          </ul>
        ) : null}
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
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" className="size-4 text-muted" aria-hidden="true">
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
    <Card>
      <SectionTitle
        sub={`Satu kotak = satu minggu (Senin – Minggu). Ketuk kotak untuk melihat detail.${
          old.length ? ` Minggu sebelum ${formatDate(renter.mulai_tagih)} dari catatan lama (sheet).` : ""
        }`}
      >
        Pembayaran per minggu
      </SectionTitle>
      <WeekStrip weeks={strip} />
      <details className="group mt-5 border-t border-line pt-4">
        <summary className="cursor-pointer list-none font-medium text-ink-2 hover:text-ink">
          <span className="group-open:hidden">Lihat semua minggu ▾</span>
          <span className="hidden group-open:inline">Sembunyikan ▴</span>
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
                    <li key={w.start} className={`rounded-lg px-3 py-2.5 ${st.cls}`}>
                      <div className="text-sm font-semibold text-ink">{formatRange(w.start, w.end)}</div>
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
    </Card>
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
export function PaymentHistory({ payments, showStatus = true }: { payments: Payment[]; showStatus?: boolean }) {
  const list = payments
    .filter((p) => p.status !== "ditolak")
    .sort((a, b) => b.tanggal_bayar.localeCompare(a.tanggal_bayar) || b.dibuat_pada.localeCompare(a.dibuat_pada));
  return (
    <section className="overflow-hidden rounded-xl border border-line bg-white">
      <div className="flex items-baseline justify-between gap-3 border-b border-line px-5 py-3.5">
        <h2 className="font-semibold">Riwayat pembayaran</h2>
        <span className="text-sm text-muted">{list.length} pembayaran</span>
      </div>
      {list.length === 0 ? (
        <p className="px-5 py-6 text-muted">Belum ada pembayaran.</p>
      ) : (
        <ul className="divide-y divide-line">
          {list.map((p) => (
            <li key={p.id} className="flex items-center gap-3 px-5 py-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-ok-soft text-ok-ink" aria-hidden="true">
                <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className="size-4">
                  <path d={p.metode === "tunai" ? ICONS.money : "M8 2.5v8M4.5 7 8 10.5 11.5 7M3 13.5h10"} />
                </svg>
              </span>
              <div className="min-w-0 flex-1">
                <div className="font-medium">
                  {p.untuk === "utang_lama" ? "Tunggakan lama · " : ""}
                  {p.metode === "tunai" ? "Tunai" : "Transfer"}
                </div>
                <div className="text-sm text-muted">{formatDate(p.tanggal_bayar)}</div>
              </div>
              <div className="text-right">
                <div className="tabular font-semibold">{formatMoney(p.jumlah)}</div>
                {showStatus && p.status === "menunggu" ? <StatusBadge status="menunggu" /> : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
