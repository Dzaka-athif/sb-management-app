import type { StatusResult, Week } from "@/lib/billing/engine";
import { addDays, nextMondayOnOrAfter, type DateStr } from "@/lib/dates";
import { formatDate, formatMoney, formatRange, monthName } from "@/lib/format";
import { FREQUENCY_LABEL, type Payment, type Renter } from "@/lib/types";
import { Card, StatusBadge } from "./ui";

export function StatusBlock({ renter, status, room }: { renter: Renter; status: StatusResult; room: string }) {
  const s = status;
  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{renter.nama}</h1>
          <p className="text-muted">
            {room} · {formatMoney(renter.tarif_mingguan)}/minggu · {FREQUENCY_LABEL[renter.frekuensi]}
          </p>
        </div>
        <StatusBadge
          status={s.status}
          detail={s.status === "terlambat" ? `${formatMoney(s.overdue)}, ${s.overdueWeeks} minggu` : undefined}
        />
      </div>
      <dl className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Item label="Lunas s/d" value={s.paidUntil ? formatDate(s.paidUntil) : "Belum ada"} />
        <Item
          label="Tunggakan"
          value={s.overdue > 0 ? `${formatMoney(s.overdue)} (${s.overdueWeeks} minggu)` : "Tidak ada"}
          tone={s.overdue > 0 ? "late" : "ok"}
        />
        {s.credit > 0 ? <Item label="Kredit" value={formatMoney(s.credit)} tone="ok" /> : null}
        {s.nextDue ? (
          <Item
            label="Tagihan berikutnya"
            value={
              s.nextDue.remaining > 0
                ? `${formatMoney(s.nextDue.remaining)} · jatuh tempo ${formatDate(s.nextDue.dueDate)}`
                : `Sudah dibayar (periode s/d ${formatDate(s.nextDue.end)})`
            }
            hint={`Periode ${formatRange(s.nextDue.start, s.nextDue.end, true)}`}
          />
        ) : null}
        {s.pendingCount > 0 ? (
          <Item label="Menunggu verifikasi" value={formatMoney(s.pendingAmount)} tone="wait" />
        ) : null}
        {s.openingOutstanding > 0 ? (
          <Item label="Tunggakan sebelumnya (saldo awal)" value={formatMoney(s.openingOutstanding)} tone="late" />
        ) : null}
        {renter.tanggal_keluar ? <Item label="Tanggal keluar" value={formatDate(renter.tanggal_keluar)} /> : null}
      </dl>
    </Card>
  );
}

function Item({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: "late" | "ok" | "wait";
}) {
  const color = tone === "late" ? "text-late" : tone === "ok" ? "text-ok" : tone === "wait" ? "text-wait" : "";
  return (
    <div className="rounded-xl bg-paper p-3">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className={`tabular text-lg font-semibold ${color}`}>{value}</dd>
      {hint ? <dd className="text-sm text-muted">{hint}</dd> : null}
    </div>
  );
}

const WEEK_STYLE: Record<Week["state"] | "gratis", { cls: string; label: string }> = {
  lunas: { cls: "bg-ok-soft border-ok/30 text-ok", label: "Lunas" },
  sebagian: { cls: "bg-wait-soft border-wait/30 text-wait", label: "Sebagian" },
  belum: { cls: "bg-late-soft border-late/30 text-late", label: "Belum dibayar" },
  berjalan: { cls: "bg-white border-line text-ink", label: "Minggu berjalan" },
  mendatang: { cls: "bg-white border-dashed border-line text-muted", label: "Mendatang" },
  gratis: { cls: "bg-out-soft border-line text-out", label: "Gratis" },
};

interface GridWeek {
  start: DateStr;
  end: DateStr;
  state: Week["state"] | "gratis";
  amount: number;
  paid: number;
}

export function WeekGrid({ renter, status }: { renter: Renter; status: StatusResult }) {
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

  const byMonth = new Map<string, GridWeek[]>();
  for (const w of weeks) {
    const key = w.end.slice(0, 7); // month of the week's Sunday
    if (!byMonth.has(key)) byMonth.set(key, []);
    byMonth.get(key)!.push(w);
  }
  const months = [...byMonth.entries()].reverse(); // newest first

  return (
    <Card>
      <h2 className="mb-1 text-lg font-bold">Pembayaran per minggu</h2>
      <p className="mb-3 text-sm text-muted">Senin – Minggu. Terbaru di atas.</p>
      <Legend />
      <div className="mt-3 space-y-4">
        {months.map(([key, ws]) => {
          const [y, m] = key.split("-").map(Number);
          return (
            <div key={key}>
              <h3 className="mb-2 font-semibold">
                {monthName(m - 1)} {y}
              </h3>
              <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                {[...ws].reverse().map((w) => {
                  const st = WEEK_STYLE[w.state];
                  return (
                    <li key={w.start} className={`rounded-xl border p-2 ${st.cls}`}>
                      <div className="text-sm font-semibold text-ink">{formatRange(w.start, w.end)}</div>
                      <div className="text-sm">{st.label}</div>
                      {w.state === "sebagian" ? (
                        <div className="tabular text-sm">
                          {formatMoney(w.paid)} dari {formatMoney(w.amount)}
                        </div>
                      ) : w.state !== "gratis" ? (
                        <div className="tabular text-sm opacity-80">{formatMoney(w.amount)}</div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
        {months.length === 0 ? <p className="text-muted">Belum ada minggu yang ditagih.</p> : null}
      </div>
    </Card>
  );
}

function Legend() {
  const items: (keyof typeof WEEK_STYLE)[] = ["lunas", "sebagian", "belum", "berjalan", "gratis"];
  return (
    <ul className="flex flex-wrap gap-2 text-sm">
      {items.map((k) => (
        <li key={k} className={`rounded-full border px-2 py-0.5 ${WEEK_STYLE[k].cls}`}>
          {WEEK_STYLE[k].label}
        </li>
      ))}
    </ul>
  );
}

export function PaymentHistory({ payments, showStatus = true }: { payments: Payment[]; showStatus?: boolean }) {
  const list = payments
    .filter((p) => p.status !== "ditolak")
    .sort((a, b) => b.tanggal_bayar.localeCompare(a.tanggal_bayar) || b.dibuat_pada.localeCompare(a.dibuat_pada));
  return (
    <Card>
      <h2 className="mb-3 text-lg font-bold">Riwayat pembayaran</h2>
      {list.length === 0 ? (
        <p className="text-muted">Belum ada pembayaran.</p>
      ) : (
        <ul className="divide-y divide-line">
          {list.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-3 py-2">
              <div>
                <div className="font-semibold">{formatDate(p.tanggal_bayar)}</div>
                <div className="text-sm text-muted">{p.metode === "tunai" ? "Tunai" : "Transfer"}</div>
              </div>
              <div className="text-right">
                <div className="tabular text-lg font-semibold">{formatMoney(p.jumlah)}</div>
                {showStatus && p.status === "menunggu" ? (
                  <div className="text-sm font-semibold text-wait">Menunggu verifikasi</div>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

