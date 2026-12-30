import type { Metadata, Viewport } from "next";
import { Archivo } from "next/font/google";
import { Suspense, type ReactNode } from "react";
import { HeaderForVisitor } from "@/components/HeaderForVisitor";
import { LangProvider, T } from "@/components/Lang";
import { LangSwitch } from "@/components/LangSwitch";
import { SiteHeader } from "@/components/NavLinks";
import { Skeleton } from "@/components/ui";
import { getLang } from "@/lib/i18n/server";
import "./globals.css";

// One family for the whole calendar: normal width for words, its condensed cut for numerals and display.
const archivo = Archivo({ subsets: ["latin"], axes: ["wdth"], variable: "--font-archivo", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Sabilillah Sydney", template: "%s · Sabilillah Sydney" },
  // i18n-ok: read by link previews, which have no language choice.
  description: "Halaman pengurus: Rumah Sabilillah, pengingat dan asisten WhatsApp",
  robots: { index: false, follow: false },
  // Meta Business domain verification for aidasydney.com.au (needed for WhatsApp Business).
  other: { "facebook-domain-verification": "c69o6nnmsjbch8sz1m556dv08npfol" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#f9f7f2",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="id" className={`${archivo.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        {/* The language is in a cookie, so the shell that is sent first has the frame only. */}
        <Suspense
          fallback={
            <Frame header={<SiteHeader admin={false} langSwitch={<LangSwitch />} />}>
              <Skeleton rows={4} />
            </Frame>
          }
        >
          <InVisitorsLanguage>
            <Frame
              header={
                <Suspense fallback={<SiteHeader admin={false} langSwitch={<LangSwitch />} />}>
                  <HeaderForVisitor />
                </Suspense>
              }
            >
              {children}
            </Frame>
          </InVisitorsLanguage>
        </Suspense>
      </body>
    </html>
  );
}

async function InVisitorsLanguage({ children }: { children: ReactNode }) {
  return <LangProvider lang={await getLang()}>{children}</LangProvider>;
}

function Frame({ header, children }: { header: ReactNode; children: ReactNode }) {
  return (
    <>
      <header className="bg-surface">
        {header}
        <div className="perf" aria-hidden="true" />
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-7 sm:px-6 sm:py-10">{children}</main>
      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-col gap-1 px-4 py-6 text-sm text-muted sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>
            <T
              id="Rumah Sabilillah dibeli dengan infaq jamaah. Jazakumullahu khairan atas amanahnya."
              en="Rumah Sabilillah was bought with the jamaah's infaq. Jazakumullahu khairan for honouring this amanah."
            />
          </p>
          <p className="display text-base text-ink-2">Sabilillah Sydney</p>
        </div>
      </footer>
    </>
  );
}
