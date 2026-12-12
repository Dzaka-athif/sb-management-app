import Link from "next/link";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { getSnapshotCached } from "@/lib/db/cached";
import { DateTile } from "@/components/RenterDetail";
import { addDays, isoWeekday, nextMondayOnOrAfter, todaySydney, type DateStr } from "@/lib/dates";
import { formatDateShort, formatHijri, formatMoney, monthNameLong, weekdayName } from "@/lib/format";
import { buildOverview } from "@/lib/view";

export const metadata = { title: { absolute: "Sabilillah Sydney" } };

/**
 * Landing page: today's tear-off calendar sheet beside the two sections, each
 * listed like an entry on that day's page, plus a pointer for renters who land
 * here instead of on their own page.
 */
export default function HomePage() {
  return (
    <div className="grid gap-10 md:grid-cols-[minmax(0,19rem)_minmax(0,1fr)] md:gap-14 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] lg:gap-20">
      <Suspense fallback={<Leaf />}>
        <TodayLeaf />
      </Suspense>

      <div className="min-w-0 md:pt-2">
        <h1 className="display text-[2.9rem] text-balance sm:text-[3.8rem]">Halaman pengurus</h1>
        <p className="mt-4 max-w-md text-ink-2">
          Assalamualaikum wr wb. Pilih bagian yang ingin dibuka: sewa Rumah Sabilillah atau piket masjid.
        </p>

        <ul className="mt-9 border-t-[1.5px] border-ink">
          <Door
            href="/sb-management"
            title="Rumah Sabilillah"
            description="Status sewa SB3 & SB7, pembayaran dan admin penyewa."
            tile={
              <Suspense fallback={<TileBlank />}>
                <NextTile kind="senin" />
              </Suspense>
            }
            meta={
              <Suspense fallback={<span className="text-muted">Status sewa SB3 & SB7</span>}>
                <RentLine />
              </Suspense>
            }
          />
          <Door
            href="/announcements"
            title="Piket & Pengumuman"
            description="Jadwal khotbah, piket Jumatan dan piket bersih masjid."
            tile={
              <Suspense fallback={<TileBlank />}>
                <NextTile kind="jumat" />
              </Suspense>
            }
            meta={
              <Suspense fallback={<span className="text-muted">Jumatan berikutnya</span>}>
                <FridayLine />
              </Suspense>
            }
            adminOnly
          />
        </ul>

        <p className="mt-8 text-[0.92rem] text-muted">
          Penyewa? Status Anda ada di link dari pesan WhatsApp, atau lihat{" "}
          <Link href="/sb-management" className="font-medium text-ink underline decoration-line-strong hover:decoration-ink">
            ringkasan sewa
          </Link>
          .
        </p>
      </div>
    </div>
  );
}

async function TodayLeaf() {
  await connection();
  return <Leaf date={todaySydney()} />;
}

/** Today as a tear-off wall-calendar leaf: binding strip, weekday, the big date, month, Hijri date. */
function Leaf({ date }: { date?: DateStr }) {
  const day = date ? Number(date.slice(8, 10)) : null;
  const month = date ? `${monthNameLong(Number(date.slice(5, 7)) - 1)} ${date.slice(0, 4)}` : "";
  const hijri = date ? formatHijri(date) : "";
  return (
    <figure className="slip-in self-start overflow-hidden rounded-[6px] border border-line-strong bg-surface shadow-[0_1px_0_var(--color-line),0_22px_40px_-28px_rgb(20_20_20/0.35)]">
      {/* Binding strip with the punch holes it hangs from. */}
      <div className="flex h-6 items-center justify-center gap-16 bg-late md:h-9" aria-hidden="true">
        <span className="size-2.5 rounded-full bg-surface/90 shadow-[inset_0_1px_1px_rgb(0_0_0/0.25)]" />
        <span className="size-2.5 rounded-full bg-surface/90 shadow-[inset_0_1px_1px_rgb(0_0_0/0.25)]" />
      </div>
      <div className="perf" aria-hidden="true" />
      <div className="flex items-center gap-6 px-6 pt-4 pb-5 md:flex-col md:gap-0 md:pt-5 md:pb-7 md:text-center">
        <span className="numeral order-first min-w-[5.5rem] text-center text-[6rem] leading-[0.82] md:order-0 md:mt-2 md:text-[10.5rem]" aria-hidden={!date}>
          {day ?? " "}
        </span>
        <span className="flex min-w-0 flex-col md:contents">
          <span className="label text-[0.75rem] tracking-[0.3em] text-muted md:order-first md:text-[0.8rem]">{date ? weekdayName(date) : " "}</span>
          <span className="display mt-1.5 text-[1.45rem] md:mt-4 md:text-[1.55rem]">{month || " "}</span>
          <span className="tabular mt-2 border-t border-line pt-2 text-[0.88rem] text-muted md:mt-3 md:pt-3 md:text-[0.92rem]">{hijri || " "}</span>
        </span>
      </div>
      <figcaption className="sr-only">{date ? `Hari ini ${weekdayName(date)} ${day} ${month}, ${hijri}` : "Hari ini"}</figcaption>
    </figure>
  );
}

function Door({
  href,
  title,
  description,
  meta,
  tile,
  adminOnly = false,
}: {
  href: string;
  title: string;
  description: string;
  meta: ReactNode;
  /** The section's next date, as a small tear-off tile. */
  tile: ReactNode;
  adminOnly?: boolean;
}) {
  return (
    <li className="border-b border-line">
      <Link href={href} className="group -mx-3 flex items-start gap-5 rounded-[4px] px-3 py-6 transition-colors hover:bg-well/70 sm:gap-6 sm:py-7">
        <span className="mt-1">{tile}</span>
        <span className="min-w-0 flex-1">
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
                className="size-5 text-faint transition-[color,transform] duration-300 ease-(--ease-out-expo) group-hover:translate-x-1 group-hover:text-ink motion-reduce:transition-none"
                aria-hidden="true"
              >
                <path d="M3 8h10M9 4l4 4-4 4" />
              </svg>
            </span>
            {adminOnly ? (
              <span className="inline-flex items-center gap-1 rounded-[3px] border border-line-strong px-1.5 py-0.5 text-[0.75rem] font-medium text-muted">
                <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className="size-3" aria-hidden="true">
                  <rect x="3.5" y="7" width="9" height="6.5" rx="1" />
                  <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" />
                </svg>
                Khusus pengurus
              </span>
            ) : null}
          </span>
          <span className="mt-1.5 block text-ink-2">{description}</span>
          <span className="mt-3 block text-[0.88rem]">{meta}</span>
        </span>
      </Link>
    </li>
  );
}

/** The section's next day as a tear-off tile: the next billing Monday for rent, the next Friday for piket. */
async function NextTile({ kind }: { kind: "senin" | "jumat" }) {
  await connection();
  const today = todaySydney();
  const date = kind === "senin" ? nextMondayOnOrAfter(today) : addDays(today, (4 - isoWeekday(today) + 7) % 7);
  return <DateTile date={date} />;
}

function TileBlank() {
  return <span className="block h-[4.4rem] w-14 rounded-[3px] border-[1.5px] border-line" aria-hidden="true" />;
}

/** Live line under the rent door: what is owed across both houses and how many renters are active. */
async function RentLine() {
  await connection();
  const snap = await getSnapshotCached();
  const { rows, summaries } = buildOverview(snap, todaySydney());
  const owed = Math.round((summaries[0].totalOverdue + rows.reduce((s, r) => s + r.oldDebt, 0)) * 100) / 100;
  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted">
      {owed > 0 ? (
        <span className="inline-flex items-center gap-2 font-medium text-late">
          <span className="size-2 rounded-full border-2 border-current" aria-hidden="true" />
          Belum dibayar <span className="tabular">{formatMoney(owed)}</span>
        </span>
      ) : (
        <span className="inline-flex items-center gap-2 font-medium text-ok">
          <span className="size-2 rounded-full bg-current" aria-hidden="true" />
          Semua lunas
        </span>
      )}
      <span className="border-l border-line-strong pl-3">
        <span className="tabular">{summaries[0].activeRenters}</span> penyewa aktif
      </span>
      <span className="border-l border-line-strong pl-3">
        Minggu sewa baru <span className="tabular font-medium text-ink-2">Senin, {formatDateShort(nextMondayOnOrAfter(todaySydney()))}</span>
      </span>
    </span>
  );
}

/** The next Friday (today on a Friday), the day the piket announcement is for. */
async function FridayLine() {
  await connection();
  const today = todaySydney();
  const friday = addDays(today, (4 - isoWeekday(today) + 7) % 7);
  return (
    <span className="text-muted">
      Jumatan berikutnya: <span className="tabular font-medium text-ink-2">{friday === today ? "hari ini" : `Jumat, ${formatDateShort(friday)}`}</span>
    </span>
  );
}
