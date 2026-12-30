"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, type MouseEvent, type ReactNode } from "react";
import type { Pair, Translate } from "@/lib/i18n/shared";
import { T, useT } from "./Lang";

export interface NavItem {
  href: string;
  label: ReactNode;
  /** Other paths (and their sub-pages) that also mark this item as current, e.g. a list's detail pages. */
  also?: string[];
}

function isActive(pathname: string, href: string, exact: boolean) {
  if (exact) return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}

// usePathname() needs a Suspense boundary under Cache Components; the fallback
// renders the header without the section-specific parts.

/**
 * The public demo (/demo) mirrors the site's sections under its own path, with
 * made-up data. Its header works the same, with every link staying inside it.
 */
function splitDemo(pathname: string): { base: "" | "/demo"; path: string } {
  if (pathname === "/demo" || pathname.startsWith("/demo/")) return { base: "/demo", path: pathname.slice(5) || "/" };
  return { base: "", path: pathname };
}

type Section = "home" | "sb" | "piket" | "asisten";

function sectionOf(pathname: string): Section {
  if (pathname === "/sb-management" || pathname.startsWith("/sb-management/")) return "sb";
  if (pathname === "/announcements" || pathname.startsWith("/announcements/")) return "piket";
  if (pathname === "/asisten" || pathname.startsWith("/asisten/")) return "asisten";
  return "home";
}

const SECTION_BRAND: Record<Section, { href: string; title: ReactNode; sub: ReactNode; mark: string }> = {
  home: { href: "/", title: "Sabilillah Sydney", sub: <T id="Rumah Sabilillah · Pengingat · Asisten" en="Rumah Sabilillah · Reminders · Assistant" />, mark: "SS" },
  sb: { href: "/sb-management", title: "Rumah Sabilillah", sub: <T id="Status sewa SB3 & SB7" en="Rent status for SB3 & SB7" />, mark: "SB" },
  piket: { href: "/announcements", title: <T id="Pengingat" en="Reminders" />, sub: <T id="Piket · Khotbah · Pengumuman" en="Duty roster · Khotbah · Announcements" />, mark: "PG" },
  asisten: { href: "/asisten", title: <T id="Asisten WhatsApp" en="WhatsApp assistant" />, sub: <T id="Grup · Kalender · Catatan" en="Groups · Calendar · Notes" />, mark: "AS" },
};

/** A renter's own page, opened from their private link. The header offers no way to the admin-only rest; a signed-in pengurus gets that on the page itself. */
function isRenterPage(pathname: string) {
  return pathname.startsWith("/sb-management/penyewa/");
}

/**
 * Pages that sit under another page. On a phone the header's top-left (where a
 * thumb looks for "back") leads to that page, by name, instead of the brand.
 */
function parentOf(pathname: string, t: Translate): { href: string; label: string } | null {
  if (/^\/sb-management\/admin\/penyewa\/[^/]+$/.test(pathname)) return { href: "/sb-management/admin/penyewa", label: t("Semua penyewa", "All renters") };
  if (/^\/asisten\/grup\/[^/]+$/.test(pathname)) return { href: "/asisten", label: t("Semua grup", "All groups") };
  if (pathname === "/asisten/pengaturan/whatsapp-mac") return { href: "/asisten/pengaturan", label: t("Pengaturan", "Settings") };
  return null;
}

/** Site header: the brand and top links follow the section you're in. `langSwitch` is passed in, as the demo uses this file and may not load a Server Action. `admin`: whether the visitor can open the admin pages. */
export function SiteHeader({ admin, langSwitch }: { admin: boolean; langSwitch: ReactNode }) {
  return (
    <Suspense fallback={<SiteHeaderInner pathname="" admin={false} langSwitch={langSwitch} />}>
      <SiteHeaderActive admin={admin} langSwitch={langSwitch} />
    </Suspense>
  );
}

// The page before this one in the tab (client navigations), so "‹ Semua penyewa"
// can step back to it, with its scroll position, instead of opening it afresh.
let currentPath: string | null = null;
let previousPath: string | null = null;

function SiteHeaderActive({ admin, langSwitch }: { admin: boolean; langSwitch: ReactNode }) {
  const pathname = usePathname();
  useEffect(() => {
    if (pathname !== currentPath) {
      previousPath = currentPath;
      currentPath = pathname;
    }
  }, [pathname]);
  return <SiteHeaderInner pathname={pathname} admin={admin} langSwitch={langSwitch} />;
}

/** "‹ Semua penyewa": the browser's back when that is where you came from, else a plain link. */
export function ParentLink({ parent, className = "" }: { parent: { href: string; label: ReactNode }; className?: string }) {
  const router = useRouter();
  const onClick = (e: MouseEvent<HTMLAnchorElement>) => {
    if (previousPath !== parent.href || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    router.back();
  };
  return (
    <Link
      href={parent.href}
      onClick={onClick}
      className={`-ml-1.5 inline-flex min-h-11 items-center gap-1 rounded-md pr-2 pl-0.5 font-semibold text-ink ${className}`}
    >
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="size-[1.1rem]" aria-hidden="true">
        <path d="M10 3 5 8l5 5" />
      </svg>
      {parent.label}
    </Link>
  );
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

function SiteHeaderInner({ pathname: fullPath, admin, langSwitch }: { pathname: string; admin: boolean; langSwitch: ReactNode }) {
  const t = useT();
  const { base, path: pathname } = splitDemo(fullPath);
  const section = sectionOf(pathname);
  const home = base || "/";
  const brand = SECTION_BRAND[section];
  const parent = parentOf(pathname, t);
  const items =
    // With a view-only link there is just the list, so no tabs.
    section === "sb" && !isRenterPage(pathname) && (admin || base || pathname.startsWith("/sb-management/admin"))
      ? [
          {
            href: `${base}/sb-management`,
            label: t("Ringkasan", "Overview"),
            active: pathname === "/sb-management",
          },
          { href: `${base}/sb-management/admin`, label: "Admin", active: pathname.startsWith("/sb-management/admin") },
          // The demo also plays the renter's side, in a chat with the bot.
          ...(base ? [{ href: `${base}/sb-management/chat`, label: "Chat", active: pathname === "/sb-management/chat" }] : []),
        ]
      : [];
  return (
    <div className="mx-auto flex h-16 max-w-6xl items-center justify-start gap-2 px-4 sm:justify-between sm:px-6">
      <div className="flex min-w-0 items-center gap-1">
        {parent ? <ParentLink parent={parent} className="text-[1rem] sm:hidden" /> : null}
        {section !== "home" ? (
          // The site's own mark, then a slash before the section, so it reads as where you are, not as "back".
          // (On a phone, a page under another shows "‹ Semua penyewa" here instead.)
          <span className={`${parent ? "hidden sm:flex" : "flex"} shrink-0 items-center gap-2.5 pr-2`}>
            <Link href={home} className="-ml-2 grid min-h-11 min-w-11 place-items-center rounded-md" aria-label={t("Beranda Sabilillah Sydney", "Sabilillah Sydney home")}>
              <CalendarMark text="SS" className="h-[2.1rem] w-[1.9rem]" />
            </Link>
            <span className="text-[1.1rem] text-faint" aria-hidden="true">
              /
            </span>
          </span>
        ) : null}
        <Link href={isRenterPage(pathname) || section === "home" ? home : `${base}${brand.href}`} className={`group min-h-11 min-w-0 items-center gap-3 rounded-md ${parent || items.length ? "hidden sm:flex" : "flex"}`}>
          <CalendarMark text={brand.mark} className="h-[2.1rem] w-[1.9rem]" />
          <span className={`flex min-w-0 flex-col leading-tight ${items.length ? "max-[459px]:sr-only" : ""}`}>
            <span className="truncate text-[0.98rem] font-semibold tracking-[-0.01em]">{brand.title}</span>
            <span className="hidden text-[0.8rem] text-muted sm:block">{base && section === "home" ? "Demo" : brand.sub}</span>
          </span>
        </Link>
      </div>
      <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-3">
        {items.length ? (
          <nav className={`shrink-0 items-center gap-1 ${parent ? "hidden sm:flex" : "flex"}`} aria-label={t("Utama", "Main")}>
            {items.map((n) => (
              <Link
                key={n.href}
                href={n.href}
                aria-current={n.active ? "page" : undefined}
                className={`rounded-md px-2 py-2 text-[0.92rem] transition-colors sm:px-3 ${
                  n.active ? "bg-well font-semibold text-ink" : "font-medium text-muted hover:text-ink"
                }`}
              >
                {n.label}
              </Link>
            ))}
          </nav>
        ) : null}
        {langSwitch}
      </div>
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
  /** Read out by screen readers, in both languages. */
  label: Pair;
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

/**
 * Bring the current tab to the middle of its row. Moves only the row, never the page, and being
 * one fixed function it runs when the current tab changes, not each time a form refreshes the page.
 */
function centreTab(el: HTMLElement | null) {
  const row = el?.closest("div");
  if (!el || !row) return;
  const tab = el.getBoundingClientRect();
  const box = row.getBoundingClientRect();
  row.scrollLeft += tab.left + tab.width / 2 - (box.left + box.width / 2);
}

function TabNavLinks({
  items,
  label,
  trailing,
  pathname,
}: TabNavProps & { pathname: string }) {
  const t = useT();
  const activeIndex = items.findIndex((n, i) => isActive(pathname, n.href, i === 0) || (n.also ?? []).some((p) => isActive(pathname, p, false)));

  return (
    <nav aria-label={t(...label)}>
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
                  ref={active ? centreTab : undefined}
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
