import { connection } from "next/server";
import { Suspense } from "react";
import { ActionForm, Field } from "@/components/ActionForm";
import { T } from "@/components/Lang";
import { inputCls } from "@/components/styles";
import { FormCard, PageTitle, Panel, Skeleton } from "@/components/ui";
import { formatInTimeZone } from "@/lib/asisten/time";
import { type AsistenUser, findUser, idDigits, isHiddenId, privateChatId } from "@/lib/asisten/schema";
import { readAsisten } from "@/lib/asisten/store";
import { requireAdmin } from "@/lib/auth";
import { env } from "@/lib/env";
import { getLang, getT, pageTitle } from "@/lib/i18n/server";
import { addUserAction, deleteUserAction, editUserAction, recordMembersAction, setUserPermitAction } from "../actions";
import { BlockTitle, groupHref, State, TextLink } from "../_parts/ui";

export const generateMetadata = () => pageTitle("Chat pribadi", "Private chats");

export default function PrivateChatPage() {
  return (
    <>
      <PageTitle
        sub={
          <T
            id="Siapa yang boleh bertanya ke asisten lewat chat pribadi dengan nomor asisten, supaya grup tidak ramai. Pesan ke grup atau orang lain baru dikirim setelah pengurus membalas “ya”."
            en="Who can ask the assistant in a private chat with its number, so groups stay quiet. Messages to groups or other people are sent only after the committee member replies “ya” (yes)."
          />
        }
      >
        <T id="Chat pribadi" en="Private chats" />
      </PageTitle>
      <Suspense fallback={<Skeleton rows={5} />}>
        <PrivateChat />
      </Suspense>
    </>
  );
}

async function PrivateChat() {
  await requireAdmin();
  await connection();
  const t = await getT();
  const data = await readAsisten();
  const groupName = (id: string) => data.groups.find((g) => g.id === id)?.nama || t("grup tanpa nama", "unnamed group");
  const sources = data.groups.filter((g) => g.pribadi);
  const users = [...data.users].sort((a, b) => Number(b.izin) - Number(a.izin) || (a.nama || a.id).localeCompare(b.nama || b.id));
  const extra = data.settings.pengirimTambahan.map((id) => findUser(data.users, id)?.nama || env.contactNames.get(id) || `ID ${id}`);
  const pengurus = [...env.adminContacts.map((c) => c.name || `+${c.phone}`), ...extra];
  const lastUsed = (u: AsistenUser) => {
    const ids = [u.id, u.id_wa].filter(Boolean).map(privateChatId);
    return data.logs.find((l) => ids.includes(l.grup_id))?.dibuat_pada ?? "";
  };
  const allowed = users.filter((u) => u.izin).length;
  // Also listed as pengurus (by their hidden id, under Pengaturan): marked so the two entries read as one person.
  const isPengurus = (u: AsistenUser) => [u.id, u.id_wa].some((x) => x && data.settings.pengirimTambahan.includes(idDigits(x)));
  const missing = users.filter((u) => u.izin && isHiddenId(u.id)).length;

  return (
    <div className="space-y-10">
      <section aria-labelledby="pengurus">
        <BlockTitle
          id="pengurus"
          sub={t(
            "Selalu boleh, membaca semua grup, dan bisa mengirim pesan ke grup atau orang lewat asisten. Pengurus tambahan diatur di Pengaturan.",
            "Always allowed, can read all groups, and can send messages to groups or people through the assistant. Extra committee members are set in Settings.",
          )}
        >
          {t("Pengurus", "Committee")}
        </BlockTitle>
        <Panel className="px-4 py-3.5 sm:px-6">
          {pengurus.length ? <p className="text-ink">{pengurus.join(", ")}</p> : <p className="text-muted">{t("Belum ada. Isi ADMIN_PHONES di Vercel.", "None yet. Set ADMIN_PHONES in Vercel.")}</p>}
        </Panel>
      </section>

      <section aria-labelledby="orang">
        <BlockTitle
          id="orang"
          sub={t(
            "Boleh bertanya dan membaca grup tempat mereka tercatat, tetapi tidak bisa mengirim pesan lewat asisten. Ketuk nama untuk mengisi nomor, mengubah, atau mencabut izin.",
            "Can ask questions and read the groups they are listed in, but can't send messages through the assistant. Tap a name to add a number, make changes or remove access.",
          )}
        >
          {t("Anggota", "Members")} <span className="tabular font-normal text-muted">{t(`(${users.length} orang, ${allowed} boleh)`, `(${users.length} ${users.length === 1 ? "person" : "people"}, ${allowed} allowed)`)}</span>
        </BlockTitle>
        <div className="space-y-3">
          <Panel className="overflow-hidden">
            <div className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <p className="text-[0.95rem] text-muted">
                {sources.length ? (
                  <>
                    {t("Yang menulis di", "People who write in")}{" "}
                    {sources.map((g, i) => (
                      <span key={g.id}>
                        {i ? (i === sources.length - 1 ? t(" dan ", " and ") : ", ") : ""}
                        <TextLink href={groupHref(g.id)}>{g.nama || t("grup tanpa nama", "unnamed group")}</TextLink>
                      </span>
                    ))}{" "}
                    {t("masuk daftar ini sendiri saat menulis lagi. Untuk menambahkan yang sudah pernah menulis sekarang juga:", "join this list by themselves when they next write. To add those who have already written now:")}
                  </>
                ) : (
                  t(
                    "Belum ada grup sumber. Centang “Anggota boleh memakai asisten di chat pribadi” di halaman grupnya.",
                    "No source groups yet. Tick “Members can use the assistant in a private chat” on the group's page.",
                  )
                )}
              </p>
              {sources.length ? (
                <div className="flex shrink-0 flex-wrap gap-2">
                  {sources.map((g) => (
                    <ActionForm
                      key={g.id}
                      action={recordMembersAction}
                      submitLabel={t(`Tambahkan dari ${g.nama || "grup"}`, `Add from ${g.nama || "group"}`)}
                      pendingLabel={t("Membaca riwayat…", "Reading history…")}
                      variant="secondary"
                      layout="button"
                    >
                      <input type="hidden" name="grup_id" value={g.id} />
                    </ActionForm>
                  ))}
                </div>
              ) : null}
            </div>
            {missing ? (
              <p className="border-t border-line bg-wait-soft/60 px-4 py-2.5 text-sm text-wait-ink sm:px-6">
                <span className="tabular">{missing}</span>{" "}
                {t(
                  "orang belum ada nomornya. Di grup, WhatsApp sering menyembunyikan nomor; isi nomornya supaya asisten mengenali mereka di chat pribadi.",
                  `${missing === 1 ? "person has" : "people have"} no number yet. WhatsApp often hides numbers in groups; add the number so the assistant recognises them in a private chat.`,
                )}
              </p>
            ) : null}
          </Panel>

          {users.length ? (
            <Panel className="overflow-hidden">
              <ul className="divide-y divide-line">
                {users.map((u) => (
                  <UserRow key={u.id_wa || u.id} user={u} groupName={groupName} lastUsed={lastUsed(u)} pengurus={isPengurus(u)} />
                ))}
              </ul>
            </Panel>
          ) : (
            <Panel className="px-4 py-4 text-[0.95rem] text-muted sm:px-6">{t("Belum ada. Tambahkan di bawah, atau jadikan grup sebagai grup sumber.", "None yet. Add people below, or make a group a source group.")}</Panel>
          )}
        </div>
      </section>

      <FormCard title={t("Tambah orang", "Add a person")} description={t("Untuk yang belum pernah menulis di grup sumber, atau orang di luar grup.", "For people who haven't written in a source group, or who aren't in the groups.")}>
        <ActionForm action={addUserAction} submitLabel={t("Tambah", "Add")} layout="footer" resetOnSuccess>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("Nama", "Name")}>
              <input name="nama" required className={inputCls} />
            </Field>
            <Field label={t("Nomor WhatsApp", "WhatsApp number")} hint={t("Dengan kode negara, mis. 61412345678.", "With the country code, e.g. 61412345678.")}>
              <input name="nomor" required inputMode="tel" className={`${inputCls} tabular`} />
            </Field>
          </div>
        </ActionForm>
      </FormCard>
    </div>
  );
}

/** One person: the row opens to change name and number, and to take away or give back the permit. */
async function UserRow({ user: u, groupName, lastUsed, pengurus }: { user: AsistenUser; groupName: (id: string) => string; lastUsed: string; pengurus: boolean }) {
  const lang = await getLang();
  const t = await getT();
  const hidden = isHiddenId(u.id);
  return (
    <li>
      <details className="group">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-4 py-3.5 hover:bg-well/70 focus-visible:outline-offset-[-2px] sm:px-6 [&::-webkit-details-marker]:hidden">
          <span className="grid min-w-0 flex-1 gap-x-6 gap-y-1 md:grid-cols-[minmax(0,1fr)_11rem]">
            <span className="min-w-0">
              <span className={`block font-semibold ${u.izin ? "text-ink" : "text-muted"}`}>{u.nama || t("Tanpa nama", "No name")}</span>
              <span className="block text-sm text-muted">
                {hidden ? t("Tanpa nomor", "No number") : <span className="tabular">+{idDigits(u.id)}</span>}
                {" · "}
                {pengurus ? t("pengurus · ", "committee · ") : ""}
                {u.grup.length ? u.grup.map(groupName).join(", ") : t("ditambahkan manual", "added by hand")}
                {lastUsed ? <> · {t("terakhir bertanya", "last asked")} <span className="tabular">{formatInTimeZone(lastUsed, lang)}</span></> : null}
              </span>
            </span>
            <span className="md:text-right">
              {!u.izin ? <State tone="off">{t("Izin dicabut", "Access removed")}</State> : hidden ? <State tone="wait">{t("Nomor belum diisi", "Number missing")}</State> : <State tone="ok">{pengurus ? t("Pengurus", "Committee") : t("Boleh", "Allowed")}</State>}
            </span>
          </span>
          <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" className="size-4 shrink-0 text-muted transition-transform group-open:rotate-180 motion-reduce:transition-none">
            <path fillRule="evenodd" d="M4.22 6.22a.75.75 0 0 1 1.06 0L8 8.94l2.72-2.72a.75.75 0 1 1 1.06 1.06l-3.25 3.25a.75.75 0 0 1-1.06 0L4.22 7.28a.75.75 0 0 1 0-1.06Z" clipRule="evenodd" />
          </svg>
        </summary>
        <div className="border-t border-line bg-well/40 px-4 py-4 sm:px-6">
          <ActionForm action={editUserAction} submitLabel={t("Simpan", "Save")}>
            <input type="hidden" name="id" value={u.id} />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t("Nama", "Name")}>
                <input name="nama" required defaultValue={u.nama} className={inputCls} />
              </Field>
              <Field label={t("Nomor WhatsApp", "WhatsApp number")} hint={t("Dengan kode negara. Periksa lagi: pemilik nomor ini bisa membaca grupnya lewat asisten.", "With the country code. Double-check it: whoever has this number can read the group through the assistant.")}>
                <input name="nomor" inputMode="tel" required={!hidden} defaultValue={hidden ? "" : idDigits(u.id)} className={`${inputCls} tabular`} />
              </Field>
            </div>
            {hidden || u.id_wa ? (
              <p className="mt-3 text-sm break-words text-muted">
                {hidden
                  ? t("WhatsApp menyembunyikan nomornya di grup. Setelah nomornya diisi, asisten mengenalinya di chat pribadi.", "WhatsApp hides this number in the group. Once you add it, the assistant recognises them in a private chat.")
                  : t("Terhubung dengan akunnya di grup.", "Linked to their account in the group.")}
              </p>
            ) : null}
          </ActionForm>
          <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4">
            <ActionForm action={setUserPermitAction} submitLabel={u.izin ? t("Cabut izin", "Remove access") : t("Beri izin lagi", "Allow again")} pendingLabel={t("Menyimpan…", "Saving…")} variant="secondary" layout="button">
              <input type="hidden" name="id" value={u.id} />
              <input type="hidden" name="izin" value={u.izin ? "tidak" : "ya"} />
            </ActionForm>
            {!u.izin || !u.grup.length ? (
              <ActionForm
                action={deleteUserAction}
                submitLabel={t("Hapus dari daftar", "Remove from the list")}
                pendingLabel={t("Menghapus…", "Removing…")}
                variant="danger"
                layout="button"
                confirmText={t(
                  "Hapus dari daftar? Bila ia masih di grup sumber, ia ditambahkan lagi saat menulis di sana (gunakan Cabut izin untuk mencegahnya).",
                  "Remove from the list? If they are still in a source group, they are added again when they write there (use Remove access to prevent that).",
                )}
              >
                <input type="hidden" name="id" value={u.id} />
              </ActionForm>
            ) : (
              <p className="self-center text-sm text-muted">{t("Tidak bisa dihapus selama izinnya ada: ia akan masuk lagi saat menulis di grup. Cabut izinnya dulu.", "Can't be removed while they have access: they would be added again when they write in the group. Remove access first.")}</p>
            )}
          </div>
        </div>
      </details>
    </li>
  );
}
