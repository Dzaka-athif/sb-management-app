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
    <nav className="flex shrink-0 items-center gap-0.5 sm:gap-1" aria-label="Utama">
      {items.map((n) => (
        <Link
          key={n.href}
          href={n.href}
          aria-current={n.active ? "page" : undefined}
          className={`rounded-md px-2 py-2 text-[0.95rem] font-semibold transition-colors min-[420px]:px-2.5 sm:px-3 sm:text-base ${
            n.active
              ? "bg-slip text-sampul"
              : "text-sampul-muted hover:bg-sampul-dark hover:text-sampul-ink"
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
                  className={`block rounded-md px-3.5 py-2.5 font-semibold whitespace-nowrap transition-colors ${
                    active ? "bg-sampul text-sampul-ink" : "border border-line bg-slip text-ink-2 active:bg-paper"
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
                  className={`block rounded-md px-3 py-2.5 transition-colors ${
                    active ? "bg-sampul font-semibold text-sampul-ink" : "font-medium text-ink-2 hover:bg-slip hover:text-ink"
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
