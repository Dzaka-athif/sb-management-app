"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { T } from "@/components/Lang";
import { selectCls } from "@/components/styles";

/** Where the requests came from: changing it loads the list for that place, keeping the other filter. */
export function PlaceSelect({ options, value, base }: { options: { value: string; label: string }[]; value: string; base: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <label className="flex min-w-0 items-center gap-2">
      <span className="shrink-0 text-[0.92rem] text-muted">
        <T id="Dari" en="From" />
      </span>
      <select
        value={value}
        aria-busy={pending}
        onChange={(e) => {
          const p = new URLSearchParams(base);
          if (e.target.value) p.set("dari", e.target.value);
          else p.delete("dari");
          const q = p.toString();
          start(() => router.replace(`/asisten/aktivitas${q ? `?${q}` : ""}`, { scroll: false }));
        }}
        className={`${selectCls} min-w-0 sm:w-64 ${pending ? "opacity-60" : ""}`}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}
