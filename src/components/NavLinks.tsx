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
// renders the same links without the active state.

/** Top-level site links. "Ringkasan" also covers public renter pages. */
export function SiteNav() {
  return (
    <Suspense fallback={<SiteNavLinks pathname="" />}>
      <SiteNavActive />
    </Suspense>
  );
}

function SiteNavActive() {
  return <SiteNavLinks pathname={usePathname()} />;
}

function SiteNavLinks({ pathname }: { pathname: string }) {
  const items = [
    {
      href: "/",
      label: "Ringkasan",
      active: pathname === "/" || pathname.startsWith("/penyewa"),
    },
    {
      href: "/admin",
      label: "Admin",
      active: pathname.startsWith("/admin") || pathname.startsWith("/login"),
    },
  ];
  return (
    <nav className="flex items-center gap-1" aria-label="Utama">
      {items.map((n) => (
        <Link
          key={n.href}
          href={n.href}
          aria-current={n.active ? "page" : undefined}
          className={`rounded-lg px-3 py-2 font-medium transition-colors ${
            n.active
              ? "bg-paper text-ink"
              : "text-muted hover:bg-paper hover:text-ink"
          }`}
        >
          {n.label}
        </Link>
      ))}
    </nav>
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
