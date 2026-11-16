import type { Metadata } from "next";

export const metadata: Metadata = {
  title: { default: "Rumah Sabilillah", template: "%s · Rumah Sabilillah" },
  description: "Status pembayaran sewa Rumah Sabilillah SB3 & SB7",
};

export default function SbManagementLayout({ children }: LayoutProps<"/sb-management">) {
  return children;
}
