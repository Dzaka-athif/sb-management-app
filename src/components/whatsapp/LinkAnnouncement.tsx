import { ActionForm } from "@/components/ActionForm";
import { CollapsibleSheet, Notice } from "@/components/ui";
import { sendLinkAnnouncementAction } from "./actions";
import { readLinkAnnouncement } from "./link-announcement-data";

const GROUP_LABEL = { id: "Penyewa, bahasa Indonesia", en: "Penyewa, English", notif: "Kontak notifikasi bayar" } as const;

/** The one-off "link pribadi" announcement: the exact words, who gets it, and the button. */
export async function LinkAnnouncement({ via }: { via: string }) {
  const { list, missing, state, waiting, busy, problem } = await readLinkAnnouncement();
  const sentCount = list.length - waiting.length;
  return (
    <CollapsibleSheet
      title="Pengumuman link pribadi"
      sub={
        busy
          ? `Sedang dikirim: ${sentCount} dari ${list.length}. Muat ulang halaman untuk melihat kemajuannya.`
          : waiting.length === 0
            ? `Terkirim ke ${list.length} orang.`
            : sentCount
              ? `Terkirim ke ${sentCount} dari ${list.length} orang.`
              : `Ke ${list.length} orang: setiap penyewa mendapat link-nya sendiri, dan kontak notifikasi bayar mendapat link untuk melihat daftar penyewa.`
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
                {GROUP_LABEL[g]} <span className="tabular font-medium">({people.length})</span>
              </h3>
              <p className="text-[0.95rem] text-muted">Contoh, untuk {people[0].name}:</p>
              <p className="max-w-[70ch] rounded-md bg-well px-3 py-2.5 text-[0.95rem] wrap-anywhere whitespace-pre-line text-ink-2">{people[0].text}</p>
              <ul className="text-[0.95rem] text-ink-2">
                {people.map((r) => (
                  <li key={r.key}>
                    {r.name} <span className="tabular text-muted">+{r.phone}</span>
                    {state.sent[r.key] ? (
                      <span className="font-semibold text-ok"> · Terkirim</span>
                    ) : state.failed[r.key] ? (
                      <span className="font-semibold text-late"> · Gagal: {state.failed[r.key]}</span>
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
          {missing.length ? <Notice>Tidak punya nomor WhatsApp, jadi tidak mendapat pesan: {missing.join(", ")}.</Notice> : null}
          {problem ? <Notice tone="late">{problem}</Notice> : null}
          {waiting.length && !busy && !problem ? (
            <ActionForm
              action={sendLinkAnnouncementAction}
              submitLabel={`Kirim link pribadi ke ${waiting.length} orang`}
              pendingLabel="Memulai…"
              confirmText={`Kirim pengumuman link pribadi ke ${waiting.length} orang lewat ${via}? Pesan yang sudah terkirim tidak bisa ditarik.`}
            />
          ) : null}
        </div>
      ) : null}
    </CollapsibleSheet>
  );
}
