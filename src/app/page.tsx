import Link from "next/link";
import type { ReactNode } from "react";

export const metadata = { title: { absolute: "Sabilillah Sydney" } };

/** Landing page: one button per section of the site. */
export default function HomePage() {
  return (
    <div className="mx-auto max-w-3xl py-2 sm:py-8">
      <h1 className="text-[1.9rem] leading-tight font-bold tracking-tight text-ink sm:text-4xl">Assalamualaikum wr wb</h1>
      <p className="mt-2 text-ink-2">Pilih halaman yang ingin dibuka.</p>
      <div className="mt-6 grid gap-4 sm:mt-8 sm:grid-cols-2">
        <SectionButton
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
        <SectionButton
          href="/announcements"
          title="Piket & Pengumuman"
          description="Jadwal khotbah, piket Jumatan dan piket bersih masjid."
          icon={
            <>
              <path d="M4 10v4h3l6 4V6L7 10H4Z" />
              <path d="M16.5 9a4 4 0 0 1 0 6" />
              <path d="M19 6.5a7.5 7.5 0 0 1 0 11" />
            </>
          }
        />
        <SectionButton
          href="/sb-management-v2"
          title="Rumah Sabilillah v2 (uji coba)"
          description="Data yang sama, bot WhatsApp lewat gateway pihak ketiga."
          icon={
            <>
              <path d="M4 5h16v11H8l-4 4V5Z" />
              <path d="M8.5 10.5h7" />
            </>
          }
        />
      </div>
    </div>
  );
}

function SectionButton({ href, title, description, icon }: { href: string; title: string; description: string; icon: ReactNode }) {
  return (
    <Link
      href={href}
      className="sheet group flex items-start gap-4 p-5 transition-colors hover:border-sampul/50 hover:bg-paper sm:p-6"
    >
      <span className="grid size-12 shrink-0 place-items-center rounded-md bg-sampul text-sampul-ink shadow-[0_1px_0_rgb(8_58_55)]" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className="size-6">
          {icon}
        </svg>
      </span>
      <span className="min-w-0">
        <span className="flex items-center gap-1.5 text-lg font-bold text-sampul">
          {title}
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="size-4 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden="true">
            <path d="M6 3l5 5-5 5" />
          </svg>
        </span>
        <span className="mt-1 block text-ink-2">{description}</span>
      </span>
    </Link>
  );
}
