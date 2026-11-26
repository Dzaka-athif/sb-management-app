import type { Metadata } from "next";
import { TabNav } from "@/components/NavLinks";
import { logout } from "@/app/login/actions";

export const metadata: Metadata = {
  title: { default: "Bot WhatsApp", template: "%s · Bot WhatsApp" },
};

const NAV = [
  { href: "/whatsapp", label: "Nomor bot" },
  { href: "/whatsapp/pesan", label: "Pesan otomatis" },
];

/** The WhatsApp bot, shared by Rumah Sabilillah and Piket & Pengumuman (admin only). */
export default function WhatsAppLayout({ children }: LayoutProps<"/whatsapp">) {
  return (
    <div className="min-[1200px]:-mx-6 lg:grid lg:grid-cols-[11.5rem_minmax(0,1fr)] lg:gap-10">
      <aside className="-mt-2 mb-6 sm:-mt-4 lg:mt-0 lg:mb-0">
        <div className="lg:sticky lg:top-6">
          <p className="mb-2 hidden px-3 text-sm font-bold text-sampul lg:block">WhatsApp</p>
          <TabNav
            items={NAV}
            label="Menu WhatsApp"
            trailing={
              <form action={logout}>
                <button className="w-full rounded-md px-3 py-2.5 text-left font-medium text-muted hover:bg-slip hover:text-ink">Keluar</button>
              </form>
            }
          />
        </div>
      </aside>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
