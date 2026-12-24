import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { ActionForm, Field } from "@/components/ActionForm";
import { inputCls, selectCls } from "@/components/styles";
import { Notice, PageTitle, Panel, Skeleton, tableCls, tdCls, thCls, theadCls } from "@/components/ui";
import { formatInTimeZone } from "@/lib/asisten/time";
import { chatSpan, infoFor } from "@/lib/asisten/group-info";
import type { AsistenGroup, GroupInfo } from "@/lib/asisten/schema";
import { answersToday, readAsisten, type GroupHistory } from "@/lib/asisten/store";
import { requireAdmin } from "@/lib/auth";
import { env } from "@/lib/env";
import { liveGateway } from "@/lib/gateway";
import { addGroupAction, linkInfoAction, saveGroupAction } from "./actions";
import { BlockTitle, Fact, Facts, groupHref, State, TextLink } from "./_parts/ui";

export const metadata = { title: { absolute: "Grup · Asisten WhatsApp" } };

export default function AsistenPage() {
  return (
    <>
      <PageTitle sub="Grup WhatsApp yang dimasuki nomor asisten. Di grup yang aktif, asisten mengingat pesan dan menjawab bila dipanggil.">Grup</PageTitle>
      <Suspense fallback={<Skeleton rows={5} />}>
        <Groups />
      </Suspense>
    </>
  );
}

async function Groups() {
  await requireAdmin();
  await connection();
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
      <section aria-label="Keadaan asisten" className="space-y-3">
        <Facts>
          <Fact
            label="WhatsApp"
            hint={
              !gateway ? (
                "Pesan grup tidak sampai ke asisten."
              ) : lastIn ? (
                <>
                  Pesan terakhir masuk <span className="tabular">{formatInTimeZone(lastIn)}</span>
                  {gateway.name !== "kirimi" ? " · lewat Fonnte (cadangan)" : ""}
                </>
              ) : (
                "Belum ada pesan masuk dari grup yang aktif."
              )
            }
          >
            {!gateway ? (
              <State tone="wait">Belum tersambung</State>
            ) : quietHours > 48 ? (
              <State tone="wait">Sepi atau terputus</State>
            ) : (
              <State tone="ok">Tersambung</State>
            )}
          </Fact>
          <Fact label="AI" hint={env.anthropicApiKey ? "Menjawab dengan Claude." : "Hanya menjawab dengan teks contoh."}>
            {env.anthropicApiKey ? <State tone="ok">Aktif</State> : <State tone="wait">Belum diatur</State>}
          </Fact>
          <Fact
            label="Cara memanggil"
            hint={
              data.settings.identitas.length ? (
                "Di grup yang aktif."
              ) : (
                <>
                  Tag belum dikenali: isi nomor asisten di <TextLink href="/asisten/pengaturan">Pengaturan</TextLink>.
                </>
              )
            }
          >
            {data.settings.identitas.length ? `Tag, atau “${word}, …”` : `“${word}, …”`}
          </Fact>
          <Fact label="Jawaban hari ini" hint={`Batas ${data.settings.batasHarian} per grup.`}>
            <span className="tabular">{todayAll}</span>
          </Fact>
        </Facts>
        {!env.anthropicApiKey || !gateway ? (
          <Notice>
            {!gateway ? "Nomor asisten belum tersambung ke WhatsApp, jadi pesan grup tidak sampai ke asisten. " : ""}
            {!env.anthropicApiKey ? "AI asisten belum diatur, jadi jawabannya hanya teks contoh. " : ""}
            Hubungi Dzaka untuk menyambungkannya. Sementara itu, asisten bisa dicoba di <TextLink href="/asisten/coba">Coba asisten</TextLink>.
          </Notice>
        ) : null}
      </section>

      <section aria-labelledby="aktif">
        <BlockTitle id="aktif" sub="Ketuk grup untuk mengubah siapa yang boleh meminta, berapa pesan yang diingat, dan petunjuknya.">
          Aktif <span className="tabular font-normal text-muted">({active.length})</span>
        </BlockTitle>
        {active.length ? (
          <ActiveTable groups={active} history={data.history} today={today} limit={data.settings.batasHarian} />
        ) : (
          <Panel className="px-4 py-4 text-[0.95rem] text-muted sm:px-5">Belum ada grup yang aktif. Nyalakan grup di bawah.</Panel>
        )}
      </section>

      <section aria-labelledby="menunggu">
        <BlockTitle id="menunggu" sub="Asisten ada di grup ini tetapi diam dan tidak menyimpan pesannya. Nyalakan: hanya pengurus yang boleh meminta, dan bisa diubah di halaman grupnya.">
          Belum aktif <span className="tabular font-normal text-muted">({waiting.length})</span>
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
            Tidak ada. Grup baru muncul di sini sendiri setelah nomor asisten dimasukkan ke grup dan ada pesan di sana.
          </Panel>
        )}
        <AddGroup />
      </section>

      {importedOnly.length ? (
        <section aria-labelledby="impor">
          <BlockTitle
            id="impor"
            sub="Asisten belum ada di grup ini, tetapi chatnya sudah diimpor. Asisten membacanya bila diminta, tidak menjawab di sana. Bila nanti asisten masuk ke grupnya, sambungkan supaya riwayatnya menyatu."
          >
            Hanya chat yang diimpor <span className="tabular font-normal text-muted">({importedOnly.length})</span>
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

function ActiveTable({ groups, history, today, limit }: { groups: AsistenGroup[]; history: Map<string, GroupHistory>; today: (id: string) => number; limit: number }) {
  const who = (g: AsistenGroup) => (g.siapa === "semua" ? "Semua anggota boleh meminta" : "Hanya pengurus yang boleh meminta");
  const last = (g: AsistenGroup) => history.get(g.id)?.diperbarui_pada;
  return (
    <Panel className="overflow-hidden">
      {/* Phones: stacked rows */}
      <ul className="divide-y divide-line md:hidden">
        {groups.map((g) => (
          <li key={g.id}>
            <Link href={groupHref(g.id)} className="flex items-center justify-between gap-3 px-4 py-3.5 focus-visible:outline-offset-[-2px] active:bg-well sm:px-5">
              <span className="min-w-0">
                <span className="block font-semibold text-ink">{g.nama || "Grup tanpa nama"}</span>
                <span className="block text-sm text-muted">{who(g)}</span>
                <span className="mt-1 block text-sm text-muted">
                  <span className="tabular">
                    {today(g.id)}/{limit}
                  </span>{" "}
                  jawaban hari ini{last(g) ? <> · pesan terakhir <span className="tabular">{formatInTimeZone(last(g)!)}</span></> : null}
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
            <th className={thCls}>Grup</th>
            <th className={`${thCls} text-right`}>Ingatan</th>
            <th className={`${thCls} text-right whitespace-nowrap`}>Jawaban hari ini</th>
            <th className={thCls}>Pesan terakhir</th>
            <th className={thCls}>
              <span className="sr-only">Buka</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {groups.map((g) => (
            <tr key={g.id} className="group relative hover:bg-well/70">
              <td className={tdCls}>
                <Link href={groupHref(g.id)} className="font-semibold text-ink after:absolute after:inset-0">
                  {g.nama || "Grup tanpa nama"}
                </Link>
                <div className="text-sm text-muted">{who(g)}</div>
              </td>
              <td className={`${tdCls} tabular text-right`}>
                {history.get(g.id)?.messages.length ?? 0}
                <span className="text-muted"> / {g.riwayat} pesan</span>
              </td>
              <td className={`${tdCls} tabular text-right`}>
                {today(g.id)}
                <span className="text-muted"> / {limit}</span>
              </td>
              <td className={`${tdCls} tabular text-[0.95rem] text-ink-2`}>{last(g) ? formatInTimeZone(last(g)!) : "–"}</td>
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
function WaitingRow({ group: g }: { group: AsistenGroup }) {
  return (
    <li className="relative flex items-center justify-between gap-3 px-4 py-3.5 hover:bg-well/70 sm:px-5">
      <span className="min-w-0">
        <Link href={groupHref(g.id)} className="font-semibold text-ink after:absolute after:inset-0">
          {g.nama || "Grup tanpa nama"}
        </Link>
        <span className="block text-sm text-muted">
          {g.ditemukan_pada ? <>Ditemukan <span className="tabular">{formatInTimeZone(g.ditemukan_pada)}</span></> : "Ditambahkan manual"}
        </span>
      </span>
      <span className="relative z-10 max-w-[55%] shrink-0 text-right">
        <ActionForm action={saveGroupAction} submitLabel="Nyalakan" pendingLabel="Menyalakan…" variant="secondary" layout="button">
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
function ImportedRow({ info: i, groups }: { info: GroupInfo; groups: AsistenGroup[] }) {
  const { until, live } = chatSpan(i.chat_sampai);
  return (
    <li className="flex flex-col gap-3 px-4 py-3.5 sm:px-5 lg:flex-row lg:items-center lg:justify-between">
      <div className="min-w-0">
        <p className="font-semibold text-ink">{i.nama}</p>
        <p className="text-sm text-muted">
          {i.tab_chat ? (until ? <>Diimpor sampai <span className="tabular">{until}</span></> : "Chat diimpor") : "Belum ada chat yang diimpor"}
          {live ? <> · {live}</> : null}
          {i.ringkasan ? <> · {i.ringkasan}</> : null}
        </p>
      </div>
      {groups.length ? (
        <ActionForm action={linkInfoAction} submitLabel="Sambungkan" pendingLabel="Menyambungkan…" variant="secondary" layout="row" className="shrink-0 lg:w-[26rem]">
          <input type="hidden" name="info" value={i.nama} />
          <label className="min-w-0 flex-1">
            <span className="sr-only">Sambungkan {i.nama} dengan grup</span>
            <select name="id" required defaultValue="" className={selectCls}>
              <option value="" disabled>
                Pilih grup…
              </option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.nama || "Grup tanpa nama"}
                  {g.aktif ? "" : " (belum aktif)"}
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
function AddGroup() {
  return (
    <details className="group mt-3">
      <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-[0.92rem] font-medium text-muted hover:text-ink [&::-webkit-details-marker]:hidden">
        <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" className="size-4 transition-transform group-open:rotate-90 motion-reduce:transition-none">
          <path fillRule="evenodd" d="M6.22 4.22a.75.75 0 0 1 1.06 0l3.25 3.25a.75.75 0 0 1 0 1.06l-3.25 3.25a.75.75 0 0 1-1.06-1.06L8.94 8 6.22 5.28a.75.75 0 0 1 0-1.06Z" clipRule="evenodd" />
        </svg>
        Grup tidak muncul? Tambah dengan id grup
      </summary>
      <Panel className="mt-2 max-w-2xl p-4 sm:p-5">
        <p className="mb-4 text-[0.92rem] text-muted">Id grup ada di dasbor Kirimi (tab Grup) dan berakhiran &ldquo;@g.us&rdquo;. Grupnya ditambahkan belum aktif.</p>
        <ActionForm action={addGroupAction} submitLabel="Tambah grup" pendingLabel="Menambah…" resetOnSuccess>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Id grup">
              <input name="id" required className={inputCls} placeholder="120363012345678901@g.us" />
            </Field>
            <Field label="Nama" optional>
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
