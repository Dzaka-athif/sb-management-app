import type { Metadata } from "next";

export const metadata: Metadata = {
  title: { default: "Rumah Sabilillah", template: "%s · Rumah Sabilillah" },
  // i18n-ok: read by link previews, which have no language choice.
  description: "Status pembayaran sewa Rumah Sabilillah SB3 & SB7",
};

export default function SbManagementLayout({ children }: LayoutProps<"/sb-management">) {
  return children;
}
