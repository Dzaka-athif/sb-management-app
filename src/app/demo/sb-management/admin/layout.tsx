import { SideNav } from "@/app/demo/_parts/SideNav";

const NAV = [
  { href: "/demo/sb-management/admin", label: "Beranda" },
  { href: "/demo/sb-management/admin/catat", label: "Catat bayar" },
];

export default function Layout({ children }: LayoutProps<"/demo/sb-management/admin">) {
  return (
    <SideNav title="Admin" label="Menu admin" items={NAV}>
      {children}
    </SideNav>
  );
}
