import { SideNav } from "@/app/demo/_parts/SideNav";

const NAV = [
  { href: "/demo/asisten", label: "Grup" },
  { href: "/demo/asisten/kalender", label: "Kalender" },
  { href: "/demo/asisten/catatan", label: "Catatan" },
  { href: "/demo/asisten/aktivitas", label: "Aktivitas" },
];

export default function Layout({ children }: LayoutProps<"/demo/asisten">) {
  return (
    <SideNav title="Asisten" label="Menu asisten" items={NAV}>
      {children}
    </SideNav>
  );
}
