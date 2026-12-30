import Link from "next/link";
import { ActionForm, type FormActionFn } from "@/components/ActionForm";
import { Notice, PageTitle, Panel } from "@/components/ui";
import { addDays, isoWeekday, maxDate, monthKey, type DateStr } from "@/lib/dates";
import type { Lang } from "@/lib/format";
import { translator } from "@/lib/i18n/shared";
import { bulanTahun, hariTanggal, tanggalPanjang, weekendPanjang } from "@/lib/piket/messages";
import { displayName } from "@/lib/piket/people";
import { bersihGroupFor, bersihMembers, khotbahMonthStatus, nextMonth, planJumatFor } from "@/lib/piket/rotation";
import { lainRecords, repeatText, upcoming } from "@/lib/piket/pengingat";
import { kindStep } from "@/lib/piket/steps";
import type { Pengingat, PiketData, PiketRecord } from "@/lib/piket/types";
import { WeekCard, type WeekActions } from "./WeekCard";

const nextWeekday = (today: DateStr, wd: number) => addDays(today, (wd - isoWeekday(today) + 7) % 7);

/** "Minggu ini": this week's duties and the khotbah months. Shown by the site and by the public demo, each with its own data and actions. */
export function PiketWeek({
  data,
  today,
  base,
  actions,
  lang,
}: {
  data: PiketData;
  today: DateStr;
  /** Path of the section, "/announcements" on the site. */
  base: string;
  actions: WeekActions & { draft: FormActionFn; khotbah: FormActionFn };
  lang: Lang;
}) {
  const t = translator(lang);
  // The next week the bot will plan: the coming Friday/Saturday, or the configured start if that's later.
  const friday = maxDate(nextWeekday(today, 4), data.settings.jumatMulai.tanggal);
  const saturday = maxDate(nextWeekday(today, 5), data.settings.bersihMulai.tanggal);
  const planned = (jenis: PiketRecord["jenis"], date: DateStr) => data.records.some((r) => r.jenis === jenis && r.status !== "batal" && r.tanggal >= date);

  // Weeks still waiting, plus sent weeks that are still running (Jumat until Friday, cleanup until its Thursday deadline).
  const active = (jenis: PiketRecord["jenis"], keepFrom: DateStr) =>
    data.records
      .filter((r) => r.jenis === jenis && r.status !== "batal" && (r.status === "menunggu" || r.tanggal >= keepFrom))
      .sort((a, b) => a.tanggal.localeCompare(b.tanggal));
  const jumat = active("jumat", today);
  const bersih = active("bersih", addDays(today, -5));
  const others = data.pengingat.filter((p) => p.aktif !== "hapus");
  const khotbah = active("khotbah", `${monthKey(today)}-01`).filter((r) => r.status === "menunggu");

  return (
    <>
      <PageTitle
        sub={t(
          `Per ${tanggalPanjang(today)}. Bot membuat draf otomatis; cek, tandai yang berhalangan, lalu kirim.`,
          `As of ${tanggalPanjang(today, true, "en")}. The bot makes drafts by itself; check them, mark who can't come, then send.`,
        )}
      >
        {t("Minggu ini", "This week")}
      </PageTitle>
      <div className="space-y-8">
        {data.settings.modeUji ? (
          <Notice>
            <strong>{t("Mode uji aktif.", "Test mode is on.")}</strong>{" "}
            {t(
              "Pesan pribadi dikirim ke nomor admin, bukan ke petugas. Untuk mulai sungguhan, minta asisten mematikan mode uji.",
              "Private messages go to the admin number, not to the people on duty. To start for real, ask the assistant to turn test mode off.",
            )}
          </Notice>
        ) : null}
        {data.warnings.length ? (
          <Notice tone="late">
            <strong>
              {t(`Ada ${data.warnings.length} masalah di Sheet.`, `${data.warnings.length} problem${data.warnings.length === 1 ? "" : "s"} in the Sheet.`)}
            </strong>{" "}
            <Link href={`${base}/pengaturan`} className="font-semibold underline">
              {t("Lihat detail", "See details")}
            </Link>
          </Notice>
        ) : null}

        <section className="space-y-4">
          <h2 className="display text-[1.45rem]">Jumatan</h2>
          {jumat.map((r) => (
            <WeekCard key={r.id} data={data} rec={r} actions={actions} lang={lang} />
          ))}
          {!planned("jumat", friday) ? <JumatPlan data={data} friday={friday} draft={actions.draft} lang={lang} /> : null}
        </section>

        <section className="space-y-4">
          <h2 className="display text-[1.45rem]">{t("Bersih masjid", "Masjid cleaning")}</h2>
          {bersih.map((r) => (
            <WeekCard key={r.id} data={data} rec={r} actions={actions} lang={lang} />
          ))}
          {!planned("bersih", saturday) ? <BersihPlan data={data} saturday={saturday} draft={actions.draft} lang={lang} /> : null}
        </section>

        <section className="space-y-4">
          <h2 className="display text-[1.45rem]">{t("Jadwal khotbah bulanan", "Monthly khotbah schedule")}</h2>
          {khotbah.map((r) => (
            <WeekCard key={r.id} data={data} rec={r} actions={actions} lang={lang} />
          ))}
          <KhotbahStatus data={data} today={today} create={actions.khotbah} lang={lang} />
        </section>

        {others.map((p) => (
          <section key={p.id} className="space-y-4">
            <h2 className="display text-[1.45rem]">{p.nama}</h2>
            {lainRecords(data.records, p.id)
              .filter((r) => r.status === "menunggu" || (r.status === "terkirim" && r.tanggal >= today))
              .sort((a, b) => a.tanggal.localeCompare(b.tanggal))
              .map((r) => (
                <WeekCard key={r.id} data={data} rec={r} actions={actions} lang={lang} />
              ))}
            <LainPlan data={data} p={p} today={today} draft={actions.draft} lang={lang} />
          </section>
        ))}
      </div>
    </>
  );
}

function PlanPanel({ title, note, names, jenis, tanggal, pengingat, noDraft, draft, lang }: { title: string; note: string; names: string[]; jenis: string; tanggal: DateStr; pengingat?: string; noDraft: boolean; draft: FormActionFn; lang: Lang }) {
  const t = translator(lang);
  return (
    <Panel className="px-4 py-4 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="display text-[1.45rem]">{title}</h3>
          <p className="text-sm text-muted">{note}</p>
        </div>
        {noDraft ? null : (
          <ActionForm action={draft} submitLabel={t("Buat draf sekarang", "Make draft now")} pendingLabel={t("Membuat…", "Making…")} variant="secondary" layout="button">
            <input type="hidden" name="jenis" value={jenis} />
            <input type="hidden" name="tanggal" value={tanggal} />
            {pengingat ? <input type="hidden" name="pengingat" value={pengingat} /> : null}
          </ActionForm>
        )}
      </div>
      {names.length ? <p className="mt-3 text-ink-2">{t("Perkiraan", "Expected")}: {names.join(", ")}</p> : null}
    </Panel>
  );
}

/** When the bot does its part, or that it was cancelled or switched off. */
function autoNote(data: PiketData, kind: "jumat" | "bersih", tanggal: DateStr, on: DateStr, lang: Lang): string {
  const t = translator(lang);
  if (data.records.some((r) => r.jenis === kind && r.tanggal === tanggal && r.status === "batal")) return t("Dibatalkan, jadi tidak dibuat otomatis.", "Cancelled, so it won't be made automatically.");
  if (!kindStep(data, kind, "otomatis")) return t("Pembuatan otomatis sedang dimatikan.", "Automatic drafts are turned off.");
  const check = kindStep(data, kind, "persetujuan");
  return t(`${check ? "Draf dibuat" : "Dikirim"} otomatis ${hariTanggal(on)} jam 9 pagi.`, `${check ? "Draft made" : "Sent"} automatically on ${hariTanggal(on, "en")} at 9 am.`);
}

/** The next date of a pengingat made in chat, and what happens on it. */
function LainPlan({ data, p, today, draft, lang }: { data: PiketData; p: Pengingat; today: DateStr; draft: FormActionFn; lang: Lang }) {
  const t = translator(lang);
  const next = p.aktif === "ya" ? upcoming(data, p, today, 8).find((r) => !lainRecords(data.records, p.id).some((x) => x.tanggal === r.tanggal)) : undefined;
  const when = repeatText(p, lang);
  if (!next) {
    return (
      <Panel className="px-4 py-4 text-muted sm:px-6">
        {p.aktif === "ya"
          ? t(`Belum ada tanggal berikutnya (${when}).`, `No next date yet (${when}).`)
          : t(`Berhenti sementara (${when}). Minta asisten untuk menjalankannya lagi.`, `Paused (${when}). Ask the assistant to start it again.`)}
      </Panel>
    );
  }
  const check = p.langkah.includes("persetujuan");
  const on = addDays(next.tanggal, -p.kirim_hmin);
  return (
    <PlanPanel
      title={hariTanggal(next.tanggal, lang)}
      note={t(
        `Berulang ${when}. ${check ? "Draf dibuat" : "Dikirim"} otomatis ${hariTanggal(on)} jam ${p.kirim_jam}.00.`,
        `Repeats ${when}. ${check ? "Draft made" : "Sent"} automatically on ${hariTanggal(on, "en")} at ${p.kirim_jam}:00.`,
      )}
      names={next.anggota.map((n) => displayName(data.people, n))}
      jenis="lain"
      tanggal={next.tanggal}
      pengingat={p.id}
      noDraft={!check}
      draft={draft}
      lang={lang}
    />
  );
}

function JumatPlan({ data, friday, draft, lang }: { data: PiketData; friday: DateStr; draft: FormActionFn; lang: Lang }) {
  const t = translator(lang);
  const start = data.settings.jumatMulai.tanggal;
  const startsLater = friday < data.settings.jumatMulai.tanggal;
  const w = startsLater ? null : planJumatFor(data, friday);
  return (
    <PlanPanel
      title={t(`Piket Jumat ${tanggalPanjang(friday)}`, `Friday duty ${tanggalPanjang(friday, true, "en")}`)}
      note={
        startsLater
          ? t(`Bot mulai mengatur dari Jumat ${tanggalPanjang(start)}.`, `The bot takes over from Friday ${tanggalPanjang(start, true, "en")}.`)
          : autoNote(data, "jumat", friday, addDays(friday, -data.settings.jumatHmin), lang)
      }
      names={w ? w.team.map((n) => displayName(data.people, n)) : []}
      jenis="jumat"
      tanggal={friday}
      noDraft={startsLater}
      draft={draft}
      lang={lang}
    />
  );
}

function BersihPlan({ data, saturday, draft, lang }: { data: PiketData; saturday: DateStr; draft: FormActionFn; lang: Lang }) {
  const t = translator(lang);
  const start = data.settings.bersihMulai.tanggal;
  const startsLater = saturday < data.settings.bersihMulai.tanggal;
  const g = startsLater ? null : bersihGroupFor(data.bersihGroups, data.records, data.settings, saturday);
  return (
    <PlanPanel
      title={t(`Piket bersih masjid ${weekendPanjang(saturday, addDays(saturday, 1))}`, `Masjid cleaning ${weekendPanjang(saturday, addDays(saturday, 1), "en")}`)}
      note={
        startsLater
          ? t(`Bot mulai mengatur dari weekend ${tanggalPanjang(start)}.`, `The bot takes over from the weekend of ${tanggalPanjang(start, true, "en")}.`)
          : `${t("Grup", "Group")} ${g?.grup ?? "-"}. ${autoNote(data, "bersih", saturday, addDays(saturday, -data.settings.bersihHmin), lang)}`
      }
      names={g ? bersihMembers(g).map((n) => displayName(data.people, n)) : []}
      jenis="bersih"
      tanggal={saturday}
      noDraft={startsLater}
      draft={draft}
      lang={lang}
    />
  );
}

function KhotbahStatus({ data, today, create, lang }: { data: PiketData; today: DateStr; create: FormActionFn; lang: Lang }) {
  const t = translator(lang);
  const months = [monthKey(today), nextMonth(monthKey(today))];
  return (
    <Panel className="overflow-hidden">
      <ul className="divide-y divide-line">
        {months.map((m) => {
          const s = khotbahMonthStatus(data.khotbah, data.records, m);
          const missing = s.fridays.filter((f) => !s.filled.includes(f));
          const ready = !s.announced && s.fridays.length > 0 && missing.length === 0;
          return (
            <li key={m} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
              <div className="min-w-0">
                <div className="font-semibold">{bulanTahun(m, lang)}</div>
                <div className="text-sm text-muted">
                  {s.announced ? (
                    t("Sudah dibuat", "Already made")
                  ) : (
                    <>
                      <span className="tabular text-ink">
                        {s.filled.length}/{s.fridays.length}
                      </span>{" "}
                      {t("Jumat terisi khotib dan muadzin", "Fridays have a khotib and muadzin")}
                      {missing.length ? ` (${t("belum", "missing")}: ${missing.map((f) => tanggalPanjang(f, false, lang)).join(", ")})` : ""}
                    </>
                  )}
                </div>
              </div>
              {ready ? (
                <ActionForm action={create} submitLabel={t("Buat pengumuman", "Make announcement")} pendingLabel={t("Membuat…", "Making…")} variant="secondary" layout="button">
                  <input type="hidden" name="bulan" value={m} />
                </ActionForm>
              ) : null}
            </li>
          );
        })}
      </ul>
      <p className="border-t border-line px-4 py-3 text-sm text-muted sm:px-6">
        {t(
          "Kirim jadwalnya ke asisten di WhatsApp (diketik atau difoto), atau isi tab JadwalKhotbah. Begitu satu bulan lengkap, bot membuat pengumumannya dan memberi tahu admin.",
          "Send the schedule to the assistant on WhatsApp (typed or as a photo), or fill in the JadwalKhotbah tab. Once a month is complete, the bot makes the announcement and tells the admin.",
        )}
      </p>
    </Panel>
  );
}
