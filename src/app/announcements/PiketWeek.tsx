import Link from "next/link";
import { ActionForm, type FormActionFn } from "@/components/ActionForm";
import { Notice, PageTitle, Panel } from "@/components/ui";
import { addDays, isoWeekday, maxDate, monthKey, type DateStr } from "@/lib/dates";
import { bulanTahun, tanggalPanjang, weekendPanjang } from "@/lib/piket/messages";
import { displayName } from "@/lib/piket/people";
import { bersihGroupFor, bersihMembers, khotbahMonthStatus, nextMonth, planJumatFor } from "@/lib/piket/rotation";
import type { PiketData, PiketRecord } from "@/lib/piket/types";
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
  /** Path of the piket section, "/announcements" on the site. */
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
  const khotbah = active("khotbah", `${monthKey(today)}-01`).filter((r) => r.status === "menunggu");

  return (
    <>
      <PageTitle sub={`Per ${tanggalPanjang(today)}. Bot membuat draf otomatis; cek, tandai yang berhalangan, lalu kirim.`}>Minggu ini</PageTitle>
      <div className="space-y-8">
        {data.settings.modeUji ? (
          <Notice>
            <strong>Mode uji aktif.</strong> Pesan pribadi dikirim ke nomor admin, bukan ke petugas. Ganti <code>mode_uji</code> ke <code>tidak</code> di tab Pengaturan
            Sheet untuk mulai sungguhan.
          </Notice>
        ) : null}
        {data.warnings.length ? (
          <Notice tone="late">
            <strong>Ada {data.warnings.length} masalah di Sheet piket.</strong>{" "}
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
      </div>
    </>
  );
}

function PlanPanel({ title, note, names, jenis, tanggal, startsLater, draft }: { title: string; note: string; names: string[]; jenis: string; tanggal: DateStr; startsLater: boolean; draft: FormActionFn }) {
  return (
    <Panel className="px-4 py-4 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="display text-[1.45rem]">{title}</h3>
          <p className="text-sm text-muted">{note}</p>
        </div>
        {startsLater ? null : (
          <ActionForm action={draft} submitLabel="Buat draf sekarang" pendingLabel="Membuat…" variant="secondary" layout="button">
            <input type="hidden" name="jenis" value={jenis} />
            <input type="hidden" name="tanggal" value={tanggal} />
          </ActionForm>
        )}
      </div>
      {names.length ? <p className="mt-3 text-ink-2">Perkiraan: {names.join(", ")}</p> : null}
    </Panel>
  );
}

function JumatPlan({ data, friday, draft }: { data: PiketData; friday: DateStr; draft: FormActionFn }) {
  const startsLater = friday < data.settings.jumatMulai.tanggal;
  const w = startsLater ? null : planJumatFor(data, friday);
  return (
    <PlanPanel
      title={`Piket Jumat ${tanggalPanjang(friday)}`}
      note={startsLater ? `Bot mulai mengatur dari Jumat ${tanggalPanjang(data.settings.jumatMulai.tanggal)}.` : `Draf dibuat otomatis Rabu ${tanggalPanjang(addDays(friday, -2), false)} jam 9 pagi.`}
      names={w ? w.team.map((n) => displayName(data.people, n)) : []}
      jenis="jumat"
      tanggal={friday}
      startsLater={startsLater}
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
          : `Grup ${g?.grup ?? "-"}. Draf dibuat otomatis Jumat ${tanggalPanjang(addDays(saturday, -1), false)} jam 9 pagi.`
      }
      names={g ? bersihMembers(g).map((n) => displayName(data.people, n)) : []}
      jenis="bersih"
      tanggal={saturday}
      startsLater={startsLater}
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
        Isi khotib dan muadzin dari pengurus di tab JadwalKhotbah. Begitu satu bulan lengkap, bot membuat pengumumannya dan memberi tahu admin.
      </p>
    </Panel>
  );
}
