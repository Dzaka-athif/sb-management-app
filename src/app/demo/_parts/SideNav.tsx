import type { ReactNode } from "react";
import type { Pair } from "@/lib/i18n/shared";
import { type NavItem, TabNav } from "@/components/NavLinks";

/** A section's side menu, as on the real site, without the pages the demo leaves out. */
export function SideNav({ title, label, items, children }: { title: ReactNode; label: Pair; items: NavItem[]; children: ReactNode }) {
  return (
    <div className="lg:grid lg:grid-cols-[11.5rem_minmax(0,1fr)] lg:gap-10">
      <aside className="-mt-2 mb-6 sm:-mt-4 lg:mt-0 lg:-ml-3 lg:mb-0">
        <div className="lg:sticky lg:top-6">
          <p className="mb-2 hidden px-3 text-sm font-bold text-ink lg:block">{title}</p>
          <TabNav items={items} label={label} />
        </div>
      </aside>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
