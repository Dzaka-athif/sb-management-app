import type { Metadata, Viewport } from "next";
import { Public_Sans, Spline_Sans_Mono } from "next/font/google";
import { SiteHeader } from "@/components/NavLinks";
import "./globals.css";

const publicSans = Public_Sans({ subsets: ["latin"], variable: "--font-public-sans", display: "swap" });
const splineMono = Spline_Sans_Mono({ subsets: ["latin"], weight: ["500", "700"], variable: "--font-spline-mono", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Sabilillah Sydney", template: "%s · Sabilillah Sydney" },
  description: "Halaman pengurus: Rumah Sabilillah dan piket masjid",
  robots: { index: false, follow: false },
  // Meta Business domain verification for aidasydney.com.au (needed for WhatsApp Business).
  other: { "facebook-domain-verification": "c69o6nnmsjbch8sz1m556dv08npfol" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0d4f4b",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="id" className={`${publicSans.variable} ${splineMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <header className="stitch bg-sampul text-sampul-ink">
          <SiteHeader />
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:py-9">{children}</main>
        <footer className="border-t border-line">
          <div className="mx-auto max-w-6xl px-4 py-6 text-[0.95rem] text-muted">
            Rumah Sabilillah dibeli dengan infaq jamaah. Jazakumullahu khairan atas amanahnya.
          </div>
        </footer>
      </body>
    </html>
  );
}
