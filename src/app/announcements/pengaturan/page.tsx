import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { ActionForm } from "@/components/ActionForm";
import { T } from "@/components/Lang";
import { Card, PageTitle, Panel, Skeleton } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { env } from "@/lib/env";
import { getLang, pageTitle } from "@/lib/i18n/server";
import { type Pair, translator } from "@/lib/i18n/shared";
import { getPiketCached } from "@/lib/piket/cached";
import { describePengingat } from "@/lib/piket/changes";
import { tanggalPanjang } from "@/lib/piket/messages";
import { groupNameOf, kindName, LANGKAH_OF, langkahLabel } from "@/lib/piket/steps";
import { BUILTIN_KINDS } from "@/lib/piket/types";
import { piketSheetUrl } from "@/lib/piket/store";
import { setupPiketSheetAction } from "../actions";

export const generateMetadata = () => pageTitle("Pengaturan", "Settings");

/** Made-up names: these are shown as examples. The assistant understands either language. */
const EXAMPLES: Pair[] = [
  ["Buat pengingat setiap Jumat jam 9 pagi, ke aku dan Ahmad, tentang laporan mingguan", "Make a reminder every Friday at 9 am, to me and Ahmad, about the weekly report"],
  ["Ganti nomor Ahmad jadi 0412 345 678", "Change Ahmad's number to 0412 345 678"],
  ["Piket Jumatan tidak usah kirim pesan pribadi ke petugasnya", "Friday duty doesn't need private messages to the people on duty"],
  ["Tolong isi jadwal khotbah dari foto ini", "Please fill in the khotbah schedule from this photo"],
  ["Buat piket dapur tiap Sabtu, bergiliran dua tim, umumkan ke grup saja", "Make a kitchen duty every Saturday, two teams taking turns, announced in the group only"],
  ["Ahmad pergi 3 sampai 10 Januari", "Ahmad is away 3 to 10 January"],
];

export default function PiketSettingsPage() {
  return (
    <>
      <PageTitle
        sub={
          <T
            id="Semuanya bisa diubah lewat chat dengan asisten di WhatsApp. Datanya ada di Google Sheet tersendiri."
            en="Everything can be changed by chatting with the assistant on WhatsApp. The data is in its own Google Sheet."
          />
        }
      >
        <T id="Pengaturan" en="Settings" />
      </PageTitle>
      <Suspense fallback={<Skeleton rows={4} />}>
        <Settings />
      </Suspense>
    </>
  );
}

async function Settings() {
  await requireAdmin();
  await connection();
  const lang = await getLang();
  const t = translator(lang);
  const data = await getPiketCached();
  const url = piketSheetUrl();
  const s = data.settings;
  const others = data.pengingat.filter((p) => p.aktif !== "hapus");
  const noPhone = data.people.filter((p) => !p.no_wa);

  return (
    <div className="space-y-8">
      <Panel className="overflow-hidden">
        <ul className="divide-y divide-line">
          <Item label="Google Sheet" value={env.piketDemoMode ? t("Belum diatur: data demo lokal (PIKET_SHEET_ID kosong)", "Not set up: local demo data (PIKET_SHEET_ID is empty)") : t("Terhubung", "Connected")}>
            {url ? (
              <a href={url} target="_blank" rel="noreferrer" className="font-semibold text-ink underline">
                {t("Buka Sheet", "Open Sheet")}
              </a>
            ) : null}
          </Item>
          <Item label={t("Mode uji", "Test mode")} value={s.modeUji ? t("Aktif: pesan pribadi ke nomor admin", "On: private messages go to the admin number") : t("Tidak aktif: pesan ke petugas", "Off: messages go to the people on duty")} />
          <Item label={t("Mulai Jumat", "Friday duty starts")}
            value={t(
              `${tanggalPanjang(s.jumatMulai.tanggal)}, grup ${s.jumatMulai.grup} anggota ke-${s.jumatMulai.urutan}`,
              `${tanggalPanjang(s.jumatMulai.tanggal, true, "en")}, group ${s.jumatMulai.grup}, member ${s.jumatMulai.urutan}`,
            )}
          />
          <Item label={t("Mulai bersih masjid", "Masjid cleaning starts")} value={`${tanggalPanjang(s.bersihMulai.tanggal, true, lang)}, ${t("grup", "group")} ${s.bersihMulai.grup}`} />
          <Item label={t("Orang", "People")} value={t(`${data.people.length} orang, ${noPhone.length} belum ada nomor WA`, `${data.people.length} people, ${noPhone.length} without a WhatsApp number`)} />
          <Item label={t("Grup", "Groups")} value={t(`${data.jumatGroups.length} grup Jumat, ${data.bersihGroups.length} grup bersih masjid`, `${data.jumatGroups.length} for Friday, ${data.bersihGroups.length} for masjid cleaning`)} />
          <Item label={t("Template WhatsApp", "WhatsApp templates")} value={t("Status dan pengajuan ke Meta ada di Pengaturan Rumah Sabilillah.", "See their status and submit them to Meta in the Rumah Sabilillah settings.")}>
            <Link href="/sb-management/admin/pengaturan" className="font-semibold text-ink underline">
              {t("Buka", "Open")}
            </Link>
          </Item>
        </ul>
      </Panel>

      <section>
        <h2 className="mb-3 display text-[1.45rem]">{t("Ubah lewat asisten", "Change it through the assistant")}</h2>
        <Panel className="px-4 py-4 sm:px-6">
          <p className="text-ink-2">
            {t(
              "Hanya dari nomor admin, yang juga menerima drafnya. Tulis ke nomor bot seperti menulis ke orang. Asisten menampilkan apa yang akan berubah, dan baru menyimpannya setelah Anda membalas “ya”.",
              "Only from the admin number, which also gets the drafts. Write to the bot's number as you would to a person. The assistant shows what will change, and saves it only after you reply “ya”.",
            )}
          </p>
          <ul className="mt-3 list-disc space-y-1 pl-5 text-ink-2">
            {EXAMPLES.map((e) => (
              <li key={e[0]}>“{t(...e)}”</li>
            ))}
          </ul>
        </Panel>
      </section>

      <section>
        <h2 className="mb-3 display text-[1.45rem]">{t("Alur tiap pengingat", "Steps of each reminder")}</h2>
        <Panel className="overflow-hidden">
          <ul className="divide-y divide-line">
            {BUILTIN_KINDS.map((k) => (
              <li key={k} className="px-4 py-3.5 sm:px-6">
                <div className="font-semibold">{kindName(k, lang)}</div>
                <Steps off={t("mati", "off")} list={LANGKAH_OF[k].map((l) => ({ text: langkahLabel(l, lang), on: !s.tanpa[k].includes(l) }))} />
                {s.keGrup[k] ? <p className="mt-1 text-sm text-muted">{t("Pengumuman ke grup", "Announcement to group")}: {groupNameOf(s.keGrup[k])}</p> : null}
              </li>
            ))}
            {others.map((p) => (
              <li key={p.id} className="px-4 py-3.5 sm:px-6">
                <div className="font-semibold">{p.nama}</div>
                <dl className="mt-1 space-y-0.5 text-sm text-muted">
                  {describePengingat(data, p, lang)
                    .filter(([k, v]) => v !== "-" && (k !== t("Mode uji", "Test mode") || (p.sungguhan && s.modeUji)) && ![t("Nama", "Name"), t("Langkah", "Steps")].includes(k) && !k.startsWith(t("Teks", "Text of")))
                    .map(([k, v]) => (
                      <div key={k}>
                        <dt className="inline font-medium text-ink-2">{k}: </dt>
                        <dd className="inline whitespace-pre-line">{v}</dd>
                      </div>
                    ))}
                </dl>
                <Steps off={t("mati", "off")} list={LANGKAH_OF.lain.map((l) => ({ text: langkahLabel(l, lang), on: p.langkah.includes(l) }))} />
              </li>
            ))}
          </ul>
        </Panel>
      </section>

      {data.warnings.length ? (
        <section>
          <h2 className="mb-3 display text-[1.45rem]">{t("Masalah di Sheet", "Problems in the Sheet")} ({data.warnings.length})</h2>
          <Panel className="overflow-hidden">
            <ul className="divide-y divide-line">
              {data.warnings.map((w, i) => (
                <li key={i} className="px-4 py-3 sm:px-6">
                  <span className="font-medium">{w.tab}</span>
                  {w.row ? ` ${t("baris", "row")} ${w.row}` : ""}: {t(w.message, w.en)}
                </li>
              ))}
            </ul>
          </Panel>
        </section>
      ) : null}

      {noPhone.length ? (
        <section>
          <h2 className="mb-3 display text-[1.45rem]">{t("Belum ada nomor WA", "No WhatsApp number yet")} ({noPhone.length})</h2>
          <Panel className="px-4 py-4 sm:px-6">
            <p className="text-ink-2">{noPhone.map((p) => p.panggilan || p.nama).join(", ")}</p>
            <p className="mt-2 text-sm text-muted">
              {t(
                "Sebutkan nomornya ke asisten, atau isi kolom no_wa di tab Orang (contoh 61412345678). Yang belum ada nomor tetap tercantum di pengumuman, tapi tidak dikirimi pesan pribadi.",
                "Tell the assistant the number, or fill in the no_wa column on the Orang tab (for example 61412345678). People without a number are still named in announcements, but get no private messages.",
              )}
            </p>
          </Panel>
        </section>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <Card className="flex flex-col">
          <h3 className="font-semibold">{t("Siapkan Sheet", "Set up the Sheet")}</h3>
          <p className="mt-1 flex-1 text-[0.95rem] text-muted">
            {t(
              "Membuat tab yang belum ada dan mengisi tab yang masih kosong dengan data awal (grup, jadwal tema khotbah, pengaturan). Tab yang sudah berisi tidak diubah.",
              "Makes any missing tabs and fills empty ones with starting data (groups, khotbah topics, settings). Tabs with data are left as they are.",
            )}
          </p>
          <div className="mt-2">
            <ActionForm action={setupPiketSheetAction} submitLabel={t("Siapkan Sheet", "Set up the Sheet")} pendingLabel={t("Menyiapkan…", "Setting up…")} variant="secondary" />
          </div>
        </Card>
        <Card className="flex flex-col">
          <h3 className="font-semibold">{t("Perintah WhatsApp (admin)", "WhatsApp commands (admin)")}</h3>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-[0.95rem] text-muted">
            <li>
              <strong lang="id">pengingat</strong> ({t("atau", "or")} <strong lang="id">piket</strong>): {t("tampilkan pengumuman yang menunggu dicek", "show announcements waiting to be checked")}
            </li>
            <li>
              <strong lang="id">khotbah</strong>:{" "}
              {t("status jadwal khotbah, dan buat pengumumannya bila sebulan sudah lengkap", "khotbah schedule status, and make the announcement once a month is complete")}
            </li>
          </ul>
        </Card>
      </div>
    </div>
  );
}

/** Each step with a word for its state, so it doesn't rest on the colour or the mark. */
function Steps({ list, off }: { list: { text: string; on: boolean }[]; off: string }) {
  return (
    <ul className="mt-1.5 grid gap-x-6 gap-y-1 text-[0.95rem] sm:grid-cols-2">
      {list.map((l) => (
        <li key={l.text} className={l.on ? "text-ink-2" : "text-muted"}>
          <span aria-hidden="true">{l.on ? "✓" : "–"}</span> <span className="first-letter:uppercase">{l.text}</span>
          {l.on ? "" : ` (${off})`}
        </li>
      ))}
    </ul>
  );
}

function Item({ label, value, children }: { label: string; value: string; children?: React.ReactNode }) {
  return (
    <li className="flex flex-wrap items-start justify-between gap-3 px-4 py-3.5 sm:px-6">
      <div className="min-w-0">
        <div className="font-semibold">{label}</div>
        <div className="text-sm break-words text-muted">{value}</div>
      </div>
      {children}
    </li>
  );
}
