import type { Metadata, Viewport } from "next";
import { Public_Sans, Spline_Sans_Mono } from "next/font/google";
import Link from "next/link";
import { SiteNav } from "@/components/NavLinks";
import "./globals.css";

const publicSans = Public_Sans({ subsets: ["latin"], variable: "--font-public-sans", display: "swap" });
const splineMono = Spline_Sans_Mono({ subsets: ["latin"], weight: ["500", "700"], variable: "--font-spline-mono", display: "swap" });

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
  themeColor: "#0d4f4b",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="id" className={`${publicSans.variable} ${splineMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <header className="stitch bg-sampul text-sampul-ink">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 pt-3 pb-4">
            <Link href="/" className="flex min-w-0 items-center gap-2 rounded-md sm:gap-2.5">
              <span className="grid size-8 shrink-0 place-items-center rounded-md border border-sampul-muted/50 bg-sampul-dark min-[420px]:size-9 sm:size-10" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" className="size-5">
                  <path d="M3 11 12 4l9 7" />
                  <path d="M5.5 9.5V20h13V9.5" />
                  <path d="M10 20v-5.5h4V20" />
                </svg>
              </span>
              <span className="flex flex-col leading-tight max-[379px]:sr-only">
                <span className="text-[0.95rem] font-bold tracking-tight whitespace-nowrap min-[420px]:text-base sm:text-[1.05rem]">Rumah Sabilillah</span>
                <span className="hidden text-sm text-sampul-muted sm:block">Sewa SB3 &amp; SB7</span>
              </span>
            </Link>
            <SiteNav />
          </div>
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
