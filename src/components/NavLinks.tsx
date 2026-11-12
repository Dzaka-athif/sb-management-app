"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useState, type ReactNode } from "react";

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
 * bar beside the current page. Phones and tablets: a "Menu" button that opens a
 * vertical list, so nothing scrolls sideways.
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
  const [open, setOpen] = useState(false);
  const [openedAt, setOpenedAt] = useState(pathname);
  // Close the phone menu after navigating (adjust state during render, no effect needed).
  if (open && openedAt !== pathname) {
    setOpen(false);
    setOpenedAt(pathname);
  }
  const activeIndex = items.findIndex((n, i) =>
    isActive(pathname, n.href, i === 0),
  );
  const current = activeIndex >= 0 ? items[activeIndex] : null;

  return (
    <nav aria-label={label}>
      {/* Phones and tablets */}
      <div className="rounded-xl border border-line bg-white px-4 lg:hidden">
        <button
          type="button"
          onClick={() => {
            setOpen((o) => !o);
            setOpenedAt(pathname);
          }}
          aria-expanded={open}
          aria-controls="admin-menu"
          className="flex w-full items-center justify-between gap-3 py-3 text-left"
        >
          <span className="font-semibold">{current?.label ?? "Admin"}</span>
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-line-strong bg-white px-3 py-1.5 font-medium">
            Menu
            <svg
              viewBox="0 0 16 16"
              fill="currentColor"
              aria-hidden="true"
              className={`size-4 transition-transform ${open ? "rotate-180" : ""}`}
            >
              <path
                fillRule="evenodd"
                d="M4.22 6.22a.75.75 0 0 1 1.06 0L8 8.94l2.72-2.72a.75.75 0 1 1 1.06 1.06l-3.25 3.25a.75.75 0 0 1-1.06 0L4.22 7.28a.75.75 0 0 1 0-1.06Z"
                clipRule="evenodd"
              />
            </svg>
          </span>
        </button>
        {open ? (
          <ul
            id="admin-menu"
            className="-mx-4 border-t border-line"
          >
            {items.map((n, i) => {
              const active = i === activeIndex;
              return (
                <li
                  key={n.href}
                  className="border-b border-line last:border-b-0"
                >
                  <Link
                    href={n.href}
                    aria-current={active ? "page" : undefined}
                    onClick={() => setOpen(false)}
                    className={`flex items-center border-l-4 px-4 py-3.5 text-lg ${
                      active
                        ? "border-brand bg-brand-soft font-semibold text-ink"
                        : "border-transparent text-ink-2 active:bg-paper"
                    }`}
                  >
                    {n.label}
                  </Link>
                </li>
              );
            })}
            {trailing ? <li className="px-4 py-2">{trailing}</li> : null}
          </ul>
        ) : null}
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
