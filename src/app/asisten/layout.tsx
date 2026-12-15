import type { Metadata } from "next";
import { TabNav } from "@/components/NavLinks";
import { logout } from "@/app/login/actions";

export const metadata: Metadata = {
  title: { default: "Asisten WhatsApp", template: "%s · Asisten WhatsApp" },
};

const NAV = [
  { href: "/asisten", label: "Grup", also: ["/asisten/grup"] },
  { href: "/asisten/coba", label: "Coba asisten" },
  { href: "/asisten/pribadi", label: "Chat pribadi" },
  { href: "/asisten/kalender", label: "Kalender" },
  { href: "/asisten/catatan", label: "Catatan" },
  { href: "/asisten/aktivitas", label: "Aktivitas" },
  { href: "/asisten/pengaturan", label: "Pengaturan" },
];

export default function AsistenLayout({ children }: LayoutProps<"/asisten">) {
  return (
    <div className="lg:grid lg:grid-cols-[11.5rem_minmax(0,1fr)] lg:gap-10">
      <aside className="-mt-2 mb-6 sm:-mt-4 lg:mt-0 lg:-ml-3 lg:mb-0">
        <div className="lg:sticky lg:top-6">
          <p className="mb-2 hidden px-3 text-sm font-bold text-ink lg:block">Asisten</p>
          <TabNav
            items={NAV}
            label="Menu asisten"
            trailing={
              <form action={logout}>
                <button className="w-full rounded-md px-3 py-2.5 text-left font-medium text-muted hover:bg-surface hover:text-ink">Keluar</button>
              </form>
            }
          />
        </div>
      </aside>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
