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
    <span className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-sm font-semibold whitespace-nowrap ${b.cls}`}>
      {b.label}
      {detail ? <span className="font-normal">· {detail}</span> : null}
    </span>
  );
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-2xl border border-line bg-white p-4 shadow-sm ${className}`}>{children}</section>;
}

export function PageTitle({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  return (
    <div className="mb-4">
      <h1 className="text-2xl font-bold">{children}</h1>
      {sub ? <p className="mt-1 text-muted">{sub}</p> : null}
    </div>
  );
}

export function Skeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="animate-pulse space-y-3" aria-busy="true" aria-label="Memuat">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="h-16 rounded-2xl bg-line/60" />
      ))}
    </div>
  );
}

export function Stat({ label, value, tone }: { label: string; value: ReactNode; tone?: "late" | "ok" | "wait" }) {
  const color = tone === "late" ? "text-late" : tone === "ok" ? "text-ok" : tone === "wait" ? "text-wait" : "text-ink";
  return (
    <div className="rounded-xl bg-paper p-3">
      <div className="text-sm text-muted">{label}</div>
      <div className={`tabular text-xl font-bold ${color}`}>{value}</div>
    </div>
  );
}
