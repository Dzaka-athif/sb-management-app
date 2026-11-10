import Link from "next/link";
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
      <div className="mb-5 flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-white p-2 shadow-sm">
        <nav className="flex flex-1 flex-wrap gap-1" aria-label="Menu admin">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className="rounded-lg px-3 py-2 font-semibold text-brand hover:bg-brand-soft">
              {n.label}
            </Link>
          ))}
        </nav>
        <form action={logout}>
          <button className="rounded-lg px-3 py-2 text-muted hover:bg-paper">Keluar</button>
        </form>
      </div>
      {children}
    </div>
  );
}
