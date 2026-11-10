import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Rumah Sabilillah", template: "%s · Rumah Sabilillah" },
  description: "Status pembayaran sewa Rumah Sabilillah SB3 & SB7",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0f6b4f",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="id" className="h-full antialiased">
      <body className="flex min-h-full flex-col">
        <header className="bg-brand text-white">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-3">
            <Link href="/" className="flex flex-col leading-tight">
              <span className="text-lg font-bold">Rumah Sabilillah</span>
              <span className="hidden text-sm text-white/80 sm:block">Status sewa SB3 &amp; SB7</span>
            </Link>
            <nav className="flex items-center gap-1 text-base">
              <Link href="/" className="rounded-lg px-3 py-2 hover:bg-white/10">
                Ringkasan
              </Link>
              <Link href="/admin" className="rounded-lg px-3 py-2 hover:bg-white/10">
                Admin
              </Link>
            </nav>
          </div>
        </header>
        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-5">{children}</main>
        <footer className="border-t border-line bg-white">
          <div className="mx-auto max-w-5xl px-4 py-4 text-sm text-muted">
            Rumah Sabilillah dibeli dengan infaq jamaah. Jazakumullahu khairan atas amanahnya.
          </div>
        </footer>
      </body>
    </html>
  );
}
