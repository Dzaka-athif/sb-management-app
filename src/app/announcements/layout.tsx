import type { Metadata } from "next";
import { T } from "@/components/Lang";
import { TabNav } from "@/components/NavLinks";
import { logout } from "@/app/login/actions";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const name = (await getT())("Pengingat", "Reminders");
  return { title: { default: name, template: `%s · ${name}` } };
}

const NAV = [
  { href: "/announcements", label: <T id="Minggu ini" en="This week" /> },
  { href: "/announcements/riwayat", label: <T id="Riwayat" en="History" /> },
  { href: "/announcements/kafaroh", label: "Kafaroh" },
  { href: "/announcements/pengaturan", label: <T id="Pengaturan" en="Settings" /> },
  { href: "/announcements/whatsapp", label: "WhatsApp" },
];

export default function AnnouncementsLayout({ children }: LayoutProps<"/announcements">) {
  return (
    <div className="lg:grid lg:grid-cols-[11.5rem_minmax(0,1fr)] lg:gap-10">
      <aside className="-mt-2 mb-6 sm:-mt-4 lg:mt-0 lg:-ml-3 lg:mb-0">
        <div className="lg:sticky lg:top-6">
          <p className="mb-2 hidden px-3 text-sm font-bold text-ink lg:block"><T id="Pengingat" en="Reminders" /></p>
          <TabNav
            items={NAV}
            label={["Menu pengingat", "Reminders menu"]}
            trailing={
              <form action={logout}>
                <button className="w-full rounded-md px-3 py-2.5 text-left font-medium text-muted hover:bg-surface hover:text-ink"><T id="Keluar" en="Log out" /></button>
              </form>
            }
          />
        </div>
      </aside>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
