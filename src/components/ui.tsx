import Link from "next/link";
import type { ReactNode } from "react";
import type { DisplayStatus } from "@/lib/billing/engine";

// Pill badges (after Untitled UI): tinted fill, matching border, an icon as well
// as a word so the status never depends on colour alone. Never a link.
const BADGE: Record<DisplayStatus, { label: string; cls: string; icon: keyof typeof STATUS_ICON }> = {
  lunas: { label: "Lunas", cls: "bg-ok-soft text-ok-ink ring-ok/35", icon: "check" },
  terlambat: { label: "Terlambat", cls: "bg-late-soft text-late-ink ring-late/35", icon: "alert" },
  menunggu: { label: "Menunggu verifikasi", cls: "bg-wait-soft text-wait-ink ring-wait/40", icon: "clock" },
  keluar: { label: "Keluar", cls: "bg-out-soft text-out-ink ring-out/35", icon: "out" },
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

export function statusLabel(status: DisplayStatus) {
  return BADGE[status].label;
}

/**
 * Status pill. `oldDebt`: the renter still owes old arrears (tracked apart from
 * rent), so "Lunas" would be misleading: show an amber "Tunggakan lama" instead.
 */
export function StatusBadge({ status, detail, oldDebt = false }: { status: DisplayStatus; detail?: string; oldDebt?: boolean }) {
  if (oldDebt && status === "lunas") {
    return (
      <span className={`inline-flex items-center gap-1 rounded-[4px] px-2 py-0.5 text-sm font-semibold whitespace-nowrap ring-1 ring-inset ${BADGE.menunggu.cls}`}>
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-3.5 shrink-0">
          <path d={STATUS_ICON.alert} />
        </svg>
        Tunggakan lama
        {detail ? <span>· {detail}</span> : null}
      </span>
    );
  }
  const b = BADGE[status];
  const extra = oldDebt && status === "keluar" ? "tunggakan lama" : detail;
  return (
    <span className={`inline-flex items-center gap-1 rounded-[4px] px-2 py-0.5 text-sm font-semibold whitespace-nowrap ring-1 ring-inset ${b.cls}`}>
      <StatusIcon status={status} className="size-3.5 shrink-0" />
      {b.label}
      {extra ? <span>· {extra}</span> : null}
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
      <h2 className="text-lg font-bold text-sampul">{children}</h2>
      {sub ? <p className="mt-0.5 text-[0.95rem] text-muted">{sub}</p> : null}
    </div>
  );
}

export function PageTitle({ children, sub, action }: { children: ReactNode; sub?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:mb-8 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-[1.9rem] leading-tight font-bold tracking-tight text-ink sm:text-4xl">{children}</h1>
        {sub ? <p className="mt-2 max-w-2xl text-ink-2">{sub}</p> : null}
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
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-4 py-4 hover:bg-paper/60 sm:px-6 [&::-webkit-details-marker]:hidden">
          <span className="min-w-0">
            <h2 className="text-lg font-bold text-sampul">{title}</h2>
            {sub ? <p className="mt-0.5 text-[0.95rem] text-muted">{sub}</p> : null}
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
          <h2 className="text-lg font-bold text-sampul">{title}</h2>
          {description ? <p className="mt-0.5 text-[0.95rem] text-muted">{description}</p> : null}
        </div>
      ) : null}
      {children}
    </section>
  );
}

/** Table styling shared by admin tables (wrap in a Panel with overflow-hidden). */
export const tableCls = "w-full text-left";
export const theadCls = "border-b border-line-strong bg-paper text-[0.8rem] uppercase tracking-wider text-muted";
export const thCls = "px-4 py-2.5 font-semibold first:pl-5 last:pr-5";
export const tdCls = "px-4 py-3.5 align-middle first:pl-5 last:pr-5";

export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="mb-5 inline-flex min-h-11 items-center gap-1.5 font-medium text-ink-2 hover:text-sampul">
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
    <div className="sheet animate-pulse divide-y divide-line px-4" aria-busy="true" aria-label="Memuat">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center justify-between gap-4 py-4">
          <div className="space-y-2">
            <div className="h-4 w-40 rounded bg-paper" />
            <div className="h-3 w-24 rounded bg-paper" />
          </div>
          <div className="h-5 w-16 rounded bg-paper" />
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
  label: string;
  value: ReactNode;
  tone?: "late" | "ok" | "wait";
  note?: ReactNode;
}) {
  const color = tone === "late" ? "text-late" : tone === "ok" ? "text-ok" : tone === "wait" ? "text-wait" : "text-figure";
  return (
    <div className="sheet p-4">
      <div className="text-[0.95rem] font-medium text-ink-2">{label}</div>
      <div className={`tabular mt-1 text-3xl font-bold ${color}`}>{value}</div>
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
  label: string;
  children: ReactNode;
  hint?: ReactNode;
  tone?: "late" | "ok" | "wait";
}) {
  const color = tone === "late" ? "text-late" : tone === "ok" ? "text-ok" : tone === "wait" ? "text-wait" : "text-ink";
  return (
    <div className="grid gap-1 py-3.5 first:pt-0 last:pb-0 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:gap-4">
      <dt className="font-semibold text-ink-2">{label}</dt>
      <dd>
        <span className={`tabular text-lg font-medium ${color}`}>{children}</span>
        {hint ? <span className="block text-[0.95rem] text-muted">{hint}</span> : null}
      </dd>
    </div>
  );
}

const BUTTON = {
  primary: "bg-sampul text-sampul-ink shadow-[0_1px_0_rgb(8_58_55)] hover:bg-sampul-dark focus-visible:outline-sampul",
  secondary: "border border-line-strong bg-slip text-ink hover:border-sampul/50 hover:bg-paper",
  danger: "bg-late text-white hover:bg-late-ink",
} as const;

export type ButtonVariant = keyof typeof BUTTON;

export function buttonCls(variant: ButtonVariant = "primary") {
  return `inline-flex min-h-11 items-center justify-center gap-2 rounded-md px-4 font-semibold whitespace-nowrap transition-colors disabled:opacity-60 ${BUTTON[variant]}`;
}

export function Notice({ tone = "wait", children }: { tone?: "wait" | "late" | "ok"; children: ReactNode }) {
  const cls =
    tone === "late"
      ? "border-late/30 bg-late-soft text-late-ink"
      : tone === "ok"
        ? "border-ok/30 bg-ok-soft text-ok-ink"
        : "border-wait/30 bg-wait-soft text-wait-ink";
  return <div className={`rounded-md border px-4 py-3 ${cls}`}>{children}</div>;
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
    <div className={`flex gap-3 rounded-md border px-4 py-4 ${cls}`} role="status">
      <StatusIcon status={status} className="mt-0.5 size-6 shrink-0" />
      <div>
        <div className="text-lg font-semibold">{title}</div>
        {children ? <div className="mt-0.5">{children}</div> : null}
      </div>
    </div>
  );
}
