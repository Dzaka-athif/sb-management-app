import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { AdminQueue, AttentionRow } from "@/components/AdminQueue";
import { T } from "@/components/Lang";
import { buttonCls, Notice, PageTitle, Skeleton } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { cashHeld } from "@/lib/cash";
import { readCash, readSnapshot, readWaLogs } from "@/lib/db/store";
import { addDays, todaySydney } from "@/lib/dates";
import { env } from "@/lib/env";
import { getT, pageTitle } from "@/lib/i18n/server";
import type { Payment, Renter } from "@/lib/types";
import { listTemplates } from "@/lib/whatsapp/templates";
import { approveAction, rejectAction, sendReminderAction } from "./actions";

export const generateMetadata = () => pageTitle("Beranda", "Home");

export default function AdminHome() {
  return (
    <>
      <PageTitle
        sub={
          <T
            id="Yang perlu ditindaklanjuti, bukti transfer yang menunggu, dan pembayaran terbaru."
            en="What needs doing, transfer proofs to check, and the latest payments."
          />
        }
        action={
          <Link href="/sb-management/admin/catat" className={buttonCls("primary")}>
            <T id="Catat bayar" en="Record payment" />
          </Link>
        }
      >
        <T id="Beranda" en="Home" />
      </PageTitle>
      <Suspense fallback={<Skeleton rows={3} />}>
        <Queue />
      </Suspense>
    </>
  );
}

async function Queue() {
  await requireAdmin();
  await connection();
  const t = await getT();
  // Admin pages read fresh data (no cache) so the queue is always current.
  const [snap, wa, cash] = await Promise.all([
    readSnapshot(),
    readWaLogs().catch(() => []),
    readCash().catch(() => null), // the queue still opens without it
  ]);
  const today = todaySydney();
  const held = cash ? cashHeld(snap.payments, cash.other, cash.handovers) : null;
  // dibuat_pada is an ISO timestamp, so comparing with a date string works.
  const weekAgo = addDays(today, -7);
  const failedSends = wa.filter((l) => l.arah === "keluar" && l.status === "error" && l.dibuat_pada >= weekAgo).length;

  return (
    <div className="space-y-10">
      {env.demoMode ? (
        <Notice>
          {t(
            "Mode demo: data disimpan di file lokal (.data/demo-db.json), pesan WhatsApp hanya dicatat di log server. Atur GOOGLE_SHEET_ID dan GOOGLE_SERVICE_ACCOUNT_JSON untuk memakai Google Sheet.",
            "Demo mode: data is kept in a local file (.data/demo-db.json) and WhatsApp messages only go to the server log. Set GOOGLE_SHEET_ID and GOOGLE_SERVICE_ACCOUNT_JSON to use Google Sheets.",
          )}
        </Notice>
      ) : null}
      <AdminQueue
        snap={cash ? { ...snap, warnings: [...snap.warnings, ...cash.warnings] } : snap}
        today={today}
        failedSends={failedSends}
        cash={held && held.total > 0 ? { total: held.total, count: held.items.length, oldest: held.items[0].date } : undefined}
        renterHref={(id) => `/sb-management/admin/penyewa/${id}`}
        proof={(p, renter) => <ProofPicture payment={p} renter={renter} />}
        attention={
          <Suspense fallback={null}>
            <TemplateAttention />
          </Suspense>
        }
        actions={{ approve: approveAction, reject: rejectAction, remind: sendReminderAction }}
      />
    </div>
  );
}

async function ProofPicture({ payment: p, renter }: { payment: Payment; renter: Renter | undefined }) {
  const t = await getT();
  return p.bukti_url ? (
    <a href={`/api/admin/bukti/${p.id}`} target="_blank" className="block shrink-0 md:w-64" rel="noreferrer">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={`/api/admin/bukti/${p.id}`}
        alt={t(`Bukti transfer ${renter?.nama ?? ""}`, `Transfer proof ${renter?.nama ?? ""}`)}
        className="max-h-96 w-full rounded-md border border-line object-contain"
      />
    </a>
  ) : (
    <div className="flex h-32 items-center justify-center rounded-[4px] border border-dashed border-line-strong text-[0.9rem] text-muted md:w-64">
      {t("Tanpa gambar", "No picture")}
    </div>
  );
}

/** Templates Meta hasn't approved (yet): the bot can't use them outside the 24-hour window. */
async function TemplateAttention() {
  if (!env.waEnabled) return null;
  const t = await getT();
  const templates = await listTemplates().catch(() => null);
  if (!templates) return null;
  const notApproved = templates.filter((x) => x.status !== "APPROVED");
  if (!notApproved.length) return null;
  const rejected = notApproved.some((x) => x.status === "REJECTED");
  return (
    <AttentionRow
      tone={rejected ? "late" : "wait"}
      title={t(
        `${notApproved.length} template WhatsApp belum disetujui Meta`,
        `${notApproved.length} WhatsApp template${notApproved.length === 1 ? "" : "s"} not approved by Meta yet`,
      )}
      text={notApproved.map((x) => `${x.name} (${x.language}): ${x.status === "PENDING" ? t("dalam review", "in review") : x.status.toLowerCase()}`).join(", ")}
    >
      <Link href="/sb-management/admin/pengaturan" className={buttonCls("secondary")}>
        {t("Lihat", "View")}
      </Link>
    </AttentionRow>
  );
}
