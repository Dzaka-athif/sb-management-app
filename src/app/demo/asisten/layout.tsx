import { SideNav } from "@/app/demo/_parts/SideNav";
import { T } from "@/components/Lang";

const NAV = [
  { href: "/demo/asisten", label: <T id="Grup" en="Group" /> },
  { href: "/demo/asisten/kalender", label: <T id="Kalender" en="Calendar" /> },
  { href: "/demo/asisten/catatan", label: <T id="Catatan" en="Notes" /> },
  { href: "/demo/asisten/aktivitas", label: <T id="Aktivitas" en="Activity" /> },
];

export default function Layout({ children }: LayoutProps<"/demo/asisten">) {
  return (
    <SideNav title={<T id="Asisten" en="Assistant" />} label={["Menu asisten", "Assistant menu"]} items={NAV}>
      {children}
    </SideNav>
  );
}
