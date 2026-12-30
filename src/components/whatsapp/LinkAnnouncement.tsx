import { ActionForm } from "@/components/ActionForm";
import { CollapsibleSheet, Notice } from "@/components/ui";
import { getT } from "@/lib/i18n/server";
import type { Pair } from "@/lib/i18n/shared";
import { sendLinkAnnouncementAction } from "./actions";
import { readLinkAnnouncement } from "./link-announcement-data";

const GROUP_LABEL: Record<"id" | "en" | "notif", Pair> = {
  id: ["Penyewa, bahasa Indonesia", "Renters, Indonesian"],
  en: ["Penyewa, English", "Renters, English"],
  notif: ["Kontak notifikasi bayar", "Payment notification contacts"],
};

/** The one-off "link pribadi" announcement: the exact words, who gets it, and the button. */
export async function LinkAnnouncement({ via }: { via: string }) {
  const t = await getT();
  const { list, missing, state, waiting, busy, problem } = await readLinkAnnouncement();
  const sentCount = list.length - waiting.length;
  return (
    <CollapsibleSheet
      title={t("Pengumuman link pribadi", "Private link announcement")}
      sub={
        busy
          ? t(`Sedang dikirim: ${sentCount} dari ${list.length}. Muat ulang halaman untuk melihat kemajuannya.`, `Sending: ${sentCount} of ${list.length}. Reload the page to see how far it is.`)
          : waiting.length === 0
            ? t(`Terkirim ke ${list.length} orang.`, `Sent to ${list.length} people.`)
            : sentCount
              ? t(`Terkirim ke ${sentCount} dari ${list.length} orang.`, `Sent to ${sentCount} of ${list.length} people.`)
              : t(
                  `Ke ${list.length} orang: setiap penyewa mendapat link-nya sendiri, dan kontak notifikasi bayar mendapat link untuk melihat daftar penyewa.`,
                  `To ${list.length} people: each renter gets their own link, and payment notification contacts get a link to the renter list.`,
                )
      }
      defaultOpen={waiting.length > 0}
    >
      <div className="divide-y divide-line">
        {(["id", "en", "notif"] as const).map((g) => {
          const people = list.filter((r) => r.group === g);
          if (!people.length) return null;
          return (
            <div key={g} className="space-y-2 px-4 py-4 sm:px-6">
              <h3 className="font-semibold text-ink">
                {t(...GROUP_LABEL[g])} <span className="tabular font-medium">({people.length})</span>
              </h3>
              <p className="text-[0.95rem] text-muted">
                {t("Contoh, untuk", "Example, for")} {people[0].name}:
              </p>
              <p lang={g === "en" ? "en" : "id"} className="max-w-[70ch] rounded-md bg-well px-3 py-2.5 text-[0.95rem] wrap-anywhere whitespace-pre-line text-ink-2">{people[0].text}</p>
              <ul className="text-[0.95rem] text-ink-2">
                {people.map((r) => (
                  <li key={r.key}>
                    {r.name} <span className="tabular text-muted">+{r.phone}</span>
                    {state.sent[r.key] ? (
                      <span className="font-semibold text-ok"> · {t("Terkirim", "Sent")}</span>
                    ) : state.failed[r.key] ? (
                      <span className="font-semibold text-late">
                        {" "}
                        · {t("Gagal", "Failed")}: {state.failed[r.key]}
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
      {missing.length || problem || (waiting.length && !busy) ? (
        <div className="space-y-3 border-t border-line px-4 py-4 sm:px-6">
          {missing.length ? <Notice>
              {t("Tidak punya nomor WhatsApp, jadi tidak mendapat pesan", "No WhatsApp number, so they won't get the message")}: {missing.join(", ")}.
            </Notice> : null}
          {problem ? <Notice tone="late">{t(...problem)}</Notice> : null}
          {waiting.length && !busy && !problem ? (
            <ActionForm
              action={sendLinkAnnouncementAction}
              submitLabel={t(`Kirim link pribadi ke ${waiting.length} orang`, `Send private links to ${waiting.length} people`)}
              pendingLabel={t("Memulai…", "Starting…")}
              confirmText={t(
                `Kirim pengumuman link pribadi ke ${waiting.length} orang lewat ${via}? Pesan yang sudah terkirim tidak bisa ditarik.`,
                `Send the private link announcement to ${waiting.length} people through ${via}? Sent messages can't be taken back.`,
              )}
            />
          ) : null}
        </div>
      ) : null}
    </CollapsibleSheet>
  );
}
