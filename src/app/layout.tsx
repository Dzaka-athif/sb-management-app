import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import Link from "next/link";
import { SiteNav } from "@/components/NavLinks";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Rumah Sabilillah", template: "%s · Rumah Sabilillah" },
  description: "Status pembayaran sewa Rumah Sabilillah SB3 & SB7",
  robots: { index: false, follow: false },
  // Meta Business domain verification for aidasydney.com.au (needed for WhatsApp Business).
  other: { "facebook-domain-verification": "c69o6nnmsjbch8sz1m556dv08npfol" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#ffffff",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="id" className={`${inter.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <header className="border-b border-line bg-white">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
            <Link href="/" className="flex items-center gap-3">
              <span className="grid size-9 place-items-center rounded-lg bg-brand text-white" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" className="size-5">
                  <path d="M3 11 12 4l9 7" />
                  <path d="M5.5 9.5V20h13V9.5" />
                  <path d="M10 20v-5.5h4V20" />
                </svg>
              </span>
              <span className="flex flex-col leading-tight">
                <span className="font-semibold">Rumah Sabilillah</span>
                <span className="hidden text-sm text-muted sm:block">Status sewa SB3 &amp; SB7</span>
              </span>
            </Link>
            <SiteNav />
          </div>
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:py-10">{children}</main>
        <footer className="border-t border-line bg-white">
          <div className="mx-auto max-w-6xl px-4 py-6 text-sm text-muted">
            Rumah Sabilillah dibeli dengan infaq jamaah. Jazakumullahu khairan atas amanahnya.
          </div>
        </footer>
      </body>
    </html>
  );
}
