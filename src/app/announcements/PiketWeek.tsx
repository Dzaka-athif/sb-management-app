import Link from "next/link";
import { ActionForm, type FormActionFn } from "@/components/ActionForm";
import { Notice, PageTitle, Panel } from "@/components/ui";
import { addDays, isoWeekday, maxDate, monthKey, type DateStr } from "@/lib/dates";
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
}: {
  data: PiketData;
  today: DateStr;
  /** Path of the section, "/announcements" on the site. */
  base: string;
  actions: WeekActions & { draft: FormActionFn; khotbah: FormActionFn };
}) {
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
      <PageTitle sub={`Per ${tanggalPanjang(today)}. Bot membuat draf otomatis; cek, tandai yang berhalangan, lalu kirim.`}>Minggu ini</PageTitle>
      <div className="space-y-8">
        {data.settings.modeUji ? (
          <Notice>
            <strong>Mode uji aktif.</strong> Pesan pribadi dikirim ke nomor admin, bukan ke petugas. Untuk mulai sungguhan, minta asisten mematikan mode uji.
          </Notice>
        ) : null}
        {data.warnings.length ? (
          <Notice tone="late">
            <strong>Ada {data.warnings.length} masalah di Sheet.</strong>{" "}
            <Link href={`${base}/pengaturan`} className="font-semibold underline">
              Lihat detail
            </Link>
          </Notice>
        ) : null}

        <section className="space-y-4">
          <h2 className="display text-[1.45rem]">Jumatan</h2>
          {jumat.map((r) => (
            <WeekCard key={r.id} data={data} rec={r} actions={actions} />
          ))}
          {!planned("jumat", friday) ? <JumatPlan data={data} friday={friday} draft={actions.draft} /> : null}
        </section>

        <section className="space-y-4">
          <h2 className="display text-[1.45rem]">Bersih masjid</h2>
          {bersih.map((r) => (
            <WeekCard key={r.id} data={data} rec={r} actions={actions} />
          ))}
          {!planned("bersih", saturday) ? <BersihPlan data={data} saturday={saturday} draft={actions.draft} /> : null}
        </section>

        <section className="space-y-4">
          <h2 className="display text-[1.45rem]">Jadwal khotbah bulanan</h2>
          {khotbah.map((r) => (
            <WeekCard key={r.id} data={data} rec={r} actions={actions} />
          ))}
          <KhotbahStatus data={data} today={today} create={actions.khotbah} />
        </section>

        {others.map((p) => (
          <section key={p.id} className="space-y-4">
            <h2 className="display text-[1.45rem]">{p.nama}</h2>
            {lainRecords(data.records, p.id)
              .filter((r) => r.status === "menunggu" || (r.status === "terkirim" && r.tanggal >= today))
              .sort((a, b) => a.tanggal.localeCompare(b.tanggal))
              .map((r) => (
                <WeekCard key={r.id} data={data} rec={r} actions={actions} />
              ))}
            <LainPlan data={data} p={p} today={today} draft={actions.draft} />
          </section>
        ))}
      </div>
    </>
  );
}

function PlanPanel({ title, note, names, jenis, tanggal, pengingat, noDraft, draft }: { title: string; note: string; names: string[]; jenis: string; tanggal: DateStr; pengingat?: string; noDraft: boolean; draft: FormActionFn }) {
  return (
    <Panel className="px-4 py-4 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="display text-[1.45rem]">{title}</h3>
          <p className="text-sm text-muted">{note}</p>
        </div>
        {noDraft ? null : (
          <ActionForm action={draft} submitLabel="Buat draf sekarang" pendingLabel="Membuat…" variant="secondary" layout="button">
            <input type="hidden" name="jenis" value={jenis} />
            <input type="hidden" name="tanggal" value={tanggal} />
            {pengingat ? <input type="hidden" name="pengingat" value={pengingat} /> : null}
          </ActionForm>
        )}
      </div>
      {names.length ? <p className="mt-3 text-ink-2">Perkiraan: {names.join(", ")}</p> : null}
    </Panel>
  );
}

/** When the bot does its part, or that it was cancelled or switched off. */
function autoNote(data: PiketData, kind: "jumat" | "bersih", tanggal: DateStr, on: DateStr): string {
  if (data.records.some((r) => r.jenis === kind && r.tanggal === tanggal && r.status === "batal")) return "Dibatalkan, jadi tidak dibuat otomatis.";
  if (!kindStep(data, kind, "otomatis")) return "Pembuatan otomatis sedang dimatikan.";
  return `${kindStep(data, kind, "persetujuan") ? "Draf dibuat" : "Dikirim"} otomatis ${hariTanggal(on)} jam 9 pagi.`;
}

/** The next date of a pengingat made in chat, and what happens on it. */
function LainPlan({ data, p, today, draft }: { data: PiketData; p: Pengingat; today: DateStr; draft: FormActionFn }) {
  const next = p.aktif === "ya" ? upcoming(data, p, today, 8).find((r) => !lainRecords(data.records, p.id).some((x) => x.tanggal === r.tanggal)) : undefined;
  const when = repeatText(p);
  if (!next) {
    return (
      <Panel className="px-4 py-4 text-muted sm:px-6">
        {p.aktif === "ya" ? `Belum ada tanggal berikutnya (${when}).` : `Berhenti sementara (${when}). Minta asisten untuk menjalankannya lagi.`}
      </Panel>
    );
  }
  const check = p.langkah.includes("persetujuan");
  return (
    <PlanPanel
      title={hariTanggal(next.tanggal)}
      note={`Berulang ${when}. ${check ? "Draf dibuat" : "Dikirim"} otomatis ${hariTanggal(addDays(next.tanggal, -p.kirim_hmin))} jam ${p.kirim_jam}.00.`}
      names={next.anggota.map((n) => displayName(data.people, n))}
      jenis="lain"
      tanggal={next.tanggal}
      pengingat={p.id}
      noDraft={!check}
      draft={draft}
    />
  );
}

function JumatPlan({ data, friday, draft }: { data: PiketData; friday: DateStr; draft: FormActionFn }) {
  const startsLater = friday < data.settings.jumatMulai.tanggal;
  const w = startsLater ? null : planJumatFor(data, friday);
  return (
    <PlanPanel
      title={`Piket Jumat ${tanggalPanjang(friday)}`}
      note={startsLater ? `Bot mulai mengatur dari Jumat ${tanggalPanjang(data.settings.jumatMulai.tanggal)}.` : autoNote(data, "jumat", friday, addDays(friday, -data.settings.jumatHmin))}
      names={w ? w.team.map((n) => displayName(data.people, n)) : []}
      jenis="jumat"
      tanggal={friday}
      noDraft={startsLater}
      draft={draft}
    />
  );
}

function BersihPlan({ data, saturday, draft }: { data: PiketData; saturday: DateStr; draft: FormActionFn }) {
  const startsLater = saturday < data.settings.bersihMulai.tanggal;
  const g = startsLater ? null : bersihGroupFor(data.bersihGroups, data.records, data.settings, saturday);
  return (
    <PlanPanel
      title={`Piket bersih masjid ${weekendPanjang(saturday, addDays(saturday, 1))}`}
      note={
        startsLater
          ? `Bot mulai mengatur dari weekend ${tanggalPanjang(data.settings.bersihMulai.tanggal)}.`
          : `Grup ${g?.grup ?? "-"}. ${autoNote(data, "bersih", saturday, addDays(saturday, -data.settings.bersihHmin))}`
      }
      names={g ? bersihMembers(g).map((n) => displayName(data.people, n)) : []}
      jenis="bersih"
      tanggal={saturday}
      noDraft={startsLater}
      draft={draft}
    />
  );
}

function KhotbahStatus({ data, today, create }: { data: PiketData; today: DateStr; create: FormActionFn }) {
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
                <div className="font-semibold">{bulanTahun(m)}</div>
                <div className="text-sm text-muted">
                  {s.announced ? (
                    "Sudah dibuat"
                  ) : (
                    <>
                      <span className="tabular text-ink">
                        {s.filled.length}/{s.fridays.length}
                      </span>{" "}
                      Jumat terisi khotib dan muadzin{missing.length ? ` (belum: ${missing.map((f) => tanggalPanjang(f, false)).join(", ")})` : ""}
                    </>
                  )}
                </div>
              </div>
              {ready ? (
                <ActionForm action={create} submitLabel="Buat pengumuman" pendingLabel="Membuat…" variant="secondary" layout="button">
                  <input type="hidden" name="bulan" value={m} />
                </ActionForm>
              ) : null}
            </li>
          );
        })}
      </ul>
      <p className="border-t border-line px-4 py-3 text-sm text-muted sm:px-6">
        Kirim jadwalnya ke asisten di WhatsApp (diketik atau difoto), atau isi tab JadwalKhotbah. Begitu satu bulan lengkap, bot membuat pengumumannya dan memberi tahu admin.
      </p>
    </Panel>
  );
}
