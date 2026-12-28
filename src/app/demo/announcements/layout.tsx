import { SideNav } from "@/app/demo/_parts/SideNav";

const NAV = [
  { href: "/demo/announcements", label: "Minggu ini" },
  { href: "/demo/announcements/riwayat", label: "Riwayat" },
  { href: "/demo/announcements/kafaroh", label: "Kafaroh" },
];

export default function Layout({ children }: LayoutProps<"/demo/announcements">) {
  return (
    <SideNav title="Pengingat" label="Menu pengingat" items={NAV}>
      {children}
    </SideNav>
  );
}
