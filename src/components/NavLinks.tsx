"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useEffect, useRef } from "react";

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
    { href: "/", label: "Ringkasan", active: pathname === "/" || pathname.startsWith("/penyewa") },
    { href: "/admin", label: "Admin", active: pathname.startsWith("/admin") || pathname.startsWith("/login") },
  ];
  return (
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
  );
}

/** Admin section tabs with an underline on the current page. Scrolls sideways on small phones. */
export function TabNav({ items, label }: { items: NavItem[]; label: string }) {
  return (
    <Suspense fallback={<TabNavLinks items={items} label={label} pathname="" />}>
      <TabNavActive items={items} label={label} />
    </Suspense>
  );
}

function TabNavActive({ items, label }: { items: NavItem[]; label: string }) {
  return <TabNavLinks items={items} label={label} pathname={usePathname()} />;
}

function TabNavLinks({ items, label, pathname }: { items: NavItem[]; label: string; pathname: string }) {
  const activeRef = useRef<HTMLAnchorElement>(null);
  // On narrow phones the tabs scroll sideways; keep the current one visible.
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [pathname]);
  return (
    // overflow-x-auto silently makes overflow-y auto as well, so pin the vertical axis
    // and keep the active underline inside the box; the sideways scrollbar stays hidden.
    <nav
      aria-label={label}
      className="-mx-4 overflow-x-auto overflow-y-hidden px-4 [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden"
    >
      <ul className="flex min-w-max gap-6">
        {items.map((n, i) => {
          const active = isActive(pathname, n.href, i === 0);
          return (
            <li key={n.href}>
              <Link
                href={n.href}
                ref={active ? activeRef : undefined}
                aria-current={active ? "page" : undefined}
                className={`relative block py-3 font-medium transition-colors ${
                  active ? "text-ink" : "text-muted hover:text-ink"
                }`}
              >
                {n.label}
                {active ? <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-ink" /> : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
