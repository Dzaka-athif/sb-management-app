import { connection } from "next/server";
import { Suspense } from "react";
import { ActionForm, Field } from "@/components/ActionForm";
import { inputCls } from "@/components/styles";
import { FormCard, Notice, PageTitle, Panel, SectionTitle, Skeleton } from "@/components/ui";
import { formatInTimeZone } from "@/lib/asisten/time";
import { type AsistenUser, idDigits, isHiddenId, privateChatId } from "@/lib/asisten/schema";
import { readAsisten } from "@/lib/asisten/store";
import { requireAdmin } from "@/lib/auth";
import { env } from "@/lib/env";
import { addUserAction, deleteUserAction, editUserAction, recordMembersAction, setUserPermitAction } from "../actions";

export const metadata = { title: "Chat pribadi" };

export default function PrivateChatPage() {
  return (
    <>
      <PageTitle sub='Asisten juga menjawab di chat pribadi dengan nomor bot, supaya grup tidak ramai: susun pengumuman atau kalender di sana, lalu minta "kirim ke grup …". Pesan ke grup atau orang lain baru dikirim setelah dibalas "ya".'>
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
  const groupName = (id: string) => data.groups.find((g) => g.id === id)?.nama || id;
  const sources = data.groups.filter((g) => g.pribadi);
  const users = [...data.users].sort((a, b) => Number(b.izin) - Number(a.izin) || (a.nama || a.id).localeCompare(b.nama || b.id));
  const pengurus = [...env.adminContacts.map((c) => c.name || c.phone), ...data.settings.pengirimTambahan];

  return (
    <div className="space-y-8">
      <Panel className="overflow-hidden">
        <ul className="divide-y divide-line">
          <Item
            label="Pengurus"
            value={`${pengurus.join(", ") || "belum ada"}. Selalu boleh, membaca semua grup, dan bisa mengirim pesan ke grup atau orang lewat asisten. Di nomor admin, perintah program (cash, status, piket, khotbah) tetap seperti biasa; pesan lain dijawab asisten, atau awali dengan "asisten".`}
          />
          <Item
            label="Daftar di bawah"
            value='Boleh bertanya ke asisten di chat pribadi dan membaca grup tempat mereka tercatat, tetapi tidak bisa mengirim pesan lewat asisten. Penyewa di daftar ini tetap mendapat menu penyewa; mereka memanggil asisten dengan mengawali pesan dengan "asisten".'

          />
          <Item
            label="Grup sumber"
            value={
              sources.length
                ? `${sources.map((g) => g.nama || g.id).join(", ")}: semua yang menulis di grup ini otomatis masuk daftar.`
                : 'Belum ada. Centang "Anggota boleh memakai asisten di chat pribadi" pada grup di menu Grup.'
            }
          />
        </ul>
      </Panel>

      {sources.length ? (
        <div className="flex flex-wrap gap-2">
          {sources.map((g) => (
            <ActionForm key={g.id} action={recordMembersAction} submitLabel={`Ambil anggota dari riwayat ${g.nama || "grup"}`} pendingLabel="Membaca riwayat…" variant="secondary" layout="button">
              <input type="hidden" name="grup_id" value={g.id} />
            </ActionForm>
          ))}
        </div>
      ) : null}

      <section>
        <SectionTitle sub="Di grup, WhatsApp sering menyembunyikan nomor orang, sedangkan di chat pribadi nomornya terlihat. Isi nomor mereka lewat Ubah supaya asisten mengenali mereka di chat pribadi.">
          Boleh memakai asisten ({users.filter((u) => u.izin).length})
        </SectionTitle>
        {users.length ? (
          <Panel className="overflow-hidden">
            <ul className="divide-y divide-line">
              {users.map((u) => (
                <UserRow key={u.id_wa || u.id} user={u} groupName={groupName} lastUsed={lastUsed(data.logs, u)} />
              ))}
            </ul>
          </Panel>
        ) : (
          <Notice>Belum ada. Tambahkan di bawah, atau tandai grup yang anggotanya boleh memakai asisten.</Notice>
        )}
      </section>

      <FormCard title="Tambah orang" description="Untuk yang belum pernah menulis di grup sumber, atau orang di luar grup." className="max-w-2xl">
        <ActionForm action={addUserAction} submitLabel="Tambah" layout="footer" resetOnSuccess>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nama">
              <input name="nama" required className={inputCls} />
            </Field>
            <Field label="Nomor WhatsApp" hint="Dengan kode negara, mis. 61412345678.">
              <input name="nomor" required inputMode="tel" className={inputCls} />
            </Field>
          </div>
        </ActionForm>
      </FormCard>
    </div>
  );

  function lastUsed(logs: typeof data.logs, u: AsistenUser): string {
    const ids = [u.id, u.id_wa].filter(Boolean).map(privateChatId);
    return logs.find((l) => ids.includes(l.grup_id))?.dibuat_pada ?? "";
  }
}

function UserRow({ user: u, groupName, lastUsed }: { user: AsistenUser; groupName: (id: string) => string; lastUsed: string }) {
  const hidden = isHiddenId(u.id);
  return (
    <li>
      <div className="flex flex-wrap items-start justify-between gap-3 px-4 pt-3.5 sm:px-6">
        <div className="min-w-0 flex-1">
          <p className={`font-medium ${u.izin ? "text-ink" : "text-muted line-through"}`}>{u.nama || "(tanpa nama)"}</p>
          <p className="mt-0.5 text-sm text-muted">
            {hidden ? <span className="font-medium text-late-ink">Nomor belum diisi</span> : <span className="tabular break-all">+{idDigits(u.id)}</span>}
            {u.grup.length ? ` · ${u.grup.map(groupName).join(", ")}` : " · ditambahkan manual"}
            {lastUsed ? ` · terakhir bertanya ${formatInTimeZone(lastUsed)}` : ""}
          </p>
        </div>
        <div className="flex gap-2">
          <ActionForm action={setUserPermitAction} submitLabel={u.izin ? "Cabut izin" : "Beri izin"} pendingLabel="…" variant="secondary" layout="button">
            <input type="hidden" name="id" value={u.id} />
            <input type="hidden" name="izin" value={u.izin ? "tidak" : "ya"} />
          </ActionForm>
          {!u.izin || !u.grup.length ? (
            <ActionForm action={deleteUserAction} submitLabel="Hapus" pendingLabel="…" variant="secondary" layout="button" confirmText="Hapus dari daftar? Bila ia masih di grup sumber, ia ditambahkan lagi saat menulis di sana (gunakan Cabut izin untuk mencegahnya).">
              <input type="hidden" name="id" value={u.id} />
            </ActionForm>
          ) : null}
        </div>
      </div>
      <details className="group">
        <summary className="flex cursor-pointer list-none px-4 pt-1 pb-3.5 sm:px-6">
          <span className="text-sm font-medium text-ink underline underline-offset-2">
            <span className="group-open:hidden">{hidden ? "Isi nomor" : "Ubah"}</span>
            <span className="hidden group-open:inline">Tutup</span>
          </span>
        </summary>
        <div className="border-t border-line bg-well/40 px-4 py-4 sm:px-6">
          <ActionForm action={editUserAction} submitLabel="Simpan">
            <input type="hidden" name="id" value={u.id} />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Nama">
                <input name="nama" required defaultValue={u.nama} className={inputCls} />
              </Field>
              <Field label="Nomor WhatsApp" hint="Dengan kode negara, mis. 61412345678. Periksa lagi: pemilik nomor ini bisa membaca grup di atas.">
                <input name="nomor" inputMode="tel" required={!hidden} defaultValue={hidden ? "" : idDigits(u.id)} className={inputCls} />
              </Field>
            </div>
            <p className="mt-3 text-sm break-words text-muted">
              {hidden ? `ID WhatsApp tersembunyi: ${idDigits(u.id)}. Tetap terhubung setelah nomornya diisi.` : u.id_wa ? `Terhubung dengan ID WhatsApp tersembunyi ${idDigits(u.id_wa)}.` : ""}
            </p>
          </ActionForm>
        </div>
      </details>
    </li>
  );
}

function Item({ label, value }: { label: string; value: string }) {
  return (
    <li className="px-4 py-3.5 sm:px-6">
      <div className="font-semibold">{label}</div>
      <div className="text-sm break-words text-muted">{value}</div>
    </li>
  );
}
