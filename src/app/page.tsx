import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { T } from "@/components/Lang";
import { Door, Status, StatusBlank } from "@/components/Doors";
import { DateTile } from "@/components/RenterDetail";
import { DateLine } from "@/components/ui";
import { isAdmin } from "@/lib/auth";
import { getLang, getT } from "@/lib/i18n/server";
import { getSnapshotCached } from "@/lib/db/cached";
import { todaySydney } from "@/lib/dates";
import { formatMoney } from "@/lib/format";
import { answersToday, readAsisten } from "@/lib/asisten/store";
import { getPiketCached } from "@/lib/piket/cached";
import { nextActivePiket, nextPiket, nextPiketTeam } from "@/lib/piket/next";
import { buildOverview } from "@/lib/view";

export const metadata = { title: { absolute: "Sabilillah Sydney" } };

/**
 * Landing page: a short chooser on the shell's left edge. A heading with today's date (Masehi
 * and Hijriah), a pointer for renters who land here instead of on their own
 * page, then one row per section with its live status: under the title on a
 * phone, in a column of its own from 768px, as on the overview. Last, a small
 * link to the public demo.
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
        <T
          id="Pilih bagian yang ingin dibuka: sewa Rumah Sabilillah, pengingat, atau asisten WhatsApp."
          en="Choose a section to open: Rumah Sabilillah rent, reminders, or the WhatsApp assistant."
        />
      </p>

      <p className="mt-1.5 text-pretty text-ink-2">
        <T
          id={
            <>
              Penyewa? Buka link pribadi di pesan WhatsApp Anda, atau balas pesan itu dengan kata <b className="font-semibold text-ink">status</b> untuk mendapat link baru.
            </>
          }
          en={
            <>
              Are you a renter? Open the private link in your WhatsApp messages, or reply to one with the word <b className="font-semibold text-ink">status</b> to get a new link.
            </>
          }
        />
      </p>

      <ul className="mt-8 border-t-[1.5px] border-ink">
        <Door
          href="/sb-management"
          title="Rumah Sabilillah"
          description={<T id="Status sewa SB3 & SB7, pembayaran dan admin penyewa." en="Rent status for SB3 & SB7, payments and renter admin." />}
          tag={<AdminOnly />}
          status={
            <Suspense fallback={<StatusBlank />}>
              <RentStatus />
            </Suspense>
          }
        />
        <Door
          href="/announcements"
          title={<T id="Pengingat" en="Reminders" />}
          description={
            <T
              id="Piket Jumatan dan bersih masjid, jadwal khotbah, dan pengingat lain."
              en="Friday duty and masjid cleaning, the khotbah schedule, and other reminders."
            />
          }
          status={
            <Suspense fallback={<StatusBlank tall />}>
              <PiketStatus />
            </Suspense>
          }
          tag={<AdminOnly />}
        />
        <Door
          href="/asisten"
          title={<T id="Asisten WhatsApp" en="WhatsApp assistant" />}
          description={<T id="Asisten di grup WhatsApp: pengumuman, jadwal dan catatan." en="An assistant in WhatsApp groups: announcements, schedules and notes." />}
          status={
            <Suspense fallback={<StatusBlank />}>
              <AsistenStatus />
            </Suspense>
          }
          tag={<AdminOnly />}
        />
      </ul>

      {/* For people who come from outside the jamaah: in English and kept small, so a renter doesn't take it for their own rent. */}
      <p lang="en" className="mt-7 text-sm text-pretty text-muted">
        Just visiting?{" "}
        <Link href="/demo" className="-my-3 inline-block py-3 font-semibold text-ink underline">
          Try the demo
        </Link>{" "}
        with made-up people and payments.
      </p>
    </div>
  );
}

/** Today as on the overview: "Sabtu, 12 Des 2026 | 3 Rajab 1448 H", read at request time (Sydney). */
async function Today() {
  await connection();
  return <DateLine date={todaySydney()} />;
}

function AdminOnly() {
  return (
    <Suspense fallback={null}>
      <AdminOnlyTag />
    </Suspense>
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
      <T id="Khusus pengurus" en="Committee only" />
    </span>
  );
}

/** What is owed across both houses (the figure that matters), and how many renters are active. */
async function RentStatus() {
  await connection();
  const t = await getT();
  const snap = await getSnapshotCached();
  const { rows, summaries } = buildOverview(snap, todaySydney());
  const owed =
    Math.round(
      (summaries[0].totalOverdue + rows.reduce((s, r) => s + r.oldDebt, 0)) *
        100,
    ) / 100;
  const active = (
    <>
      <span className="tabular">{summaries[0].activeRenters}</span>{" "}
      {t("penyewa aktif", summaries[0].activeRenters === 1 ? "active renter" : "active renters")}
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
          {t("Belum dibayar, semua penyewa", "Unpaid, all renters")}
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
          {t("Semua lunas", "All paid")}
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
  const today = todaySydney();
  const lang = await getLang();
  const t = await getT();
  const data = await getPiketCached().catch(() => null);
  const next = data ? nextActivePiket(data, today, lang) : nextPiket(today, lang);
  if (!next) return <span className="mt-4 block text-[0.95rem] text-muted md:mt-0">{t("Piket sedang dihentikan.", "The duty roster is paused.")}</span>;
  const team = data && (await isAdmin()) ? nextPiketTeam(data, next) : null;
  return (
    <span className="mt-4 flex items-center gap-4 md:mt-0">
      <DateTile date={next.tanggal} lang={lang} />
      <span className="block min-w-0">
        <span className="block text-[0.85rem] font-medium text-muted">
          {t("Piket berikutnya", "Next duty")}
        </span>
        <span className="mt-0.5 block text-[1.15rem] font-semibold text-balance text-ink">
          {next.label}
        </span>
        {team ? (
          <span className="mt-0.5 block text-[0.88rem] text-pretty text-muted">
            {t("Petugas", "On duty")}: {team}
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
        <T id="Contoh pertanyaan di grup" en="Example question in a group" />
      </span>
      <span className="mt-0.5 block text-[1.15rem] font-semibold text-balance text-ink">
        <T id="“Asisten, siapa khotib Jumat ini?”" en="“Asisten, who is the khotib this Friday?”" />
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
  const t = await getT();
  const active = data.groups.filter((g) => g.aktif);
  const today = active.reduce((n, g) => n + answersToday(data.logs, g.id), 0);
  return (
    <Status
      label={t("Grup aktif", "Active groups")}
      figure={<span className="tabular">{active.length}</span>}
      note={
        <>
          {t(`dari ${data.groups.length} grup`, `of ${data.groups.length} groups`)} · <span className="tabular">{today}</span>{" "}
          {t("jawaban hari ini", today === 1 ? "answer today" : "answers today")}
        </>
      }
    />
  );
}
