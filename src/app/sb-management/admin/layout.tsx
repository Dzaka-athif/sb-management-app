import { TabNav } from "@/components/NavLinks";
import { T } from "@/components/Lang";
import { logout } from "@/app/login/actions";

const NAV = [
  { href: "/sb-management/admin", label: <T id="Beranda" en="Home" /> },
  { href: "/sb-management/admin/catat", label: <T id="Catat bayar" en="Record payment" /> },
  { href: "/sb-management/admin/tunai", label: <T id="Tunai" en="Cash" /> },
  { href: "/sb-management/admin/penyewa", label: <T id="Penyewa" en="Renters" /> },
  { href: "/sb-management/admin/kamar", label: <T id="Kamar" en="Rooms" /> },
  { href: "/sb-management/admin/log", label: "Log" },
  { href: "/sb-management/admin/whatsapp", label: "WhatsApp" },
  { href: "/sb-management/admin/pengaturan", label: <T id="Pengaturan" en="Settings" /> },
];

export default function AdminLayout({ children }: LayoutProps<"/sb-management/admin">) {
  return (
    <div className="lg:grid lg:grid-cols-[11.5rem_minmax(0,1fr)] lg:gap-10">
      <aside className="-mt-2 mb-6 sm:-mt-4 lg:mt-0 lg:-ml-3 lg:mb-0">
        <div className="lg:sticky lg:top-6">
          <p className="mb-2 hidden px-3 text-sm font-bold text-ink lg:block">Admin</p>
          <TabNav
            items={NAV}
            label={["Menu admin", "Admin menu"]}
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
