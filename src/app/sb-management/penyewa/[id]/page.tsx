import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { ParentLink } from "@/components/NavLinks";
import { PaymentHistory, StatusBlock, WeekGrid } from "@/components/RenterDetail";
import { buttonCls, Skeleton } from "@/components/ui";
import { canViewRenters, isAdmin } from "@/lib/auth";
import { applyOldDebtPayments } from "@/lib/history";
import { computeStatus } from "@/lib/billing/engine";
import { BOT_NUMBER_DISPLAY } from "@/lib/broadcast";
import { getHistoryCached, getSnapshotCached } from "@/lib/db/cached";
import { todaySydney } from "@/lib/dates";
import { getLang } from "@/lib/i18n/server";
import { translator } from "@/lib/i18n/shared";
import { renterByCode, renterPath } from "@/lib/renter-link";
import { RENTER_PAGE_TEXT } from "@/lib/renter-page-text";
import { roomLabel } from "@/lib/view";

/** The tab title and link preview in the page's language. */
export async function generateMetadata(): Promise<Metadata> {
  const { title, description } = RENTER_PAGE_TEXT[await getLang()];
  return { title, description };
}

/**
 * A renter's own page. No password: [id] is the code in their private link
 * (renter-link.ts), sent by the bot. It shows a first name only, as a link can
 * be forwarded, and no way to the other renters. Someone who may see the list
 * (admin or view-only link) also gets the full name and the way back to it; an
 * admin, one to this renter's admin page too. For the renter it opens in their own
 * language (`bahasa`); see `getLang`.
 */
export default function RenterPage({ params }: PageProps<"/sb-management/penyewa/[id]">) {
  return (
    <>
      <Suspense fallback={<Skeleton rows={4} />}>
        <RenterDetail params={params} />
      </Suspense>
    </>
  );
}

async function RenterDetail({ params }: { params: PageProps<"/sb-management/penyewa/[id]">["params"] }) {
  const code = decodeURIComponent((await params).id);
  await connection();
  const snap = await getSnapshotCached();
  const [admin, viewer] = await Promise.all([isAdmin(), canViewRenters()]);
  const renter = renterByCode(code, snap.renters);
  if (!renter) {
    // Links from before the private codes carried the renter id. A pengurus still gets where they were going;
    // for anyone else an old link and a made-up one look the same.
    const old = viewer && snap.renters.find((r) => r.id === code);
    if (old) redirect(renterPath(old));
    return <OldLink />;
  }
  const today = todaySydney();
  const status = computeStatus(renter, snap.payments, today, 2);
  const payments = snap.payments.filter((p) => p.penyewa_id === renter.id);
  const history = applyOldDebtPayments(await getHistoryCached(renter.id), payments);
  const nama = viewer ? renter.nama : renter.nama.trim().split(/\s+/)[0];
  const lang = await getLang();
  const t = translator(lang);

  return (
    <div className="space-y-12">
      <div>
        {viewer ? (
          <div className="-mt-3 mb-4 flex items-center justify-between gap-4 text-[0.95rem] sm:-mt-4">
            <ParentLink parent={{ href: "/sb-management", label: t("Ringkasan", "Overview") }} />
            {admin ? (
              <Link href={`/sb-management/admin/penyewa/${encodeURIComponent(renter.id)}`} className={buttonCls("secondary")}>
                {t("Kelola di admin", "Manage in admin")}
              </Link>
            ) : null}
          </div>
        ) : null}
        <StatusBlock renter={{ ...renter, nama }} status={status} room={roomLabel(renter, snap.rooms)} bleed="page" lang={lang} />
      </div>
      <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <WeekGrid renter={renter} status={status} history={history} lang={lang} />
        <PaymentHistory payments={payments} lang={lang} />
      </div>
    </div>
  );
}

/** For a link that opens nobody's page: how to get the new one, in both of the renters' languages. */
function OldLink() {
  return (
    <div className="max-w-xl">
      <h1 lang="id" className="display text-[2.25rem] text-balance sm:text-[3rem]">Link ini sudah tidak berlaku</h1>
      <p lang="id" className="mt-4 text-[1.05rem] text-pretty text-ink-2">
        Supaya lebih aman, setiap penyewa sekarang punya link pribadi yang baru. Kirim kata <b className="font-semibold text-ink">status</b> ke WhatsApp
        Rumah Sabilillah, lalu buka link di balasannya.
      </p>
      <a href={`https://wa.me/${BOT_NUMBER_DISPLAY.replace(/\D/g, "")}?text=status`} lang="id" className={`mt-6 w-full sm:w-auto ${buttonCls("primary")}`}>
        Minta link baru di WhatsApp
      </a>
      <p lang="en" className="mt-8 border-t border-line pt-5 text-pretty text-muted">
        This link no longer works. Send the word <b className="font-semibold text-ink-2">status</b> to Rumah Sabilillah on WhatsApp and open the link in the
        reply.
      </p>
    </div>
  );
}
