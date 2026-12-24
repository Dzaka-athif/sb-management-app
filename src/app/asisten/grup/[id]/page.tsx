import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { ActionForm, Field, FieldGroup } from "@/components/ActionForm";
import { inputCls, selectCls } from "@/components/styles";
import { BackLink, buttonCls, FormCard, Notice, PageTitle, Panel, Skeleton } from "@/components/ui";
import { formatInTimeZone } from "@/lib/asisten/time";
import { chatSpan, infoFor } from "@/lib/asisten/group-info";
import { MAX_RIWAYAT } from "@/lib/asisten/schema";
import { answersToday, readAsisten } from "@/lib/asisten/store";
import { requireAdmin } from "@/lib/auth";
import { env } from "@/lib/env";
import { liveGateway } from "@/lib/gateway";
import { ActivityList } from "../../aktivitas/ActivityList";
import { clearHistoryAction, forgetGroupAction, linkInfoAction, saveGroupAction } from "../../actions";
import { BlockTitle, CheckRow, State, TextLink } from "../../_parts/ui";

export const metadata = { title: "Grup" };

export default function GroupPage({ params }: PageProps<"/asisten/grup/[id]">) {
  return (
    <>
      <BackLink href="/asisten">Semua grup</BackLink>
      <Suspense fallback={<Skeleton rows={6} />}>
        <Group params={params} />
      </Suspense>
    </>
  );
}

async function Group({ params }: { params: PageProps<"/asisten/grup/[id]">["params"] }) {
  await requireAdmin();
  await connection();
  const id = decodeURIComponent((await params).id);
  const [data, gateway] = await Promise.all([readAsisten(), liveGateway()]);
  const g = data.groups.find((x) => x.id === id);
  if (!g)
    return (
      <>
        <PageTitle>Grup tidak ditemukan</PageTitle>
        <Notice>
          Grup ini tidak ada (lagi) di daftar. Kembali ke <TextLink href="/asisten">Semua grup</TextLink>.
        </Notice>
      </>
    );

  const history = data.history.get(g.id);
  const remembered = history?.messages.length ?? 0;
  const today = answersToday(data.logs, g.id);
  // Requests from the group itself: tries from Coba asisten ("… (simulasi)") stay in Aktivitas.
  const logs = data.logs.filter((l) => l.grup_id === g.id && !l.dari.endsWith("(simulasi)"));
  // A chat imported before the assistant joined (by id, or by the same name), or the ones it could take.
  const info = infoFor(g, data.infos);
  const takenInfos = new Set(data.groups.map((x) => infoFor(x, data.infos)).filter(Boolean));
  const freeInfos = data.infos.filter((i) => !takenInfos.has(i));
  const sheet = env.asistenSheetId ? `https://docs.google.com/spreadsheets/d/${env.asistenSheetId}` : null;

  return (
    <div className="space-y-10">
      <PageTitle
        sub={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {g.aktif ? <State tone="ok">Aktif</State> : <State tone="off">Belum aktif</State>}
            <span>
              {g.aktif ? (
                <>
                  <span className="tabular">{remembered}</span> pesan diingat · <span className="tabular">{today}/{data.settings.batasHarian}</span> jawaban hari ini
                </>
              ) : (
                "Asisten diam di grup ini dan tidak menyimpan pesannya. Atur di bawah, lalu nyalakan."
              )}
            </span>
          </span>
        }
        action={
          g.aktif ? null : (
            // Sends the form below with "aktif" on, so anything already changed there is saved with it.
            <button type="submit" form="pengaturan-grup" name="aktif" value="on" className={buttonCls("primary")}>
              Nyalakan
            </button>
          )
        }
      >
        {g.nama || "Grup tanpa nama"}
      </PageTitle>

      <FormCard>
        <ActionForm id="pengaturan-grup" action={saveGroupAction} submitLabel="Simpan perubahan" layout="footer">
          <FieldGroup title="Status" description="Grup yang aktif diingat pesannya, dan asisten menjawab bila dipanggil.">
            <input type="hidden" name="id" value={g.id} />
            <CheckRow
              name="aktif"
              defaultChecked={g.aktif}
              title="Aktif di grup ini"
              hint={gateway && gateway.name !== "kirimi" ? "Di Fonnte, grup baru didaftarkan sendiri saat disimpan." : undefined}
              className="sm:col-span-2"
            />
            <Field label="Nama grup" optional className="sm:col-span-2" hint="Kosongkan untuk memakai nama grup di WhatsApp. Nama yang sama dengan daftar info grup di Google Sheet menghubungkan keterangan grup dan chat yang diimpor.">
              <input name="nama" defaultValue={g.nama} className={inputCls} />
            </Field>
          </FieldGroup>

          <FieldGroup title="Siapa yang boleh" description="Pengurus selalu boleh. Semua anggota grup melihat jawaban asisten di grup.">
            <Field label="Meminta di grup ini" className="sm:col-span-2">
              {/* Keyed by the saved value: after a save React resets the form, and a select would go back to the value it first rendered with. */}
              <select key={g.siapa} name="siapa" defaultValue={g.siapa} className={`${selectCls} sm:max-w-sm`}>
                <option value="admin">Hanya pengurus</option>
                <option value="semua">Semua anggota grup</option>
              </select>
            </Field>
            <CheckRow
              name="pribadi"
              defaultChecked={g.pribadi}
              title="Anggota boleh memakai asisten di chat pribadi"
              hint="Yang pernah menulis di grup ini masuk daftar Chat pribadi dan bisa membaca grup ini lewat asisten. Mengirim pesan ke grup tetap hanya untuk pengurus."
              className="sm:col-span-2"
            />
            <CheckRow
              name="baca_semua"
              defaultChecked={g.baca_semua}
              title="Boleh membaca semua grup"
              hint="Bila pengurus bertanya di sini, asisten juga membaca grup lain dan chat yang diimpor. Semua anggota grup ini melihat jawabannya: nyalakan hanya di grup yang boleh tahu isi semua grup."
              className="sm:col-span-2"
            />
          </FieldGroup>

          <FieldGroup title="Ingatan" description="Pesan terbaru diingat dan dibaca bersama setiap permintaan. Semua pesan tetap tersimpan di Google Sheet.">
            <Field label="Pesan terbaru yang diingat" className="sm:col-span-2" hint={`0 sampai ${MAX_RIWAYAT}. Pesan lama hanya dicari bila diminta ("asisten, cek chat lama …"). 0: pesan grup ini tidak disimpan sama sekali.`}>
              <input type="number" name="riwayat" min={0} max={MAX_RIWAYAT} defaultValue={g.riwayat} className={`${inputCls} tabular max-w-32`} />
            </Field>
          </FieldGroup>

          <FieldGroup title="Petunjuk" description="Dibaca asisten setiap kali menjawab di grup ini.">
            <Field label="Petunjuk untuk grup ini" optional className="sm:col-span-2" hint="Mis. untuk apa grup ini, gaya bahasa, format pengumuman yang biasa dipakai.">
              <textarea name="instruksi" rows={4} defaultValue={g.instruksi} className={`${inputCls} h-auto py-2.5`} />
            </Field>
          </FieldGroup>
        </ActionForm>
      </FormCard>

      <section aria-labelledby="permintaan">
        <BlockTitle id="permintaan" aside={<TextLink href="/asisten/aktivitas">Semua aktivitas</TextLink>}>
          Permintaan terakhir
        </BlockTitle>
        <ActivityList all={logs.slice(0, 5)} name={() => ""} totals={false} empty="Belum ada permintaan di grup ini." />
      </section>

      <section aria-labelledby="detail">
        <BlockTitle id="detail">Detail</BlockTitle>
        <Panel className="overflow-hidden">
          <dl className="divide-y divide-line">
            <Row label="Id grup">
              <span className="tabular break-all">{g.id}</span>
            </Row>
            <Row label="Riwayat lengkap">
              {g.tab_chat ? (
                <>
                  Tab {sheet ? <TextLink href={sheet} external>{g.tab_chat}</TextLink> : <span className="font-medium">{g.tab_chat}</span>} di Google Sheet
                </>
              ) : (
                <span className="text-muted">Belum ada: dibuat saat grup aktif dan ada pesan.</span>
              )}
            </Row>
            <Row label="Chat yang diimpor">
              {info ? (
                <>
                  <span className="font-medium">{info.nama}</span>
                  {chatSpan(info.chat_sampai).until ? (
                    <span className="text-muted">
                      {" "}
                      · sampai <span className="tabular">{chatSpan(info.chat_sampai).until}</span>
                    </span>
                  ) : null}
                  <span className="mt-0.5 block text-sm text-muted">Riwayatnya menyatu dengan grup ini dan dibaca asisten bila diminta.</span>
                </>
              ) : freeInfos.length ? (
                <div className="max-w-md">
                  <p className="mb-2 text-sm text-muted">Bila chat grup ini pernah diimpor sebelum asisten masuk, sambungkan supaya riwayatnya menyatu.</p>
                  <ActionForm action={linkInfoAction} submitLabel="Sambungkan" pendingLabel="Menyambungkan…" variant="secondary" layout="row">
                    <input type="hidden" name="id" value={g.id} />
                    <label className="min-w-0 flex-1">
                      <span className="sr-only">Chat yang diimpor</span>
                      <select name="info" required defaultValue="" className={selectCls}>
                        <option value="" disabled>
                          Pilih chat…
                        </option>
                        {freeInfos.map((i) => (
                          <option key={i.nama} value={i.nama}>
                            {i.nama}
                          </option>
                        ))}
                      </select>
                    </label>
                  </ActionForm>
                </div>
              ) : (
                <span className="text-muted">Tidak ada.</span>
              )}
            </Row>
            <Row label="Ditemukan">{g.ditemukan_pada ? <span className="tabular">{formatInTimeZone(g.ditemukan_pada)}</span> : <span className="text-muted">Ditambahkan manual</span>}</Row>
          </dl>
        </Panel>
      </section>

      <section aria-labelledby="hapus">
        <BlockTitle id="hapus">Kosongkan dan hapus</BlockTitle>
        <Panel className="overflow-hidden">
          <ul className="divide-y divide-line">
            {remembered ? (
              <DangerRow title="Kosongkan pesan terbaru" text="Asisten tidak lagi membaca pesan-pesan ini. Riwayat lengkap di tab Chat tetap ada.">
                <ActionForm
                  action={clearHistoryAction}
                  submitLabel="Kosongkan"
                  pendingLabel="Mengosongkan…"
                  variant="secondary"
                  layout="button"
                  confirmText="Asisten tidak lagi membaca pesan-pesan terbaru ini. Riwayat lengkap di tab Chat tetap ada (hapus di Google Sheet bila perlu). Lanjutkan?"
                >
                  <input type="hidden" name="id" value={g.id} />
                </ActionForm>
              </DangerRow>
            ) : null}
            <DangerRow title="Hapus dari daftar" text="Bila asisten masih di grup itu, grupnya muncul lagi (belum aktif) saat ada pesan baru.">
              <ActionForm action={forgetGroupAction} submitLabel="Hapus grup" pendingLabel="Menghapus…" variant="danger" layout="button" confirmText={`Hapus "${g.nama || g.id}" dari daftar?`}>
                <input type="hidden" name="id" value={g.id} />
              </ActionForm>
            </DangerRow>
          </ul>
        </Panel>
      </section>
    </div>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 px-4 py-3.5 sm:grid-cols-[12rem_minmax(0,1fr)] sm:gap-6 sm:px-6">
      <dt className="text-muted">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  );
}

function DangerRow({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  return (
    <li className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
      <div className="min-w-0">
        <p className="font-semibold text-ink">{title}</p>
        <p className="text-sm text-muted">{text}</p>
      </div>
      <div className="shrink-0">{children}</div>
    </li>
  );
}
