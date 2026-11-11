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
      <div className="-mt-4 mb-8 flex items-center gap-4 border-b border-line sm:-mt-6">
        <div className="min-w-0 flex-1">
          <TabNav items={NAV} label="Menu admin" />
        </div>
        <form action={logout} className="shrink-0">
          <button className="rounded-lg px-3 py-2 font-medium text-muted hover:bg-paper hover:text-ink">Keluar</button>
        </form>
      </div>
      {children}
    </div>
  );
}
