import Link from "next/link";
import type { ReactNode } from "react";
import { checkboxCls } from "@/components/styles";
import { StatusMark } from "@/components/ui";

/** The four states the assistant pages show, drawn like the rent statuses: a mark plus the word, never colour alone. */
export type Tone = "ok" | "wait" | "late" | "off";

const TONE: Record<Tone, { text: string; mark: "lunas" | "menunggu" | "terlambat" | "keluar" }> = {
  ok: { text: "text-ok", mark: "lunas" },
  wait: { text: "text-wait", mark: "menunggu" },
  late: { text: "text-late", mark: "terlambat" },
  off: { text: "text-out", mark: "keluar" },
};

export function State({ tone, children, className = "" }: { tone: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 text-[0.9rem] font-semibold whitespace-nowrap ${TONE[tone].text} ${className}`}>
      <StatusMark status={TONE[tone].mark} />
      {children}
    </span>
  );
}

/** A row of short facts in one sheet: two across on phones, up to four on wide screens. */
export function Facts({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <dl className={`sheet grid grid-cols-2 gap-px overflow-hidden bg-line lg:grid-cols-4 ${className}`}>{children}</dl>;
}

export function Fact({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <div className="min-w-0 bg-surface px-4 py-3.5 sm:px-5">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="mt-1 font-semibold text-ink">{children}</dd>
      {hint ? <dd className="mt-0.5 text-sm leading-snug text-muted">{hint}</dd> : null}
    </div>
  );
}

/** A checkbox with its title and a grey explanation, the whole row clickable. */
export function CheckRow({ name, defaultChecked, title, hint, className = "" }: { name: string; defaultChecked: boolean; title: string; hint?: ReactNode; className?: string }) {
  return (
    <label className={`flex cursor-pointer items-start gap-3 ${className}`}>
      <input type="checkbox" name={name} defaultChecked={defaultChecked} className={`mt-0.5 ${checkboxCls}`} />
      <span className="min-w-0">
        <span className="block font-medium text-ink">{title}</span>
        {hint ? <span className="mt-0.5 block text-sm leading-snug text-muted">{hint}</span> : null}
      </span>
    </label>
  );
}

/** A heading for a block on a page: title, an optional line under it, and an optional control on the right. */
export function BlockTitle({ children, sub, aside, id }: { children: ReactNode; sub?: ReactNode; aside?: ReactNode; id?: string }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
      <div className="min-w-0">
        <h2 id={id} className="display text-[1.45rem] text-ink">
          {children}
        </h2>
        {sub ? <p className="mt-1 max-w-2xl text-[0.92rem] text-muted">{sub}</p> : null}
      </div>
      {aside ? <div className="shrink-0">{aside}</div> : null}
    </div>
  );
}

/** A quiet text link in the house style (ink, underlined). */
export function TextLink({ href, children, external = false }: { href: string; children: ReactNode; external?: boolean }) {
  const cls = "font-semibold text-ink underline decoration-line-strong underline-offset-2 hover:decoration-ink";
  return external ? (
    <a href={href} target="_blank" rel="noreferrer" className={cls}>
      {children}
    </a>
  ) : (
    <Link href={href} className={cls}>
      {children}
    </Link>
  );
}

/** A group's own page. */
export function groupHref(id: string) {
  return `/asisten/grup/${encodeURIComponent(id)}`;
}
