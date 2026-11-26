import { TabNav } from "@/components/NavLinks";
import { logout } from "@/app/login/actions";

const NAV = [
  { href: "/sb-management/admin", label: "Beranda" },
  { href: "/sb-management/admin/catat", label: "Catat bayar" },
  { href: "/sb-management/admin/penyewa", label: "Penyewa" },
  { href: "/sb-management/admin/kamar", label: "Kamar" },
  { href: "/sb-management/admin/log", label: "Log" },
  { href: "/sb-management/admin/whatsapp", label: "WhatsApp" },
  { href: "/sb-management/admin/pengaturan", label: "Pengaturan" },
];

export default function AdminLayout({ children }: LayoutProps<"/sb-management/admin">) {
  return (
    <div className="min-[1200px]:-mx-6 lg:grid lg:grid-cols-[11.5rem_minmax(0,1fr)] lg:gap-10">
      <aside className="-mt-2 mb-6 sm:-mt-4 lg:mt-0 lg:mb-0">
        <div className="lg:sticky lg:top-6">
          <p className="mb-2 hidden px-3 text-sm font-bold text-sampul lg:block">Admin</p>
          <TabNav
            items={NAV}
            label="Menu admin"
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
