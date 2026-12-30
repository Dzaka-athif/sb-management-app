import Link from "next/link";
import type { ReactNode } from "react";

/** One section on a landing page: its name and what it does, then its live status (beside it from 768px). */
export function Door({
  href,
  title,
  description,
  status,
  tag,
}: {
  href: string;
  title: ReactNode;
  description: ReactNode;
  /** The section's live state: the figure that matters, then a quiet note. Brings its own top margin for the phone layout. */
  status: ReactNode;
  /** A quiet mark after the description. */
  tag?: ReactNode;
}) {
  return (
    <li>
      <Link
        href={href}
        className="group block border-b border-line py-6 transition-[border-color,box-shadow] hover:border-ink focus-visible:border-ink focus-visible:shadow-[inset_0_-2px_0_var(--color-ink)] focus-visible:outline-none! sm:py-7 md:grid md:grid-cols-[minmax(0,1fr)_17rem] md:items-center md:gap-x-10 lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_24rem]"
      >
        <span className="block min-w-0">
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="display inline-flex items-center gap-2 text-[1.9rem] sm:text-[2.2rem]">
              {title}
              <svg
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="size-5 text-muted transition-[color,transform] duration-300 ease-(--ease-out-expo) group-hover:translate-x-1 group-hover:text-ink group-focus-visible:translate-x-1 group-focus-visible:text-ink motion-reduce:transition-none"
                aria-hidden="true"
              >
                <path d="M3 8h10M9 4l4 4-4 4" />
              </svg>
            </span>
          </span>
          <span className="mt-1.5 block text-pretty text-ink-2">
            {description}
            {tag}
          </span>
        </span>
        {status}
      </Link>
    </li>
  );
}

/**
 * A section's status: a small label, then the figure with a quiet note on its
 * baseline, set as a condensed numeral.
 */
export function Status({
  label,
  figure,
  tone = "ink",
  note,
}: {
  label: ReactNode;
  figure: ReactNode;
  tone?: "ink" | "late" | "ok";
  note?: ReactNode;
}) {
  const color =
    tone === "late" ? "text-late" : tone === "ok" ? "text-ok" : "text-ink";
  return (
    <span className="mt-4 block md:mt-0">
      <span
        className={`flex items-center gap-1.5 text-[0.85rem] font-medium ${tone === "ink" ? "text-muted" : color}`}
      >
        {label}
      </span>
      <span className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
        <span className={`numeral text-[2.3rem] sm:text-[2.7rem] ${color}`}>
          {figure}
        </span>
        {note ? (
          <span className="text-[0.88rem] text-muted">{note}</span>
        ) : null}
      </span>
    </span>
  );
}

export function StatusBlank({ tall = false }: { tall?: boolean }) {
  return (
    <span
      className={`mt-4 block md:mt-0 ${tall ? "h-[4.5rem]" : "h-[3.6rem]"}`}
      aria-hidden="true"
    />
  );
}
