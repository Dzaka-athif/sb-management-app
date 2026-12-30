import { SideNav } from "@/app/demo/_parts/SideNav";
import { T } from "@/components/Lang";

const NAV = [
  { href: "/demo/announcements", label: <T id="Minggu ini" en="This week" /> },
  { href: "/demo/announcements/riwayat", label: <T id="Riwayat" en="History" /> },
  { href: "/demo/announcements/kafaroh", label: "Kafaroh" },
];

export default function Layout({ children }: LayoutProps<"/demo/announcements">) {
  return (
    <SideNav title={<T id="Pengingat" en="Reminders" />} label={["Menu pengingat", "Reminders menu"]} items={NAV}>
      {children}
    </SideNav>
  );
}
