import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { ActionForm, Field } from "@/components/ActionForm";
import { T } from "@/components/Lang";
import { inputCls, selectCls } from "@/components/styles";
import { Notice, PageTitle, Panel, Skeleton, tableCls, tdCls, thCls, theadCls } from "@/components/ui";
import { formatInTimeZone } from "@/lib/asisten/time";
import { chatSpan, infoFor } from "@/lib/asisten/group-info";
import type { AsistenGroup, GroupInfo } from "@/lib/asisten/schema";
import { answersToday, readAsisten, type GroupHistory } from "@/lib/asisten/store";
import { requireAdmin } from "@/lib/auth";
import { env } from "@/lib/env";
import { liveGateway } from "@/lib/gateway";
import { getLang, getT } from "@/lib/i18n/server";
import { addGroupAction, linkInfoAction, saveGroupAction } from "./actions";
import { BlockTitle, Fact, Facts, groupHref, State, TextLink } from "./_parts/ui";

export async function generateMetadata() {
  return { title: { absolute: (await getT())("Grup · Asisten WhatsApp", "Groups · WhatsApp assistant") } };
}

export default function AsistenPage() {
  return (
    <>
      <PageTitle
        sub={
          <T
            id="Grup WhatsApp yang dimasuki nomor asisten. Di grup yang aktif, asisten mengingat pesan dan menjawab bila dipanggil."
            en="WhatsApp groups the assistant's number is in. In active groups, the assistant remembers messages and answers when called."
          />
        }
      >
        <T id="Grup" en="Groups" />
      </PageTitle>
      <Suspense fallback={<Skeleton rows={5} />}>
        <Groups />
      </Suspense>
    </>
  );
}

async function Groups() {
  await requireAdmin();
  await connection();
  const lang = await getLang();
  const t = await getT();
  const data = await readAsisten();
  const gateway = await liveGateway();
  const word = data.settings.kataPanggil[0] ?? "asisten";
  const active = data.groups.filter((g) => g.aktif).sort((a, b) => (data.history.get(b.id)?.diperbarui_pada ?? "").localeCompare(data.history.get(a.id)?.diperbarui_pada ?? ""));
  const waiting = data.groups.filter((g) => !g.aktif).sort((a, b) => (b.ditemukan_pada ?? "").localeCompare(a.ditemukan_pada ?? ""));
  const today = (id: string) => answersToday(data.logs, id);
  const todayAll = data.groups.reduce((n, g) => n + today(g.id), 0);
  // What actually arrived, not only what is set up: the newest message remembered in any active group.
  const lastIn = active.map((g) => data.history.get(g.id)?.diperbarui_pada ?? "").sort().at(-1) ?? "";
  const quietHours = hoursSince(lastIn);
  // Chats imported (WhatsApp export or Mac sync) from groups the assistant isn't in, and the groups that could take one.
  const linked = new Set(data.groups.map((g) => infoFor(g, data.infos)).filter(Boolean));
  const importedOnly = data.infos.filter((i) => !linked.has(i));
  const unlinkedGroups = data.groups.filter((g) => !infoFor(g, data.infos));

  return (
    <div className="space-y-10">
      <section aria-label={t("Keadaan asisten", "Assistant status")} className="space-y-3">
        <Facts>
          <Fact
            label="WhatsApp"
            hint={
              !gateway ? (
                t("Pesan grup tidak sampai ke asisten.", "Group messages don't reach the assistant.")
              ) : lastIn ? (
                <>
                  {t("Pesan terakhir masuk", "Last message came in")} <span className="tabular">{formatInTimeZone(lastIn, lang)}</span>
                  {gateway.name !== "kirimi" ? t(" · lewat Fonnte (cadangan)", " · through Fonnte (backup)") : ""}
                </>
              ) : (
                t("Belum ada pesan masuk dari grup yang aktif.", "No messages from active groups yet.")
              )
            }
          >
            {!gateway ? (
              <State tone="wait">{t("Belum tersambung", "Not connected yet")}</State>
            ) : quietHours > 48 ? (
              <State tone="wait">{t("Sepi atau terputus", "Quiet or disconnected")}</State>
            ) : (
              <State tone="ok">{t("Tersambung", "Connected")}</State>
            )}
          </Fact>
          <Fact label="AI" hint={env.anthropicApiKey ? t("Menjawab dengan Claude.", "Answers with Claude.") : t("Hanya menjawab dengan teks contoh.", "Only answers with sample text.")}>
            {env.anthropicApiKey ? <State tone="ok">{t("Aktif", "Active")}</State> : <State tone="wait">{t("Belum diatur", "Not set up")}</State>}
          </Fact>
          <Fact
            label={t("Cara memanggil", "How to call it")}
            hint={
              data.settings.identitas.length ? (
                t("Di grup yang aktif.", "In active groups.")
              ) : (
                <T
                  id={
                    <>
                      Tag belum dikenali: isi nomor asisten di <TextLink href="/asisten/pengaturan">Pengaturan</TextLink>.
                    </>
                  }
                  en={
                    <>
                      Tags aren&apos;t recognised yet: enter the assistant&apos;s number in <TextLink href="/asisten/pengaturan">Settings</TextLink>.
                    </>
                  }
                />
              )
            }
          >
            {data.settings.identitas.length ? t(`Tag, atau “${word}, …”`, `Tag it, or “${word}, …”`) : `“${word}, …”`}
          </Fact>
          <Fact label={t("Jawaban hari ini", "Answers today")} hint={t(`Batas ${data.settings.batasHarian} per grup.`, `Limit ${data.settings.batasHarian} per group.`)}>
            <span className="tabular">{todayAll}</span>
          </Fact>
        </Facts>
        {!env.anthropicApiKey || !gateway ? (
          <Notice>
            {!gateway ? t("Nomor asisten belum tersambung ke WhatsApp, jadi pesan grup tidak sampai ke asisten. ", "The assistant's number isn't connected to WhatsApp yet, so group messages don't reach it. ") : ""}
            {!env.anthropicApiKey ? t("AI asisten belum diatur, jadi jawabannya hanya teks contoh. ", "The assistant's AI isn't set up yet, so its answers are only sample text. ") : ""}
            <T
              id={
                <>
                  Hubungi Dzaka untuk menyambungkannya. Sementara itu, asisten bisa dicoba di <TextLink href="/asisten/coba">Coba asisten</TextLink>.
                </>
              }
              en={
                <>
                  Contact Dzaka to connect it. In the meantime, you can try it in <TextLink href="/asisten/coba">Try the assistant</TextLink>.
                </>
              }
            />
          </Notice>
        ) : null}
      </section>

      <section aria-labelledby="aktif">
        <BlockTitle id="aktif" sub={t("Ketuk grup untuk mengubah siapa yang boleh meminta, berapa pesan yang diingat, dan petunjuknya.", "Tap a group to change who can ask, how many messages are remembered, and its instructions.")}>
          {t("Aktif", "Active")} <span className="tabular font-normal text-muted">({active.length})</span>
        </BlockTitle>
        {active.length ? (
          <ActiveTable groups={active} history={data.history} today={today} limit={data.settings.batasHarian} />
        ) : (
          <Panel className="px-4 py-4 text-[0.95rem] text-muted sm:px-5">{t("Belum ada grup yang aktif. Nyalakan grup di bawah.", "No active groups yet. Turn on a group below.")}</Panel>
        )}
      </section>

      <section aria-labelledby="menunggu">
        <BlockTitle
          id="menunggu"
          sub={t(
            "Asisten ada di grup ini tetapi diam dan tidak menyimpan pesannya. Nyalakan: hanya pengurus yang boleh meminta, dan bisa diubah di halaman grupnya.",
            "The assistant is in these groups but stays quiet and doesn't save their messages. Once turned on, only the committee can ask; you can change that on the group's page.",
          )}
        >
          {t("Belum aktif", "Not active")} <span className="tabular font-normal text-muted">({waiting.length})</span>
        </BlockTitle>
        {waiting.length ? (
          <Panel className="overflow-hidden">
            <ul className="divide-y divide-line">
              {waiting.map((g) => (
                <WaitingRow key={g.id} group={g} />
              ))}
            </ul>
          </Panel>
        ) : (
          <Panel className="px-4 py-4 text-[0.95rem] text-muted sm:px-5">
            {t(
              "Tidak ada. Grup baru muncul di sini sendiri setelah nomor asisten dimasukkan ke grup dan ada pesan di sana.",
              "None. New groups appear here by themselves once the assistant's number is added to a group and someone writes there.",
            )}
          </Panel>
        )}
        <AddGroup />
      </section>

      {importedOnly.length ? (
        <section aria-labelledby="impor">
          <BlockTitle
            id="impor"
            sub={t(
              "Asisten belum ada di grup ini, tetapi chatnya sudah diimpor. Asisten membacanya bila diminta, tidak menjawab di sana. Bila nanti asisten masuk ke grupnya, sambungkan supaya riwayatnya menyatu.",
              "The assistant isn't in these groups yet, but their chats have been imported. It reads them when asked and doesn't answer there. If it joins the group later, link them so the history is joined up.",
            )}
          >
            {t("Hanya chat yang diimpor", "Imported chats only")} <span className="tabular font-normal text-muted">({importedOnly.length})</span>
          </BlockTitle>
          <Panel className="overflow-hidden">
            <ul className="divide-y divide-line">
              {importedOnly.map((i) => (
                <ImportedRow key={i.nama} info={i} groups={unlinkedGroups} />
              ))}
            </ul>
          </Panel>
        </section>
      ) : null}
    </div>
  );
}

async function ActiveTable({ groups, history, today, limit }: { groups: AsistenGroup[]; history: Map<string, GroupHistory>; today: (id: string) => number; limit: number }) {
  const lang = await getLang();
  const t = await getT();
  const who = (g: AsistenGroup) => (g.siapa === "semua" ? t("Semua anggota boleh meminta", "All members can ask") : t("Hanya pengurus yang boleh meminta", "Only the committee can ask"));
  const last = (g: AsistenGroup) => history.get(g.id)?.diperbarui_pada;
  return (
    <Panel className="overflow-hidden">
      {/* Phones: stacked rows */}
      <ul className="divide-y divide-line md:hidden">
        {groups.map((g) => (
          <li key={g.id}>
            <Link href={groupHref(g.id)} className="flex items-center justify-between gap-3 px-4 py-3.5 focus-visible:outline-offset-[-2px] active:bg-well sm:px-5">
              <span className="min-w-0">
                <span className="block font-semibold text-ink">{g.nama || t("Grup tanpa nama", "Unnamed group")}</span>
                <span className="block text-sm text-muted">{who(g)}</span>
                <span className="mt-1 block text-sm text-muted">
                  <span className="tabular">
                    {today(g.id)}/{limit}
                  </span>{" "}
                  {t("jawaban hari ini", "answers today")}{last(g) ? <> · {t("pesan terakhir", "last message")} <span className="tabular">{formatInTimeZone(last(g)!, lang)}</span></> : null}
                </span>
              </span>
              <span className="text-muted">
                <Chevron />
              </span>
            </Link>
          </li>
        ))}
      </ul>

      {/* Wider screens */}
      <table className={`${tableCls} hidden table-fixed md:table`}>
        <colgroup>
          <col />
          <col className="w-[10rem]" />
          <col className="w-[11rem]" />
          <col className="w-[11rem]" />
          <col className="w-12" />
        </colgroup>
        <thead className={theadCls}>
          <tr>
            <th className={thCls}>{t("Grup", "Group")}</th>
            <th className={`${thCls} text-right`}>{t("Ingatan", "Memory")}</th>
            <th className={`${thCls} text-right whitespace-nowrap`}>{t("Jawaban hari ini", "Answers today")}</th>
            <th className={thCls}>{t("Pesan terakhir", "Last message")}</th>
            <th className={thCls}>
              <span className="sr-only">{t("Buka", "Open")}</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {groups.map((g) => (
            <tr key={g.id} className="group relative hover:bg-well/70">
              <td className={tdCls}>
                <Link href={groupHref(g.id)} className="font-semibold text-ink after:absolute after:inset-0">
                  {g.nama || t("Grup tanpa nama", "Unnamed group")}
                </Link>
                <div className="text-sm text-muted">{who(g)}</div>
              </td>
              <td className={`${tdCls} tabular text-right`}>
                {history.get(g.id)?.messages.length ?? 0}
                <span className="text-muted"> / {t(`${g.riwayat} pesan`, `${g.riwayat} message${g.riwayat === 1 ? "" : "s"}`)}</span>
              </td>
              <td className={`${tdCls} tabular text-right`}>
                {today(g.id)}
                <span className="text-muted"> / {limit}</span>
              </td>
              <td className={`${tdCls} tabular text-[0.95rem] text-ink-2`}>{last(g) ? formatInTimeZone(last(g)!, lang) : "–"}</td>
              <td className={`${tdCls} text-muted group-hover:text-ink`}>
                <Chevron />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  );
}

/** A group the number is in but that is switched off: its row opens the group, and "Nyalakan" switches it on with the usual defaults. */
async function WaitingRow({ group: g }: { group: AsistenGroup }) {
  const lang = await getLang();
  const t = await getT();
  return (
    <li className="relative flex items-center justify-between gap-3 px-4 py-3.5 hover:bg-well/70 sm:px-5">
      <span className="min-w-0">
        <Link href={groupHref(g.id)} className="font-semibold text-ink after:absolute after:inset-0">
          {g.nama || t("Grup tanpa nama", "Unnamed group")}
        </Link>
        <span className="block text-sm text-muted">
          {g.ditemukan_pada ? <>{t("Ditemukan", "Found")} <span className="tabular">{formatInTimeZone(g.ditemukan_pada, lang)}</span></> : t("Ditambahkan manual", "Added by hand")}
        </span>
      </span>
      <span className="relative z-10 max-w-[55%] shrink-0 text-right">
        <ActionForm action={saveGroupAction} submitLabel={t("Nyalakan", "Turn on")} pendingLabel={t("Menyalakan…", "Turning on…")} variant="secondary" layout="button">
          <input type="hidden" name="id" value={g.id} />
          <input type="hidden" name="aktif" value="on" />
          <input type="hidden" name="nama" value={g.nama} />
          <input type="hidden" name="siapa" value={g.siapa} />
          <input type="hidden" name="riwayat" value={g.riwayat} />
          <input type="hidden" name="instruksi" value={g.instruksi} />
          {g.pribadi ? <input type="hidden" name="pribadi" value="on" /> : null}
          {g.baca_semua ? <input type="hidden" name="baca_semua" value="on" /> : null}
        </ActionForm>
      </span>
      <span className="hidden text-muted sm:block">
        <Chevron />
      </span>
    </li>
  );
}

/** A chat imported from a group the assistant isn't in; it can be linked with a group the assistant is in. */
async function ImportedRow({ info: i, groups }: { info: GroupInfo; groups: AsistenGroup[] }) {
  const t = await getT();
  const { until, live } = chatSpan(i.chat_sampai, await getLang());
  return (
    <li className="flex flex-col gap-3 px-4 py-3.5 sm:px-5 lg:flex-row lg:items-center lg:justify-between">
      <div className="min-w-0">
        <p className="font-semibold text-ink">{i.nama}</p>
        <p className="text-sm text-muted">
          {i.tab_chat ? (until ? <>{t("Diimpor sampai", "Imported up to")} <span className="tabular">{until}</span></> : t("Chat diimpor", "Chat imported")) : t("Belum ada chat yang diimpor", "No imported chat yet")}
          {live ? <> · {live}</> : null}
          {i.ringkasan ? <> · {i.ringkasan}</> : null}
        </p>
      </div>
      {groups.length ? (
        <ActionForm action={linkInfoAction} submitLabel={t("Sambungkan", "Link")} pendingLabel={t("Menyambungkan…", "Linking…")} variant="secondary" layout="row" className="shrink-0 lg:w-[26rem]">
          <input type="hidden" name="info" value={i.nama} />
          <label className="min-w-0 flex-1">
            <span className="sr-only">{t(`Sambungkan ${i.nama} dengan grup`, `Link ${i.nama} to a group`)}</span>
            <select name="id" required defaultValue="" className={selectCls}>
              <option value="" disabled>
                {t("Pilih grup…", "Choose a group…")}
              </option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.nama || t("Grup tanpa nama", "Unnamed group")}
                  {g.aktif ? "" : t(" (belum aktif)", " (not active)")}
                </option>
              ))}
            </select>
          </label>
        </ActionForm>
      ) : null}
    </li>
  );
}

/** Rarely needed (groups appear by themselves), so it stays folded under the list. */
async function AddGroup() {
  const t = await getT();
  return (
    <details className="group mt-3">
      <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-[0.92rem] font-medium text-muted hover:text-ink [&::-webkit-details-marker]:hidden">
        <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" className="size-4 transition-transform group-open:rotate-90 motion-reduce:transition-none">
          <path fillRule="evenodd" d="M6.22 4.22a.75.75 0 0 1 1.06 0l3.25 3.25a.75.75 0 0 1 0 1.06l-3.25 3.25a.75.75 0 0 1-1.06-1.06L8.94 8 6.22 5.28a.75.75 0 0 1 0-1.06Z" clipRule="evenodd" />
        </svg>
        {t("Grup tidak muncul? Tambah dengan id grup", "Group not showing? Add it by group id")}
      </summary>
      <Panel className="mt-2 max-w-2xl p-4 sm:p-5">
        <p className="mb-4 text-[0.92rem] text-muted">
          {t(
            "Id grup ada di dasbor Kirimi (tab Grup) dan berakhiran “@g.us”. Grupnya ditambahkan belum aktif.",
            "The group id is in the Kirimi dashboard (Grup tab) and ends in “@g.us”. The group is added switched off.",
          )}
        </p>
        <ActionForm action={addGroupAction} submitLabel={t("Tambah grup", "Add group")} pendingLabel={t("Menambah…", "Adding…")} resetOnSuccess>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("Id grup", "Group id")}>
              <input name="id" required className={inputCls} placeholder="120363012345678901@g.us" />
            </Field>
            <Field label={t("Nama", "Name")} optional>
              {/* i18n-ok: an example of a group's name */}
              <input name="nama" className={inputCls} placeholder="Pengurus Sabilillah" />
            </Field>
          </div>
        </ActionForm>
      </Panel>
    </details>
  );
}

/** Hours since an ISO time; Infinity when there is none. */
function hoursSince(iso: string, now = Date.now()): number {
  return iso ? (now - new Date(iso).getTime()) / 3_600_000 : Infinity;
}

function Chevron() {
  return (
    <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" className="size-4 shrink-0">
      <path fillRule="evenodd" d="M6.22 4.22a.75.75 0 0 1 1.06 0l3.25 3.25a.75.75 0 0 1 0 1.06l-3.25 3.25a.75.75 0 0 1-1.06-1.06L8.94 8 6.22 5.28a.75.75 0 0 1 0-1.06Z" clipRule="evenodd" />
    </svg>
  );
}
