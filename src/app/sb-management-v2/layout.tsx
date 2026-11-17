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
          <span className="flex shrink-0 flex-wrap gap-x-4 gap-y-1 font-medium whitespace-nowrap">
            <Link href="/sb-management-v2" className="underline-offset-2 hover:underline">
              Status
            </Link>
            <Link href="/sb-management-v2/gateway" className="underline-offset-2 hover:underline">
              Konsol gateway
            </Link>
            <Link href="/sb-management" className="underline-offset-2 hover:underline">
              Versi utama
            </Link>
          </span>
        </div>
      </Notice>
      {children}
    </div>
  );
}
