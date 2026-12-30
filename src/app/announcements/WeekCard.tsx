import type { ReactNode } from "react";
import { ActionForm, type FormActionFn } from "@/components/ActionForm";
import { CopyButton } from "@/components/CopyButton";
import { Panel, StatusIcon } from "@/components/ui";
import type { Lang } from "@/lib/format";
import { type Pair, translator } from "@/lib/i18n/shared";
import { announcementFor, recordLabel, recordWarnings } from "@/lib/piket/plan";
import { displayName, sameName } from "@/lib/piket/people";
import { inTest, sendsPrivately, stepOn, targetGroup, groupNameOf } from "@/lib/piket/steps";
import type { Attendance, PiketData, PiketRecord } from "@/lib/piket/types";

/** What the buttons do: Server Actions on the site, local changes in the public demo. */
export interface WeekActions {
  approve: FormActionFn;
  mark: FormActionFn;
  attendance: FormActionFn;
}

const PERAN_LABEL: Record<Attendance["peran"], Pair> = {
  piket: ["Piket", "On duty"],
  leader: ["Leader", "Leader"],
  anggota: ["Anggota", "Member"],
  khotib: ["Khotib", "Khotib"],
  muadzin: ["Muadzin", "Muadzin"],
};

const PILL = {
  ok: { cls: "bg-ok-soft text-ok-ink ring-ok/35", icon: "lunas" },
  wait: { cls: "bg-wait-soft text-wait-ink ring-wait/40", icon: "menunggu" },
  late: { cls: "bg-late-soft text-late-ink ring-late/35", icon: "terlambat" },
  out: { cls: "bg-out-soft text-out-ink ring-out/35", icon: "keluar" },
} as const;

/** A status tag in the passbook style: state tint, deep ink, a drawn mark before the word. */
export function Pill({ tone, children }: { tone: keyof typeof PILL; children: ReactNode }) {
  const p = PILL[tone];
  return (
    <span className={`inline-flex items-center gap-1 rounded-[4px] px-2 py-0.5 text-sm font-semibold whitespace-nowrap ring-1 ring-inset ${p.cls}`}>
      <StatusIcon status={p.icon} className="size-3.5" />
      {children}
    </span>
  );
}

export function AttendancePill({ a, lang }: { a: Attendance; lang: Lang }) {
  const t = translator(lang);
  if (a.peran === "khotib" || a.peran === "muadzin") return null;
  if (a.status === "sudah") return <Pill tone="ok">{t("Sudah", "Done")}</Pill>;
  if (a.status === "belum") return <Pill tone="late">{t("Belum", "Not done")}</Pill>;
  if (a.status === "berhalangan") return <Pill tone="out">{t("Berhalangan", "Unavailable")}</Pill>;
  return <Pill tone="wait">{t("Belum menjawab", "No answer yet")}</Pill>;
}

export function KafarohPill({ a, lang }: { a: Attendance; lang: Lang }) {
  const t = translator(lang);
  if (a.kafaroh === "perlu") return <Pill tone="late">Kafaroh</Pill>;
  if (a.kafaroh === "lunas") return <Pill tone="ok">{t("Kafaroh lunas", "Kafaroh paid")}</Pill>;
  return null;
}

/** One week (or month): who's on duty, the announcement to copy, and the approve button. */
export function WeekCard({ data, rec, actions, lang }: { data: PiketData; rec: PiketRecord; actions: WeekActions; lang: Lang }) {
  const t = translator(lang);
  const dn = (n: string) => displayName(data.people, n);
  const text = announcementFor(data, rec);
  const pending = rec.status === "menunggu";
  const warnings = pending ? recordWarnings(data, rec, lang) : [];
  const priv = sendsPrivately(data, rec);
  const test = priv && inTest(data, rec);
  const ask = t(
    `${priv ? "Kirim pesan pribadi" : "Setujui pengumuman"} untuk ${recordLabel(rec, data)}${test ? " (mode uji: ke nomor admin)" : ""}?`,
    `${priv ? "Send private messages" : "Approve the announcement"} for ${recordLabel(rec, data, "en")}${test ? " (test mode: to the admin number)" : ""}?`,
  );
  const group = stepOn(data, rec, "grup") ? groupNameOf(targetGroup(data, rec)) : "";
  const attendance = data.attendance.filter((a) => a.piket_id === rec.id);

  return (
    <Panel className="overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-4 py-4 sm:px-6">
        <div className="min-w-0">
          <h3 className="display text-[1.45rem] first-letter:uppercase">{recordLabel(rec, data, lang)}</h3>
          {rec.jenis === "jumat" && rec.grup ? <p className="text-sm text-muted">{t("Grup", "Group")} {rec.grup}</p> : null}
          {rec.jenis === "bersih" && rec.grup ? <p className="text-sm text-muted">{t("Grup", "Group")} {rec.grup}, leader {rec.anggota[0] ? dn(rec.anggota[0]) : "-"}</p> : null}
        </div>
        {pending ? <Pill tone="wait">{t("Menunggu dicek", "To check")}</Pill> : rec.status === "terkirim" ? <Pill tone="ok">{t("Terkirim", "Sent")}</Pill> : <Pill tone="out">{t("Batal", "Cancelled")}</Pill>}
      </div>

      <div className="space-y-5 px-4 py-4 sm:px-6">
        {pending && (rec.jenis === "jumat" || rec.jenis === "bersih" || rec.anggota.length || rec.ditandai.length) ? (
          <div>
            <h4 className="mb-2 font-semibold">{rec.jenis === "bersih" ? t("Anggota", "Members") : rec.jenis === "jumat" ? t("Petugas piket", "On duty") : t("Petugas", "On duty")}</h4>
            <ul className="divide-y divide-line rounded-md border border-line">
              {rec.anggota.map((n) => {
                const marked = rec.ditandai.some((m) => sameName(m, n));
                return (
                  <li key={n} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                    <span className={marked ? "text-muted line-through" : ""}>{dn(n)}</span>
                    {marked && rec.jenis === "bersih" ? null : (
                      <ActionForm action={actions.mark} submitLabel={t("Berhalangan", "Can't come")} pendingLabel="…" variant="secondary" layout="button">
                        <input type="hidden" name="id" value={rec.id} />
                        <input type="hidden" name="nama" value={n} />
                        <input type="hidden" name="unavailable" value="1" />
                      </ActionForm>
                    )}
                    {marked && rec.jenis === "bersih" ? (
                      <ActionForm action={actions.mark} submitLabel={t("Batal berhalangan", "Can come")} pendingLabel="…" variant="secondary" layout="button">
                        <input type="hidden" name="id" value={rec.id} />
                        <input type="hidden" name="nama" value={n} />
                        <input type="hidden" name="unavailable" value="0" />
                      </ActionForm>
                    ) : null}
                  </li>
                );
              })}
              {rec.jenis !== "bersih"
                ? rec.ditandai.map((n) => (
                    <li key={`m-${n}`} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-muted">
                      <span>
                        <span className="line-through">{dn(n)}</span> ({t("berhalangan", "can't come")})
                      </span>
                      <ActionForm action={actions.mark} submitLabel={t("Batal berhalangan", "Can come")} pendingLabel="…" variant="secondary" layout="button">
                        <input type="hidden" name="id" value={rec.id} />
                        <input type="hidden" name="nama" value={n} />
                        <input type="hidden" name="unavailable" value="0" />
                      </ActionForm>
                    </li>
                  ))
                : null}
            </ul>
            {rec.jenis === "jumat" && (rec.dilewati.length || rec.ditunda_akhir.length) ? (
              <p className="mt-2 text-sm text-muted">
                {rec.dilewati.length ? `${t("Dilewati (berhalangan)", "Skipped (can't come)")}: ${rec.dilewati.map(dn).join(", ")}. ` : ""}
                {rec.ditunda_akhir.length ? `${t("Pindah ke minggu depan (jadi khotib/muadzin)", "Moved to next week (khotib/muadzin this week)")}: ${rec.ditunda_akhir.map(dn).join(", ")}.` : ""}
              </p>
            ) : null}
          </div>
        ) : null}

        {!pending && attendance.length ? (
          <div>
            <h4 className="mb-2 font-semibold">{t("Petugas", "On duty")}</h4>
            <ul className="divide-y divide-line rounded-md border border-line">
              {attendance.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                  <span>
                    {dn(a.nama)} <span className="text-sm text-muted">· {t(...PERAN_LABEL[a.peran])}</span>
                  </span>
                  <span className="flex flex-wrap items-center gap-2">
                    <AttendancePill a={a} lang={lang} />
                    <KafarohPill a={a} lang={lang} />
                    {(a.peran === "piket" || a.peran === "leader" || a.peran === "anggota") && a.status !== "sudah" && a.status !== "berhalangan" ? (
                      <ActionForm action={actions.attendance} submitLabel={t("Tandai sudah", "Mark done")} pendingLabel="…" variant="secondary" layout="button">
                        <input type="hidden" name="id" value={a.id} />
                        <input type="hidden" name="status" value="sudah" />
                      </ActionForm>
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
            {rec.catatan ? <p lang="id" className="mt-2 text-sm whitespace-pre-line text-muted">{rec.catatan.replace(/ · /g, "\n")}</p> : null}
          </div>
        ) : null}

        {warnings.length ? (
          <ul className="space-y-1 rounded-md border border-wait/40 bg-wait-soft px-3 py-2 text-wait-ink">
            {warnings.map((w) => (
              <li key={w}>⚠️ {w}</li>
            ))}
          </ul>
        ) : null}

        <details open={pending} className="rounded-md border border-line">
          <summary className="min-h-11 cursor-pointer content-center px-3 py-2 font-semibold">{t("Teks pengumuman untuk grup", "Announcement text for the group")}{group ? ` ${group}` : ""}</summary>
          <div className="border-t border-line bg-well px-3 py-3">
            <pre lang="id" className="max-h-[28rem] overflow-auto font-sans text-[0.95rem] whitespace-pre-wrap text-ink-2">{text}</pre>
            <div className="mt-3">
              <CopyButton text={text} />
            </div>
          </div>
        </details>

        {pending ? (
          <ActionForm
            action={actions.approve}
            submitLabel={priv ? t("Siap, kirim pesan pribadi", "Ready, send private messages") : t("Siap, sudah dicek", "Ready, checked")}
            pendingLabel={t("Mengirim…", "Sending…")}
            confirmText={ask}
          >
            <input type="hidden" name="id" value={rec.id} />
          </ActionForm>
        ) : null}
      </div>
    </Panel>
  );
}
