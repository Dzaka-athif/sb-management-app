import Link from "next/link";
import type { ReactNode } from "react";
import type { DisplayStatus } from "@/lib/billing/engine";

const BADGE: Record<DisplayStatus, { label: string; cls: string }> = {
  lunas: { label: "Lunas", cls: "bg-ok-soft text-ok" },
  terlambat: { label: "Terlambat", cls: "bg-late-soft text-late" },
  menunggu: { label: "Menunggu verifikasi", cls: "bg-wait-soft text-wait" },
  keluar: { label: "Keluar", cls: "bg-out-soft text-out" },
};

export function StatusBadge({ status, detail }: { status: DisplayStatus; detail?: string }) {
  const b = BADGE[status];
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-sm font-medium whitespace-nowrap ${b.cls}`}
    >
      {b.label}
      {detail ? <span className="opacity-80">· {detail}</span> : null}
    </span>
  );
}

/** A page section: a heading on a hairline rule, no box. */
export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`border-t border-line pt-5 ${className}`}>{children}</section>;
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
    <div className="animate-pulse divide-y divide-line border-t border-line" aria-busy="true" aria-label="Memuat">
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

/** Stat with a hairline on top, Catalyst-style. */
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
    <div className="border-t border-line pt-4">
      <div className="text-muted">{label}</div>
      <div className={`tabular mt-2 text-3xl font-semibold tracking-tight ${color}`}>{value}</div>
      {note ? <div className="mt-2 text-sm text-muted">{note}</div> : null}
    </div>
  );
}

/** Label/value rows separated by hairlines. */
export function DescriptionList({ children }: { children: ReactNode }) {
  return <dl className="divide-y divide-line border-t border-line">{children}</dl>;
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
  const color = tone === "late" ? "text-late" : tone === "ok" ? "text-ok" : tone === "wait" ? "text-wait" : "";
  return (
    <div className="grid gap-0.5 py-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:gap-4">
      <dt className="text-muted">{label}</dt>
      <dd>
        <span className={`tabular font-medium ${color}`}>{children}</span>
        {hint ? <span className="block text-sm text-muted">{hint}</span> : null}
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
  const cls = tone === "late" ? "bg-late-soft text-late" : tone === "ok" ? "bg-ok-soft text-ok" : "bg-wait-soft text-wait";
  return <div className={`rounded-lg px-4 py-3 ${cls}`}>{children}</div>;
}
