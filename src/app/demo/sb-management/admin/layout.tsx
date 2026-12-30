import { SideNav } from "@/app/demo/_parts/SideNav";
import { T } from "@/components/Lang";

const NAV = [
  { href: "/demo/sb-management/admin", label: <T id="Beranda" en="Home" /> },
  { href: "/demo/sb-management/admin/catat", label: <T id="Catat bayar" en="Record payment" /> },
];

export default function Layout({ children }: LayoutProps<"/demo/sb-management/admin">) {
  return (
    <SideNav title="Admin" label={["Menu admin", "Admin menu"]} items={NAV}>
      {children}
    </SideNav>
  );
}
