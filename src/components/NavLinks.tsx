"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, type ReactNode } from "react";

export interface NavItem {
  href: string;
  label: string;
}

function isActive(pathname: string, href: string, exact: boolean) {
  if (exact) return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}

// usePathname() needs a Suspense boundary under Cache Components; the fallback
// renders the header without the section-specific parts.

type Section = "home" | "sb" | "piket";

function sectionOf(pathname: string): Section {
  if (pathname === "/sb-management" || pathname.startsWith("/sb-management/")) return "sb";
  if (pathname === "/announcements" || pathname.startsWith("/announcements/")) return "piket";
  return "home";
}

const SECTION_BRAND: Record<Section, { href: string; title: string; sub: string; icon: string[] }> = {
  home: { href: "/", title: "Sabilillah Sydney", sub: "Halaman pengurus", icon: ["M3 11 12 4l9 7", "M5.5 9.5V20h13V9.5", "M10 20v-5.5h4V20"] },
  sb: { href: "/sb-management", title: "Rumah Sabilillah", sub: "Status sewa SB3 & SB7", icon: ["M3 11 12 4l9 7", "M5.5 9.5V20h13V9.5", "M10 20v-5.5h4V20"] },
  piket: { href: "/announcements", title: "Piket & Pengumuman", sub: "Jumatan · Bersih masjid", icon: ["M4 10v4h3l6 4V6L7 10H4Z", "M16.5 9a4 4 0 0 1 0 6", "M19 6.5a7.5 7.5 0 0 1 0 11"] },
};

/** Site header: the brand and top links follow the section you're in. */
export function SiteHeader() {
  return (
    <Suspense fallback={<SiteHeaderInner pathname="" />}>
      <SiteHeaderActive />
    </Suspense>
  );
}

function SiteHeaderActive() {
  return <SiteHeaderInner pathname={usePathname()} />;
}

function SiteHeaderInner({ pathname }: { pathname: string }) {
  const section = sectionOf(pathname);
  const brand = SECTION_BRAND[section];
  const items =
    section === "sb"
      ? [
          {
            href: "/sb-management",
            label: "Ringkasan",
            active: pathname === "/sb-management" || pathname.startsWith("/sb-management/penyewa"),
          },
          { href: "/sb-management/admin", label: "Admin", active: pathname.startsWith("/sb-management/admin") },
        ]
      : [];
  return (
    <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
      <div className="flex min-w-0 items-center gap-2">
        {section !== "home" ? (
          <Link href="/" className="-ml-2 rounded-lg p-2 text-muted hover:bg-paper hover:text-ink" aria-label="Beranda">
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="size-4" aria-hidden="true">
              <path d="M10 3 5 8l5 5" />
            </svg>
          </Link>
        ) : null}
        <Link href={brand.href} className="flex min-w-0 items-center gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand text-white" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="size-5">
              {brand.icon.map((d) => (
                <path key={d} d={d} />
              ))}
            </svg>
          </span>
          <span className="flex min-w-0 flex-col leading-tight">
            <span className="truncate font-semibold">{brand.title}</span>
            <span className="hidden text-sm text-muted sm:block">{brand.sub}</span>
          </span>
        </Link>
      </div>
      {items.length ? (
        <nav className="flex items-center gap-1" aria-label="Utama">
          {items.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              aria-current={n.active ? "page" : undefined}
              className={`rounded-lg px-3 py-2 font-medium transition-colors ${
                n.active ? "bg-paper text-ink" : "text-muted hover:bg-paper hover:text-ink"
              }`}
            >
              {n.label}
            </Link>
          ))}
        </nav>
      ) : null}
    </div>
  );
}

/**
 * Admin section navigation. Wide screens: a Catalyst-style sidebar with a thin
 * bar beside the current page. Phones and tablets: a row of tabs that scrolls
 * sideways inside itself (the page doesn't), so every page is one tap away.
 */
interface TabNavProps {
  items: NavItem[];
  label: string;
  /** Extra control (e.g. log out): right of the tabs on wide screens, last in the phone menu. */
  trailing?: ReactNode;
}

export function TabNav(props: TabNavProps) {
  return (
    <Suspense fallback={<TabNavLinks {...props} pathname="" />}>
      <TabNavActive {...props} />
    </Suspense>
  );
}

function TabNavActive(props: TabNavProps) {
  return <TabNavLinks {...props} pathname={usePathname()} />;
}

function TabNavLinks({
  items,
  label,
  trailing,
  pathname,
}: TabNavProps & { pathname: string }) {
  const activeIndex = items.findIndex((n, i) =>
    isActive(pathname, n.href, i === 0),
  );

  return (
    <nav aria-label={label}>
      {/* Phones and tablets: one row of tabs that scrolls sideways inside itself (one tap per page) */}
      <div className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] lg:hidden [&::-webkit-scrollbar]:hidden">
        <ul className="flex w-max items-center gap-1.5 py-1">
          {items.map((n, i) => {
            const active = i === activeIndex;
            return (
              <li key={n.href}>
                <Link
                  href={n.href}
                  aria-current={active ? "page" : undefined}
                  ref={active ? (el) => el?.scrollIntoView({ block: "nearest", inline: "center" }) : undefined}
                  className={`block rounded-full px-3.5 py-2 text-[0.95rem] font-medium whitespace-nowrap transition-colors ${
                    active ? "bg-ink text-white" : "border border-line bg-white text-ink-2 active:bg-paper"
                  }`}
                >
                  {n.label}
                </Link>
              </li>
            );
          })}
          {trailing ? <li className="[&_button]:rounded-full [&_button]:px-3.5 [&_button]:py-2 [&_button]:whitespace-nowrap">{trailing}</li> : null}
        </ul>
      </div>

      {/* Wide screens: sidebar */}
      <div className="hidden lg:block">
        <ul className="space-y-0.5">
          {items.map((n, i) => {
            const active = i === activeIndex;
            return (
              <li key={n.href} className="relative">
                {active ? <span className="absolute top-1/2 -left-3 h-5 w-[3px] -translate-y-1/2 rounded-full bg-ink" aria-hidden="true" /> : null}
                <Link
                  href={n.href}
                  aria-current={active ? "page" : undefined}
                  className={`block rounded-lg px-3 py-2 transition-colors ${
                    active ? "bg-white font-semibold text-ink ring-1 ring-line" : "text-ink-2 hover:bg-white/70 hover:text-ink"
                  }`}
                >
                  {n.label}
                </Link>
              </li>
            );
          })}
        </ul>
        {trailing ? <div className="mt-4 border-t border-line pt-3">{trailing}</div> : null}
      </div>
    </nav>
  );
}
