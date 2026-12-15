import { connection } from "next/server";
import { Suspense } from "react";
import { ActionForm, Field } from "@/components/ActionForm";
import { inputCls } from "@/components/styles";
import { FormCard, PageTitle, Panel, Skeleton } from "@/components/ui";
import { formatInTimeZone } from "@/lib/asisten/time";
import { type AsistenUser, findUser, idDigits, isHiddenId, privateChatId } from "@/lib/asisten/schema";
import { readAsisten } from "@/lib/asisten/store";
import { requireAdmin } from "@/lib/auth";
import { env } from "@/lib/env";
import { addUserAction, deleteUserAction, editUserAction, recordMembersAction, setUserPermitAction } from "../actions";
import { BlockTitle, groupHref, State, TextLink } from "../_parts/ui";

export const metadata = { title: "Chat pribadi" };

export default function PrivateChatPage() {
  return (
    <>
      <PageTitle sub="Siapa yang boleh bertanya ke asisten lewat chat pribadi dengan nomor asisten, supaya grup tidak ramai. Pesan ke grup atau orang lain baru dikirim setelah pengurus membalas “ya”.">
        Chat pribadi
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
  const data = await readAsisten();
  const groupName = (id: string) => data.groups.find((g) => g.id === id)?.nama || "grup tanpa nama";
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
        <BlockTitle id="pengurus" sub="Selalu boleh, membaca semua grup, dan bisa mengirim pesan ke grup atau orang lewat asisten. Pengurus tambahan diatur di Pengaturan.">
          Pengurus
        </BlockTitle>
        <Panel className="px-4 py-3.5 sm:px-6">
          {pengurus.length ? <p className="text-ink">{pengurus.join(", ")}</p> : <p className="text-muted">Belum ada. Isi ADMIN_PHONES di Vercel.</p>}
        </Panel>
      </section>

      <section aria-labelledby="orang">
        <BlockTitle
          id="orang"
          sub="Boleh bertanya dan membaca grup tempat mereka tercatat, tetapi tidak bisa mengirim pesan lewat asisten. Ketuk nama untuk mengisi nomor, mengubah, atau mencabut izin."
        >
          Anggota <span className="tabular font-normal text-muted">({users.length} orang, {allowed} boleh)</span>
        </BlockTitle>
        <div className="space-y-3">
          <Panel className="overflow-hidden">
            <div className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <p className="text-[0.95rem] text-muted">
                {sources.length ? (
                  <>
                    Yang menulis di{" "}
                    {sources.map((g, i) => (
                      <span key={g.id}>
                        {i ? (i === sources.length - 1 ? " dan " : ", ") : ""}
                        <TextLink href={groupHref(g.id)}>{g.nama || "grup tanpa nama"}</TextLink>
                      </span>
                    ))}{" "}
                    masuk daftar ini sendiri saat menulis lagi. Untuk menambahkan yang sudah pernah menulis sekarang juga:
                  </>
                ) : (
                  <>Belum ada grup sumber. Centang &ldquo;Anggota boleh memakai asisten di chat pribadi&rdquo; di halaman grupnya.</>
                )}
              </p>
              {sources.length ? (
                <div className="flex shrink-0 flex-wrap gap-2">
                  {sources.map((g) => (
                    <ActionForm
                      key={g.id}
                      action={recordMembersAction}
                      submitLabel={`Tambahkan dari ${g.nama || "grup"}`}
                      pendingLabel="Membaca riwayat…"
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
                <span className="tabular">{missing}</span> orang belum ada nomornya. Di grup, WhatsApp sering menyembunyikan nomor; isi nomornya supaya asisten mengenali mereka di chat pribadi.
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
            <Panel className="px-4 py-4 text-[0.95rem] text-muted sm:px-6">Belum ada. Tambahkan di bawah, atau jadikan grup sebagai grup sumber.</Panel>
          )}
        </div>
      </section>

      <FormCard title="Tambah orang" description="Untuk yang belum pernah menulis di grup sumber, atau orang di luar grup." className="max-w-3xl">
        <ActionForm action={addUserAction} submitLabel="Tambah" layout="footer" resetOnSuccess>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nama">
              <input name="nama" required className={inputCls} />
            </Field>
            <Field label="Nomor WhatsApp" hint="Dengan kode negara, mis. 61412345678.">
              <input name="nomor" required inputMode="tel" className={`${inputCls} tabular`} />
            </Field>
          </div>
        </ActionForm>
      </FormCard>
    </div>
  );
}

/** One person: the row opens to change name and number, and to take away or give back the permit. */
function UserRow({ user: u, groupName, lastUsed, pengurus }: { user: AsistenUser; groupName: (id: string) => string; lastUsed: string; pengurus: boolean }) {
  const hidden = isHiddenId(u.id);
  return (
    <li>
      <details className="group">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-4 py-3.5 hover:bg-well/70 focus-visible:outline-offset-[-2px] sm:px-6 [&::-webkit-details-marker]:hidden">
          <span className="grid min-w-0 flex-1 gap-x-6 gap-y-1 md:grid-cols-[minmax(0,1fr)_11rem]">
            <span className="min-w-0">
              <span className={`block font-semibold ${u.izin ? "text-ink" : "text-muted"}`}>{u.nama || "Tanpa nama"}</span>
              <span className="block text-sm text-muted">
                {hidden ? "Tanpa nomor" : <span className="tabular">+{idDigits(u.id)}</span>}
                {" · "}
                {pengurus ? "pengurus · " : ""}
                {u.grup.length ? u.grup.map(groupName).join(", ") : "ditambahkan manual"}
                {lastUsed ? <> · terakhir bertanya <span className="tabular">{formatInTimeZone(lastUsed)}</span></> : null}
              </span>
            </span>
            <span className="md:text-right">
              {!u.izin ? <State tone="off">Izin dicabut</State> : hidden ? <State tone="wait">Nomor belum diisi</State> : <State tone="ok">{pengurus ? "Pengurus" : "Boleh"}</State>}
            </span>
          </span>
          <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" className="size-4 shrink-0 text-muted transition-transform group-open:rotate-180 motion-reduce:transition-none">
            <path fillRule="evenodd" d="M4.22 6.22a.75.75 0 0 1 1.06 0L8 8.94l2.72-2.72a.75.75 0 1 1 1.06 1.06l-3.25 3.25a.75.75 0 0 1-1.06 0L4.22 7.28a.75.75 0 0 1 0-1.06Z" clipRule="evenodd" />
          </svg>
        </summary>
        <div className="border-t border-line bg-well/40 px-4 py-4 sm:px-6">
          <ActionForm action={editUserAction} submitLabel="Simpan">
            <input type="hidden" name="id" value={u.id} />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Nama">
                <input name="nama" required defaultValue={u.nama} className={inputCls} />
              </Field>
              <Field label="Nomor WhatsApp" hint="Dengan kode negara. Periksa lagi: pemilik nomor ini bisa membaca grupnya lewat asisten.">
                <input name="nomor" inputMode="tel" required={!hidden} defaultValue={hidden ? "" : idDigits(u.id)} className={`${inputCls} tabular`} />
              </Field>
            </div>
            {hidden || u.id_wa ? (
              <p className="mt-3 text-sm break-words text-muted">
                {hidden ? "WhatsApp menyembunyikan nomornya di grup. Setelah nomornya diisi, asisten mengenalinya di chat pribadi." : "Terhubung dengan akunnya di grup."}
              </p>
            ) : null}
          </ActionForm>
          <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4">
            <ActionForm action={setUserPermitAction} submitLabel={u.izin ? "Cabut izin" : "Beri izin lagi"} pendingLabel="Menyimpan…" variant="secondary" layout="button">
              <input type="hidden" name="id" value={u.id} />
              <input type="hidden" name="izin" value={u.izin ? "tidak" : "ya"} />
            </ActionForm>
            {!u.izin || !u.grup.length ? (
              <ActionForm
                action={deleteUserAction}
                submitLabel="Hapus dari daftar"
                pendingLabel="Menghapus…"
                variant="danger"
                layout="button"
                confirmText="Hapus dari daftar? Bila ia masih di grup sumber, ia ditambahkan lagi saat menulis di sana (gunakan Cabut izin untuk mencegahnya)."
              >
                <input type="hidden" name="id" value={u.id} />
              </ActionForm>
            ) : (
              <p className="self-center text-sm text-muted">Tidak bisa dihapus selama izinnya ada: ia akan masuk lagi saat menulis di grup. Cabut izinnya dulu.</p>
            )}
          </div>
        </div>
      </details>
    </li>
  );
}
