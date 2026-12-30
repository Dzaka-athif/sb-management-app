import type { Metadata } from "next";
import { T } from "@/components/Lang";
import { TabNav } from "@/components/NavLinks";
import { logout } from "@/app/login/actions";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const name = (await getT())("Asisten WhatsApp", "WhatsApp assistant");
  return { title: { default: name, template: `%s · ${name}` } };
}

const NAV = [
  { href: "/asisten", label: <T id="Grup" en="Groups" />, also: ["/asisten/grup"] },
  { href: "/asisten/coba", label: <T id="Coba asisten" en="Try the assistant" /> },
  { href: "/asisten/pribadi", label: <T id="Chat pribadi" en="Private chats" /> },
  { href: "/asisten/kalender", label: <T id="Kalender" en="Calendar" /> },
  { href: "/asisten/catatan", label: <T id="Catatan" en="Notes" /> },
  { href: "/asisten/aktivitas", label: <T id="Aktivitas" en="Activity" /> },
  { href: "/asisten/pengaturan", label: <T id="Pengaturan" en="Settings" /> },
];

export default function AsistenLayout({ children }: LayoutProps<"/asisten">) {
  return (
    <div className="lg:grid lg:grid-cols-[11.5rem_minmax(0,1fr)] lg:gap-10">
      <aside className="-mt-2 mb-6 sm:-mt-4 lg:mt-0 lg:-ml-3 lg:mb-0">
        <div className="lg:sticky lg:top-6">
          <p className="mb-2 hidden px-3 text-sm font-bold text-ink lg:block">
            <T id="Asisten" en="Assistant" />
          </p>
          <TabNav
            items={NAV}
            label={["Menu asisten", "Assistant menu"]}
            trailing={
              <form action={logout}>
                <button className="w-full rounded-md px-3 py-2.5 text-left font-medium text-muted hover:bg-surface hover:text-ink">
                  <T id="Keluar" en="Log out" />
                </button>
              </form>
            }
          />
        </div>
      </aside>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
