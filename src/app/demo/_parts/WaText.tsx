import Link from "next/link";
import { Fragment } from "react";

/** A WhatsApp message as the app shows it: *bold*, line breaks, and the demo's own links clickable. */
export function WaText({ children }: { children: string }) {
  return (
    <span className="block whitespace-pre-line wrap-anywhere">
      {children.split(/(\*[^*\n]+\*|\/demo\/[\w/-]+)/).map((part, i) => {
        if (i % 2 === 0) return <Fragment key={i}>{part}</Fragment>;
        if (part.startsWith("*"))
          return (
            <b key={i} className="font-semibold">
              {part.slice(1, -1)}
            </b>
          );
        return (
          <Link key={i} href={part} className="underline">
            {part}
          </Link>
        );
      })}
    </span>
  );
}
