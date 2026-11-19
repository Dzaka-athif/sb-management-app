import Link from "next/link";
import type { ReactNode } from "react";

export const metadata = { title: { absolute: "Sabilillah Sydney" } };

/**
 * Landing page: the two sections as doors, the v2 trial as a quiet row below,
 * and a pointer for renters who arrive here instead of on their own page.
 */
export default function HomePage() {
  return (
    <div className="max-w-3xl">
      <h1 className="text-[1.9rem] leading-tight font-bold tracking-tight text-balance text-ink sm:text-4xl">Halaman pengurus</h1>
      <p className="mt-2 text-ink-2">
        Assalamualaikum&nbsp;wr&nbsp;wb. Pilih bagian yang ingin dibuka: sewa Rumah Sabilillah atau piket masjid.
      </p>

      <div className="mt-6 grid gap-4 sm:mt-8 sm:grid-cols-2">
        <SectionDoor
          href="/sb-management"
          title="Rumah Sabilillah"
          description="Status sewa SB3 & SB7, pembayaran dan admin penyewa."
          icon={
            <>
              <path d="M3 11 12 4l9 7" />
              <path d="M5.5 9.5V20h13V9.5" />
              <path d="M10 20v-5.5h4V20" />
            </>
          }
        />
        <SectionDoor
          href="/announcements"
          title="Piket & Pengumuman"
          description="Jadwal khotbah, piket Jumatan dan piket bersih masjid."
          adminOnly
          icon={
            <>
              <path d="M4 10v4h3l6 4V6L7 10H4Z" />
              <path d="M16.5 9a4 4 0 0 1 0 6" />
              <path d="M19 6.5a7.5 7.5 0 0 1 0 11" />
            </>
          }
        />
      </div>

      <div className="mt-6 flex flex-col items-start gap-x-2 sm:flex-row sm:flex-wrap sm:items-center">
        <p className="text-ink-2">Penyewa? Status Anda ada di link dari pesan WhatsApp.</p>
        <Link href="/sb-management" className="inline-flex min-h-11 items-center font-semibold text-sampul underline underline-offset-2 hover:text-sampul-dark">
          Lihat ringkasan sewa
        </Link>
      </div>

      <section className="mt-8 border-t border-line pt-5" aria-labelledby="uji-coba">
        <h2 id="uji-coba" className="font-semibold text-muted">
          Uji coba
        </h2>
        <Link
          href="/sb-management-v2"
          className="group -mx-3 mt-1 flex min-h-11 items-center justify-between gap-3 rounded-md px-3 py-2.5 transition-colors hover:bg-slip"
        >
          <span className="min-w-0">
            <span className="font-semibold text-ink group-hover:text-sampul">Rumah Sabilillah v2</span>
            <span className="block text-muted">Bot WhatsApp lewat gateway lain. Datanya sama dengan versi utama.</span>
          </span>
          <Chevron className="size-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-sampul motion-reduce:transition-none" />
        </Link>
      </section>
    </div>
  );
}

function SectionDoor({
  href,
  title,
  description,
  icon,
  adminOnly = false,
}: {
  href: string;
  title: string;
  description: string;
  icon: ReactNode;
  adminOnly?: boolean;
}) {
  // The arrow rides on the title's last word, so it stays beside the title when it wraps.
  const words = title.split(" ");
  const last = words.pop();
  return (
    <Link href={href} className="sheet group flex items-start gap-4 p-5 transition-colors hover:border-sampul/50 hover:bg-paper sm:p-6">
      <span
        className="grid size-12 shrink-0 place-items-center rounded-md bg-paper text-sampul ring-1 ring-line ring-inset transition-colors group-hover:bg-sampul group-hover:text-sampul-ink group-hover:ring-sampul motion-reduce:transition-none"
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className="size-6">
          {icon}
        </svg>
      </span>
      <span className="min-w-0">
        <span className="block text-lg leading-snug font-bold text-sampul">
          {words.length ? `${words.join(" ")} ` : null}
          <span className="whitespace-nowrap">
            {last}
            <Chevron className="ml-1.5 inline size-4 align-[-0.125em] transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" />
          </span>
        </span>
        <span className="mt-1 block text-ink-2">{description}</span>
        {adminOnly ? (
          <span className="mt-3 inline-flex items-center gap-1 rounded-[4px] bg-paper px-2 py-0.5 text-sm font-semibold text-ink-2 ring-1 ring-line-strong ring-inset">
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="size-3.5" aria-hidden="true">
              <rect x="3.5" y="7" width="9" height="6.5" rx="1" />
              <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" />
            </svg>
            Khusus pengurus
          </span>
        ) : null}
      </span>
    </Link>
  );
}

function Chevron({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M6 3l5 5-5 5" />
    </svg>
  );
}
