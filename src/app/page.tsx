import Link from "next/link";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { DateTile } from "@/components/RenterDetail";
import { DateLine } from "@/components/ui";
import { isAdmin } from "@/lib/auth";
import { getSnapshotCached } from "@/lib/db/cached";
import { todaySydney } from "@/lib/dates";
import { formatMoney } from "@/lib/format";
import { answersToday, readAsisten } from "@/lib/asisten/store";
import { getPiketCached } from "@/lib/piket/cached";
import { nextPiket, nextPiketTeam } from "@/lib/piket/next";
import { buildOverview } from "@/lib/view";

export const metadata = { title: { absolute: "Sabilillah Sydney" } };

/**
 * Landing page: a short chooser on the shell's left edge. A heading with today's date (Masehi
 * and Hijriah), a pointer for renters who land here instead of on their own
 * page, then one row per section with its live status: under the title on a
 * phone, in a column of its own from 768px, as on the overview.
 */
export default function HomePage() {
  return (
    <div className="sm:pt-2">
      <h1 className="display text-[2.25rem] text-balance sm:text-[3.3rem]">
        Assalamualaikum wr wb.
      </h1>
      <div className="mt-2.5 text-[0.95rem] text-muted">
        <Suspense fallback={<span>&nbsp;</span>}>
          <Today />
        </Suspense>
      </div>
      <p className="mt-4 text-pretty text-ink-2">
        Pilih bagian yang ingin dibuka: sewa Rumah Sabilillah, piket masjid, atau asisten WhatsApp.
      </p>

      <p className="mt-1.5 text-pretty text-ink-2">
        Penyewa? Status Anda ada di link dari pesan WhatsApp, atau lihat{" "}
        <Link
          href="/sb-management"
          className="-my-2.5 inline-block py-2.5 font-medium text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink"
        >
          ringkasan sewa
        </Link>
        .
      </p>

      <ul className="mt-8 border-t-[1.5px] border-ink">
        <Door
          href="/sb-management"
          title="Rumah Sabilillah"
          description="Status sewa SB3 & SB7, pembayaran dan admin penyewa."
          status={
            <Suspense fallback={<StatusBlank />}>
              <RentStatus />
            </Suspense>
          }
        />
        <Door
          href="/announcements"
          title="Piket & Pengumuman"
          description="Jadwal khotbah, piket Jumatan dan piket bersih masjid."
          status={
            <Suspense fallback={<StatusBlank tall />}>
              <PiketStatus />
            </Suspense>
          }
          adminOnly
        />
        <Door
          href="/asisten"
          title="Asisten WhatsApp"
          description="Asisten di grup WhatsApp: pengumuman, jadwal dan catatan."
          status={
            <Suspense fallback={<StatusBlank />}>
              <AsistenStatus />
            </Suspense>
          }
          adminOnly
        />
      </ul>
    </div>
  );
}

/** Today as on the overview: "Sabtu, 12 Des 2026 | 3 Rajab 1448 H", read at request time (Sydney). */
async function Today() {
  await connection();
  return <DateLine date={todaySydney()} />;
}

function Door({
  href,
  title,
  description,
  status,
  adminOnly = false,
}: {
  href: string;
  title: string;
  description: string;
  /** The section's live state: the figure that matters, then a quiet note. Brings its own top margin for the phone layout. */
  status: ReactNode;
  adminOnly?: boolean;
}) {
  return (
    <li>
      <Link
        href={href}
        className="group block border-b border-line py-6 transition-[border-color,box-shadow] hover:border-ink focus-visible:border-ink focus-visible:shadow-[inset_0_-2px_0_var(--color-ink)] focus-visible:outline-none! sm:py-7 md:grid md:grid-cols-[minmax(0,1fr)_17rem] md:items-center md:gap-x-10 lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_24rem]"
      >
        <span className="block min-w-0">
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="display inline-flex items-center gap-2 text-[1.9rem] sm:text-[2.2rem]">
              {title}
              <svg
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="size-5 text-muted transition-[color,transform] duration-300 ease-(--ease-out-expo) group-hover:translate-x-1 group-hover:text-ink group-focus-visible:translate-x-1 group-focus-visible:text-ink motion-reduce:transition-none"
                aria-hidden="true"
              >
                <path d="M3 8h10M9 4l4 4-4 4" />
              </svg>
            </span>
          </span>
          <span className="mt-1.5 block text-pretty text-ink-2">
            {description}
            {adminOnly ? (
              <Suspense fallback={null}>
                <AdminOnlyTag />
              </Suspense>
            ) : null}
          </span>
        </span>
        {status}
      </Link>
    </li>
  );
}

/** "Khusus pengurus": shown to visitors who are not signed in; a signed-in pengurus doesn't need telling. */
async function AdminOnlyTag() {
  if (await isAdmin()) return null;
  return (
    <span className="whitespace-nowrap text-muted">
      {" "}
      <span className="text-faint">·</span>{" "}
      <svg
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="inline size-3.5 align-[-0.15em]"
        aria-hidden="true"
      >
        <rect x="3.5" y="7" width="9" height="6.5" rx="1" />
        <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" />
      </svg>{" "}
      Khusus pengurus
    </span>
  );
}

/**
 * A section's status: a small label, then the figure with a quiet note on its
 * baseline, set as a condensed numeral.
 */
function Status({
  label,
  figure,
  tone = "ink",
  note,
}: {
  label: ReactNode;
  figure: ReactNode;
  tone?: "ink" | "late" | "ok";
  note?: ReactNode;
}) {
  const color =
    tone === "late" ? "text-late" : tone === "ok" ? "text-ok" : "text-ink";
  return (
    <span className="mt-4 block md:mt-0">
      <span
        className={`flex items-center gap-1.5 text-[0.85rem] font-medium ${tone === "ink" ? "text-muted" : color}`}
      >
        {label}
      </span>
      <span className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
        <span className={`numeral text-[2.3rem] sm:text-[2.7rem] ${color}`}>
          {figure}
        </span>
        {note ? (
          <span className="text-[0.88rem] text-muted">{note}</span>
        ) : null}
      </span>
    </span>
  );
}

function StatusBlank({ tall = false }: { tall?: boolean }) {
  return (
    <span
      className={`mt-4 block md:mt-0 ${tall ? "h-[4.5rem]" : "h-[3.6rem]"}`}
      aria-hidden="true"
    />
  );
}

/** What is owed across both houses (the figure that matters), and how many renters are active. */
async function RentStatus() {
  await connection();
  const snap = await getSnapshotCached();
  const { rows, summaries } = buildOverview(snap, todaySydney());
  const owed =
    Math.round(
      (summaries[0].totalOverdue + rows.reduce((s, r) => s + r.oldDebt, 0)) *
        100,
    ) / 100;
  const active = (
    <>
      <span className="tabular">{summaries[0].activeRenters}</span> penyewa
      aktif
    </>
  );
  return owed > 0 ? (
    <Status
      tone="late"
      label={
        <>
          <span
            className="size-2 rounded-full border-2 border-current"
            aria-hidden="true"
          />
          Belum dibayar, semua penyewa
        </>
      }
      figure={formatMoney(owed)}
      note={active}
    />
  ) : (
    <Status
      tone="ok"
      label={
        <>
          <span className="size-2 rounded-full bg-current" aria-hidden="true" />
          Semua lunas
        </>
      }
      figure={formatMoney(0)}
      note={active}
    />
  );
}

/**
 * The next piket of either kind, with its date as the calendar tile used across
 * the site; for a signed-in pengurus also who is on duty.
 */
async function PiketStatus() {
  await connection();
  const next = nextPiket(todaySydney());
  const team = (await isAdmin())
    ? await getPiketCached()
        .then((data) => nextPiketTeam(data, next))
        .catch(() => null)
    : null;
  return (
    <span className="mt-4 flex items-center gap-4 md:mt-0">
      <DateTile date={next.tanggal} />
      <span className="block min-w-0">
        <span className="block text-[0.85rem] font-medium text-muted">
          Piket berikutnya
        </span>
        <span className="mt-0.5 block text-[1.15rem] font-semibold text-balance text-ink">
          {next.label}
        </span>
        {team ? (
          <span className="mt-0.5 block text-[0.88rem] text-pretty text-muted">
            Petugas: {team}
          </span>
        ) : null}
      </span>
    </span>
  );
}

/**
 * What can be asked, as it is written in the group: for visitors who are not
 * signed in (the figures are for pengurus). An example, never a made-up number.
 */
function AsistenExample() {
  return (
    <span className="mt-4 block md:mt-0">
      <span className="block text-[0.85rem] font-medium text-muted">
        Contoh pertanyaan di grup
      </span>
      <span className="mt-0.5 block text-[1.15rem] font-semibold text-balance text-ink">
        “Asisten, siapa khotib Jumat ini?”
      </span>
    </span>
  );
}

/** For a signed-in pengurus: how many groups the assistant is active in, and today's answers. */
async function AsistenStatus() {
  await connection();
  if (!(await isAdmin())) return <AsistenExample />;
  const data = await readAsisten().catch(() => null);
  if (!data) return <AsistenExample />;
  const active = data.groups.filter((g) => g.aktif);
  const today = active.reduce((n, g) => n + answersToday(data.logs, g.id), 0);
  return (
    <Status
      label="Grup aktif"
      figure={<span className="tabular">{active.length}</span>}
      note={
        <>
          dari {data.groups.length} grup · <span className="tabular">{today}</span> jawaban hari ini
        </>
      }
    />
  );
}
