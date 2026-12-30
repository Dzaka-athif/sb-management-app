import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { ActionForm, Field, FieldGroup } from "@/components/ActionForm";
import { T } from "@/components/Lang";
import { inputCls, selectCls } from "@/components/styles";
import { BackLink, buttonCls, FormCard, Notice, PageTitle, Panel, Skeleton } from "@/components/ui";
import { formatInTimeZone } from "@/lib/asisten/time";
import { chatSpan, infoFor } from "@/lib/asisten/group-info";
import { MAX_RIWAYAT } from "@/lib/asisten/schema";
import { answersToday, readAsisten } from "@/lib/asisten/store";
import { requireAdmin } from "@/lib/auth";
import { env } from "@/lib/env";
import { liveGateway } from "@/lib/gateway";
import { getLang, getT, pageTitle } from "@/lib/i18n/server";
import { ActivityList } from "../../aktivitas/ActivityList";
import { clearHistoryAction, forgetGroupAction, linkInfoAction, saveGroupAction } from "../../actions";
import { BlockTitle, CheckRow, State, TextLink } from "../../_parts/ui";

export const generateMetadata = () => pageTitle("Grup", "Group");

export default function GroupPage({ params }: PageProps<"/asisten/grup/[id]">) {
  return (
    <>
      <BackLink href="/asisten">
        <T id="Semua grup" en="All groups" />
      </BackLink>
      <Suspense fallback={<Skeleton rows={6} />}>
        <Group params={params} />
      </Suspense>
    </>
  );
}

async function Group({ params }: { params: PageProps<"/asisten/grup/[id]">["params"] }) {
  await requireAdmin();
  await connection();
  const lang = await getLang();
  const t = await getT();
  const id = decodeURIComponent((await params).id);
  const [data, gateway] = await Promise.all([readAsisten(), liveGateway()]);
  const g = data.groups.find((x) => x.id === id);
  if (!g)
    return (
      <>
        <PageTitle>{t("Grup tidak ditemukan", "Group not found")}</PageTitle>
        <Notice>
          <T
            id={
              <>
                Grup ini tidak ada (lagi) di daftar. Kembali ke <TextLink href="/asisten">Semua grup</TextLink>.
              </>
            }
            en={
              <>
                This group isn&apos;t in the list (any more). Back to <TextLink href="/asisten">All groups</TextLink>.
              </>
            }
          />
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
            {g.aktif ? <State tone="ok">{t("Aktif", "Active")}</State> : <State tone="off">{t("Belum aktif", "Not active")}</State>}
            <span>
              {g.aktif ? (
                <>
                  <span className="tabular">{remembered}</span> {t("pesan diingat", remembered === 1 ? "message remembered" : "messages remembered")} · <span className="tabular">{today}/{data.settings.batasHarian}</span> {t("jawaban hari ini", "answers today")}
                </>
              ) : (
                t("Asisten diam di grup ini dan tidak menyimpan pesannya. Atur di bawah, lalu nyalakan.", "The assistant is quiet in this group and doesn't save its messages. Set it up below, then turn it on.")
              )}
            </span>
          </span>
        }
        action={
          g.aktif ? null : (
            // Sends the form below with "aktif" on, so anything already changed there is saved with it.
            <button type="submit" form="pengaturan-grup" name="aktif" value="on" className={buttonCls("primary")}>
              {t("Nyalakan", "Turn on")}
            </button>
          )
        }
      >
        {g.nama || t("Grup tanpa nama", "Unnamed group")}
      </PageTitle>

      <FormCard>
        <ActionForm id="pengaturan-grup" action={saveGroupAction} submitLabel={t("Simpan perubahan", "Save changes")} layout="footer">
          <FieldGroup title="Status" description={t("Grup yang aktif diingat pesannya, dan asisten menjawab bila dipanggil.", "In an active group, messages are remembered and the assistant answers when called.")}>
            <input type="hidden" name="id" value={g.id} />
            <CheckRow
              name="aktif"
              defaultChecked={g.aktif}
              title={t("Aktif di grup ini", "Active in this group")}
              hint={gateway && gateway.name !== "kirimi" ? t("Di Fonnte, grup baru didaftarkan sendiri saat disimpan.", "With Fonnte, a new group is registered automatically when you save.") : undefined}
              className="sm:col-span-2"
            />
            <Field
              label={t("Nama grup", "Group name")}
              optional
              className="sm:col-span-2"
              hint={t(
                "Kosongkan untuk memakai nama grup di WhatsApp. Nama yang sama dengan daftar info grup di Google Sheet menghubungkan keterangan grup dan chat yang diimpor.",
                "Leave empty to use the group's WhatsApp name. A name that matches the group info list in the Google Sheet links the group's details and imported chat.",
              )}
            >
              <input name="nama" defaultValue={g.nama} className={inputCls} />
            </Field>
          </FieldGroup>

          <FieldGroup title={t("Siapa yang boleh", "Who can ask")} description={t("Pengurus selalu boleh. Semua anggota grup melihat jawaban asisten di grup.", "The committee always can. Everyone in the group sees the assistant's answers there.")}>
            <Field label={t("Meminta di grup ini", "Asking in this group")} className="sm:col-span-2">
              {/* Keyed by the saved value: after a save React resets the form, and a select would go back to the value it first rendered with. */}
              <select key={g.siapa} name="siapa" defaultValue={g.siapa} className={`${selectCls} sm:max-w-sm`}>
                <option value="admin">{t("Hanya pengurus", "Committee only")}</option>
                <option value="semua">{t("Semua anggota grup", "All group members")}</option>
              </select>
            </Field>
            <CheckRow
              name="pribadi"
              defaultChecked={g.pribadi}
              title={t("Anggota boleh memakai asisten di chat pribadi", "Members can use the assistant in a private chat")}
              hint={t(
                "Yang pernah menulis di grup ini masuk daftar Chat pribadi dan bisa membaca grup ini lewat asisten. Mengirim pesan ke grup tetap hanya untuk pengurus.",
                "Anyone who has written in this group is added to the Private chats list and can read this group through the assistant. Only the committee can send messages to groups.",
              )}
              className="sm:col-span-2"
            />
            <CheckRow
              name="baca_semua"
              defaultChecked={g.baca_semua}
              title={t("Boleh membaca semua grup", "Can read all groups")}
              hint={t(
                "Bila pengurus bertanya di sini, asisten juga membaca grup lain dan chat yang diimpor. Semua anggota grup ini melihat jawabannya: nyalakan hanya di grup yang boleh tahu isi semua grup.",
                "When the committee asks here, the assistant also reads other groups and imported chats. Everyone in this group sees the answer: turn this on only in a group that may know what is in every group.",
              )}
              className="sm:col-span-2"
            />
          </FieldGroup>

          <FieldGroup title={t("Ingatan", "Memory")} description={t("Pesan terbaru diingat dan dibaca bersama setiap permintaan. Semua pesan tetap tersimpan di Google Sheet.", "Recent messages are remembered and read with every request. All messages stay saved in the Google Sheet.")}>
            <Field
              label={t("Pesan terbaru yang diingat", "Recent messages remembered")}
              className="sm:col-span-2"
              hint={t(
                `0 sampai ${MAX_RIWAYAT}. Pesan lama hanya dicari bila diminta ("asisten, cek chat lama …"). 0: pesan grup ini tidak disimpan sama sekali.`,
                `0 to ${MAX_RIWAYAT}. Older messages are only searched when asked ("asisten, check the old chat …"). 0: this group's messages aren't saved at all.`,
              )}
            >
              <input type="number" name="riwayat" min={0} max={MAX_RIWAYAT} defaultValue={g.riwayat} className={`${inputCls} tabular max-w-32`} />
            </Field>
          </FieldGroup>

          <FieldGroup title={t("Petunjuk", "Instructions")} description={t("Dibaca asisten setiap kali menjawab di grup ini.", "Read by the assistant every time it answers in this group.")}>
            <Field label={t("Petunjuk untuk grup ini", "Instructions for this group")} optional className="sm:col-span-2" hint={t("Mis. untuk apa grup ini, gaya bahasa, format pengumuman yang biasa dipakai.", "E.g. what this group is for, the tone to use, the usual announcement format.")}>
              <textarea name="instruksi" rows={4} defaultValue={g.instruksi} className={`${inputCls} h-auto py-2.5`} />
            </Field>
          </FieldGroup>
        </ActionForm>
      </FormCard>

      <section aria-labelledby="permintaan">
        <BlockTitle id="permintaan" aside={<TextLink href="/asisten/aktivitas">{t("Semua aktivitas", "All activity")}</TextLink>}>
          {t("Permintaan terakhir", "Latest requests")}
        </BlockTitle>
        <ActivityList all={logs.slice(0, 5)} name={() => ""} totals={false} empty={t("Belum ada permintaan di grup ini.", "No requests in this group yet.")} />
      </section>

      <section aria-labelledby="detail">
        <BlockTitle id="detail">{t("Detail", "Details")}</BlockTitle>
        <Panel className="overflow-hidden">
          <dl className="divide-y divide-line">
            <Row label={t("Id grup", "Group id")}>
              <span className="tabular break-all">{g.id}</span>
            </Row>
            <Row label={t("Riwayat lengkap", "Full history")}>
              {g.tab_chat ? (
                <>
                  Tab {sheet ? <TextLink href={sheet} external>{g.tab_chat}</TextLink> : <span className="font-medium">{g.tab_chat}</span>} {t("di Google Sheet", "in the Google Sheet")}
                </>
              ) : (
                <span className="text-muted">{t("Belum ada: dibuat saat grup aktif dan ada pesan.", "None yet: created once the group is active and has a message.")}</span>
              )}
            </Row>
            <Row label={t("Chat yang diimpor", "Imported chat")}>
              {info ? (
                <>
                  <span className="font-medium">{info.nama}</span>
                  {chatSpan(info.chat_sampai, lang).until ? (
                    <span className="text-muted">
                      {" "}
                      · {t("sampai", "up to")} <span className="tabular">{chatSpan(info.chat_sampai, lang).until}</span>
                    </span>
                  ) : null}
                  <span className="mt-0.5 block text-sm text-muted">{t("Riwayatnya menyatu dengan grup ini dan dibaca asisten bila diminta.", "Its history is part of this group and the assistant reads it when asked.")}</span>
                </>
              ) : freeInfos.length ? (
                <div className="max-w-md">
                  <p className="mb-2 text-sm text-muted">{t("Bila chat grup ini pernah diimpor sebelum asisten masuk, sambungkan supaya riwayatnya menyatu.", "If this group's chat was imported before the assistant joined, link it so the history is joined up.")}</p>
                  <ActionForm action={linkInfoAction} submitLabel={t("Sambungkan", "Link")} pendingLabel={t("Menyambungkan…", "Linking…")} variant="secondary" layout="row">
                    <input type="hidden" name="id" value={g.id} />
                    <label className="min-w-0 flex-1">
                      <span className="sr-only">{t("Chat yang diimpor", "Imported chat")}</span>
                      <select name="info" required defaultValue="" className={selectCls}>
                        <option value="" disabled>
                          {t("Pilih chat…", "Choose a chat…")}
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
                <span className="text-muted">{t("Tidak ada.", "None.")}</span>
              )}
            </Row>
            <Row label={t("Ditemukan", "Found")}>{g.ditemukan_pada ? <span className="tabular">{formatInTimeZone(g.ditemukan_pada, lang)}</span> : <span className="text-muted">{t("Ditambahkan manual", "Added by hand")}</span>}</Row>
          </dl>
        </Panel>
      </section>

      <section aria-labelledby="hapus">
        <BlockTitle id="hapus">{t("Kosongkan dan hapus", "Clear and delete")}</BlockTitle>
        <Panel className="overflow-hidden">
          <ul className="divide-y divide-line">
            {remembered ? (
              <DangerRow title={t("Kosongkan pesan terbaru", "Clear recent messages")} text={t("Asisten tidak lagi membaca pesan-pesan ini. Riwayat lengkap di tab Chat tetap ada.", "The assistant no longer reads these messages. The full history in the Chat tab stays.")}>
                <ActionForm
                  action={clearHistoryAction}
                  submitLabel={t("Kosongkan", "Clear")}
                  pendingLabel={t("Mengosongkan…", "Clearing…")}
                  variant="secondary"
                  layout="button"
                  confirmText={t(
                    "Asisten tidak lagi membaca pesan-pesan terbaru ini. Riwayat lengkap di tab Chat tetap ada (hapus di Google Sheet bila perlu). Lanjutkan?",
                    "The assistant will no longer read these recent messages. The full history in the Chat tab stays (delete it in the Google Sheet if needed). Continue?",
                  )}
                >
                  <input type="hidden" name="id" value={g.id} />
                </ActionForm>
              </DangerRow>
            ) : null}
            <DangerRow title={t("Hapus dari daftar", "Remove from the list")} text={t("Bila asisten masih di grup itu, grupnya muncul lagi (belum aktif) saat ada pesan baru.", "If the assistant is still in the group, it appears again (not active) when a new message comes in.")}>
              <ActionForm action={forgetGroupAction} submitLabel={t("Hapus grup", "Remove group")} pendingLabel={t("Menghapus…", "Removing…")} variant="danger" layout="button" confirmText={t(`Hapus "${g.nama || g.id}" dari daftar?`, `Remove "${g.nama || g.id}" from the list?`)}>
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
