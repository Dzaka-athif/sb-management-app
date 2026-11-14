import { TabNav } from "@/components/NavLinks";
import { logout } from "../login/actions";

const NAV = [
  { href: "/admin", label: "Beranda" },
  { href: "/admin/catat", label: "Catat bayar" },
  { href: "/admin/penyewa", label: "Penyewa" },
  { href: "/admin/kamar", label: "Kamar" },
  { href: "/admin/log", label: "Log" },
  { href: "/admin/pengaturan", label: "Pengaturan" },
];

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <div className="min-[1200px]:-mx-6 lg:grid lg:grid-cols-[11.5rem_minmax(0,1fr)] lg:gap-10">
      <aside className="-mt-2 mb-6 sm:-mt-4 lg:mt-0 lg:mb-0">
        <div className="lg:sticky lg:top-6">
          <p className="mb-2 hidden px-3 text-xs font-semibold tracking-wide text-muted uppercase lg:block">Admin</p>
          <TabNav
            items={NAV}
            label="Menu admin"
            trailing={
              <form action={logout}>
                <button className="w-full rounded-lg px-3 py-2 text-left font-medium text-muted hover:bg-white hover:text-ink">Keluar</button>
              </form>
            }
          />
        </div>
      </aside>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
