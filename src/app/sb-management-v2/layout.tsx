import type { Metadata } from "next";
import Link from "next/link";
import { Notice } from "@/components/ui";

export const metadata: Metadata = {
  title: { default: "Rumah Sabilillah v2", template: "%s · Rumah Sabilillah v2" },
  description: "Versi uji coba: bot WhatsApp lewat gateway pihak ketiga (Fonnte)",
};

/**
 * v2 (spec §16): the same data and pages as /sb-management, with the WhatsApp
 * bot running through a third-party gateway instead of Meta's Cloud API.
 */
export default function SbManagementV2Layout({ children }: LayoutProps<"/sb-management-v2">) {
  return (
    <div className="space-y-6">
      <Notice>
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <span>
            <strong>Versi 2 (uji coba).</strong> Data sama dengan versi utama; bot WhatsApp lewat gateway pihak ketiga.
          </span>
          <Link href="/sb-management" className="shrink-0 font-semibold whitespace-nowrap underline">
            Buka versi utama
          </Link>
        </div>
      </Notice>
      {children}
    </div>
  );
}
