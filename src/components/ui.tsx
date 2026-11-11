import Link from "next/link";
import type { ReactNode } from "react";
import type { DisplayStatus } from "@/lib/billing/engine";

// GOV.UK-style tags: light background, dark text, normal case, an icon as well as
// a word so the status never depends on colour alone. Never a link.
const BADGE: Record<DisplayStatus, { label: string; cls: string; icon: keyof typeof STATUS_ICON }> = {
  lunas: { label: "Lunas", cls: "bg-ok-soft text-ok-ink", icon: "check" },
  terlambat: { label: "Terlambat", cls: "bg-late-soft text-late-ink", icon: "alert" },
  menunggu: { label: "Menunggu verifikasi", cls: "bg-wait-soft text-wait-ink", icon: "clock" },
  keluar: { label: "Keluar", cls: "bg-out-soft text-out-ink", icon: "out" },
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

export function StatusBadge({ status, detail }: { status: DisplayStatus; detail?: string }) {
  const b = BADGE[status];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[0.95rem] leading-tight whitespace-nowrap ${b.cls}`}>
      <StatusIcon status={status} className="size-4 shrink-0" />
      {b.label}
      {detail ? <span>· {detail}</span> : null}
    </span>
  );
}

/** White bordered card, the main building block of the status-board layout. */
export function Panel({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-xl border border-line bg-white ${className}`}>{children}</section>;
}

/** A page section card with padding (heading inside). */
export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-xl border border-line bg-white p-4 sm:p-6 ${className}`}>{children}</section>;
}

export function SectionTitle({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  return (
    <div className="mb-3">
      <h2 className="text-lg font-semibold">{children}</h2>
      {sub ? <p className="text-sm text-muted">{sub}</p> : null}
    </div>
  );
}

export function PageTitle({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  return (
    <div className="mb-8">
      <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{children}</h1>
      {sub ? <p className="mt-2 max-w-2xl text-muted">{sub}</p> : null}
    </div>
  );
}

export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="mb-6 inline-flex items-center gap-1.5 text-muted hover:text-ink">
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
    <div className="animate-pulse divide-y divide-line rounded-xl border border-line bg-white px-4" aria-busy="true" aria-label="Memuat">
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
  const color = tone === "late" ? "text-late" : tone === "ok" ? "text-ok" : tone === "wait" ? "text-wait" : "text-ink";
  return (
    <div className="rounded-xl border border-line bg-white p-4">
      <div className="text-[0.95rem] text-muted">{label}</div>
      <div className={`tabular mt-1 text-3xl font-semibold tracking-tight ${color}`}>{value}</div>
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
  primary: "bg-ink text-white hover:bg-ink-2",
  secondary: "border border-line-strong bg-white text-ink hover:bg-paper",
  danger: "bg-late text-white hover:opacity-90",
} as const;

export type ButtonVariant = keyof typeof BUTTON;

export function buttonCls(variant: ButtonVariant = "primary") {
  return `inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 font-semibold shadow-xs transition-colors disabled:opacity-60 ${BUTTON[variant]}`;
}

export function Notice({ tone = "wait", children }: { tone?: "wait" | "late" | "ok"; children: ReactNode }) {
  const cls =
    tone === "late"
      ? "border-late/30 bg-late-soft text-late-ink"
      : tone === "ok"
        ? "border-ok/30 bg-ok-soft text-ok-ink"
        : "border-wait/30 bg-wait-soft text-wait-ink";
  return <div className={`rounded-xl border px-4 py-3 ${cls}`}>{children}</div>;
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
    <div className={`flex gap-3 rounded-xl border px-4 py-4 ${cls}`} role="status">
      <StatusIcon status={status} className="mt-0.5 size-6 shrink-0" />
      <div>
        <div className="text-lg font-semibold">{title}</div>
        {children ? <div className="mt-0.5">{children}</div> : null}
      </div>
    </div>
  );
}
