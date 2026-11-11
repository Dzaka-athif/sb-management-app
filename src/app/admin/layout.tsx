import { TabNav } from "@/components/NavLinks";
import { logout } from "../login/actions";

const NAV = [
  { href: "/admin", label: "Antrian" },
  { href: "/admin/catat", label: "Catat bayar" },
  { href: "/admin/penyewa", label: "Penyewa" },
  { href: "/admin/kamar", label: "Kamar" },
  { href: "/admin/log", label: "Log" },
  { href: "/admin/pengaturan", label: "Pengaturan" },
];

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <div>
      <div className="-mt-2 mb-8 rounded-xl border border-line bg-white px-4 shadow-xs sm:-mt-4 sm:px-5">
        <TabNav
          items={NAV}
          label="Menu admin"
          trailing={
            <form action={logout}>
              <button className="rounded-lg px-3 py-2 font-medium text-muted hover:bg-paper hover:text-ink">Keluar</button>
            </form>
          }
        />
      </div>
      {children}
    </div>
  );
}
