import Link from "next/link";
import type { ReactNode } from "react";
import type { DisplayStatus } from "@/lib/billing/engine";
import type { DateStr } from "@/lib/dates";
import { formatDateLong, formatHijri } from "@/lib/format";
import { RENTER_PAGE_TEXT } from "@/lib/renter-page-text";
import { T } from "./Lang";

// Calendar status marks: a drawn mark plus the word, in the state's ink. No pills;
// the word carries the meaning, the mark carries it again without colour.
const BADGE: Record<DisplayStatus, { text: string; icon: keyof typeof STATUS_ICON }> = {
  lunas: { text: "text-ok", icon: "check" },
  terlambat: { text: "text-late", icon: "alert" },
  menunggu: { text: "text-wait", icon: "clock" },
  keluar: { text: "text-out", icon: "out" },
};

const STATUS_ICON = {
  check: "M3.5 8.5 6.5 11.5 12.5 4.5",
  alert: "M8 4.5v4M8 11.25v.01M8 1.75 14.5 13.5h-13Z",
  clock: "M8 4.5V8l2.5 1.5M14 8A6 6 0 1 1 2 8a6 6 0 0 1 12 0Z",
  out: "M9.5 3h3.5v10H9.5M6.5 5 3.5 8l3 3M3.5 8h7",
} as const;

export function StatusIcon({ status, className = "size-4" }: { status: DisplayStatus; className?: string }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d={STATUS_ICON[BADGE[status].icon]} />
    </svg>
  );
}

/** The small drawn mark in front of a status word: filled (paid), ring (owed), dashed (waiting), bar (moved out). */
export function StatusMark({ status, className = "" }: { status: DisplayStatus | "lama"; className?: string }) {
  const shape =
    status === "lunas"
      ? "bg-current"
      : status === "terlambat"
        ? "border-2 border-current"
        : status === "menunggu" || status === "lama"
          ? "border-[1.5px] border-dashed border-current"
          : "h-0.5! rounded-none bg-current";
  return <span className={`inline-block size-2.5 shrink-0 rounded-full ${shape} ${className}`} aria-hidden="true" />;
}

/**
 * Status word with its mark. `oldDebt`: the renter still owes old arrears (tracked apart from
 * rent), so "Lunas" would be misleading: show "Tunggakan lama" in amber instead.
 */
export function StatusBadge({ status, detail, oldDebt = false }: { status: DisplayStatus; detail?: string; oldDebt?: boolean }) {
  const { id, en } = RENTER_PAGE_TEXT;
  if (oldDebt && status === "lunas") {
    return (
      <span className="inline-flex items-center gap-2 text-[0.9rem] font-semibold whitespace-nowrap text-wait">
        <StatusMark status="lama" />
        <T id={id.oldDebt} en={en.oldDebt} />
        {detail ? <span className="font-medium">· {detail}</span> : null}
      </span>
    );
  }
  const b = BADGE[status];
  const extra = oldDebt && status === "keluar" ? <T id={id.oldDebtShort} en={en.oldDebtShort} /> : detail;
  return (
    <span className={`inline-flex items-center gap-2 text-[0.9rem] font-semibold whitespace-nowrap ${b.text}`}>
      <StatusMark status={status} />
      <T id={id.status[status]} en={en.status[status]} />
      {extra ? <span className="font-medium">· {extra}</span> : null}
    </span>
  );
}

/** A flat sheet on the tinted page: the main container. */
export function Panel({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`sheet ${className}`}>{children}</section>;
}

/** A sheet with padding (heading inside). */
export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`sheet p-4 sm:p-6 ${className}`}>{children}</section>;
}

export function SectionTitle({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  return (
    <div className="mb-4">
      <h2 className="display text-[1.45rem] text-ink">{children}</h2>
      {sub ? <p className="mt-1 text-[0.92rem] text-muted">{sub}</p> : null}
    </div>
  );
}

export function PageTitle({ children, sub, action }: { children: ReactNode; sub?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-7 flex flex-col gap-4 sm:mb-9 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="display text-[2.6rem] text-balance text-ink sm:text-[3.4rem]">{children}</h1>
        {sub ? <div className="mt-3 max-w-2xl text-[0.95rem] text-muted">{sub}</div> : null}
      </div>
      {action ? <div className="flex shrink-0 flex-wrap gap-2">{action}</div> : null}
    </div>
  );
}

/**
 * A sheet whose body folds away under its heading (native <details>, so it works without JS
 * and keeps its open state across refreshes). `aside` sits at the right of the heading row.
 */
export function CollapsibleSheet({
  title,
  sub,
  aside,
  defaultOpen = false,
  children,
}: {
  title: ReactNode;
  sub?: ReactNode;
  aside?: ReactNode;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  return (
    <section className="sheet overflow-hidden">
      <details open={defaultOpen} className="group">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-4 py-4 hover:bg-well/60 sm:px-6 [&::-webkit-details-marker]:hidden">
          <span className="min-w-0">
            <h2 className="display text-[1.3rem] text-ink">{title}</h2>
            {sub ? <p className="mt-1 text-[0.92rem] text-muted">{sub}</p> : null}
          </span>
          <span className="flex shrink-0 items-center gap-2 text-sm text-muted">
            {aside}
            <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" className="size-4 transition-transform group-open:rotate-180 motion-reduce:transition-none">
              <path fillRule="evenodd" d="M4.22 6.22a.75.75 0 0 1 1.06 0L8 8.94l2.72-2.72a.75.75 0 1 1 1.06 1.06l-3.25 3.25a.75.75 0 0 1-1.06 0L4.22 7.28a.75.75 0 0 1 0-1.06Z" clipRule="evenodd" />
            </svg>
          </span>
        </summary>
        <div className="border-t border-line">{children}</div>
      </details>
    </section>
  );
}

/** Card that holds a footer-layout <ActionForm> (the form provides its own padding). */
export function FormCard({ title, description, children, className = "" }: { title?: ReactNode; description?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`sheet ${className}`}>
      {title ? (
        <div className="border-b border-line px-4 py-4 sm:px-6">
          <h2 className="display text-[1.3rem] text-ink">{title}</h2>
          {description ? <p className="mt-1 text-[0.92rem] text-muted">{description}</p> : null}
        </div>
      ) : null}
      {children}
    </section>
  );
}

/** Table styling shared by admin tables (wrap in a Panel with overflow-hidden). */
export const tableCls = "w-full text-left";
export const theadCls = "label border-b-[1.5px] border-ink text-muted";
export const thCls = "px-4 pt-4 pb-2.5 font-semibold first:pl-5 last:pr-5";
export const tdCls = "px-4 py-3.5 align-middle first:pl-5 last:pr-5";

/** A page's link back to its parent; on phones the site header carries it instead (see parentOf). */
export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="mb-5 hidden min-h-11 items-center gap-1.5 font-medium text-ink-2 hover:text-ink sm:inline-flex">
      <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" className="size-4">
        <path
          fillRule="evenodd"
          d="M9.78 4.22a.75.75 0 0 1 0 1.06L7.06 8l2.72 2.72a.75.75 0 1 1-1.06 1.06L5.47 8.53a.75.75 0 0 1 0-1.06l3.25-3.25a.75.75 0 0 1 1.06 0Z"
          clipRule="evenodd"
        />
      </svg>
      {children}
    </Link>
  );
}

export function Skeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="sheet animate-pulse divide-y divide-line px-4" aria-busy="true">
      <span className="sr-only">
        <T id="Memuat" en="Loading" />
      </span>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center justify-between gap-4 py-4">
          <div className="space-y-2">
            <div className="h-4 w-40 rounded bg-well" />
            <div className="h-3 w-24 rounded bg-well" />
          </div>
          <div className="h-5 w-16 rounded bg-well" />
        </div>
      ))}
    </div>
  );
}

/** Big-number card. */
export function Stat({
  label,
  value,
  tone,
  note,
}: {
  label: ReactNode;
  value: ReactNode;
  tone?: "late" | "ok" | "wait";
  note?: ReactNode;
}) {
  const color = tone === "late" ? "text-late" : tone === "ok" ? "text-ok" : tone === "wait" ? "text-wait" : "text-ink";
  return (
    <div className="sheet p-4">
      <div className="label text-muted">{label}</div>
      <div className={`numeral mt-2.5 text-[2.6rem] ${color}`}>{value}</div>
      {note ? <div className="mt-1 text-sm text-muted">{note}</div> : null}
    </div>
  );
}

/** GOV.UK-style summary list: bold label above the value on phones, side by side on wider screens. */
export function DescriptionList({ children }: { children: ReactNode }) {
  return <dl className="divide-y divide-line">{children}</dl>;
}

export function DescriptionItem({
  label,
  children,
  hint,
  tone,
}: {
  label: ReactNode;
  children: ReactNode;
  hint?: ReactNode;
  tone?: "late" | "ok" | "wait";
}) {
  const color = tone === "late" ? "text-late" : tone === "ok" ? "text-ok" : tone === "wait" ? "text-wait" : "text-ink";
  return (
    <div className="grid gap-1 py-3.5 first:pt-0 last:pb-0 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:gap-4">
      <dt className="font-medium text-muted">{label}</dt>
      <dd>
        <span className={`tabular text-[1.05rem] font-semibold ${color}`}>{children}</span>
        {hint ? <span className="block text-[0.95rem] text-muted">{hint}</span> : null}
      </dd>
    </div>
  );
}

const BUTTON = {
  primary: "bg-ink text-on-ink hover:bg-ink-hover active:translate-y-px focus-visible:outline-ink",
  secondary: "border border-line-strong bg-surface text-ink hover:border-ink/40 hover:bg-well active:translate-y-px",
  danger: "border-[1.5px] border-ink bg-surface text-ink hover:border-late-ink hover:bg-late-soft hover:text-late-ink active:translate-y-px",
} as const;

export type ButtonVariant = keyof typeof BUTTON;

export function buttonCls(variant: ButtonVariant = "primary") {
  return `inline-flex min-h-10 items-center justify-center gap-2 rounded-md px-4 text-[0.92rem] font-semibold whitespace-nowrap transition-[background-color,border-color,transform] duration-150 disabled:opacity-60 ${BUTTON[variant]}`;
}

export function Notice({ tone = "wait", children }: { tone?: "wait" | "late" | "ok"; children: ReactNode }) {
  const cls =
    tone === "late"
      ? "border-late/30 bg-late-soft text-late-ink"
      : tone === "ok"
        ? "border-ok/30 bg-ok-soft text-ok-ink"
        : "border-wait/30 bg-wait-soft text-wait-ink";
  return <div className={`rounded-[4px] border px-4 py-3 text-[0.92rem] ${cls}`}>{children}</div>;
}

/** Status-page banner: the most important thing first (who is late, or all clear). */
export function Banner({ tone, title, children }: { tone: "late" | "ok" | "wait"; title: ReactNode; children?: ReactNode }) {
  const cls =
    tone === "late"
      ? "border-late/30 bg-late-soft text-late-ink"
      : tone === "ok"
        ? "border-ok/30 bg-ok-soft text-ok-ink"
        : "border-wait/30 bg-wait-soft text-wait-ink";
  const status = tone === "late" ? "terlambat" : tone === "ok" ? "lunas" : "menunggu";
  return (
    <div className={`flex gap-3 rounded-[4px] border px-4 py-4 ${cls}`} role="status">
      <StatusIcon status={status} className="mt-0.5 size-6 shrink-0" />
      <div>
        <div className="text-lg font-semibold">{title}</div>
        {children ? <div className="mt-0.5">{children}</div> : null}
      </div>
    </div>
  );
}

/** The date as a wall calendar prints it: Gregorian, then the Hijri date beside it. */
export function DateLine({ date, children }: { date: DateStr; children?: ReactNode }) {
  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <span className="tabular font-medium text-ink-2"><T id={formatDateLong(date)} en={formatDateLong(date, "en")} /></span>
      {formatHijri(date) ? (
        <span className="tabular border-l border-line-strong pl-3">
          <T id={formatHijri(date)} en={formatHijri(date, "en")} />
        </span>
      ) : null}
      {children ? <span className="border-l border-line-strong pl-3 max-sm:hidden">{children}</span> : null}
    </span>
  );
}
