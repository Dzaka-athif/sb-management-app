import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { Skeleton } from "@/components/ui";
import { todaySydney } from "@/lib/dates";
import { DemoProvider } from "./_parts/DemoProvider";

export const metadata: Metadata = {
  title: { default: "Demo", template: "%s · Demo Sabilillah Sydney" },
  description: "A demo of the Sabilillah Sydney site with made-up data: rent for two shared houses, a mosque duty roster and a WhatsApp group assistant.",
};

/**
 * The public demo: the site's own screens and rules on made-up data, all in the
 * visitor's browser (DemoProvider). Nothing under /demo may read the sheet, send
 * a message or call a Server Action; src/lib/demo/demo.test.ts checks the imports.
 */
export default function DemoLayout({ children }: LayoutProps<"/demo">) {
  return (
    <Suspense fallback={<Skeleton rows={4} />}>
      <Demo>{children}</Demo>
    </Suspense>
  );
}

async function Demo({ children }: { children: ReactNode }) {
  await connection();
  return <DemoProvider today={todaySydney()}>{children}</DemoProvider>;
}
