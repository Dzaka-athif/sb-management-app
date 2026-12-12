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

const SECTION_BRAND: Record<Section, { href: string; title: string; sub: string; mark: string }> = {
  home: { href: "/", title: "Sabilillah Sydney", sub: "Rumah Sabilillah · Piket masjid", mark: "SS" },
  sb: { href: "/sb-management", title: "Rumah Sabilillah", sub: "Status sewa SB3 & SB7", mark: "SB" },
  piket: { href: "/announcements", title: "Piket & Pengumuman", sub: "Jumatan · Bersih masjid", mark: "PK" },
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

/** The brand mark: a tear-off calendar leaf, red binding strip on top. */
export function CalendarMark({ text, className = "" }: { text: string; className?: string }) {
  return (
    <span
      className={`grid shrink-0 grid-rows-[7px_1fr] overflow-hidden rounded-[3px] border-[1.5px] border-ink bg-surface ${className}`}
      aria-hidden="true"
    >
      <span className="bg-late" />
      <span className="numeral grid place-items-center text-[0.95rem] leading-none">{text}</span>
    </span>
  );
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
    <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-4 sm:px-6">
      <div className="flex min-w-0 items-center gap-1">
        {section !== "home" ? (
          <Link
            href="/"
            className="-ml-2.5 grid size-10 shrink-0 place-items-center rounded-md text-muted transition-colors hover:bg-well hover:text-ink"
            aria-label="Beranda"
          >
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className="size-4" aria-hidden="true">
              <path d="M10 3 5 8l5 5" />
            </svg>
          </Link>
        ) : null}
        <Link href={brand.href} className="group flex min-h-11 min-w-0 items-center gap-3 rounded-md">
          <CalendarMark text={brand.mark} className="h-[2.1rem] w-[1.9rem]" />
          <span className={`flex min-w-0 flex-col leading-tight ${items.length ? "max-[459px]:sr-only" : ""}`}>
            <span className="truncate text-[0.98rem] font-semibold tracking-[-0.01em]">{brand.title}</span>
            <span className="hidden text-[0.8rem] text-muted sm:block">{brand.sub}</span>
          </span>
        </Link>
      </div>
      {items.length ? (
        <nav className="flex shrink-0 items-center gap-1" aria-label="Utama">
          {items.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              aria-current={n.active ? "page" : undefined}
              className={`rounded-md px-3 py-2 text-[0.92rem] transition-colors ${
                n.active ? "bg-well font-semibold text-ink" : "font-medium text-muted hover:text-ink"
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
                  className={`block rounded-md px-3.5 py-2 text-[0.92rem] font-medium whitespace-nowrap transition-colors ${
                    active ? "bg-ink text-on-ink" : "border border-line bg-surface text-ink-2 hover:border-line-strong active:bg-well"
                  }`}
                >
                  {n.label}
                </Link>
              </li>
            );
          })}
          {trailing ? <li className="[&_button]:rounded-md [&_button]:px-3.5 [&_button]:py-2.5 [&_button]:whitespace-nowrap">{trailing}</li> : null}
        </ul>
      </div>

      {/* Wide screens: sidebar */}
      <div className="hidden lg:block">
        <ul className="space-y-0.5">
          {items.map((n, i) => {
            const active = i === activeIndex;
            return (
              <li key={n.href} className="relative">
                <Link
                  href={n.href}
                  aria-current={active ? "page" : undefined}
                  className={`flex items-center gap-2.5 rounded-md px-3 py-2 text-[0.92rem] transition-colors ${
                    active ? "bg-well font-semibold text-ink" : "font-medium text-muted hover:text-ink"
                  }`}
                >
                  <span className={`h-4 w-[3px] rounded-full ${active ? "bg-ink" : "bg-transparent"}`} aria-hidden="true" />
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
