import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { AdminQueue, AttentionRow } from "@/components/AdminQueue";
import { buttonCls, Notice, PageTitle, Skeleton } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { readSnapshot, readWaLogs } from "@/lib/db/store";
import { addDays, todaySydney } from "@/lib/dates";
import { env } from "@/lib/env";
import type { Payment, Renter } from "@/lib/types";
import { listTemplates } from "@/lib/whatsapp/templates";
import { approveAction, rejectAction, sendReminderAction } from "./actions";

export const metadata = { title: "Beranda" };

export default function AdminHome() {
  return (
    <>
      <PageTitle
        sub="Yang perlu ditindaklanjuti, bukti transfer yang menunggu, dan pembayaran terbaru."
        action={
          <Link href="/sb-management/admin/catat" className={buttonCls("primary")}>
            Catat bayar
          </Link>
        }
      >
        Beranda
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
  // Admin pages read fresh data (no cache) so the queue is always current.
  const snap = await readSnapshot();
  const today = todaySydney();
  const wa = await readWaLogs().catch(() => []);
  // dibuat_pada is an ISO timestamp, so comparing with a date string works.
  const weekAgo = addDays(today, -7);
  const failedSends = wa.filter((l) => l.arah === "keluar" && l.status === "error" && l.dibuat_pada >= weekAgo).length;

  return (
    <div className="space-y-10">
      {env.demoMode ? (
        <Notice>
          Mode demo: data disimpan di file lokal (.data/demo-db.json), pesan WhatsApp hanya dicatat di log server. Atur
          GOOGLE_SHEET_ID dan GOOGLE_SERVICE_ACCOUNT_JSON untuk memakai Google Sheet.
        </Notice>
      ) : null}
      <AdminQueue
        snap={snap}
        today={today}
        failedSends={failedSends}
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

function ProofPicture({ payment: p, renter }: { payment: Payment; renter: Renter | undefined }) {
  return p.bukti_url ? (
    <a href={`/api/admin/bukti/${p.id}`} target="_blank" className="block shrink-0 md:w-64" rel="noreferrer">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={`/api/admin/bukti/${p.id}`}
        alt={`Bukti transfer ${renter?.nama ?? ""}`}
        className="max-h-96 w-full rounded-md border border-line object-contain"
      />
    </a>
  ) : (
    <div className="flex h-32 items-center justify-center rounded-[4px] border border-dashed border-line-strong text-[0.9rem] text-muted md:w-64">
      Tanpa gambar
    </div>
  );
}

/** Templates Meta hasn't approved (yet): the bot can't use them outside the 24-hour window. */
async function TemplateAttention() {
  if (!env.waEnabled) return null;
  const templates = await listTemplates().catch(() => null);
  if (!templates) return null;
  const notApproved = templates.filter((t) => t.status !== "APPROVED");
  if (!notApproved.length) return null;
  const rejected = notApproved.some((t) => t.status === "REJECTED");
  return (
    <AttentionRow
      tone={rejected ? "late" : "wait"}
      title={`${notApproved.length} template WhatsApp belum disetujui Meta`}
      text={notApproved.map((t) => `${t.name} (${t.language}): ${t.status === "PENDING" ? "dalam review" : t.status.toLowerCase()}`).join(", ")}
    >
      <Link href="/sb-management/admin/pengaturan" className={buttonCls("secondary")}>
        Lihat
      </Link>
    </AttentionRow>
  );
}
